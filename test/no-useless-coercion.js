import {atob, btoa} from 'node:buffer';
import {stripTypeScriptTypes} from 'node:module';
import path from 'node:path';
import {test as nodeTest} from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import outdent from 'outdent';
import typescript from 'typescript';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

const linter = new Linter();

test.svelte({
	valid: [{
		code: '{#each items as item}<button disabled={!!item.disabled}>Submit</button>{/each}',
		filename: 'component.svelte',
	}],
	invalid: [],
});

test({
	valid: [
		'const text = "hello"; text + `${value}`;', // eslint-disable-line no-template-curly-in-string
		'const text = "hello"; text + tag``;',
	],
	invalid: [{
		code: 'const text = "hello"; text + /* keep */ ``;',
		errors: 1,
	}],
});

test({
	valid: [
		...['unknown', '?bigint', 'bigint | number', 'bigint | undefined'].map(type =>
			`/** @param {${type}} value */ function run(value) { return [BigInt(-value), BigInt(~value)]; }`,
		),
		'/** @param {bigint} [value] */ function run(value) { return BigInt(-value); }',
		'/** @param {bigint} value */ function run(value) { return BigInt(+value); }',
	],
	invalid: [
		...['-value', '~value', '~-value', '-~value'].map(expression => ({
			code: `/** @param {bigint} value */ function run(value) { return BigInt(${expression}); }`,
			output: `/** @param {bigint} value */ function run(value) { return (${expression}); }`,
			errors: [{messageId: 'no-useless-coercion'}],
		})),
		{
			code: '/** @returns {bigint} */ function read() { return source; } BigInt(-read());',
			output: '/** @returns {bigint} */ function read() { return source; } (-read());',
			errors: [{messageId: 'no-useless-coercion'}],
		},
	],
});

for (const languageOptions of [
	{parser: parsers.typescript},
	{parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [{
			filename: 'file.ts',
			code: '/** @param {bigint} value */ function run(value: number) { return [BigInt(-value), BigInt(~value)]; }',
		}],
		invalid: [{
			filename: 'file.ts',
			code: 'function run(value: bigint) { return [BigInt(-value), BigInt(~value)]; }',
			output: 'function run(value: bigint) { return [(-value), (~value)]; }',
			errors: [{messageId: 'no-useless-coercion'}, {messageId: 'no-useless-coercion'}],
		}],
	});
}

nodeTest('BigInt unary coercion removal preserves exact values operand effects and errors', t => {
	const config = {
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	};
	for (const [expression, body, expected] of [
		['-read()', 'return 9007199254740993n;', ['bigint', '-9007199254740993', ['read']]],
		['~read()', 'return -1n;', ['bigint', '0', ['read']]],
		['-~read()', 'return 2n;', ['bigint', '3', ['read']]],
		['-read()', 'throw new RangeError("expected");', ['string', 'RangeError', ['read']]],
	]) {
		const prefix = `const events = []; /** @returns {bigint} */ function read() { events.push("read"); ${body} } let result; try { result = `;
		const suffix = '; } catch (error) { result = error.name; } JSON.stringify([typeof result, String(result), events]);';
		const code = `${prefix}BigInt(${expression})${suffix}`;
		const {output, fixed, messages} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(output, `${prefix}(${expression})${suffix}`);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(code), JSON.stringify(expected));
		t.assert.strictEqual(runInNewContext(output), JSON.stringify(expected));
		t.assert.strictEqual(linter.verifyAndFix(output, config).fixed, false);
	}
});

nodeTest('uncertain unary operands retain BigInt conversion and its errors', t => {
	const config = {
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	};
	for (const [type, name, argument, expression, expected] of [
		['?bigint', 'value', 'null', '-value', ['bigint', '0']],
		['bigint | number', 'value', '2', '~value', ['bigint', '-3']],
		['bigint | undefined', 'value', 'undefined', '-value', ['string', 'RangeError']],
		['bigint', '[value]', '', '~value', ['bigint', '-1']],
	]) {
		const prefix = `/** @param {${type}} ${name} */ function run(value) { return BigInt(${expression}); } `;
		const suffix = `let result; try { result = run(${argument}); } catch (error) { result = error.name; } JSON.stringify([typeof result, String(result)]);`;
		const code = `${prefix}${suffix}`;
		const {output, fixed, messages} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(output, code);
		t.assert.strictEqual(fixed, false);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(output), JSON.stringify(expected));
	}
});

test({
	valid: [
		'String(new Date());',
		'String(Date?.());',
		'String(globalThis.Date());',
		'String(other.Date());',
		'/** @type {unknown} */ const text = Date(); String(text);',
	],
	invalid: [
		['String(Date())', 'Date()'],
		['String(Date(value))', 'Date(value)'],
		['String(Date(...values))', 'Date(...values)'],
		['Number(Date(value).length)', 'Date(value).length'],
		['Boolean(Date(value).includes("GMT"))', 'Date(value).includes("GMT")'],
	].map(([expression, replacement]) => ({
		code: `/** @param {unknown} value */ function run(value, ...values) { return ${expression}; }`,
		output: `/** @param {unknown} value */ function run(value, ...values) { return ${replacement}; }`,
		errors: [{messageId: 'no-useless-coercion'}],
	})),
});

test({
	valid: [],
	invalid: [{
		code: 'const text = Date(); const alias = text; String(alias.trim());',
		output: 'const text = Date(); const alias = text; alias.trim();',
		errors: [{messageId: 'no-useless-coercion'}],
	}],
});

for (const languageOptions of [
	{parser: parsers.typescript},
	{parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [{filename: 'file.ts', code: 'const text: number = Date(); String(text);'}],
		invalid: [{
			filename: 'file.ts',
			code: 'function run(value: unknown) { return String(Date(value).trim()); }',
			output: 'function run(value: unknown) { return Date(value).trim(); }',
			errors: [{messageId: 'no-useless-coercion'}],
		}],
	});
}

nodeTest('Date call coercion removal retains argument evaluation without coercing ignored values', t => {
	const config = {
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	};
	for (const [expression, expected] of [
		['Date()', ['string', []]],
		['Date({[Symbol.toPrimitive]() { events.push("coerce"); throw new Error("ignored"); }})', ['string', []]],
		['Date(events.push("first"), ...(function* () { events.push("spread"); yield 1; })())', ['string', ['first', 'spread']]],
		['Date((() => { events.push("throw"); throw new RangeError("expected"); })())', ['RangeError', ['throw']]],
	]) {
		const prefix = 'const events = []; let kind; try { const result = ';
		const suffix = '; kind = typeof result; } catch (error) { kind = error.name; } JSON.stringify([kind, events]);';
		const code = `${prefix}String(${expression})${suffix}`;
		const {output, fixed, messages} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(output, `${prefix}${expression}${suffix}`);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(code), JSON.stringify(expected));
		t.assert.strictEqual(runInNewContext(output), JSON.stringify(expected));
		t.assert.strictEqual(linter.verifyAndFix(output, config).fixed, false);
	}
});

for (const method of ['toString', 'valueOf']) {
	test({
		valid: [
			`function run(text) { return String(text.${method}(ignored)); }`,
			...['?string', 'string | number', `{${method}: () => number}`].map(type =>
				`/** @param {${type}} text */ function run(text) { return String(text.${method}(ignored)); }`,
			),
			`/** @param {string} [text] */ function run(text) { return String(text.${method}(ignored)); }`,
			`/** @param {string} text */ function run(text) { return String(text?.${method}(ignored)); }`,
			`/** @param {string} text */ function run(text) { return String(text.${method}?.(ignored)); }`,
			`/** @param {string} text */ function run(text) { return String(text["${method}"](ignored)); }`,
		],
		invalid: [
			[`String(text.${method}(ignored).trim())`, `text.${method}(ignored).trim()`],
			[`Boolean(text.${method}(ignored).includes("x"))`, `text.${method}(ignored).includes("x")`],
			[`Number(text.${method}(ignored).length)`, `text.${method}(ignored).length`],
		].map(([expression, replacement]) => ({
			code: `/** @param {string} text */ function run(text) { return ${expression}; }`,
			output: `/** @param {string} text */ function run(text) { return ${replacement}; }`,
			errors: [{messageId: 'no-useless-coercion'}],
		})),
	});
}

for (const languageOptions of [
	{parser: parsers.typescript},
	{parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [{
			filename: 'file.ts',
			code: '/** @param {string} text */ function run(text: {valueOf(): number}) { return String(text.valueOf()); }',
		}],
		invalid: [{
			filename: 'file.ts',
			code: 'function run(text: string) { return [String(text.toString(ignored)), String(text.valueOf())]; }',
			output: 'function run(text: string) { return [text.toString(ignored), text.valueOf()]; }',
			errors: [{messageId: 'no-useless-coercion'}, {messageId: 'no-useless-coercion'}],
		}],
	});
}

test({
	valid: [
		'/** @param {Date} value */ function run(value) { return String(value.valueOf()); }',
		{code: 'function run(text: String) { return String(text.valueOf()); }', languageOptions: {parser: parsers.typescript}},
	],
	invalid: [{
		code: '/** @param {Date} value */ function run(value) { return [String(value.toString()), Number(value.valueOf())]; }',
		output: '/** @param {Date} value */ function run(value) { return [value.toString(), value.valueOf()]; }',
		errors: [{messageId: 'no-useless-coercion'}, {messageId: 'no-useless-coercion'}],
	}],
});

nodeTest('nested string toString coercions converge while preserving existing reports', t => {
	const code = '/** @param {string} text */ function run(text) { return String(text.toString()); }';
	const config = {
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	};
	t.assert.deepStrictEqual(linter.verify(code, config).map(({messageId}) => messageId), ['no-useless-coercion', 'no-useless-coercion']);
	t.assert.strictEqual(linter.verifyAndFix(code, config).output, '/** @param {string} text */ function run(text) { return text; }');
});

nodeTest('primitive string method coercion removal retains ignored argument effects and errors', t => {
	const config = {
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	};
	for (const method of ['toString', 'valueOf']) {
		for (const [text, argument, expected] of [
			['', 'events.push("argument")', ['', ['argument']]],
			['🦄\u0000é', 'events.push("argument")', ['🦄\u0000é', ['argument']]],
			['text', '(() => { events.push("throw"); throw new RangeError("expected"); })()', ['RangeError', ['throw']]],
		]) {
			const prefix = 'const events = []; /** @param {string} text */ function run(text) { try { return ';
			const expression = `text.${method}(${argument})`;
			const suffix = `; } catch (error) { return error.name; } } JSON.stringify([run(${JSON.stringify(text)}), events]);`;
			const code = `${prefix}String(${expression})${suffix}`;
			const {output, fixed, messages} = linter.verifyAndFix(code, config);
			t.assert.strictEqual(output, `${prefix}${expression}${suffix}`);
			t.assert.strictEqual(fixed, true);
			t.assert.deepStrictEqual(messages, []);
			t.assert.strictEqual(runInNewContext(code), JSON.stringify(expected));
			t.assert.strictEqual(runInNewContext(output), JSON.stringify(expected));
			t.assert.strictEqual(linter.verifyAndFix(output, config).fixed, false);
		}
	}
});

for (const method of ['push', 'unshift']) {
	test({
		valid: [
			`function run(values) { return Number(values.${method}(item)); }`,
			...['unknown', '?number[]', 'number[] | Set<number>', `{${method}: () => string}`, 'Uint8Array', 'BigInt64Array'].map(type =>
				`/** @param {${type}} values */ function run(values) { return Number(values.${method}(item)); }`,
			),
			`/** @param {number[]} [values] */ function run(values) { return Number(values.${method}(item)); }`,
			`/** @param {number[]} values */ function run(values) { return Number(values?.${method}(item)); }`,
			`/** @param {number[]} values */ function run(values) { return Number(values.${method}?.(item)); }`,
			`/** @param {number[]} values */ function run(values) { return Number(values["${method}"](item)); }`,
		],
		invalid: [
			[`Number(values.${method}())`, `values.${method}()`],
			[`+values.${method}(first, second)`, `values.${method}(first, second)`],
			[`Number(values.${method}(...items))`, `values.${method}(...items)`],
		].map(([expression, replacement]) => ({
			code: `/** @param {number[]} values */ function run(values) { return ${expression}; }`,
			output: `/** @param {number[]} values */ function run(values) { return ${replacement}; }`,
			errors: [{messageId: 'no-useless-coercion'}],
		})),
	});
}

for (const languageOptions of [
	{parser: parsers.typescript},
	{parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [{
			filename: 'file.ts',
			code: '/** @param {number[]} values */ function run(values: {push(): string}) { return Number(values.push()); }',
		}],
		invalid: [{
			filename: 'file.ts',
			code: 'function run(values: number[], items: number[]) { return [Number(values.push(...items)), +values.unshift()]; }',
			output: 'function run(values: number[], items: number[]) { return [values.push(...items), values.unshift()]; }',
			errors: [{messageId: 'no-useless-coercion'}, {messageId: 'no-useless-coercion'}],
		}],
	});
}

nodeTest('array length mutator coercion removal preserves mutation arguments spread and errors', t => {
	const config = {
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	};
	for (const [initial, expression, expected] of [
		['[1]', 'values.push(item(2), ...(function* () { events.push("spread"); yield 3; })())', [3, [1, 2, 3], [2, 'spread']]],
		['[1]', 'values.unshift(item(2), item(3))', [3, [2, 3, 1], [2, 3]]],
		['Object.freeze([1])', 'values.push(item(2))', ['TypeError', [1], [2]]],
		['Object.freeze([1])', 'values.unshift(item(2))', ['TypeError', [1], [2]]],
	]) {
		const setup = `const events = []; const values = ${initial}; function item(value) { events.push(value); return value; } `;
		const prefix = `${setup}/** @param {number[]} values */ function run(values) { return `;
		const suffix = '; } let result; try { result = run(values); } catch (error) { result = error.name; } JSON.stringify([result, values, events]);';
		const code = `${prefix}Number(${expression})${suffix}`;
		const {output, fixed, messages} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(output, `${prefix}${expression}${suffix}`);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(code), JSON.stringify(expected));
		t.assert.strictEqual(runInNewContext(output), JSON.stringify(expected));
		t.assert.strictEqual(linter.verifyAndFix(output, config).fixed, false);
	}
});

test({
	valid: [
		'function run(value) { return Number(reader.keys(value).length); }',
		'function run(value) { return String(Object?.values(value).join(",")); }',
		'function run(value) { return Number(Object.entries?.(value).length); }',
		'function run(value) { return Number(Object["getOwnPropertyNames"](value).length); }',
		'function run(value) { return Number(Object.getOwnPropertyDescriptor(value, "length").length); }',
		'/** @type {unknown} */ const values = Object.values(source); String(values.join(","));',
	],
	invalid: [
		['String', 'Object.keys(value).join(",")'],
		['Boolean', 'Object.values(value).includes(expected)'],
		['Number', 'Object.entries(value).length'],
		['Boolean', 'Object.getOwnPropertyNames(value).includes("length")'],
		['Number', 'Object.getOwnPropertySymbols(value).length'],
	].map(([coercion, expression]) => ({
		code: `/** @param {unknown} value */ function run(value) { return ${coercion}(${expression}); }`,
		output: `/** @param {unknown} value */ function run(value) { return ${expression}; }`,
		errors: [{messageId: 'no-useless-coercion'}],
	})),
});

for (const languageOptions of [
	{parser: parsers.typescript},
	{parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [{
			filename: 'file.ts',
			code: 'const values: {length: string} = Object.values(source); Number(values.length);',
		}],
		invalid: [{
			filename: 'file.ts',
			code: 'function run(value: object) { const keys = Object.keys(value); return String(keys.toReversed().join(",")); }',
			output: 'function run(value: object) { const keys = Object.keys(value); return keys.toReversed().join(","); }',
			errors: [{messageId: 'no-useless-coercion'}],
		}],
	});
}

nodeTest('Object array factory coercion removal preserves getter effects and errors', t => {
	const config = {
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	};
	for (const [method, getter, expected] of [
		['values', 'return 42;', '42'],
		['entries', 'return 42;', 'answer,42'],
		['values', 'throw new RangeError("expected");', 'RangeError'],
		['entries', 'throw new RangeError("expected");', 'RangeError'],
	]) {
		const prefix = `let reads = 0; const value = {get answer() { reads++; ${getter} }}; function run() { try { return `;
		const expression = `Object.${method}(value).join(",")`;
		const suffix = '; } catch (error) { return error.name; } } JSON.stringify([run(), reads]);';
		const code = `${prefix}String(${expression})${suffix}`;
		const {output, fixed, messages} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(output, `${prefix}${expression}${suffix}`);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(code), JSON.stringify([expected, 1]));
		t.assert.strictEqual(runInNewContext(output), JSON.stringify([expected, 1]));
		t.assert.strictEqual(linter.verifyAndFix(output, config).fixed, false);
	}
});

test({
	valid: [
		'function run(value) { return Number(value.setTime(0)); }',
		'/** @param {{setTime: () => string}} value */ function run(value) { return Number(value.setTime(0)); }',
		'/** @param {?Date} value */ function run(value) { return Number(value.setTime(0)); }',
		'/** @param {Date} [value] */ function run(value) { return Number(value.setTime(0)); }',
		'/** @param {Date} value */ function run(value) { return Number(value?.setTime(0)); }',
		'/** @param {Date} value */ function run(value) { return Number(value.setTime?.(0)); }',
		'/** @param {Date} value */ function run(value) { return Number(value["setTime"](0)); }',
	],
	invalid: [
		'setDate(1)',
		'setFullYear(2000, 0, 1)',
		'setHours(12, 30, 15, 10)',
		'setMilliseconds(10)',
		'setMinutes(30, 15, 10)',
		'setMonth(0, 1)',
		'setSeconds(15, 10)',
		'setTime(0)',
		'setUTCDate(1)',
		'setUTCFullYear(2000, 0, 1)',
		'setUTCHours(12, 30, 15, 10)',
		'setUTCMilliseconds(10)',
		'setUTCMinutes(30, 15, 10)',
		'setUTCMonth(0, 1)',
		'setUTCSeconds(15, 10)',
	].map(methodCall => ({
		code: `/** @param {Date} value */ function run(value) { return Number(value.${methodCall}); }`,
		output: `/** @param {Date} value */ function run(value) { return value.${methodCall}; }`,
		errors: [{messageId: 'no-useless-coercion'}],
	})),
});

for (const languageOptions of [
	{parser: parsers.typescript},
	{parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [{
			filename: 'file.ts',
			code: '/** @param {Date} value */ function run(value: {setTime(time: number): string}) { return Number(value.setTime(0)); }',
		}],
		invalid: [{
			filename: 'file.ts',
			code: 'function run(value: Date) { return +value.setUTCFullYear(2000, 0, 1); }',
			output: 'function run(value: Date) { return value.setUTCFullYear(2000, 0, 1); }',
			errors: [{messageId: 'no-useless-coercion'}],
		}],
	});
}

nodeTest('Date setter coercion removal preserves mutation conversions invalid dates and errors', t => {
	const config = {
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	};
	for (const [initial, expression, expected] of [
		['0', 'value.setTime({valueOf() { reads++; return 1000; }})', ['number', '1000', 1000, 1]],
		['NaN', 'value.setUTCFullYear(2000, 0, 1)', ['number', '946684800000', 946_684_800_000, 0]],
		['0', 'value.setUTCDate(undefined)', ['number', 'NaN', NaN, 0]],
		['0', 'value.setTime({valueOf() { reads++; throw new RangeError("expected"); }})', ['string', 'RangeError', 0, 1]],
		['0', 'value.setTime(1n)', ['string', 'TypeError', 0, 0]],
	]) {
		const prefix = `let reads = 0; const date = new Date(${initial}); /** @param {Date} value */ function run(value) { return `;
		const suffix = '; } let result; try { result = run(date); } catch (error) { result = error.name; } JSON.stringify([typeof result, String(result), date.getTime(), reads]);';
		const code = `${prefix}Number(${expression})${suffix}`;
		const expectedOutput = `${prefix}${expression}${suffix}`;
		const {output, fixed, messages} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(output, expectedOutput);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(code), JSON.stringify(expected));
		t.assert.strictEqual(runInNewContext(output), JSON.stringify(expected));
		t.assert.strictEqual(linter.verifyAndFix(output, config).fixed, false);
	}
});

for (const methodCall of ['copyWithin(1, 0, 2)', 'fill(3, 1)', 'reverse()', 'sort((left, right) => left - right)']) {
	test({
		valid: [],
		invalid: [
			['Boolean', `values.${methodCall}.includes(3)`],
			['String', `values.${methodCall}.join(",")`],
			['Number', `values.${methodCall}.length`],
		].map(([coercion, expression]) => ({
			code: `/** @param {Array<number>} values */ function run(values) { return ${coercion}(${expression}); }`,
			output: `/** @param {Array<number>} values */ function run(values) { return ${expression}; }`,
			errors: [{messageId: 'no-useless-coercion'}],
		})),
	});
}

test({
	valid: [
		'/** @param {unknown} values */ function run(values) { return String(values.reverse().join(",")); }',
		'/** @param {{sort: () => string}} values */ function run(values) { return Number(values.sort().length); }',
		'/** @param {?Array<number>} values */ function run(values) { return Boolean(values.fill(3).includes(3)); }',
		'/** @param {Uint8Array} values */ function run(values) { return String(values.reverse().join(",")); }',
		'/** @param {BigInt64Array} values */ function run(values) { return Number(values.sort().length); }',
		'/** @param {Array<number>} values */ function run(values) { return Number(values?.copyWithin(1, 0).length); }',
		'/** @param {Array<number>} values */ function run(values) { return String(values["fill"](3).join(",")); }',
	],
	invalid: [],
});

for (const languageOptions of [
	{parser: parsers.typescript},
	{parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [],
		invalid: [{
			filename: 'file.ts',
			code: 'function run(values: number[]) { return [Number(values.copyWithin(1, 0).length), String(values.sort((left, right) => left - right).join(","))]; }',
			output: 'function run(values: number[]) { return [values.copyWithin(1, 0).length, values.sort((left, right) => left - right).join(",")]; }',
			errors: [{messageId: 'no-useless-coercion'}, {messageId: 'no-useless-coercion'}],
		}],
	});
}

nodeTest('array mutator result coercion removal preserves mutation and argument effects', t => {
	const config = {
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	};
	for (const [initial, expression, result, mutated] of [
		[[1, 2, 3], 'values.copyWithin({valueOf() { reads++; return 1; }}, 0, 2).join(",")', '1,1,2', [1, 1, 2]],
		[[3, 2, 1], 'values.fill(4, {valueOf() { reads++; return 1; }}).join(",")', '3,4,4', [3, 4, 4]],
		[[3, 1, 2], 'values.reverse().join(",")', '2,1,3', [2, 1, 3]],
		[[2, 1], 'values.sort((left, right) => { reads++; return left - right; }).join(",")', '1,2', [1, 2]],
	]) {
		const prefix = `let reads = 0; const values = ${JSON.stringify(initial)}; /** @param {Array<number>} values */ function run(values) { return `;
		const suffix = '; } const result = run(values); JSON.stringify([result, values, reads]);';
		const code = `${prefix}String(${expression})${suffix}`;
		const expectedOutput = `${prefix}${expression}${suffix}`;
		const {output, fixed, messages} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(output, expectedOutput);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		const original = runInNewContext(code);
		t.assert.deepStrictEqual(JSON.parse(original).slice(0, 2), [result, mutated]);
		t.assert.strictEqual(runInNewContext(output), original);
		t.assert.strictEqual(linter.verifyAndFix(output, config).fixed, false);
	}
});

test({
	valid: [
		'/** @param value - {boolean} Description. */ function run(value) { return Boolean(value); }',
		'/** @param {unknown} value {boolean} Description. */ function run(value) { return Boolean(value); }',
		'/** @param value.field {string} Description. */ function run(value) { return String(value); }',
		'/** @param value {string}\n * @arg value {number} */ function run(value) { return String(value); }',
		'/** @param [value] {boolean} Description. */ function run(value) { return Boolean(value); }',
		'/** @param value Description with {string}. */ function run(value) { return String(value); }',
	],
	invalid: [
		[
			'/** @param value {boolean} Description. */ function run(value) { return Boolean(value); }',
			'/** @param value {boolean} Description. */ function run(value) { return value; }',
		],
		[
			'/** @arg text {string} Description. */ function run(text) { return String(text); }',
			'/** @arg text {string} Description. */ function run(text) { return text; }',
		],
		[
			'/** @argument values {Array<number>} Description. */ function run(values) { return Number(values.length); }',
			'/** @argument values {Array<number>} Description. */ function run(values) { return values.length; }',
		],
	].map(([code, output]) => ({code, output, errors: [{messageId: 'no-useless-coercion'}]})),
});

test({
	valid: [
		'/** @typex{boolean} */ const value = source; Boolean(value);',
		'/** @returnsValue{string} */ function read() { return source; } String(read());',
		'/** @parametric{string} value */ function run(value) { return String(value); }',
		'/** @param{string value */ function run(value) { return String(value); }',
		'/** @type{} */ const value = source; Boolean(value);',
		'/** @param{string}value.path */ function run(value) { return String(value); }',
	],
	invalid: [
		[
			'/** @type{boolean} */ const value = source; Boolean(value);',
			'/** @type{boolean} */ const value = source; value;',
		],
		[
			'/** @returns{boolean} */ function read() { return source; } Boolean(read());',
			'/** @returns{boolean} */ function read() { return source; } read();',
		],
		[
			'/** @param{string} value */ function run(value) { return String(value); }',
			'/** @param{string} value */ function run(value) { return value; }',
		],
		[
			'/** @param{Array<string>} values */ function run(values) { return String(values.join(",")); }',
			'/** @param{Array<string>} values */ function run(values) { return values.join(","); }',
		],
		[
			'/** @type{Array<number>} */ const values = source; Number(values.length);',
			'/** @type{Array<number>} */ const values = source; values.length;',
		],
		[
			'/** @return{string} */ const read = () => source; String(read());',
			'/** @return{string} */ const read = () => source; read();',
		],
	].map(([code, output]) => ({code, output, errors: [{messageId: 'no-useless-coercion'}]})),
});

for (const [type, methodCall] of [
	['Array<number>', 'toReversed()'],
	['ReadonlyArray<number>', 'toSorted(compare)'],
	['[number, number]', 'toSpliced(0, 1, 3)'],
	['Array<number> | ReadonlyArray<number>', 'with(-1, 3)'],
]) {
	test({
		valid: [],
		invalid: [
			['Boolean', `values.${methodCall}.includes(3)`],
			['String', `values.${methodCall}.join(",")`],
			['Number', `values.${methodCall}.length`],
		].map(([coercion, expression]) => ({
			code: `/** @type {${type}} */ const values = source; ${coercion}(${expression});`,
			output: `/** @type {${type}} */ const values = source; ${expression};`,
			errors: [{messageId: 'no-useless-coercion'}],
		})),
	});
}

test({
	valid: [
		'/** @type {unknown} */ const values = source; String(values.toReversed().join(","));',
		'/** @type {{toSorted: () => string}} */ const values = source; Number(values.toSorted().length);',
		'/** @type {Uint8Array} */ const values = source; Number(values.toSorted().length);',
		'/** @type {BigInt64Array} */ const values = source; Boolean(values.with(0, 1n).includes(1n));',
		'/** @type {Array<number>} */ const values = source; Number(values?.toReversed().length);',
		'/** @type {Array<number>} */ const values = source; String(values["toSpliced"](0).join(","));',
	],
	invalid: [],
});

for (const languageOptions of [
	{parser: parsers.typescript},
	{parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [],
		invalid: [{
			filename: 'file.ts',
			code: 'function run(values: readonly string[]) { return [Number(values.toReversed().length), String(values.toSorted().join(","))]; }',
			output: 'function run(values: readonly string[]) { return [values.toReversed().length, values.toSorted().join(",")]; }',
			errors: [{messageId: 'no-useless-coercion'}, {messageId: 'no-useless-coercion'}],
		}],
	});
}

test({
	valid: [
		'/** @type {() => boolean} */ let read; read = () => "changed"; Boolean(read());',
		'/** @type {unknown} */ const flag = true; Number(flag ? 1 : "text");',
		'/** @type {(() => boolean) & (() => string)} */ const read = () => "yes"; Boolean(read());',
		{
			code: '/** @returns {string} */ let read: () => unknown = (): string => source; String(read());',
			languageOptions: {parser: parsers.typescript},
		},
		'/** @param {() => boolean} read */ function run(read) { read = () => 0; Boolean(read()); }',
		'/** @returns {?string} */ function text() { return source; } Boolean(text().includes("x"));',
	],
	invalid: [{
		code: '/** @param {string} text */ function run(text) { return String(text || ""); }',
		output: '/** @param {string} text */ function run(text) { return (text || ""); }',
		errors: [{messageId: 'no-useless-coercion'}],
	}, {
		code: '/** @type {unknown} */ const flag = true; Number(flag ? 1 : 2);',
		output: '/** @type {unknown} */ const flag = true; (flag ? 1 : 2);',
		errors: [{messageId: 'no-useless-coercion'}],
	}, {
		code: '/** @returns {string} */ function text() { return source; } Boolean(text().includes("x"));',
		output: '/** @returns {string} */ function text() { return source; } text().includes("x");',
		errors: [{messageId: 'no-useless-coercion'}],
	}],
});

test({
	valid: [
		'/** @type {"left\n * right"} */ let text; String(text);',
		'/** @returns {"left\r\n * right"} */ function text() { return source; } String(text());',
	],
	invalid: [{
		code: '/** @type {\n * "left"\n * | "right"\n * } */ let text; String(text);',
		output: '/** @type {\n * "left"\n * | "right"\n * } */ let text; text;',
		errors: [{messageId: 'no-useless-coercion'}],
	}],
});

for (const languageOptions of [
	{},
	{parser: parsers.typescript},
	{
		parser: typescriptEslintParser,
		parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
	},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [
			'/** @param {{atob: () => number}} value */ function run(value) { return String(value.atob()); }',
			'/** @param {{encodeURI: () => number}} value */ function run(value) { return String(value.encodeURI()); }',
			'/** @param {{f16round: () => string}} value */ function run(value) { return Number(value.f16round()); }',
			'/** @param {Date} value */ function run(value) { return Number(value.toJSON()); }',
			'/** @param {?Date} value */ function run(value) { return Number(value?.getTime()); }',
			'/** @param {{valueOf: () => string}} value */ function run(value) { return +value.valueOf(); }',
			'Number(Date());',
			'function run(value) { return Number(new Date(value)); }',
			'function run(value, other) { return Number(other.parse(value)); }',
			'/** @param {Date} value */ function run(value) { return String(value.toJSON()); }',
			'/** @param {Date} value */ function run(value) { return String(value?.toISOString()); }',
			'/** @param {?Date} value */ function run(value) { return String(value.toISOString()); }',
			'/** @param {{toISOString: () => number}} value */ function run(value) { return String(value.toISOString()); }',
			'/** @param {{size: string}} value */ function run(value) { return Number(value.size); }',
			'/** @param {?Set<number>} value */ function run(value) { return Number(value?.size); }',
			'/** @param {{length: string}} value */ function run(value) { return Number(value.length); }',
			'/** @param {{length: bigint}} value */ function run(value) { return +value.length; }',
			'/** @param {unknown} value */ function run(value) { return Number(value.length); }',
			'/** @returns {number | undefined} */ function count() { return source; } Number(count());',
			'/** @returns {number} */ async function count() { return source; } Number(count());',
			'/** @returns {number} */ function* count() { yield source; } +count();',
		].map(code => ({code, filename: 'file.ts'})),
		invalid: [
			...['encodeURI', 'encodeURIComponent', 'decodeURI', 'decodeURIComponent', 'atob', 'btoa'].map(name => ({
				filename: 'file.ts',
				code: `/** @param {unknown} value */ function run(value) { return String(${name}(value)); }`,
				output: `/** @param {unknown} value */ function run(value) { return ${name}(value); }`,
				errors: [{messageId: 'no-useless-coercion'}],
			})),
			...[
				[
					'/** @param {unknown} value */ function run(value) { return Number(Math.f16round(value)); }',
					'/** @param {unknown} value */ function run(value) { return Math.f16round(value); }',
				],
				[
					'/** @param {unknown} value */ function run(value) { return +Math.f16round(value); }',
					'/** @param {unknown} value */ function run(value) { return Math.f16round(value); }',
				],
			].map(([code, output]) => ({
				code, output, filename: 'file.ts', errors: [{messageId: 'no-useless-coercion'}],
			})),
			...[
				[
					'/** @param {Date} value */ function run(value) { return Number(value.getTime()); }',
					'/** @param {Date} value */ function run(value) { return value.getTime(); }',
				],
				[
					'/** @param {Date} value */ function run(value) { return +value.valueOf(); }',
					'/** @param {Date} value */ function run(value) { return value.valueOf(); }',
				],
			].map(([code, output]) => ({
				code, output, filename: 'file.ts', errors: [{messageId: 'no-useless-coercion'}],
			})),
			...['Date.now()', 'Date.parse(value)', 'Date.UTC(value, 0)'].map(expression => ({
				filename: 'file.ts',
				code: `/** @param {string | number} value */ function run(value) { return Number(${expression}); }`,
				output: `/** @param {string | number} value */ function run(value) { return ${expression}; }`,
				errors: [{messageId: 'no-useless-coercion'}],
			})),
			...['toISOString', 'toUTCString', 'toDateString', 'toTimeString', 'toLocaleDateString', 'toLocaleTimeString', 'toString', 'toLocaleString'].map(method => ({
				filename: 'file.ts',
				code: `/** @param {Date} value */ function run(value) { return String(value.${method}()); }`,
				output: `/** @param {Date} value */ function run(value) { return value.${method}(); }`,
				errors: [{messageId: 'no-useless-coercion'}],
			})),
			...['Map<string, boolean>', 'ReadonlySet<bigint>'].map(type => ({
				filename: 'file.ts',
				code: `/** @param {${type}} values */ function run(values) { return Number(values.size); }`,
				output: `/** @param {${type}} values */ function run(values) { return values.size; }`,
				errors: [{messageId: 'no-useless-coercion'}],
			})),
			{
				filename: 'file.ts',
				code: '/** @returns {number} */ function count() { return source; } Number(count());',
				output: '/** @returns {number} */ function count() { return source; } count();',
				errors: [{messageId: 'no-useless-coercion'}],
			},
			{
				filename: 'file.ts',
				code: '/** @return {Number} */ const count = () => source; +count();',
				output: '/** @return {Number} */ const count = () => source; count();',
				errors: [{messageId: 'no-useless-coercion'}],
			},
		],
	});
}

nodeTest('base64 string coercion removal preserves binary data errors and argument conversions', t => {
	const config = {
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	};
	const binary = String.fromCodePoint(0, 0xFF);
	for (const [name, argument, value, reads = 0] of [
		['btoa', JSON.stringify(binary), 'AP8='],
		['atob', '"AP8="', binary],
		['atob', String.raw`" \n AP8 \t"`, binary],
		['atob', '"%%%"', 'InvalidCharacterError'],
		['btoa', '"🦄"', 'InvalidCharacterError'],
		['atob', '', 'TypeError'],
		['atob', 'undefined', 'InvalidCharacterError'],
		['btoa', '', 'TypeError'],
		['btoa', 'undefined', 'dW5kZWZpbmVk'],
		['atob', '({toString() { reads++; return "AP8="; }})', binary, 1],
		['btoa', '({toString() { reads++; return "a"; }})', 'YQ==', 1],
	]) {
		const code = `let reads = 0; function run() { try { return String(${name}(${argument})); } catch (error) { return error.name; } } JSON.stringify([run(), reads]);`;
		const expectedOutput = `let reads = 0; function run() { try { return ${name}(${argument}); } catch (error) { return error.name; } } JSON.stringify([run(), reads]);`;
		const {output, fixed, messages} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(output, expectedOutput);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(code, {atob, btoa}), JSON.stringify([value, reads]));
		t.assert.strictEqual(runInNewContext(output, {atob, btoa}), JSON.stringify([value, reads]));
		t.assert.strictEqual(linter.verifyAndFix(output, config).fixed, false);
	}
});

test({
	valid: ['Number(class {}.length);', 'Number(class { static length = "5"; }.length);'],
	invalid: [
		['Number(String(values[/* keep */ 0]).length)as number;', 'String(values[/* keep */ 0]).length as number;'],
		['Number(String(values[/* keep */ 0]).length)satisfies number;', 'String(values[/* keep */ 0]).length satisfies number;'],
	].map(([code, output]) => ({
		code, output, languageOptions: {parser: parsers.typescript}, errors: 1,
	})),
});

nodeTest('coercion fixes preserve adjacent TypeScript contextual operators', t => {
	const config = {
		languageOptions: {parser: typescriptEslintParser},
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	};
	for (const operator of ['as', 'satisfies']) {
		const code = `function read() {return Number(String(values[/* keep */ 0]).length)${operator} number;} read();`;
		const {output, fixed, messages} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(output.split('/* keep */').length, 2);
		for (const source of [code, output]) {
			t.assert.strictEqual(runInNewContext(stripTypeScriptTypes(source), {values: ['abc']}), 3);
		}
	}
});

test({
	valid: [],
	invalid: [
		['function f() {return+String(values[/* keep */ index]).length;}', 'function f() {return String(values[/* keep */ index]).length;}'],
		['function f() {throw+String(values[/* keep */ index]).length;}', 'function f() {throw String(values[/* keep */ index]).length;}'],
		['typeof+String(values[/* keep */ index]).length;', 'typeof String(values[/* keep */ index]).length;'],
		['void+String(values[/* keep */ index]).length;', 'void String(values[/* keep */ index]).length;'],
		['function* f() {yield+String(values[/* keep */ index]).length;}', 'function* f() {yield String(values[/* keep */ index]).length;}'],
		['async function f() {await+String(values[/* keep */ index]).length;}', 'async function f() {await String(values[/* keep */ index]).length;}'],
		['for (const value of+String(values[/* keep */ index]).length) {}', 'for (const value of String(values[/* keep */ index]).length) {}'],
	].map(([code, output]) => ({code, output, errors: 1})),
});

nodeTest('coercion fixes keep compact return and throw statements intact', t => {
	const config = {
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	};
	for (const statement of ['return', 'throw']) {
		const code = `function read() {${statement}+String(values[/* keep */ index]).length;} let result; try { result = read(); } catch (error) { result = error; } result;`;
		const {output, fixed, messages} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.ok(output.includes(`${statement} String(values[/* keep */ index]).length`));
		for (const source of [code, output]) {
			t.assert.strictEqual(runInNewContext(source, {values: ['abc'], index: 0}), 3);
		}
	}
});

test({
	valid: [],
	invalid: [
		['Number(String(values[/* keep */ index]).length);', 'String(values[/* keep */ index]).length;'],
		['Boolean(left === /* keep */ right);', '(left === /* keep */ right);'],
		['+(String(values[/* keep */ index]).length);', '(String(values[/* keep */ index]).length);'],
		['String((/* keep */ "hello"));', '(/* keep */ "hello");'],
		['Boolean(left === // keep\r\n  right);', '(left === // keep\r\n  right);'],
	].map(([code, output]) => ({code, output, errors: 1})),
});

test({
	valid: [],
	invalid: [
		{
			code: 'Number(value as /* keep */ number);',
			output: '(value as /* keep */ number);',
			languageOptions: {parser: parsers.typescript},
			errors: 1,
		},
		...[
			'Number(String(value).length /* keep */);',
			'"value" + (/* keep */ "");',
			'(/* keep */ "") + "value";',
			'"value".toString(/* keep */);',
			'"value"./* keep */toString();',
		].map(code => ({code, errors: 1})),
	],
});

nodeTest('commented coercion inputs retain their values and are evaluated once', t => {
	for (const [expression, result] of [
		['Number(getValue(/* keep */).length)', 3],
		['+getValue(/* keep */).length', 3],
		['("prefix" + /* keep */ getValue()) + ""', 'prefixabc'],
		['("prefix" + /* keep */ getValue()).toString()', 'prefixabc'],
	]) {
		const code = `let evaluations = 0; /** @returns {string} */ function getValue() { evaluations++; return "abc"; } const result = ${expression}; JSON.stringify({evaluations, result});`;
		const {output, fixed, messages} = linter.verifyAndFix(code, {
			plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
			rules: {'unicorn/no-useless-coercion': 'error'},
		});
		t.assert.strictEqual(fixed, true, expression);
		t.assert.deepStrictEqual(messages, []);
		t.assert.ok(output.includes('/* keep */'));
		const expected = JSON.stringify({evaluations: 1, result});
		t.assert.strictEqual(runInNewContext(code), expected);
		t.assert.strictEqual(runInNewContext(output), expected);
	}
});

test({
	valid: [],
	invalid: [
		...[
			['Number(function () {}.length);', '(function () {}.length);'],
			['Number(async function () {}.length);', '(async function () {}.length);'],
			['use()\nNumber(function () {}.length);', 'use()\n;(function () {}.length);'],
		].map(([code, output]) => ({code, output, errors: 1})),
	],
});

nodeTest('nonnumeric object lengths still require numeric coercion', t => {
	const code = 'Number({length: "5"}.length);';
	const {output, fixed, messages} = linter.verifyAndFix(code, {
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	});
	t.assert.strictEqual(runInNewContext(code), 5);
	t.assert.strictEqual(runInNewContext(output), 5);
	t.assert.strictEqual(fixed, false);
	t.assert.deepStrictEqual(messages, []);
});

nodeTest('documented string lengths retain coercion and numeric results', t => {
	for (const expression of ['Number(value.length)', '+value.length', 'Number(~value.length)']) {
		const code = `/** @param {{length: string}} value */ function run(value) { return ${expression}; } const result = run({length: "5"}); JSON.stringify([typeof result, result]);`;
		const {output, fixed, messages} = linter.verifyAndFix(code, {
			plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
			rules: {'unicorn/no-useless-coercion': 'error'},
		});
		t.assert.strictEqual(output, code);
		t.assert.strictEqual(fixed, false);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(output), JSON.stringify(['number', expression.includes('~') ? -6 : 5]));
	}
});

nodeTest('optional numeric parameters still require numeric coercion', t => {
	const code = 'function value(input?: number) { return Number(input); } Number.isNaN(value());';
	const {output, fixed, messages} = linter.verifyAndFix(code, {
		languageOptions: {parser: typescriptEslintParser},
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	});
	t.assert.strictEqual(runInNewContext(stripTypeScriptTypes(code)), true);
	t.assert.strictEqual(runInNewContext(stripTypeScriptTypes(output)), true);
	t.assert.strictEqual(fixed, false);
	t.assert.deepStrictEqual(messages, []);
});

nodeTest('an absent code point still requires numeric coercion', t => {
	const code = 'Number.isNaN(Number("".codePointAt(0)));';
	const {output, fixed, messages} = linter.verifyAndFix(code, {
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	});
	t.assert.strictEqual(runInNewContext(code), true);
	t.assert.strictEqual(runInNewContext(output), true);
	t.assert.strictEqual(fixed, false);
	t.assert.deepStrictEqual(messages, []);
});

test({
	valid: [
		'Number("".codePointAt(0));',
		'+"a".codePointAt(1);',
		...[
			'function getValue(value: string, index: number) { return Number(value.codePointAt(index)); }',
			'Number((value as string).codePointAt(index));',
		].map(code => ({code, languageOptions: {parser: parsers.typescript}})),
	],
	invalid: [],
});

nodeTest('deleting a coerced value preserves the property and delete result', t => {
	const linter = new Linter();
	const config = {
		languageOptions: {parser: typescriptEslintParser},
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	};

	for (const [value, expression] of [
		['1', 'Number(object.value as /* keep */ number)'],
		['1', '+(object.value as number)'],
		['true', 'Boolean(object.value as boolean)'],
		['"x"', 'String(object.value as string)'],
		['1n', 'BigInt(object.value as bigint)'],
		['"x"', '(object.value as string) + ""'],
		['"x"', '"" + (object.value as string)'],
		['"x"', '(object.value as string).toString()'],
	]) {
		const code = `"use strict"; const object = {value: ${value}}; const result = delete (${expression}); JSON.stringify({result, exists: Object.hasOwn(object, "value")});`;
		const {fixed, output, messages} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(fixed, false, code);
		t.assert.strictEqual(output, code);
		t.assert.strictEqual(messages.length, 1);
		t.assert.strictEqual(messages[0].fix, undefined);
		const result = runInNewContext(stripTypeScriptTypes(output));
		t.assert.deepStrictEqual(JSON.parse(result), {result: true, exists: true});
	}

	const code = '"use strict"; const result = delete Number(Math.PI); result;';
	const {output, fixed, messages} = linter.verifyAndFix(code, config);
	t.assert.strictEqual(fixed, false);
	t.assert.strictEqual(messages[0].fix, undefined);
	t.assert.strictEqual(runInNewContext(output), true);
	// Exposing the non-configurable reference would throw instead of returning true.
	t.assert.throws(() => runInNewContext('"use strict"; delete Math.PI;'), {name: 'TypeError'});
});

test({
	valid: [],
	invalid: [
		{code: 'const object = [1]; delete Number(object.length);', errors: [{messageId: 'no-useless-coercion'}]},
		{code: 'const object = [1]; delete +object.length;', errors: [{messageId: 'no-useless-coercion'}]},
		{code: 'delete+String(values[/* keep */ index]).length;', errors: [{messageId: 'no-useless-coercion'}]},
		{code: 'delete Number(Math.PI);', errors: [{messageId: 'no-useless-coercion'}]},
		...[
			'const object = [1]; delete (Number(object.length) as number);',
			'const object = [1]; delete Number(object.length)!;',
			'const object = [1]; delete (Number(object.length) satisfies number);',
			'const object = [1]; delete (<number>Number(object.length));',
			'const object = [1]; delete Number(object.length satisfies number);',
		].map(code => ({code, languageOptions: {parser: parsers.typescript}, errors: [{messageId: 'no-useless-coercion'}]})),
	],
});

test.typescript({
	valid: [
		'declare const isJson: (value: unknown) => value is string; export const isValidJson = (value: unknown) => Boolean(isJson(value));',
		'declare function isJson(value: unknown): value is string; function isValidJson(value: unknown) { return Boolean(isJson(value)); }',
		'declare function isJson(value: unknown): value is string; const isValidJson = function (value: unknown) { return Boolean(isJson(value)); };',
		'declare function isJson(value: unknown): value is string; const isValidJson = (value: unknown) => { const result = Boolean(isJson(value)); return result; };',
		'const isString = (value: unknown) => Boolean(typeof value === "string");',
		'const isArray = (value: unknown) => Boolean(Array.isArray(value));',
		'const object = {isArray(value: unknown) { return Boolean(Array.isArray(value)); }};',
		'class Validator { isArray(value: unknown) { return Boolean(Array.isArray(value)); } }',
		'function outer(): unknown { return (value: unknown) => Boolean(Array.isArray(value)); }',
		// Conservatively preserve all boolean coercions in functions without return annotations.
		'const getFlag = () => Boolean(true);',
	],
	invalid: [
		[
			'declare function isJson(value: unknown): value is string; const isValidJson = (value: unknown): boolean => Boolean(isJson(value));',
			'declare function isJson(value: unknown): value is string; const isValidJson = (value: unknown): boolean => isJson(value);',
		],
		[
			'function isString(value: unknown): boolean { return Boolean(typeof value === "string"); }',
			'function isString(value: unknown): boolean { return (typeof value === "string"); }',
		],
		[
			'const object = {isArray(value: unknown): boolean { return Boolean(Array.isArray(value)); }};',
			'const object = {isArray(value: unknown): boolean { return Array.isArray(value); }};',
		],
		[
			'class Validator { isArray(value: unknown): boolean { return Boolean(Array.isArray(value)); } }',
			'class Validator { isArray(value: unknown): boolean { return Array.isArray(value); } }',
		],
		[
			'function outer() { return (value: unknown): boolean => Boolean(Array.isArray(value)); }',
			'function outer() { return (value: unknown): boolean => Array.isArray(value); }',
		],
		[
			'declare function isJson(value: unknown): value is string; declare const value: unknown; Boolean(isJson(value));',
			'declare function isJson(value: unknown): value is string; declare const value: unknown; isJson(value);',
		],
		[
			'const stringify = (value: string) => String(value);',
			'const stringify = (value: string) => value;',
		],
	].map(([code, output]) => ({code, output, errors: [{messageId: 'no-useless-coercion'}]})),
});

test({
	valid: [
		{code: 'function getFlag() { return Boolean(true); }', filename: 'file.ts'},
	],
	invalid: [
		{
			code: 'const isArray = value => Boolean(Array.isArray(value));',
			output: 'const isArray = value => Array.isArray(value);',
			errors: [{messageId: 'no-useless-coercion'}],
		},
	],
});

test({
	testerOptions: {
		languageOptions: {
			parser: typescriptEslintParser,
			parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
		},
	},
	valid: [
		'declare const isJson: (value: unknown) => value is string; export const isValidJson = (value: unknown) => Boolean(isJson(value));',
		'declare const validator: {isJson(value: unknown): value is string}; const isValidJson = (value: unknown) => Boolean(validator.isJson(value));',
	].map(code => ({code, filename: 'file.ts'})),
	invalid: [
		[
			'declare const validator: {isJson(value: unknown): value is string}; const isValidJson = (value: unknown): boolean => Boolean(validator.isJson(value));',
			'declare const validator: {isJson(value: unknown): value is string}; const isValidJson = (value: unknown): boolean => validator.isJson(value);',
		],
		[
			'declare const validator: {isJson(value: unknown): value is string}; declare const value: unknown; Boolean(validator.isJson(value));',
			'declare const validator: {isJson(value: unknown): value is string}; declare const value: unknown; validator.isJson(value);',
		],
	].map(([code, output]) => ({
		code,
		output,
		filename: 'file.ts',
		errors: [{messageId: 'no-useless-coercion'}],
	})),
});

test.snapshot({
	valid: [
		// Genuine conversions (argument type is unknown or different)
		'Boolean(1)',
		'Boolean(x)',
		'Boolean(null)',
		'Boolean(x ? 1 : 0)',
		'String(123)',
		'String(x)',
		'String(null)',
		'String([])',
		'Number("5")',
		'Number(x)',
		'Number(null)',
		'Number(bigintValue)',
		'Number(a - b)',
		'Number(a % b)',
		'const modes = new Set(["foo"]); modes.clear(); Number(modes.size ? value : "value");',
		'const modes = new Set(["foo"]); modes.clear(); +((modes.size && value) || "value");',
		'const modes = new Set(["foo"]); modes.clear(); Boolean(modes.size ? true : value);',
		'const modes = new Set(["foo"]); modes.clear(); String(modes.size ? "x" : value);',
		'const alias = condition; var condition = true; String(alias ? "x" : value);',
		'const modes = new Set(["foo"]); modes.clear(); BigInt(modes.size ? 1n : value);',
		'const object = {value: true}; Object.defineProperty(object, "value", {get() { return false; }}); Boolean(object.value ? true : value);',
		'const object = {value: true}; Object.defineProperty(object, "value", {get() { return false; }}); String(object.value ? "x" : value);',
		'const object = {value: true}; Object.defineProperty(object, "value", {get() { return false; }}); BigInt(object.value ? 1n : value);',
		'Number(x?.length)',
		'Number(x.length)',
		'Number(~x.length)',
		'+x.length',
		'Number(/* keep */ x.length)',
		'Boolean(x ?? y)',
		'Boolean(x || false)',
		'Boolean(a && b)',
		'Boolean(x === y ? a : b)',
		'BigInt(5)',
		'BigInt(x)',
		'BigInt("5")',

		// Method return types are not tracked
		'String(x.repeat(3))',
		'String(x.at(0))',

		// `+` on a bigint throws at runtime, so it is never useless
		{code: 'declare const x: bigint; +x', languageOptions: {parser: parsers.typescript}},

		// Out of scope
		'Object({a: 1})',
		'Symbol(x)',
		'Array(x)',
		'new Boolean(true)',
		'new Number(42)',
		'globalThis.Boolean(true)',

		// Operator idioms we intentionally do not flag
		'~~x', // `~~` truncates, so it is never a no-op
		'~~5',
		'-5', // Negation is not a coercion

		// Operator idioms on values that are not already the target type
		'!!x', // The type of `x` is unknown.
		'!!1',
		'x + \'\'',
		'5 + \'\'',
		'\'\' + 5',
		'x.toString()',
		'(5).toString()',
		'+x',
		'+\'5\'',
		'x + \'a\'', // Non-empty string is a real concatenation
		'x.toLocaleString()',
		'x[\'toString\']()',
		'x?.toString()',
		'x.toString(2)',

		// Wrong arity / shape
		'Boolean()',
		'Number()',
		'Number(1, 2)',
		'Number(...x)',
		'Boolean?.(true)',

		// Shadowed globals
		'const Boolean = () => {}; Boolean(true)',
		'function f(String) { return String(\'x\'); }',
		'function f(Number) { return Number(42); }',
		'import {String} from \'x\'; String(\'y\')',
	],
	invalid: [
		// Literals
		'Boolean(true)',
		'Boolean(false)',
		'String(\'hello\')',
		'Number(42)',
		'Number(0)',
		'BigInt(1n)',

		// Double coercion
		'Boolean(Boolean(x))',
		'String(String(x))',
		'Number(Number(x))',
		'Number(parseInt(x, 10))',
		'Number(Number.parseFloat(x))',
		'BigInt(BigInt(x))',

		// Already-typed expressions
		'Boolean(a === b)',
		'Boolean(!x)',
		'Boolean(!!x)',
		'Boolean(a > 0 && b > 0)',
		'Boolean(true || false)',
		'Boolean(x instanceof Foo)',
		'Boolean(x in obj)',
		'Boolean(delete obj.x)',
		'Boolean(a?.b === c)',
		'Number(String(x).length)',
		'Number(Math.PI)',
		'Number(Number.MAX_SAFE_INTEGER)',
		'Number(NaN)',
		'Number(x >>> 0)',
		'Number(~String(x).length)',
		'Number(+x)',
		'Number(x * 2)',
		'Number(x % 2)',
		'Number(x > 0 ? 1 : 2)',
		'String(`${x}`)', // eslint-disable-line no-template-curly-in-string
		'String(a + \'b\')',
		'String(typeof x)',
		'String(x ? \'a\' : \'b\')',
		'BigInt(1n + 2n)',
		'BigInt(2n ** 3n)',
		'BigInt(BigInt.asIntN(64, x))',
		'BigInt(x ? 1n : 2n)',

		// Unary `+` on a value already a number
		'+5',
		'+String(x).length',
		'+Number(x)',
		'+(x * 2)',
		'+ +x', // Nested: the inner `+x` is always a number, so the outer `+` is useless

		// Empty-string concatenation on a value already a string
		'\'a\' + \'\'',
		'\'\' + \'a\'',
		'\'\' + \'\'', // Both operands are empty strings
		'`${x}` + \'\'', // eslint-disable-line no-template-curly-in-string
		'(a + \'b\') + \'\'',
		'String(x) + \'\'',

		// `.toString()` on a value already a string
		'\'a\'.toString()',
		'`${x}`.toString()', // eslint-disable-line no-template-curly-in-string
		'(a + \'b\').toString()',
		'String(x).toString()',

		// Resolved variables
		'const flag = true; Boolean(flag)',
		'const name = \'unicorn\'; String(name)',
		'const text = \'x\'; text + \'\'',
		'const n = 5; +n',

		// Fix: parenthesization
		'String(a + \'b\').length',
		'Number(x * 2).toFixed(2)',
		'Boolean(x ? a > 0 : b < 0)',
		// Unary operator parent forces parentheses around a loosely-bound argument
		'!Boolean(a === b)',
		// Strong-precedence argument needs no parentheses, even in a tight position
		'-Number(String(x).length)',
		// Template literal binds tightly, so no parentheses before a member `.`
		'String(`foo`).length',
		// Decimal integer literal needs parentheses before a member `.`
		'Number(5).toFixed(2)',
		// Argument already parenthesized, do not double-wrap
		'Boolean((a === b))',
		'(Number(String(x).length))',
		// Sequence expression keeps its existing parentheses
		'Number((a, String(b).length))',
		// Object literal needs parentheses, otherwise `{` starts a block at statement position
		'Number({length: 1}.length)',

		// Fix: ASI
		outdent`
			foo
			Number(+bar)
		`,

		// Fix: comments in removed syntax block fixes, while copied comments are preserved
		'Number(/* keep */ String(x).length)',
		'+/* keep */ String(x).length',
		'\'a\' /* keep */ + \'\'',
		'(/* keep */ \'a\').toString()',

		// TypeScript
		{code: 'Boolean(x as boolean)', languageOptions: {parser: parsers.typescript}},
		{code: 'Number(x satisfies number)', languageOptions: {parser: parsers.typescript}},
		{code: 'declare const x: string; String(x!)', languageOptions: {parser: parsers.typescript}},
		{code: 'const f = (x: number) => Number(x)', languageOptions: {parser: parsers.typescript}},
		{code: 'const f = (x: bigint) => BigInt(x)', languageOptions: {parser: parsers.typescript}},
		{code: 'Number(<number>x)', languageOptions: {parser: parsers.typescript}},
		{code: 'declare const x: number; Number(x!)', languageOptions: {parser: parsers.typescript}},
		{code: 'BigInt(x as bigint)', languageOptions: {parser: parsers.typescript}},
		// Cast expressions bind loosely, so they need parentheses in a tight position
		{code: 'String(x as string).length', languageOptions: {parser: parsers.typescript}},
		{code: 'Number(x satisfies number).toFixed(2)', languageOptions: {parser: parsers.typescript}},

		// TypeScript: operator idioms on typed values
		{code: 'declare const x: number; +x', languageOptions: {parser: parsers.typescript}},
		{code: 'declare const x: string; x + \'\'', languageOptions: {parser: parsers.typescript}},
		{code: 'declare const x: string; x.toString()', languageOptions: {parser: parsers.typescript}},

		// Type information: a bigint literal type
		{
			code: 'declare const object: {value: 1n}; BigInt(object.value);',
			filename: 'file.ts',
			languageOptions: {
				parser: typescriptEslintParser,
				parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
			},
		},
		'Boolean(({enabled: true})?.enabled)',
	],
});

test.snapshot({
	valid: [
		{
			code: 'async function ready(pending?: Promise<boolean>) { return !!(await pending); }',
			filename: 'file.ts',
			languageOptions: {
				parser: typescriptEslintParser,
				parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
			},
		},
		...[
			'function read(flags: {enabled?: boolean}) { return !!flags.enabled; } read({});',
			'function read(enabled?: boolean) { return !!enabled; } read();',
			'function read(enabled: boolean | undefined) { return !!enabled; } read(undefined);',
			'type MaybeBoolean = boolean | null; function read(enabled: MaybeBoolean) { return !!enabled; } read(null);',
			'function read(flags: {enabled: boolean | undefined}) { return !!flags.enabled; } read({enabled: undefined});',
			'function read(): boolean | undefined { return undefined; } const enabled = !!read();',
			'function read(): boolean | undefined { return undefined; } function wrapper() { return read(); } const enabled = !!wrapper();',
		].map(code => ({
			code,
			filename: 'test/fixtures/prefer-path2d/dummy.ts',
			languageOptions: {
				parser: typescriptEslintParser,
				parserOptions: {project: 'test/fixtures/prefer-path2d/tsconfig.json'},
			},
		})),
		'function read(globalThis) { return !!globalThis.Boolean(value); }',
		outdent`
			const method = 'toString';
			const alias = method;
			function read() {
				const method = 'test';
				return !!/x/[alias]('x');
			}
		`,
		'const ready = !!(async () => true)();',
		'const ready = !!(function* () { return true; })();',
		{
			code: 'const ready = !!(function (): boolean { return undefined; })();',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		{code: '!!true', languageOptions: {sourceType: 'script'}},
		'const equal = !!(a === b);',
		'function isPositive(x) { return!!(x > 0); }',
		'foo(!!(key in object));',
		'const equal = !/* keep */ !(a === b);',
		'const equal = !!(a /* keep */ === b);',
		'/** @type {true} */ const enabled = true; let flag = !!enabled; flag = false;',
		{
			code: 'declare const enabled: true; let flag = !!enabled; flag = false;',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'declare const flags: {enabled: boolean}; const enabled = !!flags.enabled;',
			filename: 'file.ts',
			languageOptions: {
				parser: typescriptEslintParser,
				parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
			},
		},
		'foo\n!!(a === b);',
		'const ready = !!globalThis.Boolean(value);',
		'const finite = !!globalThis["isFinite"](value);',
		'const ready = !!(() => /x/.test(value))();',
		'const ready = !!(function () { return /x/.test(value); })();',
		...[
			'function read(flag: boolean) { return !(!flag satisfies boolean); }',
			'function read(flag: boolean) { return !(!flag /* keep */ as boolean); }',
		].map(code => ({code, languageOptions: {parser: parsers.typescript}})),
		'const read = value => /x/.test(value); const ready = !!read(value);',
		'const ready = !!Object.freeze(true);',
		'export let equal = !!(/** @type {true} */ (1 < 2));',
		...[
			'declare const a: number, b: number; let equal = !!((a === b) as true);',
			'const isString = (value: unknown) => !(!(typeof value === "string") as any);',
		].map(code => ({code, languageOptions: {parser: parsers.typescript}})),
		'export let equal = /** @type {true} */ !!(1 < 2);',
	],
});

test({
	valid: [
		'const enabled: unknown = true; export const result = Boolean(enabled ?? false);',
		'const enabled: unknown = true; const alias = enabled ?? false; export const result = Boolean(alias);',
		'export const result = Boolean(true ? true : 1);',
	].map(code => ({code, languageOptions: {parser: parsers.typescript}})),
	invalid: [
		{
			code: 'const isError = value => !!(value instanceof Error);',
			output: 'const isError = value => (value instanceof Error);',
			errors: [{messageId: 'no-useless-coercion', suggestions: 0}],
		},
		{
			code: 'const rejected = !!!value;',
			output: 'const rejected = (!value);',
			errors: [{messageId: 'no-useless-coercion', suggestions: 0}],
		},
		{
			code: 'function remove(settings?: {ready?: boolean}) { return!!(delete settings?.ready); }',
			output: 'function remove(settings?: {ready?: boolean}) { return delete settings?.ready; }',
			languageOptions: {parser: parsers.typescript},
			errors: [{messageId: 'no-useless-coercion', suggestions: 0}],
		},
		{
			code: 'function lower(a, b) { return!!(\n a /* keep */ < b\n); }',
			output: 'function lower(a, b) { return a /* keep */ < b; }',
			errors: [{messageId: 'no-useless-coercion', suggestions: 0}],
		},
		{
			code: 'function lower(a, b) { return !!(/* keep */ a < b); }',
			errors: [{
				messageId: 'no-useless-coercion',
				suggestions: [{
					messageId: 'remove-double-negation',
					output: 'function lower(a, b) { return (/* keep */ a < b); }',
				}],
			}],
		},
		{
			code: String.raw`export let equal = /** @\u0074ype {true} */ !!(1 < 2);`,
			errors: [{
				messageId: 'no-useless-coercion',
				suggestions: [{
					messageId: 'remove-double-negation',
					output: String.raw`export let equal = /** @\u0074ype {true} */ (1 < 2);`,
				}],
			}],
		},
		{
			code: 'const quotient = 8/!!/x/.test(value);',
			errors: [{
				messageId: 'no-useless-coercion',
				suggestions: [{
					messageId: 'remove-double-negation',
					output: 'const quotient = 8/ /x/.test(value);',
				}],
			}],
		},
		{
			code: 'function read(flag: boolean) { return !(!flag!)==true; }',
			languageOptions: {parser: parsers.typescript},
			errors: [{
				messageId: 'no-useless-coercion',
				suggestions: [{
					messageId: 'remove-double-negation',
					output: 'function read(flag: boolean) { return flag! ==true; }',
				}],
			}],
		},
	],
});

nodeTest('comparison autofixes preserve emitted TypeScript predicates', t => {
	const code = outdent`
		type Named = {name: string};
		type Unnamed = {message: string};
		export const isString = (value: unknown) => !!(typeof value === 'string');
		export const isError = (value: unknown) => !!(value instanceof Error);
		export const hasName = (value: Named | Unnamed) => !!('name' in value);
		export function isStringAfterGuard(value: string | number | boolean) {
			if (typeof value === 'boolean') {
				throw new Error();
			}
			return!!(typeof value !== 'number');
		}
		export function isStringWithGroupedReturn(value: string | number | boolean) {
			if (typeof value === 'boolean') {
				throw new Error();
			}
			return(!!(typeof value !== 'number'));
		}
	`;
	const filename = 'comparison-before-fix.ts';
	const {output, messages} = linter.verifyAndFix(code, {
		files: ['**/*.ts'],
		languageOptions: {parser: typescriptEslintParser},
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	}, {filename});
	t.assert.deepStrictEqual(messages, []);
	t.assert.strictEqual(output, code
		.replace('return!!(typeof value !== \'number\');', 'return typeof value !== \'number\';')
		.replace('return(!!(typeof value !== \'number\'));', 'return (typeof value !== \'number\');')
		.replaceAll('!!(', '('));

	const sources = new Map([
		[filename, code],
		['comparison-after-fix.ts', output],
	]);
	const options = {
		strict: true,
		declaration: true,
		emitDeclarationOnly: true,
		noEmitOnError: true,
		lib: ['lib.es5.d.ts'],
		skipLibCheck: true,
		types: [],
	};
	const host = typescript.createCompilerHost(options);
	const getSourceFile = host.getSourceFile.bind(host);
	host.getSourceFile = (file, languageVersion, onError) => sources.has(file)
		? typescript.createSourceFile(file, sources.get(file), languageVersion)
		: getSourceFile(file, languageVersion, onError);
	const program = typescript.createProgram(sources.keys().toArray(), options, host);
	const declarations = [];
	const {diagnostics} = program.emit(undefined, (file, text) => {
		declarations.push(text);
	});
	t.assert.deepStrictEqual(diagnostics, []);
	t.assert.strictEqual(declarations.length, 2);
	const [before, after] = declarations;
	for (const type of ['string', 'Error', 'Named']) {
		t.assert.ok(before.includes(`=> value is ${type};`));
	}

	t.assert.ok(before.includes('isStringAfterGuard(value: string | number | boolean): value is string;'));
	t.assert.ok(before.includes('isStringWithGroupedReturn(value: string | number | boolean): value is string | boolean;'));
	t.assert.strictEqual(after, before);
});

nodeTest('nullable JSDoc boolean parameters still need coercion with strict null checks disabled', t => {
	const code = outdent`
		/** @param {boolean} [enabled] */
		function readOptional(enabled) { return !!enabled; }
		readOptional();
		/** @param {boolean | undefined} enabled */
		function readNullable(enabled) { return !!enabled; }
		readNullable(undefined);
	`;
	const filename = path.resolve('file.js').replaceAll('\\', '/');
	const options = {
		allowJs: true, checkJs: true, strictNullChecks: false, noEmit: true, types: [],
		lib: ['lib.es5.d.ts'],
	};
	const host = typescript.createCompilerHost(options);
	const getSourceFile = host.getSourceFile.bind(host);
	host.getSourceFile = (file, languageVersion, onError) => file === filename
		? typescript.createSourceFile(file, code, languageVersion, true)
		: getSourceFile(file, languageVersion, onError);
	const program = typescript.createProgram([filename], options, host);
	const messages = linter.verify(code, {
		languageOptions: {
			parser: typescriptEslintParser,
			parserOptions: {programs: [program]},
		},
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	}, {filename});
	t.assert.deepStrictEqual(messages, []);
});

const typeAwareBooleanCoercion = (code, sourceType = 'module') => ({
	code,
	filename: 'test/fixtures/prefer-regexp-test/index.ts',
	languageOptions: {
		sourceType,
		parser: parsers.typescript,
		parserOptions: {project: 'test/fixtures/prefer-regexp-test/tsconfig.json'},
	},
});

test({
	valid: [typeAwareBooleanCoercion(outdent`
		'use strict';
		const flags: boolean[] = [];
		function read() { return Math.random() > 0.5; }
		globalThis.read = () => flags[0];
		const enabled = Boolean(read());
	`, 'script')],
	invalid: [
		{
			...typeAwareBooleanCoercion('function read(flags: boolean[] & {enabled: boolean}): boolean[] { return [!!flags.enabled, !!flags["enabled"]]; }'),
			output: 'function read(flags: boolean[] & {enabled: boolean}): boolean[] { return [flags.enabled, flags["enabled"]]; }',
			errors: [
				{messageId: 'no-useless-coercion', suggestions: 0},
				{messageId: 'no-useless-coercion', suggestions: 0},
			],
		},
		{
			...typeAwareBooleanCoercion(outdent`
				declare const enabled: boolean;
				declare const flags: {ready: boolean};
				const ready = !!enabled;
				const annotated: boolean = !!flags.ready;
				const read = (flag: boolean) => !!flag;
				export const result = [ready, annotated, read(true), !!flags.ready];
			`),
			output: outdent`
				declare const enabled: boolean;
				declare const flags: {ready: boolean};
				const ready = enabled;
				const annotated: boolean = flags.ready;
				const read = (flag: boolean) => flag;
				export const result = [ready, annotated, read(true), flags.ready];
			`,
			errors: [
				{messageId: 'no-useless-coercion', suggestions: 0},
				{messageId: 'no-useless-coercion', suggestions: 0},
				{messageId: 'no-useless-coercion', suggestions: 0},
				{messageId: 'no-useless-coercion', suggestions: 0},
			],
		},
		{
			...typeAwareBooleanCoercion(outdent`
				declare function read(): boolean;
				const enabled = read();
				const alias = enabled;
				const equal = Math.random() > 0.5;
				export const result = [Boolean(alias), Boolean(equal)];
			`),
			output: outdent`
				declare function read(): boolean;
				const enabled = read();
				const alias = enabled;
				const equal = Math.random() > 0.5;
				export const result = [alias, equal];
			`,
			errors: [{messageId: 'no-useless-coercion'}, {messageId: 'no-useless-coercion'}],
		},
		{
			...typeAwareBooleanCoercion(outdent`
				const read = () => Math.random() > 0.5;
				const reader = {
					read(): boolean { return Math.random() > 0.5; },
				};
				export const enabled = [Boolean(read()), Boolean(reader.read()), Boolean((() => Math.random() > 0.5)()), Boolean([true][0])];
			`),
			output: outdent`
				const read = () => Math.random() > 0.5;
				const reader = {
					read(): boolean { return Math.random() > 0.5; },
				};
				export const enabled = [read(), reader.read(), (() => Math.random() > 0.5)(), [true][0]];
			`,
			errors: [
				{messageId: 'no-useless-coercion'},
				{messageId: 'no-useless-coercion'},
				{messageId: 'no-useless-coercion'},
				{messageId: 'no-useless-coercion'},
			],
		},
		{
			code: 'function read(enabled: boolean) { return !!enabled; } read(null);',
			filename: 'test/fixtures/prefer-path2d/dummy.ts',
			languageOptions: {
				parser: parsers.typescript,
				parserOptions: {project: 'test/fixtures/prefer-path2d/tsconfig.json'},
			},
			errors: [{
				messageId: 'no-useless-coercion',
				suggestions: [{
					messageId: 'remove-double-negation',
					output: 'function read(enabled: boolean) { return enabled; } read(null);',
				}],
			}],
		},
		{
			...typeAwareBooleanCoercion(
				'declare var enabled: boolean | undefined; globalThis.enabled = true; function read() { if (enabled !== undefined) { globalThis.enabled = undefined; return !!enabled; } }',
			),
			errors: [{
				messageId: 'no-useless-coercion',
				suggestions: [{
					messageId: 'remove-double-negation',
					output: 'declare var enabled: boolean | undefined; globalThis.enabled = true; function read() { if (enabled !== undefined) { globalThis.enabled = undefined; return enabled; } }',
				}],
			}],
		},
	],
});

test.snapshot({
	valid: [
		'async function ready(pending: Promise<boolean | undefined>) { return !!(await pending); }',
		'declare const flags: {enabled: boolean} | undefined; const ready = !!flags?.enabled!;',
		'declare const flags: {enabled: boolean} | undefined; const ready = !!(flags?.enabled as boolean);',
		'async function ready(flags?: {pending: Promise<boolean>}) { return !!(await flags?.pending!); }',
		'async function ready(flags?: {pending: Promise<boolean>}) { return !!((await flags?.pending) as boolean); }',
		'async function ready(pending?: Promise<boolean>) { return !!(await pending!); }',
		'declare const enabled: boolean | undefined; const ready = !!(enabled ?? undefined);',
		'declare const enabled: boolean | string; const ready = !!(enabled || false);',
		'async function isReady(pending: Promise<true>): Promise<boolean> { let ready = Boolean(await pending); ready = false; return ready; }',
		'function* read(): Generator<number, boolean, boolean> { return !!(yield 1); } const iterator = read(); iterator.next(); iterator.next();',
		'function* read(): Generator<number, boolean, boolean> { const enabled = yield 1; return !!enabled; }',
		'function* read(): Generator<number, boolean, boolean> { return Boolean(yield 1); }',
		'function* source(): Generator<number, boolean> { yield 1; return false; } function* read() { return !!(yield* source()); }',
		outdent`
			function* read() {
				let get: (() => Generator<never, boolean>) | (() => Generator<never, string>) = function* () { return true; };
				const update = () => { get = function* () { return 'ready'; }; };
				update();
				return !!(yield* get());
			}
			read().next();
		`,
		'function read(flags: boolean[]) { return !!flags[0]; } read([]);',
		'function read(flags: [boolean]) { flags.pop(); return !!flags[0]; } read([true]);',
		'function read(flags: [boolean] & {enabled: boolean}, key: 0 | "enabled") { flags.pop(); return !!flags[key]; }',
		'function read(flags: [boolean]) { flags.pop(); const enabled = flags[0]; return !!enabled; } read([true]);',
		'function read(flags: [boolean, string]) { flags.shift(); const enabled = flags[0] ?? false; return !!enabled; } read([false, "ready"]);',
		'function read(flags: [boolean]): boolean { flags.pop(); return Boolean(flags[0]); } read([true]);',
		'function read(flags: [boolean]): boolean { flags.pop(); const enabled = flags[0]; return Boolean(enabled); } read([true]);',
		'function read(flags: boolean[]): boolean { const first = flags[0]; const enabled = first; return Boolean(enabled); } read([]);',
		'function first(flags: [boolean]) { flags.pop(); return flags[0]; } export const enabled = Boolean(first([true]));',
		'const first = (flags: boolean[]) => flags[0]; export const enabled = Boolean(first([]));',
		outdent`
			const flags: boolean[] = [];
			let read = () => Math.random() > 0.5;
			read = () => flags[0];
			export const enabled = Boolean(read());
		`,
		outdent`
			const flags: boolean[] = [];
			const reader = {read() { return Math.random() > 0.5; }};
			reader.read = () => flags[0];
			export const enabled = Boolean(reader.read());
		`,
		'/** @type {unknown} */ const first = (flags: boolean[]) => flags[0]; export const enabled = Boolean(first([]));',
		outdent`
			const reader = {
				/** @returns {unknown} */
				first(flags: [boolean]) { flags.pop(); return flags[0]; },
			};
			export const enabled = Boolean(reader.first([true]));
		`,
		'const enabled: unknown = true; export const result = Boolean(enabled);',
		'const enabled: unknown = true; export const result = Boolean(enabled ?? false);',
		'function read(flags: boolean[]) { const enabled = flags[0]; return !!enabled; } read([]);',
		'function read(flags: boolean[]) { let enabled = flags[0]; return !!enabled; } read([]);',
		'function read(flags: boolean[]) { const [enabled] = flags; return !!enabled; } read([]);',
		'function read([enabled]: boolean[]) { return !!enabled; } read([]);',
		'function read(flags: boolean[], enabled = flags[0]) { return !!enabled; } read([]);',
		'function read(flags: boolean[], pick: boolean) { const [enabled] = flags; return !!(pick ? enabled : false); } read([], true);',
		'function read(flags: boolean[]) { let enabled = flags[0]; return !!(enabled ?? enabled); } read([]);',
		'function read(flags: boolean[]) { function get() { return !!enabled; } const enabled = flags[0]; return get(); } read([]);',
		'function read(flags: Record<string, boolean>) { return !!flags.enabled; } read({});',
		'interface Flags { [key: string]: boolean } function read(flags: Flags) { return !!flags.enabled; } read({});',
		'function read(flags: {enabled: boolean} | Record<string, boolean>) { return !!flags.enabled; } read({});',
		'function read(enabled: boolean | undefined, flags: boolean[]) { return !!(enabled ?? flags[0]); } read(undefined, []);',
		'function read(value: false | "") { const change = () => { value = ""; }; if (value === false) { change(); return !!(value ?? false); } }',
		'function read(value: boolean | "present" | undefined) { const change = () => { value = "present"; }; if (value === undefined) { change(); return !!(value || false); } }',
		'async function read(promises: Promise<boolean>[]) { return !!(await promises[0]); } read([]);',
		'async function read(promises: Record<string, Promise<boolean>>) { return !!(await promises.enabled); } read({});',
		'function read(flags: {enabled?: boolean}) { if (flags.enabled !== undefined) { return !!flags.enabled; } }',
		'function read(flags: {enabled?: boolean}) { return !!(flags.enabled! ?? undefined); } read({});',
		outdent`
			class Flags {
				enabled: boolean | string = true;
				isReady(): this is this & {enabled: boolean} {
					return typeof this.enabled === 'boolean';
				}
				change() {
					this.enabled = 'ready';
				}
				read() {
					if (this.isReady()) {
						this.change();
						return [!!this.enabled, !!(this.enabled || false)];
					}
				}
			}
			new Flags().read();
		`,
		outdent`
			type Flags = {kind: 'boolean'; enabled: boolean} | {kind: 'string'; enabled: string};
			function read(box: {flags: Flags}) {
				const update = () => { box.flags = {kind: 'string', enabled: 'ready'}; };
				if (box.flags.kind === 'boolean') {
					update();
					return !!box.flags.enabled;
				}
			}
			read({flags: {kind: 'boolean', enabled: true}});
		`,
		outdent`
			type Flags = {kind: 'boolean'; enabled: boolean} | {kind: 'string'; enabled: string};
			function read(flags: Flags) {
				const update = () => { flags = {kind: 'string', enabled: 'ready'}; };
				if (flags.kind === 'boolean') {
					update();
					return !!flags.enabled;
				}
			}
			read({kind: 'boolean', enabled: true});
		`,
		outdent`
			function read(flags: {enabled?: boolean}) {
				const clear = () => { delete flags.enabled; };
				if (flags.enabled !== undefined) {
					clear();
					return !!flags.enabled;
				}
			}
			read({enabled: true});
		`,
		outdent`
			function read(flags: {enabled: boolean | string}) {
				const update = () => { flags.enabled = 'ready'; };
				if (typeof flags.enabled === 'boolean') {
					update();
					return [!!flags.enabled, !!(flags.enabled || false)];
				}
			}
			read({enabled: true});
		`,
		outdent`
			async function read(flags: {ready: Promise<boolean> | string}) {
				const update = () => { flags.ready = 'ready'; };
				if (typeof flags.ready !== 'string') {
					update();
					return !!(await flags.ready);
				}
			}
			read({ready: Promise.resolve(true)});
		`,
		'async function read(promises: Promise<boolean>[]) { const pending = promises[0]; return !!(await pending); } read([]);',
		'async function read(flags?: {pending: Promise<boolean>}) { const pending = flags?.pending!; return !!(await pending); } read();',
		'async function read(promises: Promise<boolean>[]) { let pending = promises[0]; return !!(await pending); } read([]);',
		'async function read([pending]: Promise<boolean>[]) { return !!(await pending); } read([]);',
		'async function read(promises: Promise<boolean>[], pending = promises[0]) { return !!(await pending); } read([]);',
		'async function read(promises: Promise<boolean>[], pending: Promise<boolean>) { pending = promises[0]; return !!(await pending); }',
		outdent`
			function read() {
				let get: (() => boolean) | (() => string) = () => true;
				function change() {
					get = () => 'ready';
				}
				change();
				return !!get();
			}
			read();
		`,
		'function first(flags: boolean[]) { return flags[0]; } const enabled = !!first([]);',
		outdent`
			function read() {
				let tag: ((text: TemplateStringsArray) => boolean) | ((text: TemplateStringsArray) => string) = () => true;
				const update = () => { tag = () => 'ready'; };
				update();
				return !!tag\`value\`;
			}
			read();
		`,
		outdent`
			function read() {
				let get: (() => {enabled: boolean}) | (() => {enabled: string}) = () => ({enabled: true});
				const update = () => { get = () => ({enabled: 'ready'}); };
				update();
				return !!get().enabled;
			}
			read();
		`,
		outdent`
			function read() {
				let items: number[] | {includes(value: number): string} = [1];
				const update = () => { items = {includes: () => 'ready'}; };
				update();
				return !!items.includes(1);
			}
			read();
		`,
		outdent`
			function read() {
				let pattern: RegExp | {global: string} = /x/g;
				const update = () => { pattern = {global: 'ready'}; };
				update();
				return !!pattern.global;
			}
			read();
		`,
		'declare const service: {ready(): Promise<boolean>}; async function read() { return !!(await service.ready()); }',
		'declare const Factory: new () => Promise<boolean>; async function read() { return !!(await new Factory()); }',
		'function read(flags: {enabled: boolean; [key: string]: boolean}, key: "enabled" | "missing") { return !!flags[key]; } read({enabled: true}, "missing");',
		'function read(flags: {enabled: boolean}, keys: "enabled"[]) { const key = keys[0]; return !!flags[key]; } read({enabled: true}, []);',
		outdent`
			import {enabled, reset} from '../no-useless-coercion/state.js';
			function read() {
				if (enabled !== undefined) {
					reset();
					return !!enabled;
				}
			}
			read();
		`,
		outdent`
			function read(flags: {enabled: boolean; [key: string]: boolean}, key: 'enabled' | 'missing') {
				function change() {
					key = 'missing';
				}
				if (key === 'enabled') {
					change();
					return !!flags[key];
				}
			}
			read({enabled: true}, 'enabled');
		`,
	].map(code => typeAwareBooleanCoercion(code)),
	invalid: [
		'async function ready(pending: Promise<boolean>) { return !!(await pending); }',
		'declare const enabled: boolean | undefined; const ready = !!(enabled ?? false);',
		'declare const flags: {enabled: boolean} | undefined; const ready = !!(flags?.enabled || false);',
		'declare const flags: {0: boolean}; const enabled = !!flags[0];',
		'function read(value: unknown) { return !!Array.isArray(value); }',
		'declare const service: {ready: Promise<boolean>}; async function read() { return !!(await service.ready); }',
		'function read(flags: {enabled: boolean}) { return !!flags.enabled; }',
		'declare const flags: {enabled: true} | {enabled: false}; const enabled = !!flags.enabled;',
		'class Flags { #enabled = true; read(): boolean { return Boolean(this.#enabled); } }',
		'const key = "enabled"; function read(flags: {enabled: boolean}): boolean { return Boolean(flags[key]); }',
		'function read(flags: {enabled?: boolean}) { return !!(flags.enabled ?? false); }',
		'async function read(pending: Promise<boolean>) { const enabled = await pending; return !!enabled; }',
		'function read(flags: {draft: boolean; published: boolean}, key: keyof typeof flags): boolean { return Boolean(flags[key]); }',
		'function read(flags: {0: boolean; 1: boolean}, key: 0 | 1) { return !!flags[key]; }',
		'function read(enabled?: boolean) { if (enabled !== undefined) { return !!enabled; } }',
		'const items = [1]; const enabled = [!!items.includes(1), !!/x/g.global, !!({enabled: true}).enabled];',
		'declare const enabled: true; export let ready = !!enabled;',
		'export function read(enabled: boolean) { if (enabled) { let ready = !!enabled; return [ready]; } return []; }',
		'export const read = <T extends boolean>(enabled: T) => !!enabled;',
		outdent`
			declare function make<T = boolean>(check: (value: T) => boolean): T;
			declare function accept(value: boolean): boolean;
			export const result: boolean | string = !!(true ? (1 < 2) : make(value => accept(value)));
		`,
		'export function read(flag: boolean) { switch (!!flag) { case true: return [flag]; default: return []; } }',
		'declare function assertTrue(value: unknown): asserts value is true; export function read(flag: boolean) { assertTrue(!!flag); return [flag]; }',
		outdent`
			type State = {ready: true; value: string} | {ready: false; value: number};
			export function read(state: State) {
				const ready = !!state.ready;
				switch (ready) {
					case true: return state.value;
					default: return '';
				}
			}
		`,
	].map(code => typeAwareBooleanCoercion(code)),
});

test.snapshot({
	valid: [
		'const ready = !!(0 && (a === b));',
		'const ready = !!(0 ?? (a === b));',
		'const ready = !!(enabled ? (a === b) : 1);',
		'let enabled = 1; enabled = 0; const ready = !!(enabled && (a === b));',
		'export function read() { const ready = !!(flag ? true : undefined); var flag = true; return ready; }',
		'export function read() { const ready = !!(flag ?? 7); var flag = true; return ready; }',
		'/** @param {boolean} flag */ function read(flag) { eval("flag = 1"); return !!flag; } read(false);',
		'const source = 0; const flag = source; export function read(value) { const source = 1; return !!(flag && /x/.test(value)); }',
		'const source = 0; const flag = source; export function read() { const source = 1; return !!(flag ? true : undefined); }',
	],
	invalid: [
		'const enabled = 1; const ready = !!(enabled && /x/.test(value));',
		'const ready = !!(0 || /x/.test(value));',
		'const ready = !!(null ?? /x/.test(value));',
		'const ready = !!(true ? /x/.test(value) : read());',
		'const ready = !!(false && read());',
		'const ready = !!(true || read());',
		'const ready = !!(true ? (0 || /x/.test(value)) : 1);',
		'const ready = !!(false ?? read());',
		'const ready = !!(false ? read() : /x/.test(value));',
	],
});

// A user object can have a `length` that is not a number
test({
	valid: [
		'const object = {length: "5"};\nconst a = Number(object.length);',
		'const object = {length: "abc"};\nconst a = +object.length;',
		'const object = {length: true};\nconst a = +object.length;',
		'Number({foo: 1}.length)',
		'const a = Number(foo.length);',
		'Number({length: "5"}.length)',
		'const object = {length: value}; Number(object.length);',
		'const object = {length: 5};\nconst a = Number(object.length);',
		'Number({length: 1, length: "5"}.length)',
		'+({length: 1, ...other}).length',
		...[
			'Number(({length: "5"} as {length: string}).length);',
			'const object = {"length": "5"} as const; +object!.length;',
			'const object = {length: "5"}; Number((object as {length: string}).length);',
		].map(code => ({code, languageOptions: {parser: parsers.typescript}})),
	],
	invalid: [
		{
			code: 'foo\nNumber({length: 1}.length)',
			output: 'foo\n;({length: 1}.length)',
			errors: 1,
		},
		{
			code: 'const size = Number(function () {}.length);',
			output: 'const size = function () {}.length;',
			errors: 1,
		},
		{
			code: 'export default Number(function () {}.length);',
			output: 'export default (function () {}.length);',
			errors: 1,
		},
	],
});

test({
	valid: [],
	invalid: [
		['function get() { return Number({value: 1}.value); }', 'function get() { return {value: 1}.value; }'],
		['const get = () => Number({value: 1}.value);', 'const get = () => ({value: 1}.value);'],
		['const get = () => Number(function () {}.length);', 'const get = () => function () {}.length;'],
	].map(([code, output]) => ({code, output, errors: 1})),
});

test({
	valid: [],
	invalid: [{
		code: 'export default Number({value: 1}.value);',
		output: 'export default {value: 1}.value;',
		errors: 1,
	}],
});

for (const languageOptions of [
	{parser: parsers.typescript},
	{
		parser: typescriptEslintParser,
		parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
	},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [
			['boolean', 'Boolean'],
			['string', 'String'],
			['number', 'Number'],
			['bigint', 'BigInt'],
		].map(([type, constructor]) => ({
			code: `/** @param {${type}} input */ function value(input?): ${type} { return ${constructor}(input); }`,
			filename: 'file.ts',
		})),
		invalid: [{
			filename: 'file.ts',
			code: '/** @param {boolean} input */ function value(input = false): boolean { return Boolean(input); }',
			output: '/** @param {boolean} input */ function value(input = false): boolean { return input; }',
			errors: [{messageId: 'no-useless-coercion'}],
		}],
	});
}

nodeTest('an omitted parameter documented as boolean still needs boolean coercion', t => {
	const code = '/** @param {boolean} input */ function value(input?): boolean { return Boolean(input); } value();';
	const {output, fixed, messages} = linter.verifyAndFix(code, {
		languageOptions: {parser: typescriptEslintParser},
		plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
		rules: {'unicorn/no-useless-coercion': 'error'},
	});
	t.assert.strictEqual(runInNewContext(stripTypeScriptTypes(code)), false);
	t.assert.strictEqual(runInNewContext(stripTypeScriptTypes(output)), false);
	t.assert.strictEqual(fixed, false);
	t.assert.deepStrictEqual(messages, []);
});

const nullableStringFallbackCases = [
	['/** @param {?string} value */ function run(value) { return String((value + 1) ?? ""); } run(null);', '1'],
	['/** @param {?string} value\n * @param {?string} fallback */ function run(value, fallback) { return String(value ?? fallback); } run(null, null);', 'null'],
	['/** @param {?string} value */ function run(value) { return String(value && "text"); } run(null);', 'null'],
];

nodeTest('nullable fallback coercions preserve the result type at runtime', t => {
	for (const [code, expected] of nullableStringFallbackCases) {
		const {output, fixed, messages} = linter.verifyAndFix(code, {
			plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
			rules: {'unicorn/no-useless-coercion': 'error'},
		});
		t.assert.strictEqual(fixed, false);
		t.assert.strictEqual(output, code);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(output), expected);
	}
});

for (const languageOptions of [
	{},
	{parser: parsers.typescript},
	{
		parser: typescriptEslintParser,
		parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
	},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [
			...nullableStringFallbackCases.map(([code]) => code),
			'/** @type {(() => string) | (() => number)} */ let read; String(read());',
			'/** @type {?(() => string)} */ let read; String(read());',
		].map(code => ({code, filename: 'file.ts'})),
		invalid: [
			...[
				['(() => string) | (() => "text")', 'String'],
				['(() => number) & {label: string}', 'Number'],
				['(() => bigint) | (() => 1n)', 'BigInt'],
			].map(([type, constructor]) => ({
				filename: 'file.ts',
				code: `/** @type {${type}} */ let read; ${constructor}(read());`,
				output: `/** @type {${type}} */ let read; read();`,
				errors: [{messageId: 'no-useless-coercion'}],
			})),
			{
				filename: 'file.ts',
				code: '/** @type {(() => string[]) | (() => readonly string[])} */ let read; Boolean(read().some(predicate));',
				output: '/** @type {(() => string[]) | (() => readonly string[])} */ let read; read().some(predicate);',
				errors: [{messageId: 'no-useless-coercion'}],
			},
		],
	});
}

test({
	valid: [
		'/** @param {() => boolean} read */ function value(read = async () => true) { return Boolean(read()); }',
		'/** @param {() => string} read */ function value(read = function* () {}) { return String(read()); }',
		{
			code: '/** @param {() => string} read */ function value(read = (): boolean => true) { return String(read()); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: '/** @param {() => boolean} read */ function value(read = (): string => "text"): boolean { return Boolean(read()); }',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [{
		code: '/** @param {() => string} read */ function value(read = () => "text") { return String(read()); }',
		output: '/** @param {() => string} read */ function value(read = () => "text") { return read(); }',
		errors: [{messageId: 'no-useless-coercion'}],
	}],
});

for (const initializer of ['async () => true', 'function* () { return true; }']) {
	nodeTest(`a documented synchronous callback with default ${initializer} still needs coercion`, t => {
		const code = `/** @param {() => boolean} read */ function value(read = ${initializer}) { return Boolean(read()); } value();`;
		const {output, fixed, messages} = linter.verifyAndFix(code, {
			plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
			rules: {'unicorn/no-useless-coercion': 'error'},
		});
		t.assert.strictEqual(runInNewContext(code), true);
		t.assert.strictEqual(runInNewContext(output), true);
		t.assert.strictEqual(fixed, false);
		t.assert.deepStrictEqual(messages, []);
	});
}

const assertedCallbackCoercions = [
	['boolean', 'Boolean', 'string', '"text"', true],
	['string', 'String', 'number', '1', '1'],
	['number', 'Number', 'string', '"1"', 1],
	['bigint', 'BigInt', 'number', '1', 1n],
].map(([type, constructor, native, value, expected]) => ({
	code: `/** @param {() => ${type}} read */ function run(read = (() => ${value}) as (() => ${native})): ${type} { return ${constructor}(read()); } run();`,
	expected,
}));

nodeTest('native assertions on default callbacks preserve scalar coercion results', t => {
	for (const {code, expected} of assertedCallbackCoercions) {
		const {output, fixed, messages} = linter.verifyAndFix(code, {
			languageOptions: {parser: typescriptEslintParser},
			plugins: {unicorn: {rules: {'no-useless-coercion': rule}}},
			rules: {'unicorn/no-useless-coercion': 'error'},
		});
		t.assert.strictEqual(runInNewContext(stripTypeScriptTypes(output)), expected, code);
		t.assert.strictEqual(fixed, false, code);
		t.assert.strictEqual(output, code);
		t.assert.deepStrictEqual(messages, []);
	}
});

for (const languageOptions of [
	{parser: parsers.typescript},
	{
		parser: typescriptEslintParser,
		parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
	},
]) {
	test({
		testerOptions: {languageOptions},
		valid: assertedCallbackCoercions.map(({code}) => ({code, filename: 'file.ts'})),
		invalid: [],
	});
}

const nativeCallbackDefault = '/** @param {() => boolean} read */ function value(read = (): boolean => true): boolean { return Boolean(read()); }';
test({
	valid: [{code: nativeCallbackDefault, languageOptions: {parser: parsers.typescript}}],
	invalid: [{
		code: nativeCallbackDefault,
		filename: 'file.ts',
		languageOptions: {
			parser: typescriptEslintParser,
			parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
		},
		output: nativeCallbackDefault.replace('Boolean(read())', 'read()'),
		errors: [{messageId: 'no-useless-coercion'}],
	}],
});

test({
	valid: [],
	invalid: [
		{code: 'const text = "hello"; text + ``;', output: 'const text = "hello"; text;', errors: 1},
		{code: 'const text = "hello"; `` + text;', output: 'const text = "hello"; text;', errors: 1},
	],
});
