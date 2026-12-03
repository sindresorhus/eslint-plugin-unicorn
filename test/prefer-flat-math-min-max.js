import {test as nodeTest} from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import {outdent} from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

test({
	valid: [],
	invalid: [
		['function f() {return(Math.max)(Math.max(1, 2), read(/* keep */));}', 'function f() {return Math.max(1, 2, read(/* keep */));}'],
		['function f() {throw(Math.max)(Math.max(1, 2), read(/* keep */));}', 'function f() {throw Math.max(1, 2, read(/* keep */));}'],
	].map(([code, output]) => ({code, output, errors: 1})),
});

const linterConfig = {
	plugins: {unicorn: {rules: {'prefer-flat-math-min-max': rule}}},
	rules: {'unicorn/prefer-flat-math-min-max': 'error'},
};

nodeTest('flattened math calls preserve compact keyword boundaries and argument evaluation order', t => {
	const linter = new Linter();
	const expression = '(Math.max)(Math.max(read(/* keep */ 1), read(2)), read(3))';
	for (const [body, expected] of [
		[`return${expression};`, 3],
		[`try {throw${expression};} catch (value) {return value;}`, 3],
		[`return typeof${expression};`, 'number'],
		[`return void${expression};`, undefined],
		[`function* values() {yield${expression};} return values().next().value;`, 3],
		[`switch (3) {case${expression}: return true; default: return false;}`, true],
		[`for (const value of${expression} ? [true] : [false]) {return value;}`, true],
		[`for (const key in${expression} ? {matched: true} : {}) {return key;}`, 'matched'],
	]) {
		const code = `function value() {${body}} value();`;
		const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(output.split('/* keep */').length, 2);
		for (const source of [code, output]) {
			const evaluations = [];
			const result = runInNewContext(source, {
				read(value) {
					evaluations.push(value);
					return value;
				},
			});
			t.assert.strictEqual(result, expected);
			t.assert.deepStrictEqual(evaluations, [1, 2, 3]);
		}
	}
});

nodeTest('flattened math calls preserve compact await boundaries', async t => {
	const code = 'async function value() {return await(Math.max)(Math.max(1, 2), read(/* keep */));} value();';
	const linter = new Linter();
	const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
	t.assert.strictEqual(fixed, true);
	t.assert.deepStrictEqual(messages, []);
	await Promise.all([code, output].map(async source => {
		t.assert.strictEqual(await runInNewContext(source, {read: () => 3}), 3);
	}));
});

test({
	valid: [],
	invalid: [
		['Math.max(Math.max((/* keep */ 1), 2), 3);', 'Math.max((/* keep */ 1), 2, 3);'],
		['Math.min(Math.min(1, 2), getValue(/* keep */));', 'Math.min(1, 2, getValue(/* keep */));'],
		['Math./* keep */max(Math.max(1, 2), 3);', 'Math./* keep */max(1, 2, 3);'],
		['Math.min(Math.max(/* keep */ 1, 2), Math.min(3, 4));', 'Math.min(Math.max(/* keep */ 1, 2), 3, 4);'],
		['Math.max(Math.max((// keep\r\n1), 2), 3);', 'Math.max((// keep\r\n1), 2, 3);'],
	].map(([code, output]) => ({code, output, errors: 1})),
});

test({
	valid: [],
	invalid: [
		{
			code: 'Math.min(Math.min((value as /* keep */ number), 0), 1);',
			output: 'Math.min((value as /* keep */ number), 0, 1);',
			languageOptions: {parser: parsers.typescript},
			errors: 1,
		},
		...[
			'(/* keep */ Math.max)(Math.max(1, 2), 3);',
			'Math.max(Math./* keep */max(1, 2), 3);',
			'Math.max(Math.max(1, 2) /* keep */, 3);',
		].map(code => ({code, errors: 1})),
	],
});

nodeTest('numeric literal autofixes preserve signed zero, finite values, and infinities', t => {
	const linter = new Linter();
	for (const method of ['min', 'max']) {
		for (const left of ['0', '-0', '1', '-1', '+2', '1e999', '-1e999']) {
			for (const right of ['0', '-0', '1', '-1', '+2', '1e999', '-1e999']) {
				for (const code of [
					`Math.${method}(Math.${method}((/* keep */ ${left}), ${right}), -0);`,
					`Math.${method}(-0, Math.${method}(${left}, ${right}));`,
				]) {
					const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
					t.assert.strictEqual(fixed, true, code);
					t.assert.deepStrictEqual(messages, []);
					t.assert.strictEqual(runInNewContext(output), runInNewContext(code), code);
				}
			}
		}

		const code = `Math.${method}(Math.${method}());`;
		const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(output), runInNewContext(code));
	}
});

test({
	valid: [],
	invalid: [
		{
			code: 'Math.max(Math.max(1, 2), Math.max(3, 4), 5);',
			output: 'Math.max(1, 2, 3, 4, 5);',
			errors: 1,
		},
		{
			code: 'Math.max(Math.max((1 as number), -0), +2);',
			languageOptions: {parser: parsers.typescript},
			output: 'Math.max((1 as number), -0, +2);',
			errors: 1,
		},
		{
			code: 'Math.min((<number>-1), Math.min(2 satisfies number, 3!));',
			languageOptions: {parser: parsers.typescript},
			output: 'Math.min((<number>-1), 2 satisfies number, 3!);',
			errors: 1,
		},
		{
			code: 'Math.min(Math.min((value as number), 0), 1);',
			languageOptions: {parser: parsers.typescript},
			output: 'Math.min((value as number), 0, 1);',
			errors: 1,
		},
		{
			code: 'Math.min(Math.min((getValue() as number), 0), 1);',
			languageOptions: {parser: parsers.typescript},
			output: 'Math.min((getValue() as number), 0, 1);',
			errors: 1,
		},
		// Coercion order of nested arguments is unsupported, so arguments with side effects are still autofixed
		{
			code: 'Math.max(Math.max(width, height), size++);',
			output: 'Math.max(width, height, size++);',
			errors: 1,
		},
		{
			code: 'Math.min(Math.min(/* keep */ 1, 2), 3);',
			errors: 1,
		},
	],
});

test.snapshot({
	valid: [
		'Math.max(a, b, c);',
		'Math.min(a, b, c);',
		'Math.max(Math.min(a, b), c);',
		'Math.min(Math.max(a, b), c);',
		'max(max(a, b), c);',
		'Math.max.apply(Math, [Math.max(a, b), c]);',
		'Math["max"](Math["max"](a, b), c);',
		'Math.max?.(Math.max(a, b), c);',
		'Math?.max(Math.max(a, b), c);',
		'Math.max(Math.max?.(a, b), c);',
		'Math.max(Math?.max(a, b), c);',
		'globalThis.Math.max(Math.max(a, b), c);',
		'Number.max(Number.max(a, b), c);',
		'Math.hypot(Math.hypot(a, b), c);',
	],
	invalid: [
		'Math.max(Math.max(a, b), c);',
		'Math.min(a, Math.min(b, c));',
		'Math.max(Math.max(a, b), Math.max(c, d), e);',
		'Math.min(Math.min(Math.min(a, b), c), d);',
		'Math.max(Math.max(a, b));',
		'Math.min(Math.min());',
		'Math.max(Math.max(...values), fallback);',
		'const value = Math.max(foo, Math.max(bar, baz)).toString();',
		'const value = Math.min((Math.min(a, b)), c);',
		outdent`
			const value = Math.max(
				Math.max(a, b),
				c,
			);
		`,
		outdent`
			const value = Math.max(
				Math.max(
					a,
					b,
				),
				c,
			);
		`,
		outdent`
			const value = Math.max(
				Math.max(/* keep */ a, b),
				c,
			);
		`,
		'Math.max(Math.max((a, b), c), d);',
		'Math.max(c, Math.max((a, b), d));',
		'Math.min(Math.min((a, b), c), d);',
		'Math.max(Math.max((a), ...(b)), c);',
	],
});

nodeTest('flatten wide math calls without dropping nested arguments', t => {
	const linter = new Linter();
	const nestedCalls = Array.from({length: 1000}, (_, index) => `Math.max(Math.max(${index}), -1)`);
	const code = `Math.max(${nestedCalls.join(', ')});`;
	const {fixed, messages, output} = linter.verifyAndFix(code, linterConfig);
	t.assert.strictEqual(fixed, true);
	t.assert.deepStrictEqual(messages, []);
	t.assert.strictEqual(output, `Math.max(${nestedCalls.map((_, index) => `${index}, -1`).join(', ')});`);
});
