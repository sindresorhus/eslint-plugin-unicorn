/* eslint-disable max-lines */
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import outdent from 'outdent';
import typescriptCompiler from 'typescript';
import plugin from '../index.js';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';
import {DEFAULT_LANGUAGE_OPTIONS} from './utils/language-options.js';

const {test: ruleTest, rule} = getTester(import.meta);

const linter = new Linter();

const linterConfig = {
	plugins: {unicorn: {rules: {'prefer-spread': rule}}},
	rules: {'unicorn/prefer-spread': 'error'},
};

const applySuggestion = (code, {fix: {range, text}}) => code.slice(0, range[0]) + text + code.slice(range[1]);

for (const kind of ['const', 'let']) {
	test(`for-of copy suggestions expose ${kind} initialization timing`, t => {
		const code = `function values() { return [result.length]; } ${kind} result = []; for (const value of values()) { result.push(value); } JSON.stringify(result);`;
		const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
		t.assert.strictEqual(runInNewContext(code), '[0]');
		t.assert.strictEqual(runInNewContext(output), '[0]');
		t.assert.strictEqual(output, code);
		t.assert.strictEqual(fixed, false);
		t.assert.strictEqual(messages.length, 1);
		t.assert.strictEqual(messages[0].fix, undefined);
		t.assert.strictEqual(messages[0].suggestions.length, 1);
		t.assert.strictEqual(messages[0].suggestions[0].messageId, 'spread');
		const suggested = applySuggestion(code, messages[0].suggestions[0]);
		t.assert.throws(() => runInNewContext(suggested), error => error.name === 'ReferenceError');
	});
}

test('for-of copy suggestions expose partially populated accumulators to helpers', t => {
	const code = outdent`
		const calls = [];
		function* values() { yield 1; calls.push(result.length); yield result.length; }
		const result = [];
		for (const value of values()) { result.push(value); }
		JSON.stringify({result, calls});
	`;
	const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
	t.assert.strictEqual(runInNewContext(code), '{"result":[1,1],"calls":[1]}');
	t.assert.strictEqual(runInNewContext(output), '{"result":[1,1],"calls":[1]}');
	t.assert.strictEqual(fixed, false);
	t.assert.strictEqual(messages.length, 1);
	t.assert.strictEqual(messages[0].suggestions.length, 1);
	const suggested = applySuggestion(code, messages[0].suggestions[0]);
	t.assert.throws(() => runInNewContext(suggested), error => error.name === 'ReferenceError');
});

test('indexed entries copy suggestions retain initialization before source helpers', t => {
	const code = 'function length() { return result.length; } const result = []; for (const [index, value] of [length()].entries()) { result[index] = value; } JSON.stringify(result);';
	const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
	t.assert.strictEqual(runInNewContext(code), '[0]');
	t.assert.strictEqual(runInNewContext(output), '[0]');
	t.assert.strictEqual(fixed, false);
	t.assert.strictEqual(messages.length, 1);
	t.assert.strictEqual(messages[0].suggestions.length, 1);
	const suggested = applySuggestion(code, messages[0].suggestions[0]);
	t.assert.throws(() => runInNewContext(suggested), error => error.name === 'ReferenceError');
});

test('concat suggestions expose receiver mutations before traversal', t => {
	const generator = 'function* generate() { values[0] = 2; yield 3; } const extras = generate();';
	for (const [setup, expression, replacement, original, suggested] of [
		['', 'values.concat([values[0]++])', '[...values, values[0]++]', '[2,1]', '[1,1]'],
		['', 'values.concat([values.push(2)])', '[...values, values.push(2)]', '[1,2,2]', '[1,2]'],
		['const alias = values;', 'values.concat([(alias[0] = 2)])', '[...values, (alias[0] = 2)]', '[2,2]', '[1,2]'],
		['', 'values.concat([0], [(values[0] = 2)])', '[...values, 0, (values[0] = 2)]', '[2,0,2]', '[1,0,2]'],
		['function change() { values[0] = 2; return [3]; }', 'values.concat([0], change())', '[...values, 0].concat(change())', '[2,0,3]', '[1,0,3]'],
		['function change() { values[0] = 2; return 3; }', 'values.concat([change`value`])', '[...values, change`value`]', '[2,3]', '[1,3]'],
		[generator, 'values.concat([...extras])', '[...values, ...extras]', '[2,3]', '[1,3]'],
		[generator, 'values.concat([0], ...extras)', '[...values, 0].concat(...extras)', '[2,0,3]', '[1,0,3]'],
	]) {
		const code = `const values = [1]; ${setup} JSON.stringify(${expression});`;
		const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
		t.assert.strictEqual(output, code);
		t.assert.strictEqual(fixed, false);
		t.assert.strictEqual(messages.length, 1);
		t.assert.strictEqual(messages[0].messageId, 'array-concat');
		t.assert.strictEqual(messages[0].fix, undefined);
		t.assert.strictEqual(messages[0].suggestions.length, 1);
		t.assert.strictEqual(messages[0].suggestions[0].messageId, 'spread');
		const suggestion = applySuggestion(code, messages[0].suggestions[0]);
		t.assert.strictEqual(suggestion, code.replace(expression, () => replacement));
		t.assert.strictEqual(runInNewContext(code), original);
		t.assert.strictEqual(runInNewContext(suggestion), suggested);
	}
});

const typescript = code => ({
	code,
	filename: 'file.ts',
	languageOptions: {parser: parsers.typescript},
});

const typeAware = code => ({
	code,
	filename: 'file.ts',
	languageOptions: {
		parser: typescriptEslintParser,
		parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
	},
});

ruleTest({
	valid: [
		'const source = {0: "a", length: 1}; Array.from(source);',
		'const source = 42; Array.from(source);',
		'const source = new ArrayBuffer(8); Array.from(source);',
		typescript('const source = ({0: "a", length: 1} as const); Array.from(source);'),
		typescript('Array.from({0: "a", length: 1} as ArrayLike<string>);'),
		typescript('function copy(source: ArrayLike<string>) { return Array.from(source); }'),
		typescript('function copy(source: Iterable<number> | ArrayLike<number>) { return Array.from(source); }'),
		typescript('declare const source: unknown; Array.from(source as ArrayLike<string>);'),
		typeAware('declare const source: ArrayLike<string>; const copy = Array.from(source);'),
		typeAware('type Values = ArrayLike<string>; declare const source: Values; const copy = Array.from(source);'),
		typeAware('interface Values { readonly length: number; readonly [index: number]: string } declare const source: Values; const copy = Array.from(source);'),
		typeAware('interface Values extends ArrayLike<string> { [Symbol.iterator]?(): Iterator<string> } declare const source: Values; const copy = Array.from(source);'),
		typeAware('interface Values extends ArrayLike<string> { [Symbol.iterator]: undefined } declare const source: Values; const copy = Array.from(source);'),
		typeAware('function copy(source: Iterable<number> | ArrayLike<number>) { return Array.from(source); }'),
		typeAware('function copy<T extends Iterable<number> | ArrayLike<number>>(source: T) { return Array.from(source); }'),
	],
	invalid: [
		...['[1, 2]', '"abc"', 'new Set([1, 2])'].map(source => ({
			code: `const source = ${source}; Array.from(source);`,
			output: `const source = ${source}; [...source];`,
			errors: [{messageId: 'array-from'}],
		})),
		{
			...typeAware('declare const source: ArrayLike<string> & Iterable<string>; const copy = Array.from(source);'),
			errors: [{messageId: 'array-from', suggestions: [{messageId: 'spread', output: 'declare const source: ArrayLike<string> & Iterable<string>; const copy = [...source];'}]}],
		},
	],
});

test('type-aware indexed copy suggestions retain initialized helper state', t => {
	const code = outdent`
		function values(): number[] { return [result.length]; }
		const result: number[] = [];
		for (const [index, value] of values().entries()) { result[index] = value; }
		JSON.stringify(result);
	`;
	const {output, fixed, messages} = linter.verifyAndFix(code, {
		...linterConfig,
		files: ['*.ts'],
		languageOptions: typeAware(code).languageOptions,
	}, {filename: 'file.ts'});
	const execute = source => runInNewContext(typescriptCompiler.transpileModule(source, {compilerOptions: {target: typescriptCompiler.ScriptTarget.ESNext}}).outputText);
	t.assert.strictEqual(execute(code), '[0]');
	t.assert.strictEqual(execute(output), '[0]');
	t.assert.strictEqual(fixed, false);
	t.assert.strictEqual(messages.length, 1);
	t.assert.strictEqual(messages[0].suggestions.length, 1);
	const suggested = applySuggestion(code, messages[0].suggestions[0]);
	t.assert.throws(() => execute(suggested), error => error.name === 'ReferenceError');
});

ruleTest({
	valid: [],
	invalid: [
		...[
			['const result = []; for (const value of (/* keep */ source)) { result.push(value); }', 'const result = [...(/* keep */ source)];'],
			['before()\r\nconst result = [];\r\nfor (const value of source) {\r\n  result.push(value);\r\n}', 'before()\r\nconst result = [...source];'],
			['const result = []; for (const [index, value] of [1, 2].entries()) { result[index] = value; }', 'const result = [...[1, 2]];'],
		].map(([code, output]) => ({
			code,
			output,
			errors: [{messageId: 'for-of'}],
		})),
		...['(source as number[])', '(<number[]>source)', '(source satisfies Iterable<number>)', 'source!'].map(source => ({
			...typescript(`const result: number[] = []; for (const value of ${source}) { result.push(value); }`),
			output: `const result: number[] = [...${source}];`,
			errors: [{messageId: 'for-of'}],
		})),
		// A function created after the loop cannot run during the loop
		{
			code: 'const result = []; for (const value of values()) { result.push(value); } const read = () => result;',
			output: 'const result = [...values()]; const read = () => result;',
			errors: [{messageId: 'for-of'}],
		},
		// A hoisted function declaration can run during the loop
		{
			code: 'const result = []; for (const value of values()) { result.push(value); } function values() { return [result.length]; }',
			errors: [{messageId: 'for-of', suggestions: [{messageId: 'spread', output: 'const result = [...values()]; function values() { return [result.length]; }'}]}],
		},
		{
			code: 'const result = [/* keep */]; for (const value of source) { result.push(value); }',
			errors: [{messageId: 'for-of', suggestions: []}],
		},
	],
});

test('for-of copy autofixes when no nested function reads the array', t => {
	const code = 'function values() { return [1, 2]; } const result = []; for (const value of values()) { result.push(value); } JSON.stringify(result);';
	const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
	t.assert.strictEqual(output, 'function values() { return [1, 2]; } const result = [...values()]; JSON.stringify(result);');
	t.assert.strictEqual(fixed, true);
	t.assert.deepStrictEqual(messages, []);
	t.assert.strictEqual(runInNewContext(output), runInNewContext(code));
});

test('for-of copy autofixes compose with no-useless-spread', t => {
	const config = {
		plugins: {unicorn: plugin},
		rules: {'unicorn/prefer-spread': 'error', 'unicorn/no-useless-spread': 'error'},
	};
	const code = 'const result = []; for (const value of [1, 2]) { result.push(value); } JSON.stringify(result);';
	const {output, messages} = linter.verifyAndFix(code, config);
	t.assert.strictEqual(output, 'const result = [1, 2]; JSON.stringify(result);');
	t.assert.deepStrictEqual(messages, []);
	t.assert.strictEqual(runInNewContext(output), runInNewContext(code));
});

// `for...of`
ruleTest.snapshot({
	valid: [
		outdent`
			const result = [existing];
			for (const element of iterable) {
				result.push(element);
			}
		`,
		outdent`
			const result = [];
			foo();
			for (const element of iterable) {
				result.push(element);
			}
		`,
		outdent`
			const result = [], other = [];
			for (const element of iterable) {
				result.push(element);
			}
		`,
		outdent`
			var result = [];
			for (const element of iterable) {
				result.push(element);
			}
		`,
		outdent`
			using result = [];
			for (const element of iterable) {
				result.push(element);
			}
		`,
		outdent`
			async function foo() {
				await using result = [];
				for (const element of iterable) {
					result.push(element);
				}
			}
		`,
		outdent`
			const result = [];
			if (condition) for (const element of iterable) {
				result.push(element);
			}
		`,
		outdent`
			const result = [];
			for (const element of iterable) {
				result.push(element);
				foo();
			}
		`,
		outdent`
			async function foo() {
				const result = [];
				for await (const element of iterable) {
					result.push(element);
				}
			}
		`,
		outdent`
			const result = [];
			for (const element of iterable) {
				result.push(element, other);
			}
		`,
		outdent`
			const result = [];
			for (const element of iterable) {
				result.push(element.value);
			}
		`,
		outdent`
			const result = [];
			for (const element of iterable) {
				other.push(element);
			}
		`,
		outdent`
			const result = [];
			for (const result of iterable) {
				result.push(result);
			}
		`,
		outdent`
			const result = [];
			for (var element of iterable) {
				result.push(element);
			}
			console.log(element);
		`,
		outdent`
			const result = [];
			for (using element of iterable) {
				result.push(element);
			}
		`,
		outdent`
			async function foo() {
				const result = [];
				for await (await using element of iterable) {
					result.push(element);
				}
			}
		`,
		outdent`
			const result = [];
			for (const element of getValues(result)) {
				result.push(element);
			}
		`,
		outdent`
			const result = [];
			for (const [key, value] of map.entries()) {
				result[key] = value;
			}
		`,
		outdent`
			const array = new Map([['key', 'value']]);
			const result = [];
			for (const [index, element] of array.entries()) {
				result[index] = element;
			}
		`,
		outdent`
			const result = [];
			for (const [index, element] of array.entries()) {
				result[index] = element;
			}
		`,
		outdent`
			const result = [];
			for (const [index, element] of iterable.entries()) {
				result[otherIndex] = element;
			}
		`,
		outdent`
			const result = [];
			for (const [index, element] of iterable.entries()) {
				result[index] = other;
			}
		`,
		outdent`
			const result = [];
			for (const [index, element] of iterable.entries()) {
				other[index] = element;
			}
		`,
	],
	invalid: [
		outdent`
			const result = [];
			for (const element of iterable) {
				result.push(element);
			}
		`,
		outdent`
			const result = [];
			for (const element of iterable)
				result.push(element);
		`,
		outdent`
			let result = [];
			for (const element of object.items) {
				result.push(element);
			}
		`,
		outdent`
			const result = [];
			for (const element of (iterable)) {
				result.push(element);
			}
		`,
		outdent`
			const result = [];
			for (const element of (/* Keep this comment. */ iterable)) {
				result.push(element);
			}
		`,
		outdent`
			const result = [];
			for (const [index, element] of [foo, bar].entries()) {
				result[index] = element;
			}
		`,
		typeAware(outdent`
			function foo(array: string[]) {
				const result = [];
				for (const [index, element] of array.entries()) {
					result[index] = element;
				}
			}
		`),
		typeAware(outdent`
			function foo(values: string[]) {
				const result: string[] = [];
				for (const element of values) {
					result.push(element);
				}
			}
		`),
		outdent`
			const result = [/* Keep this comment. */];
			for (const element of iterable) {
				result.push(element);
			}
		`,
		outdent`
			const result = [];
			// Keep this comment.
			for (const element of iterable) {
				result.push(element);
			}
		`,
		outdent`
			const result = [];
			for (const element of iterable) {
				// Keep this comment.
				result.push(element);
			}
		`,
	],
});

// `Array.from`
ruleTest.snapshot({
	valid: [
		'[...set].map(() => {});',
		// TypedArray.from
		// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/TypedArray/from
		'Int8Array.from(set);',
		'Uint8Array.from(set);',
		'Uint8ClampedArray.from(set);',
		'Int16Array.from(set);',
		'Uint16Array.from(set);',
		'Int32Array.from(set);',
		'Uint32Array.from(set);',
		'Float16Array.from(set);',
		'Float32Array.from(set);',
		'Float64Array.from(set);',
		'BigInt64Array.from(set);',
		'BigUint64Array.from(set);',

		// Not `CallExpression`
		'new Array.from(foo);',
		// `Array.from` on a member expression (e.g. `globalThis.Array`) is not flagged
		'globalThis.Array.from(set);',
		// Not `MemberExpression`
		'from(foo);',
		// `callee.property` is not a `Identifier`
		'Array["from"](foo);',
		// Computed
		'Array[from](foo);',
		// Not `from`
		'Array.foo(foo);',
		// Not `Array`
		'foo.from(foo);',
		// `callee.object.type` is not a `Identifier`
		'lib.Array.from(foo);',
		// Shadowed `Array`
		'const Array = value; Array.from(set);',
		'function foo(Array) { return Array.from(set); }',
		// More/Less arguments
		'Array.from();',
		'Array.from(foo, mapFn, thisArg, extra);',
		'Array.from(...argumentsArray);',
		'Array.from(set, mapFn).reduce(() => {});',
		'Array.from(set, mapFn, thisArg).reduce(() => {});',
		'Array.from(set, () => {}, thisArg).reduce(() => {});',
		// FirstArgument is `ObjectExpression`
		'Array.from({length: 10});',
		// Not iterable, so `[...value]` throws where `Array.from(value)` does not
		'Array.from(new ArrayBuffer(8));',
		'Array.from(new SharedArrayBuffer(8));',
		'Array.from(new DataView(new ArrayBuffer(8)));',
		// `prefer-array-from-range` handles range arrays.
		'Array.from(Array(length).keys());',
		'Array.from(new Array(length).keys());',
		typescript('Array.from((Array(length) as number[]).keys());'),
		typescript('Array.from(Array(length).keys() as Iterable<number>);'),
		'const Array = value; Array.from(Array(length).keys());',
		// `prefer-iterator-concat` handles multi-spread arrays.
		'Array.from([...a, ...b], )',
		'Array.from([...a, ...b])',
	],
	invalid: [
		'const x = Array.from(set);',
		'Array.from(set).map(() => {});',
		'Array.from(new Set([1, 2])).map(() => {});',
		'Array.from(document.querySelectorAll("*")).map(() => {});',

		// Semicolon
		// #254
		outdent`
			const foo = []
			Array.from(arrayLike).forEach(doSomething)
		`,
		outdent`
			const foo = "1"
			Array.from(arrayLike).forEach(doSomething)
		`,
		outdent`
			const foo = null
			Array.from(arrayLike).forEach(doSomething)
		`,
		outdent`
			const foo = true
			Array.from(arrayLike).forEach(doSomething)
		`,
		outdent`
			const foo = 1
			Array.from(arrayLike).forEach(doSomething)
		`,
		outdent`
			const foo = /./
			Array.from(arrayLike).forEach(doSomething)
		`,
		outdent`
			const foo = /./g
			Array.from(arrayLike).forEach(doSomething)
		`,
		outdent`
			const foo = bar
			Array.from(arrayLike).forEach(doSomething)
		`,
		outdent`
			const foo = bar.baz
			Array.from(arrayLike).forEach(doSomething)
		`,
		outdent`
			function* foo() {
				yield Array.from(arrayLike).forEach(doSomething)
			}
		`,
		outdent`
			const foo = \`bar\`
			Array.from(arrayLike).forEach(doSomething)
		`,
		outdent`
			const foo = [];
			Array.from(arrayLike).forEach(doSomething)
		`,
		// https://github.com/angular/angular/blob/9e70bcb34f91d439f5203dc22a44f323d02c4648/packages/benchpress/src/webdriver/selenium_webdriver_adapter.ts#L37
		// TokenType of `of` is `Identifier`
		outdent`
			for (const key of Array.from(arrayLike)) {
			}
		`,
		// TokenType of `in` is `Keyword`
		outdent`
			for (const key in Array.from(arrayLike)) {
			}
		`,
		// https://github.com/facebook/relay/blob/c7dd4cc33eb2dba82629884bff865f0905fc269e/packages/relay-compiler/transforms/ValidateUnusedVariablesTransform.js#L57
		// eslint-disable-next-line no-template-curly-in-string
		'const foo = `${Array.from(arrayLike)}`',
		// https://github.com/angular/angular/blob/9e70bcb34f91d439f5203dc22a44f323d02c4648/packages/service-worker/worker/testing/cache.ts#L48
		outdent`
			async function foo(){
				return await Array.from(arrayLike)
			}
		`,

		// https://github.com/gatsbyjs/gatsby/blob/e720d8efe58eba0f6fae9f26ec8879128967d0b5/packages/gatsby/src/bootstrap/page-hot-reloader.js#L30
		outdent`
			foo()
			Array.from(arrayLike).forEach(doSomething)
		`,
		// https://github.com/gatsbyjs/gatsby/blob/4ab3f194cf5d6dcafcb2a75d9604aac79d963554/packages/gatsby/src/redux/__tests__/nodes.js#L277
		outdent`
			const foo = {}
			Array.from(arrayLike).forEach(doSomething)
		`,

		'(Array).from(foo)',
		'(Array.from)(foo)',
		'((Array).from)(foo)',
		'(Array).from((0, foo))',
		'(Array.from)((0, foo))',
		'((Array).from)((0, foo))',
		'Array.from(a ? b : c)',
		'Array.from((0, a))',
		'Array.from([...iterator.toArray(), ...other])',
		'Array.from([1])',
		// `Map` is an iterable too
		'Array.from(new Map([["a", 1]]))',
		// Holey array literal: `Array.from` densifies holes, so the fix must spread
		'Array.from([1,,3])',
		'Array.from([,])',
		'Array.from([1, , 3, ,])',
		'Array.from((/* keep */ [1]))',
		'Array.from((/* comment */ foo))',
		'/* 1 */ Array /* 2 */ .from /* 3 */ ( /* 4 */ a /* 5 */,)',
		// Comments inside should prevent autofix
		'Array.from(/* comment */ foo)',
	],
});

// `Array#concat`
ruleTest.snapshot({
	valid: [
		'new Array.concat(1)',
		'concat(1)',
		'array[concat](1)',
		'"foo".concat("bar")',
		'string.concat("bar")',
		'string.concat("bar", "baz")',
		'foo.concat("bar")',
		'foo.concat("bar", "baz")',
		// eslint-disable-next-line no-template-curly-in-string
		'`${foo}`.concat("bar")',
		outdent`
			const string = 'foo';
			foo = string.concat("bar");
		`,
		outdent`
			let test = 'foo';
			test = test.concat('bar');
		`,
		outdent`
			const suffix = 'bar';
			foo.concat(suffix);
		`,
		// Non-literal receivers with string arguments are skipped, even when they may be arrays.
		outdent`
			const array = [,];
			array.concat("bar");
		`,
		// #1068
		'const bufA = Buffer.concat([buf1, buf2, buf3], totalLength);',
		'Buffer.concat([buffer]).concat(other)',
		'import {Buffer} from "node:buffer"; Buffer.concat([buffer]).concat(other)',
		'import {Buffer as NodeBuffer} from "node:buffer"; NodeBuffer.concat([buffer]).concat(other)',
		'import * as buffer from "node:buffer"; buffer.Buffer.concat([value]).concat(other)',
		'global.Buffer.concat([buffer]).concat(other)',
		'globalThis.Buffer.concat([buffer]).concat(other)',
		'Foo.concat(1)',
		'FooBar.concat(1)',
		'global.Buffer.concat([])',
		// #1809
		'["1", "2"].join(",").concat("...")',
		'foo.join(",").concat("...")',
		'foo.join().concat(bar)',
		'foo.join(foo, bar).concat("...")',
		'foo.join(foo, bar).concat(bar)',
		'(a + b).concat(c)',
		'(/./).concat(value)',
		'({concat() {}}).concat(value)',
		'(function () {}).concat(value)',
		'(() => {}).concat(value)',
		'(class {}).concat(value)',
		'new Chainable().concat(value)',
		'String(value).concat(other)',
		'Number(value).concat(other)',
		'Boolean(value).concat(other)',
		'BigInt(value).concat(other)',
		'RegExp(value).concat(other)',
		'if (!Array.isArray(foo)) { foo.concat(bar); }',
		'if (Array.isArray(foo)) {} else { foo.concat(bar); }',
		'if (!Array.isArray(foo)) { foo = foo.concat(bar); }',
		'let foo; if (!Array.isArray(foo)) { foo = foo.concat(bar); }',
		outdent`
			let result = [];
			for (const chunk of chunks) {
				result = result.concat(chunk);
			}
		`,
		outdent`
			let result = [];
			for (const chunk of chunks) {
				result = result.concat([chunk]);
			}
		`,
		outdent`
			let result = [];
			for (const chunk of chunks) {
				result = (result.concat([chunk]));
			}
		`,
		outdent`
			for (let result = []; condition; result = result.concat(chunk)) {}
		`,
		outdent`
			for (let result = []; condition;) {
				result = result.concat(chunk);
			}
		`,
		typescript(outdent`
			let result = [] as string[];
			for (const chunk of chunks) {
				result = (result as string[]).concat(chunk);
			}
		`),
		typescript(outdent`
			let result = [] as string[];
			for (const chunk of chunks) {
				result = (result.concat(chunk) as string[]);
			}
		`),
		'if (!Array.isArray(object.foo)) { object.foo = object.foo.concat(bar); }',
		'if (!Array.isArray(object["foo"])) { object.foo.concat(bar); }',
		'let foo; if (Array.isArray(foo)) { foo = []; } else { foo.concat(bar); }',
		'let foo; if (!Array.isArray(foo)) { const mutate = () => { foo = []; }; foo.concat(bar); }',
		// `Iterator.concat()`
		'Iterator.concat(2)',
		'Iterator.concat([2, 3])',
		typescript('interface ApolloLink { concat(next: ApolloLink): ApolloLink; } function foo(link: ApolloLink) { link.concat(next); }'),
		typescript('import type {ApolloLink} from "apollo-link"; function foo(link: ApolloLink) { link.concat(next); }'),
		typescript('import type {ApolloLink as Link} from "apollo-link"; function foo(link: Link) { link.concat(next); }'),
		typescript('import type * as Apollo from "apollo-link"; function foo(link: Apollo.ApolloLink) { link.concat(next); }'),
		typescript('import type * as Apollo from "apollo-link"; function foo(link: Apollo.Types.ApolloLink) { link.concat(next); }'),
		typescript('type Link = import("apollo-link").ApolloLink; declare const link: Link; link.concat(next);'),
		typescript('type Link = import("apollo-link").Apollo.ApolloLink; declare const link: Link; link.concat(next);'),
		typescript('interface ApolloLink { concat(next: ApolloLink): ApolloLink; } const link: ApolloLink = getLink(); link.concat(next);'),
		typescript('interface ApolloLink { concat(next: ApolloLink): ApolloLink; } (link as ApolloLink).concat(next);'),
		typescript('interface ApolloLink { concat(next: ApolloLink): ApolloLink; } (<ApolloLink>link).concat(next);'),
		typescript('interface ApolloLink { concat(next: ApolloLink): ApolloLink; } (link satisfies ApolloLink).concat(next);'),
		typescript('interface ApolloLink { concat(next: ApolloLink): ApolloLink; } function foo(link: ApolloLink) { link!.concat(next); }'),
		typescript('interface ApolloLink { concat(next: ApolloLink): ApolloLink; } type Link = ApolloLink; function foo(link: Link) { link.concat(next); }'),
		typescript('interface ApolloLink { concat(next: ApolloLink): ApolloLink; } function foo<Link extends ApolloLink>(link: Link) { link.concat(next); }'),
		typescript('function foo(value: string | number) { value.concat(next); }'),
		typescript('function foo(value: string) { value.concat(other); }'),
		'({value: "🦄"}).value.slice();',
		'({value: "x"}).value.concat(1);',
		typescript('function foo(value: Buffer) { value.concat(next); }'),
		typescript('function foo(value: {concat(next: unknown): unknown}) { value.concat(next); }'),
		typescript('({concat() {}} as any).concat(value);'),
		typescript('(String(value) as any).concat(other);'),
		typescript('(new Chainable() as any).concat(value);'),
		typeAware('class Chainable { concat(next: Chainable) { return next; } } declare function getLink(): Chainable; const link = getLink(); link.concat(next);'),
		typeAware('interface Link { concat(next: Link): Link; } declare const link: Link; link.concat(next);'),
	],
	invalid: [
		'[1].concat(2)',
		outdent`
			const object = {value: [2]};
			Object.defineProperty(object, 'value', {get() { return 'bar'; }});
			[1].concat(object.value);
		`,
		outdent`
			const object = {value: [1]};
			Object.defineProperty(object, 'value', {get() { return 'bar'; }});
			object.value.concat(2);
		`,
		'[1].concat("bar")',
		'[1].concat([2, 3])',
		'[1].concat(2,)',
		'[1].concat([2, ...bar],)',
		'[1,].concat(2)',
		'[1,].concat([2, 3])',
		'[1,].concat(2,)',
		'[1,].concat([2, 3],)',
		'Array(1).concat(2)',
		'new Array(1).concat(2)',
		'Array(1).concat("bar")',
		'new Array(1).concat("bar")',
		'Array().concat("bar")',
		'new Array().concat("bar")',
		'Array(1, 2).concat("bar")',
		'globalThis.Array().concat("bar")',
		'global["Array"]().concat("bar")',
		'new globalThis["Array"]().concat("bar")',
		'Array(1).concat()',
		'new Array(1).concat()',
		'Array(1).concat(foo)',
		'new Array(1).concat(foo)',
		'globalThis.Array(1).concat(2)',
		'globalThis.Array(1).concat(foo)',
		'global.Array(1).concat(2)',
		'globalThis["Array"](1).concat(2)',
		'global["Array"](1).concat(foo)',
		'(new globalThis.Array(1)).concat(2)',
		'(new global.Array(1)).concat(foo)',
		'(new globalThis["Array"](1)).concat(2)',
		'(new global["Array"](1)).concat(foo)',
		'foo.concat(Array(1))',
		'foo.concat(new Array(1))',
		'foo.concat(globalThis["Array"](1))',
		'foo.concat(bar, Array(1))',
		'foo.concat(bar, new Array(1))',
		'foo.concat(bar, globalThis["Array"](1))',
		'const Buffer = {concat: () => []}; Buffer.concat([buffer]).concat(other)',
		'const global = {Buffer: {concat: () => []}}; global.Buffer.concat([buffer]).concat(other)',
		'(( (( (( [1,] )).concat ))( (([2, 3])) ,) ))',
		'(( (( (( [1,] )).concat ))( (([2, 3])) , bar ) ))',
		'foo.concat(2)',
		'foo.concat([2, 3])',
		'foo.concat(2,)',
		'foo.concat([2, 3],)',
		'(( (( ((foo)).concat ))( (([2, 3])) ,) ))',
		'(( (( ((foo)).concat ))( (([2, 3])) , bar ) ))',
		// Semicolon
		outdent`
			bar()
			foo.concat(2)
		`,
		'const foo = foo.concat(2)',
		'const foo = () => foo.concat(2)',
		outdent`
			const five = 2 + 3;
			foo.concat(five);
		`,
		outdent`
			const array = [2 + 3];
			foo.concat(array);
		`,
		'foo.concat([bar])',
		'foo.concat(bar)',
		'Array.from(set).concat([2, 3])',
		'Array.from(set).concat("bar")',
		'foo.concat([2, 3]).concat(4)',
		'foo.concat(2, 3)',
		'foo.concat(2, bar)',
		// This is the suggestion output of the last case
		'[...foo, 2].concat(bar)',
		'let sortedScores = scores.concat().sort((a, b) => b[0] - a[0]);',
		// Suggestion output should include fixable arguments after the first one
		'foo.concat(bar, 2, 3)',
		'foo.concat(bar, 2, 3, baz)',
		// Parentheses
		'async function a() {return [].concat(await bar)}',
		'async function a() {return [].concat((0, bar))}',
		'async function a() {return [].concat(((await bar)))}',
		'foo.concat((0, 1))',
		'async function a() {return (await bar).concat(1)}',
		// No fix, no suggestions
		'[].concat(...bar)',
		// Should keep holes
		'[].concat([,], [])',
		'[,].concat([,], [,])',
		'[,].concat([,,], [,])',
		'[,].concat([,], [,,])',
		'[1].concat([2,], [3,])',
		'[1].concat([2,,], [3,,])',
		'[1,].concat([2,], [3,])',
		'[1,].concat([2,,], [3,,])',
		// Should not insert extra holes
		'[].concat([], [])',
		outdent`
			const EMPTY_STRING = ""
			const EMPTY_STRING_IN_ARRAY = ""
			const EMPTY_STRING_IN_ARRAY_OF_ARRAY = ""
			const array = [].concat(
				undefined,
				null,
				EMPTY_STRING,
				false,
				0,
				[EMPTY_STRING_IN_ARRAY],
				[[EMPTY_STRING_IN_ARRAY_OF_ARRAY]]
			)
		`,
		'[].concat((a.b.c), 2)',
		'[].concat(a.b(), 2)',
		'foo.concat(bar, 2, [3, 4], baz, 5, [6, 7])',
		'foo.concat(bar, 2, 3, ...baz)',
		'notClass.concat(1)',
		'_A.concat(1)',
		// Constants
		'FOO.concat(1)',
		'A.concat(1)',
		'Foo.x.concat(1)',
		// Semicolon
		'if (test) foo.concat(1)',
		'if (test) {} else foo.concat(1)',
		'for (;;) foo.concat(1)',
		'for (a in b) foo.concat(1)',
		'for (const a of b) foo.concat(1)',
		'while (test) foo.concat(1)',
		'do foo.concat(1); while (test)',
		{
			code: 'with (foo) foo.concat(1)',
			languageOptions: {parserOptions: {sourceType: 'script'}},
		},
		// Code from example in docs
		outdent`
			const baz = [2];
			call(foo, ...[bar].concat(baz));
		`,
		'foo.concat((/* keep */ [1]))',
		'[1].concat([/* keep */ 2])',
		'[1].concat([2, /* keep */], [3])',
		'foo.concat((/* keep */ []))',
		'foo.concat([/* keep */])',
		'foo.concat([1], /* keep */ bar)',
		'foo.concat(/* keep */ [1], bar)',
		'if (Array.isArray(foo)) { foo.concat(bar); }',
		'const Array = {isArray: () => false}; if (!Array.isArray(foo)) { foo.concat(bar); }',
		'if (!Array.isArray(foo)) { const foo = []; foo.concat(bar); }',
		'if (!Array.isArray(foo)) { foo = []; foo.concat(bar); }',
		'let foo; if (!Array.isArray(foo)) { foo = []; foo.concat(bar); }',
		'function f(foo) { if (!Array.isArray(foo)) { var foo = []; foo.concat(bar); } }',
		'let object = {foo: maybe}; if (!Array.isArray(object.foo)) { object = {foo: []}; object.foo.concat(bar); }',
		'let object = {foo: maybe}; if (!Array.isArray(object.foo)) { object["foo"] = []; object.foo.concat(bar); }',
		'const key = "foo"; let object = {foo: maybe}; if (!Array.isArray(object.foo)) { object[key] = []; object.foo.concat(bar); }',
		'let object = {foo: maybe}; if (!Array.isArray(object.foo)) { object[key] = []; object.foo.concat(bar); }',
		'let foo; if (!Array.isArray(foo)) { [foo] = [[]]; foo.concat(bar); }',
		'const object = {foo: maybe}; if (!Array.isArray(object.foo)) { const object = {foo: []}; object.foo.concat(bar); }',
		'if (!Array.isArray(object.foo)) { object.foo = []; object.foo.concat(bar); }',
		'let foo; if (!Array.isArray(foo)) { callbacks.push(() => foo.concat(bar)); }',
		outdent`
			foo.concat(
				// keep
				[1],
				bar,
			)
		`,
		outdent`
			foo.concat(
				// keep
				[1],
			)
		`,
		'foo/* keep */.concat([1], bar)',
		'foo.concat(/* keep */ [1])',
		'foo/* keep */.concat([1])',
		typescript('function foo(array: string[]) { array.concat(item); }'),
		typescript('function foo(array: string[]) { array.concat("item"); }'),
		typescript('(Array(1) as number[]).concat(2);'),
		typescript('(Array(1)!).concat(foo);'),
		typescript('(<number[]>Array(1)).concat(2);'),
		typescript('(Array(1) satisfies number[]).concat(2);'),
		typescript('declare const Items: string[]; Items.concat(item);'),
		typescript('function foo(array: readonly string[]) { array.concat(item); }'),
		typescript('function foo(array: [string, string]) { array.concat(item); }'),
		typescript('function foo(array: Array<string>) { array.concat(item); }'),
		typescript('function foo(array: ReadonlyArray<string>) { array.concat(item); }'),
		typescript('type Strings = string[]; function foo(array: Strings) { array.concat(item); }'),
		typescript('function foo<ArrayType extends string[]>(array: ArrayType) { array.concat(item); }'),
		typescript('interface ApolloLink { concat(next: ApolloLink): ApolloLink; } function foo(value: string[] | ApolloLink) { value.concat(item); }'),
		typescript('import type {Strings} from "./types"; declare const array: Strings; array.concat(item);'),
		typescript('function foo<T>(value: T) { value.concat(item); }'),
		typescript('type ApolloLink = unknown; declare const link: ApolloLink; link.concat(next);'),
		typescript('function foo<ApolloLink>(link: ApolloLink) { link.concat(next); }'),
		typescript('namespace Apollo { export type ApolloLink = unknown; } declare const link: Apollo.ApolloLink; link.concat(next);'),
		typescript('namespace Apollo { export namespace Types { export type ApolloLink = unknown; } } declare const link: Apollo.Types.ApolloLink; link.concat(next);'),
		typeAware('function foo<T>(value: T) { value.concat(item); }'),
		typeAware('type Strings = ReturnType<() => string[]>; declare const array: Strings; array.concat(item);'),
		typeAware('declare function getArray(): string[]; const array = getArray(); array.concat(item);'),
		// Comments inside should prevent autofix
		'[1].concat(/* comment */ 2)',
		outdent`
			[1].concat(
				// eslint-disable-next-line no-restricted-syntax
				[2, 3],
			)
		`,
	],
});

ruleTest({
	valid: [],
	invalid: [
		{
			code: 'function copy() {\r\n  return values.concat([2]);\r\n}',
			output: 'function copy() {\r\n  return [...values, 2];\r\n}',
			errors: [{messageId: 'array-concat'}],
		},
		{
			code: 'render(<div>{values.concat([2])}</div>);',
			output: 'render(<div>{[...values, 2]}</div>);',
			languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
			errors: [{messageId: 'array-concat'}],
		},
		...[
			['(values as number[]).concat([2]);', '[...(values as number[]), 2];'],
			['(<number[]>values).concat([2]);', '[...(<number[]>values), 2];'],
			['(values satisfies number[]).concat([2]);', '[...(values satisfies number[]), 2];'],
			['values!.concat([2], tail);', '[...values!, 2].concat(tail);'],
		].map(([code, output]) => ({
			...typescript(code),
			errors: [{messageId: 'array-concat', suggestions: [{messageId: 'spread', output}]}],
		})),
	],
});

test('fixes chained empty concat calls with no-useless-spread', t => {
	const linter = new Linter();
	const result = linter.verifyAndFix(
		'const a = [].concat([1]).concat([2]);',
		{
			languageOptions: DEFAULT_LANGUAGE_OPTIONS,
			plugins: {unicorn: plugin},
			rules: {
				'unicorn/prefer-spread': 'error',
				'unicorn/no-useless-spread': 'error',
			},
		},
		{filename: 'index.js'},
	);

	t.assert.strictEqual(result.output, 'const a = [1, 2];');
});

// `Array#slice`
ruleTest({
	valid: [
		'String(input).slice();',
		'const value = String(input); value.slice(0);',
		'const value = Uint8Array.from(input); value.slice();',
		'String(input).toSpliced();',
		typescript('function copy(value: string) { return value.slice(); }'),
		typescript('function copy(value: Uint8Array) { return value.slice(0); }'),
		typeAware('type Bytes = Uint8Array; declare const value: Bytes; value.slice();'),
	],
	invalid: [{
		code: 'const value = Array.of(1, 2); value.slice(0);',
		output: 'const value = Array.of(1, 2); [...value];',
		errors: [{messageId: 'array-slice'}],
	}],
});

ruleTest.snapshot({
	valid: [
		'new Array.slice()',
		'slice()',
		'array[slice]()',
		'array.slice',
		'array.slice(1)',
		'array.slice(...[])',
		'array.slice(...[0])',
		'array.slice(0 + 0)',
		'array.slice("")',
		'array.slice(null)',
		'const ZERO = 0;array.slice(ZERO)',
		'array.slice(0, array.length)',
		'array.slice(0, 0)',
		'array.notSlice()',
		// Why would someone write these
		'[...foo].slice()',
		'[foo].slice()',
		// Ignored
		'arrayBuffer.slice()',
		'blob.slice()',
		'buffer.slice()',
		'file.slice()',
		'Foo.slice()',
		'class A {foo() {this.slice()}}',
		'scopeManager?.scopes.slice()',
		'object?.getArray().slice()',
		typescript('object?.array!.slice()'),
		typescript('object?.getArray()!.slice()'),
		'"".slice()',
		// eslint-disable-next-line no-template-curly-in-string
		'`${foo}`.slice()',
		'(a + b).slice()',
		'foo.join().slice()',
		outdent`
			const test = 'foo';
			const copy = test.slice();
		`,
		// TypedArray/ArrayBuffer constructors - spreading doesn't work or changes type
		'new ArrayBuffer(10).slice()',
		'new ArrayBuffer(10).slice(0)',
		'new SharedArrayBuffer(10).slice()',
		'new SharedArrayBuffer(10).slice(0)',
		'new Int8Array([1, 2, 3]).slice()',
		'new Int8Array([1, 2, 3]).slice(0)',
		'new Uint8Array([10, 20, 30, 40, 50]).slice()',
		'new Uint8Array([10, 20, 30, 40, 50]).slice(0)',
		'new Uint8ClampedArray([1, 2, 3]).slice()',
		'new Int16Array([1, 2, 3]).slice()',
		'new Uint16Array([1, 2, 3]).slice()',
		'new Int32Array([1, 2, 3]).slice()',
		'new Uint32Array([1, 2, 3]).slice()',
		'new Float16Array([1, 2, 3]).slice()',
		'new Float32Array([1, 2, 3]).slice()',
		'new Float64Array([1, 2, 3]).slice()',
		'new BigInt64Array([1n, 2n, 3n]).slice()',
		'new BigUint64Array([1n, 2n, 3n]).slice()',
	],
	invalid: [
		'array.slice()',
		'array.slice().slice()',
		'array.slice(1).slice()',
		'array.slice().slice(1)',
		'const copy = array.slice()',
		'(( (( (( array )).slice ))() ))',
		'(scopeManager?.scopes).slice()',
		typescript('(object?.array as string[]).slice()'),
		// Semicolon
		outdent`
			bar()
			foo.slice()
		`,
		'array.slice(0)',
		'array.slice(0b0)',
		'array.slice(0.00)',
		'array.slice(0.00, )',
		'(/* comment */ array).slice()',
		// Comments inside should prevent autofix
		'array.slice(/* comment */)',
	],
});

const constTypeParameterCode = outdent`
	const WORDS = ['a', 'b'] as const;

	declare const withDefaults: <const T>(defaults: T) => T;

	withDefaults({words: WORDS.slice()}).words.push('a');
`;

ruleTest({
	valid: [],
	invalid: [
		{
			...typescript('use(array.slice());'),
			filename: 'file.js',
			output: 'use([...array]);',
			errors: [{messageId: 'array-slice'}],
		},
		{
			code: '<script setup>use(array.slice());</script>',
			filename: 'file.vue',
			languageOptions: {parser: parsers.vue},
			output: '<script setup>use([...array]);</script>',
			errors: [{messageId: 'array-slice'}],
		},
	],
});

ruleTest({
	valid: [],
	invalid: [typescript, typeAware].map(createTestCase => ({
		...createTestCase(constTypeParameterCode),
		errors: [
			{
				messageId: 'array-slice',
				suggestions: [
					{
						messageId: 'spread',
						output: constTypeParameterCode.replace('WORDS.slice()', '[...WORDS]'),
					},
				],
			},
		],
	})),
});

ruleTest({
	valid: [],
	invalid: [{
		code: `<script setup lang="ts">\n${constTypeParameterCode}\n</script>`,
		filename: 'file.vue',
		languageOptions: {parser: parsers.vue, parserOptions: {parser: typescriptEslintParser}},
		errors: [{
			messageId: 'array-slice',
			suggestions: [{
				messageId: 'spread',
				output: `<script setup lang="ts">\n${constTypeParameterCode.replace('WORDS.slice()', '[...WORDS]')}\n</script>`,
			}],
		}],
	}],
});

ruleTest({
	valid: [],
	invalid: [typescript, typeAware].flatMap(createTestCase => [
		'const WORDS = [\'a\', \'b\'] as const; const defaults = {words: WORDS.slice()} as const; defaults.words.push(\'a\');',
		outdent`
			const WORDS = ['a', 'b'] as const;
			declare function copy(words: ['a', 'b']): readonly ['a', 'b'];
			declare function copy(words: ('a' | 'b')[]): ('a' | 'b')[];
			copy(WORDS.slice()).push('a');
		`,
	].map(code => ({
		...createTestCase(code),
		errors: [{
			messageId: 'array-slice',
			suggestions: [{messageId: 'spread', output: code.replace('WORDS.slice()', '[...WORDS]')}],
		}],
	}))),
});

// Array literals can receive different inference through contextual typing or const assertions.
ruleTest.snapshot({
	valid: [],
	invalid: [
		...[
			'use(array.slice())',
			'use(array.slice(0))',
			'use(array.toSpliced())',
			'use(Array.from(array))',
			'use(array.concat())',
			'use(array.concat([item]))',
			'new Box({words: array.slice()})',
			'use({nested: [{words: (array.slice())}]})',
			'use({...array.slice()})',
			'use([...array.slice()])',
			'use(condition ? array.slice() : [])',
			'use(condition && array.slice())',
			'use(array.slice() as string[])',
			'use(array.slice() satisfies string[])',
			'use(array.slice()!)',
			'use((object?.array as string[]).slice())',
			'use((/* keep */ array).slice())',
			'use(array.slice(/* keep */))',
			'use(array.concat([item], unknown))',
			'const copy = array.slice()',
			'use(() => array.slice())',
			'use(function () { return array.slice(); })',
			'use({method() { return array.slice(); }})',
			'use(array.slice().length)',
		].map(code => typescript(code)),
		'use({words: array.slice()})',
		{
			code: 'use(array.slice())',
			filename: 'file.ts',
		},
		...[
			'array.slice(0)',
			'array.toSpliced()',
			'Array.from(array)',
			'array.concat()',
		].map(expression => typeAware(`declare const array: string[]; declare function use<const Type>(value: Type): Type; use({words: ${expression}});`)),
		typeAware('declare const array: string[]; declare function use(value: {words: string[]}): void; use({words: array.slice()});'),
		typeAware('declare const array: string[]; declare function use<Type>(value: Type): Type; use({words: array.slice()});'),
		typeAware('declare const array: string[]; declare function use<const Type>(value: Type): Type; use<string[]>(array.slice());'),
		typeAware('declare const array: string[]; declare function use<const Type extends readonly string[]>(value: Type): Type; use(array.slice());'),
		typeAware('declare const array: string[]; declare function use(value: string[]): void; declare function use<const Type>(value: Type): Type; use(array.slice());'),
		typeAware('declare const array: string[]; declare class Box<const Type> { constructor(value: Type); } new Box({words: array.slice()});'),
		typeAware('declare const array: string[]; declare class Box { constructor(value: string[]); } new Box(array.slice());'),
		typeAware('declare const array: string[]; declare const use: any; use(array.slice());'),
		typeAware('declare const array: string[]; missing(array.slice());'),
		typeAware(outdent`
			import {withDefaults} from './test/fixtures/prefer-spread/const-type-parameter.js';
			const WORDS = ['a', 'b'] as const;
			withDefaults({words: WORDS.slice()}).words.push('a');
		`),
		typeAware(outdent`
			import {identity} from './test/fixtures/prefer-spread/const-type-parameter.js';
			const words = ['a', 'b'] as const;
			identity({words: words.slice()}).words.push('a');
		`),
	],
});

// Typed unannotated initializers retain autofixes when their array element types match.
ruleTest({
	valid: [],
	invalid: [
		['array.slice()', 'array-slice'],
		['array.slice(0)', 'array-slice'],
		['array.toSpliced()', 'array-to-spliced'],
		['Array.from(array)', 'array-from'],
		['array.concat()', 'array-concat'],
	].flatMap(([expression, messageId]) => [
		'declare const array: string[];',
		'const array = [\'a\', \'b\'] as const;',
	].map(declaration => ({
		...typeAware(`${declaration} const copy = ${expression};`),
		output: `${declaration} const copy = [...array];`,
		errors: [{messageId}],
	}))),
});

ruleTest({
	valid: [],
	invalid: [
		{
			...typeAware('declare const array: string[]; const copy = Array.from<string>(array);'),
			output: 'declare const array: string[]; const copy = [...array];',
			errors: [{messageId: 'array-from'}],
		},
		{
			...typeAware('declare const array: \'a\'[]; const copy = Array.from<string>(array); copy.push(\'b\');'),
			errors: [{
				messageId: 'array-from',
				suggestions: [{
					messageId: 'spread',
					output: 'declare const array: \'a\'[]; const copy = [...array]; copy.push(\'b\');',
				}],
			}],
		},
		{
			...typeAware('declare function getArray<Type>(): Type[]; const copy = Array.from<string>(getArray()); copy[0].toUpperCase();'),
			errors: [{
				messageId: 'array-from',
				suggestions: [{
					messageId: 'spread',
					output: 'declare function getArray<Type>(): Type[]; const copy = [...getArray()]; copy[0].toUpperCase();',
				}],
			}],
		},
		{
			...typeAware('declare const array: string[]; const copy = array.slice(/* keep */);'),
			errors: [{messageId: 'array-slice'}],
		},
		{
			...typeAware('declare const array: string[]; const copy = (/* keep */ array).slice();'),
			output: 'declare const array: string[]; const copy = [...(/* keep */ array)];',
			errors: [{messageId: 'array-slice'}],
		},
	],
});

test('preserves compiling TypeScript copies and their inferred types', t => {
	const code = outdent`
		const words = ['a', 'b'] as const;
		const copySlice = words.slice();
		const copySliceZero = words.slice(0);
		const copyFrom = Array.from(words);
		const copyConcat = words.concat();
		declare const optionalTuple: [first?: string];
		const copyOptionalTuple = optionalTuple.slice();
		copyOptionalTuple.push(undefined);
		const copyWide = Array.from<string>(words);
		copyWide.push('c');
		declare function getArray<Type>(): Type[];
		const copyInferred = Array.from<string>(getArray());
		copyInferred[0].toUpperCase();
	`;
	const {filename, languageOptions} = typeAware(code);
	const options = {
		strict: true,
		noEmit: true,
		types: [],
		skipLibCheck: true,
		target: typescriptCompiler.ScriptTarget.ESNext,
		lib: ['lib.esnext.d.ts'],
	};
	const getProgram = source => {
		const host = typescriptCompiler.createCompilerHost(options);
		const {getSourceFile} = host;
		host.getSourceFile = (name, ...arguments_) => name === filename
			? typescriptCompiler.createSourceFile(name, source, options.target, true)
			: getSourceFile(name, ...arguments_);
		return typescriptCompiler.createProgram([filename], options, host);
	};

	const linter = new Linter();
	const result = linter.verifyAndFix(code, {
		files: ['**/*.ts'],
		languageOptions,
		plugins: {unicorn: plugin},
		rules: {'unicorn/prefer-spread': 'error'},
	}, {filename});

	t.assert.strictEqual(result.fixed, true);
	t.assert.strictEqual(result.output, code
		.replace('words.slice()', '[...words]')
		.replace('words.slice(0)', '[...words]')
		.replace('Array.from(words)', '[...words]')
		.replace('words.concat()', '[...words]')
		.replace('optionalTuple.slice()', '[...optionalTuple]'));
	t.assert.strictEqual(result.messages.length, 2);
	for (const message of result.messages) {
		t.assert.strictEqual(message.messageId, 'array-from');
		t.assert.strictEqual(message.fix, undefined);
	}

	const copyTypes = [];
	for (const source of [code, result.output]) {
		const program = getProgram(source);
		t.assert.deepStrictEqual(typescriptCompiler.getPreEmitDiagnostics(program), []);
		const checker = program.getTypeChecker();
		const declarations = program.getSourceFile(filename).statements
			.filter(statement => typescriptCompiler.isVariableStatement(statement))
			.flatMap(statement => statement.declarationList.declarations);
		copyTypes.push(declarations
			.filter(declaration => declaration.name.getText().startsWith('copy'))
			.map(declaration => checker.typeToString(checker.getTypeAtLocation(declaration))));
	}

	t.assert.strictEqual(copyTypes[0].length, 7);
	t.assert.deepStrictEqual(copyTypes[1], copyTypes[0]);
	for (const [index, diagnosticCode] of [2345, 2571].entries()) {
		const [suggestion] = result.messages[index].suggestions;
		const {range, text} = suggestion.fix;
		const [start, end] = range;
		const suggestedOutput = result.output.slice(0, start) + text + result.output.slice(end);
		t.assert.deepStrictEqual(typescriptCompiler.getPreEmitDiagnostics(getProgram(suggestedOutput)).map(diagnostic => diagnostic.code), [diagnosticCode]);
	}
});

ruleTest.snapshot({
	valid: [],
	invalid: [
		typeAware('function copy<Type>(array: Type[]) { const result = array.slice(); return result; }'),
		typeAware('declare const array: readonly string[]; let copy = ((array).slice());'),
		typeAware('const array = [] as const; const copy = array.slice();'),
		typeAware('declare const array: string[]; const copy: readonly string[] = array.slice();'),
		typeAware('declare const array: string[]; const [copy] = array.slice();'),
		typeAware('declare const array: string[] | number[]; const copy = array.slice();'),
		typeAware('declare const array: any; const copy = array.slice();'),
		typeAware('declare const array: (\'a\' | \'b\')[]; const copy = array.concat(\'a\');'),
		typeAware('declare const array: (\'a\' | \'b\')[]; const copy = array.concat(\'a\', unknown);'),
		typeAware('const copy = Array.from([]);'),
		typeAware('const copy = Array.from(([] as never[]));'),
		typeAware('const copy = [1, 2].concat();'),
		typeAware('declare const array: string[]; const copy = array.slice() as const;'),
		typescript('declare const array: string[]; const copy = array.slice();'),
	],
});

// `Array#toSpliced`
ruleTest.snapshot({
	valid: [
		'new Array.toSpliced()',
		'toSpliced()',
		'array[toSpliced]()',
		'array.toSpliced',
		'array.toSpliced(0)',
		'array.toSpliced(...[])',
		'array.toSpliced(...[0])',
		'array.toSpliced(0 + 0)',
		'array.toSpliced("")',
		'array.toSpliced(null)',
		'const ZERO = 0;array.toSpliced(0, ZERO)',
		'array.toSpliced(0, array.length)',
		'array.toSpliced(0, 0)',
		'array.notToSpliced()',
		// A string has no `toSpliced()`, so spreading it would turn a `TypeError` into an array
		'"".toSpliced()',
		'"abc".toSpliced()',
		'`abc`.toSpliced()',
		// Why would someone write these
		'[...foo].toSpliced()',
		'[foo].toSpliced()',
		'array.toSpliced(100, 0)',
		'array.toSpliced(-1, 0)',
		'object?.array.toSpliced()',
		typescript('object?.array!.toSpliced()'),
		typescript('object?.getArray()!.toSpliced()'),
	],
	invalid: [
		'array.toSpliced()',
		'array.toSpliced().toSpliced()',
		'const copy = array.toSpliced()',
		'(( (( (( array )).toSpliced ))() ))',
		'(object?.array).toSpliced()',
		typescript('(object?.array as string[]).toSpliced()'),
		// Semicolon
		outdent`
			bar()
			foo.toSpliced()
		`,
		// Comments inside should prevent autofix
		'array.toSpliced(/* comment */)',
	],
});

// `String#split('')`
ruleTest.snapshot({
	valid: [
		'new foo.split("")',
		'split("")',
		'string[split]("")',
		'string.split',
		'string.split(1)',
		'string.split(..."")',
		'string.split(...[""])',
		'string.split("" + "")',
		'string.split(0)',
		'string.split(false)',
		'string.split(undefined)',
		'string.split(0n)',
		'string.split(null)',
		'string.split(/""/)',
		'string.split(``)',
		'const EMPTY_STRING = ""; string.split(EMPTY_STRING)',
		'string.split("", limit)',
		'"".split(string)',
		'string.split()',
		'string.notSplit("")',
		'const notString = 0; notString.split("")',
		'"string".split("")',
		'"string".split(\'\')',
		'unknown.split("")',
		'const characters = "string".split("")',
		'(( (( (( "string" )).split ))( (("")) ) ))',
		outdent`
			bar()
			foo.split("")
		`,
		'"🦄".split("")',
		'const {length} = "🦄".split("")',
		'"string".split(/* comment */ "")',
		'unknown.split(/* comment */ "")',
		typescript('const text: string = value; text.split("")'),
	],
	invalid: [],
});

// Spreading a typed array converts it to a plain array
ruleTest({
	valid: [
		'new Uint8Array([10, 20, 30, 40, 50]).toSpliced()',
		'new Uint8Array(3).toSpliced()',
		'Uint8Array.from([1, 2, 3]).slice()',
		'Uint8Array.of(1, 2).slice()',
		'Float64Array.from([1]).slice()',
		'new Uint8Array(3).slice()',
	],
	invalid: [
		{
			code: 'items.toSpliced()',
			output: '[...items]',
			errors: 1,
		},
	],
});

// `Array.from()` accepts a non-iterable, spreading one throws
ruleTest({
	valid: [
		'const a = Array.from(5);',
		'const a = Array.from(null);',
		'const a = Array.from(true);',
		'const a = Array.from(1n);',
	],
	invalid: [
		{
			code: 'const a = Array.from(\'abc\');',
			output: 'const a = [...\'abc\'];',
			errors: 1,
		},
	],
});

// `.slice()` and `.toSpliced()` only exist on an array, so a receiver known not to be one must not be spread
ruleTest({
	valid: [
		// `super` is not a value, `[...super]` does not parse
		'class A extends Array { b() { return super.slice(); } }',
		'class A extends Array { b() { return super.concat(1); } }',
		'class A extends Array { b() { return super.toSpliced(); } }',
		'class A { b() { return super.slice(); } }',
		typeAware('class A extends Array<number> { sliceCopy() { return super.slice(); } splicedCopy() { return super.toSpliced(); } concatCopy() { return super.concat([]); } }'),
		'new Set([1, 2]).slice();',
		'const set = new Set([1, 2]); set.slice();',
		'const map = new Map(); map.slice();',
		'const set = new Set([1, 2]); set.toSpliced();',
		'const set = new Set([1, 2]); set.concat(1);',
	],
	invalid: [
		{
			code: 'const array = [1, 2]; array.slice();',
			output: 'const array = [1, 2]; [...array];',
			errors: 1,
		},
		{
			code: 'const array = [1, 2]; array.toSpliced();',
			output: 'const array = [1, 2]; [...array];',
			errors: 1,
		},
		// A `const` initialized with itself must not be resolved forever
		{
			code: 'const a = a; a.slice();',
			output: 'const a = a; [...a];',
			errors: 1,
		},
		{
			code: 'const a = b, b = a; a.slice();',
			output: 'const a = b, b = a; [...a];',
			errors: 1,
		},
	],
});

// How the `.concat()` receiver is known to be an array or not
ruleTest.snapshot({
	valid: [
		'import {Buffer} from "buffer"; Buffer.concat(list).concat(other);',
		typescript('class Foo {} function foo(value: Foo) { value.concat(other); }'),
		typescript('import {ApolloLink as Link} from "@apollo/client"; function foo(link: Link) { link.concat(next); }'),
		typescript('import * as apollo from "@apollo/client"; function foo(link: apollo.ApolloLink) { link.concat(next); }'),
		typescript('function foo(value: keyof Foo) { value.concat(other); }'),
		typeAware('declare const value: string | number; value.concat(other);'),
		typeAware('declare const value: {a: 1} & {b: 2}; value.concat(other);'),
		typeAware('declare const value: Set<number>; value.concat(other);'),
		'if (Array.isArray(object[key])) {} else { object[key].concat(value); }',
		'function foo() { if (!Array.isArray(this)) { this.concat(value); } }',
		'if (!Array.isArray(foo)) { let bar; foo.concat(value); }',
		'const array = []; for (const item of items[array.length]) array.push(item);',
	],
	invalid: [
		typescript('import Link from "link"; function foo(link: Link) { link.concat(next); }'),
		typescript('const Foo = 1; function foo(value: Foo) { value.concat(other); }'),
		typescript('function foo(value: string[] | number[]) { value.concat(other); }'),
		typescript('function foo(value: string[] & Foo) { value.concat(other); }'),
		typescript('function foo(value: Foo.Bar) { value.concat(other); }'),
		typescript('function foo(link: Unknown.ApolloLink) { link.concat(next); }'),
		typescript('type A = B; type B = A; function foo(value: A) { value.concat(other); }'),
		typeAware('declare const value: any; value.concat(other);'),
		typeAware('declare const value: string[] | number[]; value.concat(other);'),
		typeAware('function foo<T>(value: string[] | T) { value.concat(other); }'),
		typeAware('declare const value: string[] | string; value.concat(other);'),
		typeAware('function foo<T extends string[]>(value: T) { value.concat(other); }'),
		typeAware('declare const value: string[] & {foo: 1}; value.concat(other);'),
		// `T` can be an array
		typeAware('function foo<T>(value: T & {foo: 1}) { value.concat(other); }'),
		'if (Array.isArray(other)) {} else { value.concat(other); }',
		'if (!Array.isArray(foo)) { const {bar} = baz; foo.concat(value); }',
		'if (Array.isArray(foo)) { foo.concat(value); } else {}',
	],
});

ruleTest({
	valid: [
		typescript('type Value = string; type Alias = Value; { type Value = number[]; function f(value: Alias) { return value.concat("x"); } }'),
	],
	invalid: [{
		...typescript('type Value = number[]; type Alias = Value; { type Value = Alias; function f(value: Value) { return value.concat("x"); } }'),
		errors: [{
			messageId: 'array-concat',
			suggestions: [{messageId: 'spread', output: 'type Value = number[]; type Alias = Value; { type Value = Alias; function f(value: Value) { return [...value, "x"]; } }'}],
		}],
	}],
});

ruleTest({
	valid: [
		typescript('type Value = string; const value: Value = source; { type Value = number[]; value.concat("x"); }'),
	],
	invalid: [{
		...typescript('type Value = number[]; const value: Value = source; { type Value = string; value.concat("x"); }'),
		errors: [{
			messageId: 'array-concat',
			suggestions: [{messageId: 'spread', output: 'type Value = number[]; const value: Value = source; { type Value = string; [...value, "x"]; }'}],
		}],
	}],
});
