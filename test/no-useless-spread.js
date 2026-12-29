import {test as nodeTest} from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import outdent from 'outdent';
import unicorn from '../index.js';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

const linter = new Linter();

const linterConfig = {
	plugins: {unicorn: {rules: {'no-useless-spread': rule}}},
	rules: {'unicorn/no-useless-spread': 'error'},
};

const conditionalPushSpreadOptions = [{checkConditionalPushSpreads: true}];

nodeTest('conditional push suggestion follows the inner spread autofix', t => {
	const code = outdent`
		const items = [];
		const reads = [];
		function read(value) {
			reads.push(value);
			return value;
		}
		void items.push(...(ready ? [...[read(1), read(2)]] : []));
		JSON.stringify({items, reads});
	`;
	const config = {
		...linterConfig,
		rules: {'unicorn/no-useless-spread': ['error', ...conditionalPushSpreadOptions]},
	};
	const {fixed, output, messages} = linter.verifyAndFix(code, config);
	t.assert.strictEqual(fixed, true);
	t.assert.strictEqual(output, code.replace('...[read(1), read(2)]', 'read(1), read(2)'));
	t.assert.strictEqual(messages.length, 1);
	const [message] = messages;
	t.assert.strictEqual(message.messageId, 'conditional-push-spread');
	t.assert.strictEqual(message.fix, undefined);
	t.assert.strictEqual(message.suggestions.length, 1);
	const [{fix: {range, text}}] = message.suggestions;
	const suggestedCode = output.slice(0, range[0]) + text + output.slice(range[1]);

	t.assert.strictEqual(runInNewContext(suggestedCode, {ready: true}), '{"items":[1,2],"reads":[1,2]}');
	t.assert.strictEqual(runInNewContext(suggestedCode, {ready: false}), '{"items":[],"reads":[]}');
});

test({
	valid: [
		'const items = []; items.push(...(ready ? [first] : []));',
		...[
			'items.push(...(ready ? getItems() : []));',
			'items.push(...(ready ? [] : []));',
			'items.push(...(ready ? [first] : [second]));',
			'items.push(...(ready ? [, first] : []));',
			'items.push(...(ready ? [...other] : []));',
			'items.push(first, ...(ready ? [second] : []));',
			'const length = items.push(...(ready ? [first] : []));',
			'const result = void items.push(...(ready ? [first] : []));',
			'function append() { return void items.push(...(ready ? [first] : [])); }',
			'const append = () => void items.push(...(ready ? [first] : []));',
			'items?.push(...(ready ? [first] : []));',
			'items.push?.(...(ready ? [first] : []));',
			'items?.["push"](...(ready ? [first] : []));',
			'items[method](...(ready ? [first] : []));',
			'items["p" + "ush"](...(ready ? [first] : []));',
			'getItems().push(...(ready ? [first] : []));',
			'const state = {items}; state.items.push(...(ready ? [first] : []));',
			'if (enabled) items.push(...(ready ? [first] : [])); else reset();',
			'items.push(...(isReady() ? [first] : []));',
			'items.push(...((ready = true) ? [first] : []));',
			'items.push(...(isReady`test` ? [first] : []));',
		].map(code => ({code: `const items = []; ${code}`, options: conditionalPushSpreadOptions})),
		{
			code: 'function append(items) { items.push(...(ready ? [first] : [])); }',
			options: conditionalPushSpreadOptions,
		},
		{
			code: 'const items: number[] = []; items.push(...(ready ? [first] as const : []));',
			languageOptions: {parser: parsers.typescript},
			options: conditionalPushSpreadOptions,
		},
		{
			code: 'const items = [];\nitems.push(\n\t// eslint-disable-next-line rule-to-test/no-useless-spread\n\t...(ready ? [first] : [])\n);',
			options: conditionalPushSpreadOptions,
			linterOptions: {reportUnusedDisableDirectives: 'error'},
		},
		...['<span />', '<></>'].map(jsx => ({
			code: `const items = [];\nitems.push(...(ready && ${jsx} ? [first] : []));`,
			languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
			options: conditionalPushSpreadOptions,
		})),
	],
	invalid: [
		...[
			{
				code: 'const items = [];\nitems.push(...(ready ? [(first, second), third] : []),);',
				suggestedCode: 'const items = [];\nif (ready) {\n\titems.push((first, second), third,);\n}',
			},
			{
				code: 'const items = [];\nvoid items.push(...(ready ? [first] : []));',
				suggestedCode: 'const items = [];\nif (ready) {\n\tvoid items.push(first);\n}',
			},
			{
				code: 'const items = [];\nvoid ((items).unshift(...(ready ? [] : [first])));',
				suggestedCode: 'const items = [];\nif (!ready) {\n\tvoid ((items).unshift(first));\n}',
			},
			{
				code: 'function callback() {}\nconst items = [];\nitems.push(...(!callback ? [] : [1]));',
				suggestedCode: 'function callback() {}\nconst items = [];\nif (!!callback) {\n\titems.push(1);\n}',
			},
			{
				code: 'function callback() {}\nconst items: number[] = [];\nitems.push(...(!callback ? [] : [1]));',
				suggestedCode: 'function callback() {}\nconst items: number[] = [];\nif (!!callback) {\n\titems.push(1);\n}',
				languageOptions: {parser: parsers.typescript},
			},
			{
				code: 'function prepend(items: string[]) {\r\n  items.unshift(...(ready || override ? [] : [first]));\r\n}',
				suggestedCode: 'function prepend(items: string[]) {\r\n  if (!(ready || override)) {\r\n    items.unshift(first);\r\n  }\r\n}',
				languageOptions: {parser: parsers.typescript},
			},
			{
				code: 'async function append(clip, ...items) {\r\n  (items).push(...(clip.audio ? [await convert({\r\n    source: clip.audio,\r\n  }),] : []))\r\n}',
				suggestedCode: 'async function append(clip, ...items) {\r\n  if (clip.audio) {\r\n    (items).push(await convert({\r\n      source: clip.audio,\r\n    }));\r\n  }\r\n}',
			},
			...['items["push"]', 'items[`un\\u0073hift`]'].map(callee => ({
				code: `const items = [];\n${callee}(...(ready ? [first] : []));`,
				suggestedCode: `const items = [];\nif (ready) {\n\t${callee}(first);\n}`,
			})),
			{
				code: 'const items = [];\nswitch (kind) {\n\tcase 1:\n\t\titems.push(...(ready ? [first] : []));\n\t\tbreak;\n}',
				suggestedCode: 'const items = [];\nswitch (kind) {\n\tcase 1:\n\t\tif (ready) {\n\t\t\titems.push(first);\n\t\t}\n\t\tbreak;\n}',
			},
			{
				code: 'const items = [];\nclass Example {\n\tstatic {\n\t\titems.push(...(ready ? [first] : []));\n\t}\n}',
				suggestedCode: 'const items = [];\nclass Example {\n\tstatic {\n\t\tif (ready) {\n\t\t\titems.push(first);\n\t\t}\n\t}\n}',
			},
			{
				code: 'namespace Example {\n\tconst items: unknown = [];\n\t(items as number[]).push(...(ready ? [first] : []));\n}',
				suggestedCode: 'namespace Example {\n\tconst items: unknown = [];\n\tif (ready) {\n\t\t(items as number[]).push(first);\n\t}\n}',
				languageOptions: {parser: parsers.typescript},
			},
			{
				code: 'function append(ready: boolean, items?: number[]) {\n\titems!.push(...(ready ? [1] : []));\n}',
				suggestedCode: 'function append(ready: boolean, items?: number[]) {\n\tif (ready) {\n\t\titems!.push(1);\n\t}\n}',
				languageOptions: {parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
				filename: 'file.ts',
			},
			{
				code: 'const items = [];\nitems.push(...(ready ? [`first\nsecond`] : []));',
				suggestedCode: 'const items = [];\nif (ready) {\n\titems.push(`first\nsecond`);\n}',
			},
			{
				code: 'const items = [];\nitems.push(...(ready ? [<span>\n  text\n</span>] : []));',
				suggestedCode: 'const items = [];\nif (ready) {\n\titems.push(<span>\n  text\n</span>);\n}',
				languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
			},
		].map(({suggestedCode, ...testCase}) => ({
			...testCase,
			options: conditionalPushSpreadOptions,
			errors: [{
				messageId: 'conditional-push-spread',
				suggestions: [{
					messageId: 'suggestion/guard-push',
					output: suggestedCode,
				}],
			}],
		})),
		...[
			'items.push(...(ready ? [first, /* keep */ second] : []));',
			'items.push(...(ready ? [first] : [])); // eslint-disable-line no-undef',
			'items.push(...(ready ? [first] : [])); consume(); // eslint-disable-line no-undef',
			'/* eslint-disable-line no-undef */ items.push(...(ready ? [first] : []));',
			'/** @ts-expect-error */\nitems.push(...(ready ? [first] : []));',
			'items.push(\n  // eslint-disable-next-line no-undef\n  ...(ready ? [first] : [])\n);',
		].map(code => ({
			code: `const items = [];\n${code}`,
			options: conditionalPushSpreadOptions,
			linterOptions: {reportUnusedDisableDirectives: 'off'},
			errors: [{messageId: 'conditional-push-spread', suggestions: []}],
		})),
		{
			code: '// eslint-disable-next-line no-undef\nconst items = []; items.push(...(ready ? [first] : []));',
			options: conditionalPushSpreadOptions,
			linterOptions: {reportUnusedDisableDirectives: 'off'},
			errors: [{messageId: 'conditional-push-spread', suggestions: []}],
		},
	],
});

test({
	valid: [],
	invalid: [
		...['return', 'throw'].map(keyword => ({
			code: `function values(fallback) { ${keyword} [\n...Array.of(1)] || fallback; }`,
			output: `function values(fallback) { ${keyword} (\nArray.of(1)) || fallback; }`,
			errors: [{messageId: 'clone-array'}],
		})),
		{
			code: 'function* values() { yield [\n...Array.of(1)] as number[]; }',
			output: 'function* values() { yield (\nArray.of(1)) as number[]; }',
			languageOptions: {parser: parsers.typescript},
			errors: [{messageId: 'clone-array'}],
		},
		...[
			['yield [\n...Array.of(1)]', 'yield (\nArray.of(1))'],
			['yield [\n...Array.of(1)] || fallback', 'yield (\nArray.of(1)) || fallback'],
			['yield [/* keep\n*/ ...Array.of(1)]', 'yield (/* keep\n*/ Array.of(1))'],
			['yield ([\n...Array.of(1)])', 'yield (\nArray.of(1))'],
			['yield [...Array.of(1)]', 'yield Array.of(1)'],
		].map(([expression, replacement]) => ({
			code: `function* values() { ${expression}; }`,
			output: `function* values() { ${replacement}; }`,
			errors: [{messageId: 'clone-array'}],
		})),
		{
			code: 'function* values() { yield <number[]>[\n...Array.of(1)]; }',
			output: 'function* values() { yield <number[]>\nArray.of(1); }',
			languageOptions: {parser: parsers.typescript},
			errors: [{messageId: 'clone-array'}],
		},
		{
			code: 'function* values() { yield* [\n...Array.of(1)]; }',
			output: 'function* values() { yield* \nArray.of(1); }',
			errors: [{messageId: 'clone-array'}],
		},
	],
});

for (const [description, objectText] of [
	['method', '{...{read() { return super.value; }}}'],
	['computed method name', '{...{["read"]() { return super.value; }}}'],
	['lexical arrow', '{...{read() { return (() => super.value)(); }}}'],
	['nested spreads', '{...{...{read() { return super.value; }}}}'],
]) {
	nodeTest(`object spread retains super lookup for ${description}`, t => {
		const code = `const object = ${objectText}; Object.setPrototypeOf(object, {value: 1}); object.read();`;
		const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
		// Flattened, `super` would read the new prototype and return `1`
		t.assert.strictEqual(runInNewContext(code), undefined);
		t.assert.strictEqual(output, code);
		t.assert.strictEqual(fixed, false);
		t.assert.deepStrictEqual(messages, []);
	});
}

for (const [description, objectText, callText] of [
	['ordinary method', '{...{read() { return this.value; }}, value: 1}', 'object.read()'],
	['data property', '{...{value: 1}}', 'object.value'],
]) {
	nodeTest(`object spread keeps autofixing a supported ${description}`, t => {
		const code = `const object = ${objectText}; ${callText};`;
		const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
		t.assert.strictEqual(runInNewContext(code), 1);
		t.assert.strictEqual(runInNewContext(output), 1);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
	});
}

nodeTest('array literal spread fixes still preserve nested classes using super', t => {
	const code = 'class Base { read() { return 1; } } const classes = [...[class extends Base { read() { return super.read(); } }]]; new classes[0]().read();';
	const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
	t.assert.strictEqual(runInNewContext(code), 1);
	t.assert.strictEqual(runInNewContext(output), 1);
	t.assert.strictEqual(fixed, true);
	t.assert.deepStrictEqual(messages, []);
});

test({
	valid: [
		'const object = {...(( {read() { return super.value; }} ))};',
		'const object = {...{read() { return super /* keep */ .value; }}};',
		'const object = {...{read() { return super.value?.(); }}};',
		'const object = {\r\n  ...{\r\n    read() { return super.value; },\r\n  },\r\n};',
		'const element = <div>{({...{read() { return super.value; }}})}</div>;',
		'const object = {...{nested: {read() { return super.value; }}}};',
		{
			code: 'const object = {...{read() { return super.value!; }}};',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const object = {...{read() { return super.value satisfies unknown; }}};',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const object = {...{read() { return (super.value as number | undefined); }}};',
			languageOptions: {parser: parsers.typescript},
		},
	],
	testerOptions: {languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}}},
	invalid: [{
		code: 'const object = {...{read() { return this /* keep */ .value; }}};',
		output: 'const object = {read() { return this /* keep */ .value; }};',
		errors: 1,
	}],
});

nodeTest('copyWithin spread keeps an independent array', t => {
	const code = 'const values = [1, 2, 3]; const clone = [...values.copyWithin(0, 1)]; clone[0] = 9; JSON.stringify({values, clone, same: values === clone});';
	const result = linter.verifyAndFix(code, linterConfig);
	t.assert.strictEqual(runInNewContext(code), '{"values":[2,3,3],"clone":[9,3,3],"same":false}');
	t.assert.strictEqual(runInNewContext(result.output), runInNewContext(code));
	t.assert.strictEqual(result.fixed, false);
	t.assert.deepStrictEqual(result.messages, []);
});

nodeTest('recommended fixes preserve iteration snapshots and remove redundant copies', t => {
	for (const [code, expected] of [
		['for (const item of Array.from(items)) { items.pop(); consume(item); }', 'for (const item of [...items]) { items.pop(); consume(item); }'],
		['for await (const item of items.slice()) { consume(item); }', 'for await (const item of [...items]) { consume(item); }'],
		['function* run() { yield* Array.from(items); }', 'function* run() { yield* [...items]; }'],
		['[...items].forEach(item => consume(item));', 'for (const item of [...items]) consume(item);'],
		['function* run() { yield* new Set(Array.from(items)); }', 'function* run() { yield* new Set(items); }'],
	]) {
		const {output, messages} = linter.verifyAndFix(code, unicorn.configs.recommended);
		t.assert.strictEqual(output, expected, code);
		t.assert.deepStrictEqual(messages, [], code);
	}
});

nodeTest('iterable conversions that only store the values are still autofixed', t => {
	for (const consumer of ['[...new Set(VALUES)]', 'new WeakSet(VALUES).has(entry)', 'Array.from(VALUES)', '[...Uint8Array.from(VALUES)]']) {
		const code = outdent`
			const calls = [];
			const entry = [1, 2];
			function* values() { calls.push("source1"); yield entry; calls.push("source2"); entry[0] = 3; yield entry; }
			const result = ${consumer.replace('VALUES', '[...values()]')};
			JSON.stringify({calls, result});
		`;
		const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
		t.assert.strictEqual(fixed, true, code);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(output, code.replace('[...values()]', 'values()'));
		t.assert.strictEqual(runInNewContext(output), runInNewContext(code), code);
	}
});

const typeAware = code => ({
	code,
	filename: 'file.ts',
	languageOptions: {
		parser: typescriptEslintParser,
		parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
	},
});

test({
	valid: [
		'[...values.copyWithin(-2)]',
		'[...[1, 2, 3].copyWithin(0, 1)]',
		{
			code: 'function clone(values: number[]) { return [...values.copyWithin(0, 1)]; }',
			languageOptions: {parser: parsers.typescript},
		},
		typeAware('function clone(values: number[]) { return [...values.copyWithin(0, 1)]; }'),
		'const values = [1, 2, 3]; for (const value of [...values.copyWithin(0)]) { values.pop(); consume(value); }',
	],
	invalid: [],
});

// Spread in list
test.snapshot({
	valid: [
		'const array = [[]]',
		'const array = [{}]',
		'const object = ({...[]})',
		'foo([])',
		'foo({})',
		'new Foo([])',
		'new Foo({})',
		'const array = [...a]',
		'const object = {...a}',
		'const [first, ...rest] = []',
		'const {foo, ...rest} = {}',
		'function a(foo, ...rest) {}',
	],
	invalid: [
		'const array = [...[a]]',
		'const object = {...{a}}',
		'foo(...[a])',
		'new Foo(...[a])',

		// Trailing comma
		'const array = [...[a,]]',
		'const object = {...{a,}}',
		'foo(...[a,])',
		'new Foo(...[a,])',

		// Trailing comma in parent
		'const array = [...[a,],]',
		'const object = {...{a,},}',
		'foo(...[a,],)',
		'new Foo(...[a,],)',

		// Parentheses
		'const array = [...(( [a] ))]',
		'const object = {...(( {a} ))}',
		'foo(...(( [a] )))',
		'new Foo(...(( [a] )))',

		// Empty
		'const array = [...[]]',
		'const object = {...{}}',
		'foo(...[])',
		'new Foo(...[])',

		// Hole(s)
		'const array = [...[,]]',
		'foo(...[,])',
		'new Foo(...[,])',
		'const array = [...[,,]]',
		'foo(...[,,])',
		'new Foo(...[,,])',
		'const array = [...[a, , b,]]',
		'foo(...[a, , b,])',
		'new Foo(...[a, , b,])',
		'const array = [...[a, , b,],]',
		'foo(...[a, , b,],)',
		'new Foo(...[a, , b,],)',
		'foo(...[,, ,(( a )), ,,(0, b), ,,])',

		// Extra elements/properties
		'const array = [a, ...[a, b]]',
		'const object = {a, ...{a, b}}',
		'foo(a, ...[a, b])',
		'new Foo(a, ...[a, b])',
		'const array = [...[a, b], b,]',
		'const object = {...{a, b}, b,}',
		'foo(...[a, b], b,)',
		'new Foo(...[a, b], b,)',
		'const array = [a, ...[a, b], b,]',
		'const object = {a, ...{a, b}, b,}',
		'foo(a, ...[a, b], b,)',
		'new Foo(a, ...[a, b], b,)',
		'const array = [a, ...[], b]',
		'const array = [a, ...(( [] )),]',
		'const array = [a, ...(( [] ))]',
		'const array = [a, ...[b], c]',
		'const object = {a, ...(({})), b,}',

		// Duplicated keys
		'({a:1, ...{a: 2}})',
		'({...{a:1}, ...{a: 2}})',
		outdent`
			({
				get a() {},
				set a(v) {},
				...{
					get a() {}
				}
			})
		`,
		// Computed
		'({[a]:1, ...{[a]: 2}})',

		outdent`
			const object = {
				a: 1,

				...{
					testKeys() {
						console.assert(Object.keys(this).length === 2)
					}
				}
			}
			object.testKeys();
		`,

		outdent`
			new Foo(
				foo(
					a,
					...[a, b],
					b,
				),
				...[
					a,
					...[
						a,
						b,
					],
					b,
				],
				{
					a: [...[a, b]],
					...{
						a,
						b,
					},
				}
			)
		`,

		// Code from example in `prefer-spread` rule docs
		outdent`
			const baz = [2];
			call(foo, ...[bar, ...baz]);
		`,

		'Promise.all(...[...iterable])',
		'new Map(...[...iterable])',
		'new Set(...[iterable])',

		// Handled by the generic object literal spread fix, not the `Object.assign()` source suggestion.
		'Object.assign(target, {...{a}})',
	],
});

test({
	valid: [
		'const coordinates = [2, 5]; Math.atan2(.../** @type {[number, number]} */ ([...coordinates]));',
		'const options = {.../** @type {{kind: "ready"}} */ ({kind: "ready"})};',
		'const labels = [.../** @type {"ready"[]} */ (["ready"])];',
	],
	invalid: [
		{
			code: 'new Map(...[...Object.entries(record)])',
			errors: [{messageId: 'spread-in-list'}],
		},
		{
			code: 'send(...[...Object.entries(record)])',
			output: 'send(...Object.entries(record))',
			errors: [{messageId: 'spread-in-list'}],
		},
		{
			code: 'send(.../** Keep this comment. */ ([...items]));',
			output: 'send(/** Keep this comment. */ ...items);',
			errors: [{messageId: 'spread-in-list'}],
		},
		{
			code: 'const keys = [first, ...[...Object.keys(record)]];',
			output: 'const keys = [first, ...Object.keys(record)];',
			errors: [{messageId: 'spread-in-list'}],
		},
		{
			code: 'const indexed = {...[...Object.entries(record)]};',
			output: 'const indexed = {...Object.entries(record)};',
			errors: [{messageId: 'clone-array'}],
		},
	],
});

// Object.assign() source object spread
test.snapshot({
	valid: [
		'Object.assign(target, source)',
		'Object.assign(target, {})',
		'Object.assign(target, {foo})',
		'Object.assign(target, {foo, ...source})',
		'Object.assign(target, {...source, foo})',
		'Object.assign?.(target, {...source})',
		'Object?.assign(target, {...source})',
		'Object[assign](target, {...source})',
		'NotObject.assign(target, {...source})',
		'Object.assign({...source})',
		'Object.assign({...target}, source)',
		'Object.assign(...args, {...source})',
	],
	invalid: [
		'Object.assign(target, {...source})',
		// Two adjacent spread-only sources are each flagged
		'Object.assign(target, {...a}, {...b})',
		'Object.assign(target, first, {...second})',
		'Object.assign(...args, target, {...source})',
		'Object.assign(target, {...first, ...second}, third)',
		'Object.assign(target, {...source,}, third)',
		'Object.assign(target, {...(( source ))})',
		'Object.assign(target, {...(foo, bar)})',
		'Object.assign(target, {/* keep */ ...source})',
	],
});

// Spread in collection constructor
test.snapshot({
	valid: [
		'new Set(iterable)',
		'new NotSet(...iterable)',
		'new namespace.Set(...iterable)',
		'Set(...iterable)',
		'new Uint8Array(...iterable)',
		'new Set(...iterable, extraArgument)',
	],
	invalid: [
		'new Set(...iterable)',
		'new Map(...iterable)',
		'new WeakSet(...iterable)',
		'new WeakMap(...iterable)',
		'new Set(...getNames())',
	],
});

// Iterable to array
test.snapshot({
	valid: [
		'new NotMatchedConstructor([...iterable])',
		'new foo.Map([...iterable])',
		'new Map([...iterable], extraArgument)',
		'new Map()',
		'new Map([,...iterable])',
		'new Map([...iterable, extraElement])',
		'new Map({...iterable})',
		'new Uint8Array(...iterable)',
		'new Uint8Array(before, [...iterable])',
		// A `TypedArray` constructor also takes a primitive, an array-like, or an `ArrayBuffer`, so the spread is not redundant there: `new Uint8Array([...'ab'])` has a length of 2, `new Uint8Array('ab')` 0
		'new Uint8Array([...iterable])',
		'new Float64Array([...iterable])',
		'new Int32Array([...iterable])',
		'new BigInt64Array([...iterable])',
		'new Uint8Array([...iterable], 0)',
		'const typed = new BigUint64Array([...iterable], byteOffset, length)',
		'const typed = new BigUint64Array([...iterable], ...args)',

		'Promise.notMatchedMethod([...iterable])',
		'NotPromise.all([...iterable])',
		'foo.Promise.all([...iterable])',
		'Promise.all?.([...iterable])',
		'Promise?.all([...iterable])',
		'Promise[all]([...iterable])',
		'Promise.all()',
		'Promise.all([...iterable], extraArgument)',
		'Promise.all(...iterable)',
		'Promise.all([,...iterable])',
		'Promise.all([...iterable, extraElement])',
		'Promise.all({...iterable})',

		'Object.notFromEntries([...iterable])',
		'NotObject.fromEntries([...iterable])',
		'Object.fromEntries?.([...iterable])',
		'Object?.fromEntries([...iterable])',
		'Object[fromEntries]([...iterable])',
		'Object.fromEntries()',
		'Object.fromEntries([...iterable], extraArgument)',
		'Object.fromEntries(...iterable)',
		'Object.fromEntries({...iterable})',

		'Uint8Array.notFrom([...iterable])',
		'NotTypedArray.from([...iterable])',
		'Uint8Array.from?.([...iterable])',
		'Uint8Array?.from([...iterable])',
		'Uint8Array.from([...iterable], extraArgument)',
		'Uint8Array.from(...iterable)',
		'Uint8Array.from({...iterable})',

		'for (const foo of [...iterable]);',
		'async () => {for await (const foo of [...iterable]);}',
		'for (const listener of [...listeners]) { listener(event); }',
		'for (const [key, value] of [...map.entries()]) { map.delete(key); consume(value); }',
		'for (const foo of (( [...(( iterable ))] )));',
		'for (const [...iterable] of foo);',
		'for (const foo of bar) [...iterable];',
		'for (const foo of [,...iterable]);',
		'for (const foo of [...iterable, extraElement]);',
		'for (const foo of {...iterable});',
		'for (const foo in [...iterable]);',

		'function * fn() {yield [...iterable];}',
		'function * fn() {yield* [...iterable];}',
		'function * fn() {yield* [...iterable, extraElement];}',
		'function * fn() {yield* {...iterable};}',
	],
	invalid: [
		'const map = new Map([...iterable])',
		'const weakMap = new WeakMap([...iterable])',
		'const set = new Set([...iterable])',
		'const weakSet = new WeakSet([...iterable])',
		'const promise = Promise.all([...iterable])',
		'const promise = Promise.allSettled([...iterable])',
		'const promise = Promise.any([...iterable])',
		'const promise = Promise.race([...iterable])',
		'const array = Array.from([...iterable])',
		'const typed = BigUint64Array.from([...iterable])',
		'const object = Object.fromEntries([...iterable])',

		// Trailing comma
		'const map = new Map([...iterable,])',
		'const map = new Map([...iterable,],)',

		// Parentheses
		'const map = new Map([...(( iterable ))])',
		'const map = new Map((( [...(( iterable ))] )))',
	],
});

test.snapshot({
	valid: [
		'for (const value of [...(first || second)]) { consume(value); }',
		'for (const value of [.../* keep */ values,]) { consume(value); }',
		'function* delegate() { return yield* [.../* keep */ values]; }',
		{
			code: 'function consume(values: number[]) { for (const value of [...(values as number[])]) { values.pop(); use(value); } }',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		'Promise.all((( [...(( values ))] )))',
		{
			code: 'Object.fromEntries([...(values! satisfies Iterable<[string, number]>)])',
			languageOptions: {parser: parsers.typescript},
		},
	],
});

// Cloning an immediate array
test.snapshot({
	valid: [
		'[...not.array]',
		'[...not.array()]',
		'[...array.unknown()]',
		'[...Object.notReturningArray(foo)]',
		'[...NotObject.keys(foo)]',
		'[...Int8Array.from(foo)]',
		'[...Int8Array.of()]',
		'[...new Int8Array(3)]',
		'[...Promise.all(foo)]',
		'[...Promise.allSettled(foo)]',
		'[...await Promise.all(foo, extraArgument)]',
		// Can be `Iterator` methods
		'[...foo.filter(bar)]',
		'[...foo.flatMap(bar)]',
		'[...foo.map(bar)]',
		typeAware('function foo(array: number[]) { return [...array]; }'),
		{
			code: 'function foo(array: number[]) { return [...array]; }',
			languageOptions: {parser: parsers.typescript},
		},
		typeAware('const data = new Map([["a", 1], ["b", 2], ["c", 3]]); const foo = [...data.values().map(value => value * 2)];'),
		typeAware('function foo(value: string) { return [...value.slice(1)]; }'),
		typeAware('function foo(value: {slice(start: number): string}) { return [...value.slice(1)]; }'),
		typeAware('function foo(value: {split(separator: string): string}) { return [...value.split("|")]; }'),
		typeAware('function foo(value: {concat(value: string): string}) { return [...value.concat("bar")]; }'),
		typeAware('function foo(value: {map(): number[]}) { return [...value.map()]; }'),
		typeAware('function foo(value: {slice(start: number): number[]}) { return [...value.slice(1)]; }'),
		typeAware('function foo(value: Int32Array) { return [...value.slice(1)]; }'),
		typeAware('class ArraySubclass extends Array<number> {} function foo(value: ArraySubclass) { return [...value.slice(1)]; }'),
		{
			code: 'function foo(value: string) { return [...value.slice(1)]; }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'function foo(value: Int32Array) { return [...value.slice(1)]; }',
			languageOptions: {parser: parsers.typescript},
		},
		// `Iterator.concat()`
		'[...Iterator.concat(bar)]',
	],
	invalid: [
		'[...foo.concat(bar)]',
		'[...foo.flat()]',
		'[...foo.slice(1)]',
		'[...foo.splice(1)]',
		'[...foo.toReversed()]',
		'[...foo.toSorted()]',
		'[...foo.toSpliced(0, 1)]',
		'[...foo.with(0, bar)]',
		'[...foo.split("|")]',
		'[...Object.keys(foo)]',
		'[...Object.values(foo)]',
		'[...Array.from(foo)]',
		'[...Array.of()]',
		'[...new Array(3)]',
		'[...await Promise.all(foo)]',
		'[...await Promise.allSettled(foo)]',
		typeAware('function foo(array: number[]) { return [...array.map(value => value * 2)]; }'),
		typeAware('function foo(array: number[]) { return [...array.filter(Boolean)]; }'),
		typeAware('function foo(array: number[]) { return [...array.flatMap(value => value)]; }'),
		outdent`
			function foo(bar) {
				return[...Object.keys(bar)];
			}
		`,
		outdent`
			function foo(bar) {
				return[
					...Object.keys(bar)
				];
			}
		`,
		outdent`
			function foo(bar) {
				return[
					...(
						Object.keys(bar)
					)
				];
			}
		`,
		outdent`
			function foo(bar) {
				return([
					...Object.keys(bar)
				]);
			}
		`,
	],
});

test({
	valid: [
		'const entries = /** @type {const} */ ([...Object.entries(object)]);',
		'const defaults = /** @type {const} */ ({entries: [...Object.entries(object)]});',
		'const groups = /** @type {const} */ ([[...Object.keys(object)]]);',
	],
	invalid: [
		{
			code: 'new Map([...Object.entries(object)])',
			output: 'new Map(Object.entries(object))',
			errors: [{messageId: 'iterable-to-array'}],
		},
		{
			code: '/** @type {string[]} */ const keys = ([...Object.keys(object)]);',
			output: '/** @type {string[]} */ const keys = (Object.keys(object));',
			errors: [{messageId: 'clone-array'}],
		},
		{
			code: 'const keys = /** Keep this comment. */ ([...Object.keys(object)]);',
			output: 'const keys = /** Keep this comment. */ (Object.keys(object));',
			errors: [{messageId: 'clone-array'}],
		},
		{
			code: 'const defaults = /** @type {const} */ ({keys: normalize([...Object.keys(object)])});',
			output: 'const defaults = /** @type {const} */ ({keys: normalize(Object.keys(object))});',
			errors: [{messageId: 'clone-array'}],
		},
	],
});

test.typescript({
	valid: [
		'for (const key of [...Object.keys(object)] as const) { consume(key); }',
		'const entries = <const>[...Object.entries(object)];',
		'const defaults = {entries: [...Object.entries(object)]} as const;',
		'const keys = [\n\t...Object.keys(object),\n] satisfies string[];',
	],
	invalid: [
		{
			code: 'function entries() { return [\n\t...Object.entries(object), // Keep\n] as [string, number][]; }',
			output: 'function entries() { return (\n\tObject.entries(object) // Keep\n) as [string, number][]; }',
			errors: [{messageId: 'clone-array'}],
		},
		{
			code: 'const count = [...(Object.entries(object))\n]!.length;',
			output: 'const count = ((Object.entries(object))\n)!.length;',
			errors: [{messageId: 'clone-array'}],
		},
		{
			code: 'for (const foo of[...Object.keys(object)]);',
			output: 'for (const foo of Object.keys(object));',
			errors: [{messageId: 'clone-array'}],
		},
		{
			code: 'for (const [key, value] of [...Object.entries(object)]) { consume(key, value); }',
			output: 'for (const [key, value] of Object.entries(object)) { consume(key, value); }',
			errors: [{messageId: 'clone-array'}],
		},
	],
});

// Removing the brackets drops the array-literal grouping, a low-precedence spread argument needs its own parentheses
test({
	valid: [],
	invalid: [
		{
			code: 'const n = [...await Promise.all(x)].length;',
			output: 'const n = (await Promise.all(x)).length;',
			errors: 1,
		},
		{
			code: 'const n = [...await Promise.all(x)][0];',
			output: 'const n = (await Promise.all(x))[0];',
			errors: 1,
		},
		{
			code: 'const n = [...await Promise.all(x)].map(f);',
			output: 'const n = (await Promise.all(x)).map(f);',
			errors: 1,
		},
		{
			code: 'const n = [...await Promise.all(x)]?.length;',
			output: 'const n = (await Promise.all(x))?.length;',
			errors: 1,
		},
	],
});

test({
	valid: [
		// `__proto__` in an object literal sets the prototype, but a spread only copies own properties, so the braces matter
		'const o = {...{__proto__: p}};',
		'x = {...{"__proto__": p}};',
		'x = {__proto__: a, ...{__proto__: b}};',
		'x = {...{a, __proto__: p}};',
	],
	invalid: [
		// Computed and shorthand `__proto__` keys create own properties
		{
			code: 'x = {...{["__proto__"]: p}};',
			output: 'x = {["__proto__"]: p};',
			errors: 1,
		},
		{
			code: 'x = {...{__proto__}};',
			output: 'x = {__proto__};',
			errors: 1,
		},
	],
});

test({
	valid: [],
	invalid: [
		{code: 'new [...Array.of(1)].constructor(2).length;', output: 'new (Array.of(1)).constructor(2).length;', errors: 1},
		{code: '[...function () { return [1]; }().toReversed()];', output: '(function () { return [1]; }().toReversed());', errors: 1},
		{code: 'const read = () => [...{value: [1]}.value.toReversed()];', output: 'const read = () => ({value: [1]}.value.toReversed());', errors: 1},
		{code: 'const copy = [...function () { return [1]; }().toReversed()];', output: 'const copy = function () { return [1]; }().toReversed();', errors: 1},
		{code: 'const read = () => [...function () { return [1]; }().toReversed()];', output: 'const read = () => function () { return [1]; }().toReversed();', errors: 1},
		{code: 'new ([...Array.of(1)]).constructor(2);', output: 'new (Array.of(1)).constructor(2);', errors: 1},
		{code: 'new [...(Array.of(1))].constructor(2);', output: 'new (Array.of(1)).constructor(2);', errors: 1},
		{
			code: 'new [...Array.of(1)]!.constructor(2);', output: 'new (Array.of(1))!.constructor(2);', languageOptions: {parser: parsers.typescript}, errors: 1,
		},
	],
});
