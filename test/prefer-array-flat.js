import outdent from 'outdent';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test.typescript({
	valid: [],
	invalid: [
		['const rows = [[1], [2]]; const values = rows.flatMap<number | string>(row => row); values.push("x");', 'Array#flatMap()'],
		['const rows = [[1], [2]]; const values = rows.reduce<Array<number | string>>((all, row) => all.concat(row), []); values.push("x");', 'Array#reduce()'],
		['const rows = [[1], [2]]; const values = rows.flatMap((row): (number | string)[] => row); values.push("x");', 'Array#flatMap()'],
		['const rows = [[1], [2]]; const values = rows.reduce((all: (number | string)[], row) => all.concat(row), []); values.push("x");', 'Array#reduce()'],
	].map(([code, description]) => ({code, errors: [{messageId: 'prefer-array-flat', data: {description}}]})),
});

for (const languageOptions of [
	{},
	{parser: parsers.typescript},
	{parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [
			'/** @returns {Uint8Array} */ function read() { return source; } read().reduce((left, right) => left.concat(right), []);',
			'/** @param {Set<Array<number>>} values */ function run(values) { return values.reduce((left, right) => left.concat(right), []); }',
			'/** @type {Map<number, number[]>} */ const values = source; const alias = values; [].concat(...alias);',
			'/** @param {() => string} read */ function run(read) { return _.flatten(read()); }',
			'/** @type {Set<number>} */ const values = []; values.flatMap(value => value);',
		].map(code => ({code, filename: 'file.ts'})),
		invalid: [
			...[
				[
					'/** @param {Array<Array<number>>} values */ function run(values) { return values?.reduce((left, right) => left.concat(right), []); }',
					'/** @param {Array<Array<number>>} values */ function run(values) { return values?.flat(); }',
					'Array#reduce()',
				],
				[
					'/** @param {() => ReadonlyArray<number[]>} read */ function run(read) { return Array.prototype.concat.apply([], read()); }',
					'/** @param {() => ReadonlyArray<number[]>} read */ function run(read) { return read().flat(); }',
					'Array.prototype.concat()',
				],
				[
					'/** @type {Array<number[]>} */ const values = source; const alias = values; alias.flatMap(value => value);',
					'/** @type {Array<number[]>} */ const values = source; const alias = values; alias.flat();',
					'Array#flatMap()',
				],
				[
					'/** @param {Array<number[]> | Set<number[]>} values */ function run(values) { return _.flatten(values); }',
					'/** @param {Array<number[]> | Set<number[]>} values */ function run(values) { return values.flat(); }',
					'_.flatten()',
				],
				[
					'/** @returns {unknown} */ function read() { return source; } [].concat(...read());',
					'/** @returns {unknown} */ function read() { return source; } read().flat();',
					'[].concat()',
				],
			].map(([code, output, description]) => ({
				code, output, filename: 'file.ts', errors: [{messageId: 'prefer-array-flat', data: {description}}],
			})),
			{
				code: '/** @param {Array<number[]>} values */ function run(values) { return values.flatMap(/* keep */ value => value); }',
				filename: 'file.ts',
				errors: [{messageId: 'prefer-array-flat', data: {description: 'Array#flatMap()'}}],
			},
		],
	});
}

for (const languageOptions of [
	{parser: parsers.typescript},
	{parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [{
			code: '/** @param {Array<number[]>} values */ function run(values: Uint8Array) { return _.flatten(values); }',
			filename: 'file.ts',
		}],
		invalid: [{
			code: '/** @param {Set<number[]>} values */ function run(values: number[][]) { return _.flatten(values); }',
			output: '/** @param {Set<number[]>} values */ function run(values: number[][]) { return values.flat(); }',
			filename: 'file.ts',
			errors: [{messageId: 'prefer-array-flat', data: {description: '_.flatten()'}}],
		}],
	});
}

// `array.flatMap(x => x)`
test.snapshot({
	valid: [
		// A receiver known not to be an array cannot be `.flat()`ed
		'_.flatten(1)',
		'_.flatten(1.)',
		'_.flatten(1.0)',
		'_.flatten(.1)',
		'_.flatten(+1)',
		'_.flatten(-1)',
		'_.flatten(1n)',
		'_.flatten("a")',
		'_.flatten(`a`)',
		'_.flatten({})',
		'_.flatten(new Uint8Array())',
		'_.flatten(new Set())',
		'_.flatten(new Map())',
		'_.flatten(new WeakSet())',
		'_.flatten(new WeakMap())',
		'_.flatten(new ArrayBuffer())',
		'_.flatten(new DataView(new ArrayBuffer()))',
		'_.flatten(function () {})',
		'_.flatten(function named() {})',
		'_.flatten(async function () {})',
		'_.flatten(() => {})',
		'_.flatten(async function* () {})',
		'_.flatten(class {})',
		'_.flatten(new (class {})())',
		'_.flatten(new Blob())',
		'[].concat(...new Set([[1], [2]]))',
		'Array.prototype.concat.apply([], .1)',
		'Array.prototype.concat.apply([], 1.0)',
		'array.flatMap',
		'new array.flatMap(x => x)',
		'flatMap(x => x)',
		'array.notFlatMap(x => x)',
		'array[flatMap](x => x)',
		'array.flatMap(x => x, thisArgument)',
		'array.flatMap(...[x => x])',
		'array.flatMap(function (x) { return x; })', // Can be detected
		'array.flatMap(async x => x)',
		'array.flatMap(function * (x) { return x;})',
		'array.flatMap(() => x)',
		'array.flatMap((x, y) => x)',
		'array.flatMap((x) => { return x; })', // Can be detected
		'array.flatMap(x => y)',
	],
	invalid: [
		'array.flatMap(x => x)',
		'array?.flatMap(x => x)',
		'function foo(){return[].flatMap(x => x)}',
		'foo.flatMap(x => x)instanceof Array',
	],
});

test({
	valid: [
		outdent`
			const randomObject = {
				flatMap(function_) {
					function_();
				},
			};
			randomObject.flatMap(x => x);
		`,
		'Effects.flatMap(x => x)',
		outdent`
			const effects = {
				flatMap(function_) {
					function_();
				},
			};
			effects.flatMap(x => x);
		`,
		'const effects = new Set(); effects.flatMap(x => x);',
		'const mapping = new Map(); mapping.flatMap(x => x);',
		'const text = ""; text.flatMap(x => x);',
		'const handler = () => {}; handler.flatMap(x => x);',
		'const collection = new Foo(); collection.flatMap(x => x);',
		// A PascalCase receiver is only flattened when it is a known array
		'const Items = getItems(); Items.flatMap(x => x);',
		'const Items = new Set(); Items.flatMap(x => x);',
		'const Items = new lib.Array(); Items.flatMap(x => x);',
	],
	invalid: [
		{
			code: 'array.flatMap((x) => x)',
			output: 'array.flat()',
			errors: 1,
		},
		{
			code: 'Foo.bar.flatMap(x => x)',
			output: 'Foo.bar.flat()',
			errors: 1,
		},
		{
			code: 'const values = getValues(); values.flatMap(x => x);',
			output: 'const values = getValues(); values.flat();',
			errors: 1,
		},
		{
			code: 'const values = []; values.flatMap(x => x);',
			output: 'const values = []; values.flat();',
			errors: 1,
		},
		{
			// A `let` binding is not resolved, so the `Set` is not recognized as a non-array.
			code: 'let effects = new Set(); effects.flatMap(x => x);',
			output: 'let effects = new Set(); effects.flat();',
			errors: 1,
		},
		{
			code: 'const Items = []; Items.flatMap(x => x);',
			output: 'const Items = []; Items.flat();',
			errors: 1,
		},
		{
			code: outdent`
				for (const value of values) {
					value.flatMap(x => x);
				}
			`,
			output: outdent`
				for (const value of values) {
					value.flat();
				}
			`,
			errors: 1,
		},
		{
			code: 'const Items = new Array(); Items.flatMap(x => x);',
			output: 'const Items = new Array(); Items.flat();',
			errors: 1,
		},
	],
});

// `array.reduce((a, b) => a.concat(b), [])`
test.snapshot({
	valid: [
		'new array.reduce((a, b) => a.concat(b), [])',
		'array.reduce',
		'reduce((a, b) => a.concat(b), [])',
		'array[reduce]((a, b) => a.concat(b), [])',
		'array.notReduce((a, b) => a.concat(b), [])',
		'array.reduce((a, b) => a.concat(b), [], EXTRA_ARGUMENT)',
		'array.reduce((a, b) => a.concat(b), NOT_EMPTY_ARRAY)',
		'array.reduce((a, b, extraParameter) => a.concat(b), [])',
		'array.reduce((a,) => a.concat(b), [])',
		'array.reduce(() => a.concat(b), [])',
		'array.reduce((a, b) => {return a.concat(b); }, [])', // Can be detected
		'array.reduce(function (a, b) { return a.concat(b); }, [])', // Can be detected
		'array.reduce((a, b) => b.concat(b), [])',
		'array.reduce((a, b) => a.concat(a), [])',
		'array.reduce((a, b) => b.concat(a), [])',
		'array.reduce((a, b) => a.notConcat(b), [])',
		'array.reduce((a, b) => a.concat, [])',
		'array.reduce((a, b) => Iterator.concat(a, b), [])',
		// The replacement calls `flat()`, so a receiver known not to be an array is skipped
		{
			code: 'function f(foo: Set<number[]>) { foo.reduce((a, b) => a.concat(b), []); }',
			languageOptions: {parser: parsers.typescript},
		},
		// A typed array has `reduce()` but no `flat()`, so it must be skipped too, in both spellings
		{
			code: 'function f(foo: Uint8Array) { foo.reduce((a, b) => a.concat(b), []); }',
			languageOptions: {parser: parsers.typescript},
		},
		'const foo = new Uint8Array(); foo.reduce((a, b) => a.concat(b), []);',
		// A string is not an array either, and has no `reduce()` to begin with
		{
			code: 'function f(foo: string) { foo.reduce((a, b) => a.concat(b), []); }',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		'array.reduce((a, b) => a.concat(b), [])',
		'array?.reduce((a, b) => a.concat(b), [])',
		'function foo(){return[].reduce((a, b) => a.concat(b), [])}',
		'function foo(){return[]?.reduce((a, b) => a.concat(b), [])}',
		// A receiver known to be an array must still be reported
		{
			code: 'function f(foo: number[][]) { foo.reduce((a, b) => a.concat(b), []); }',
			languageOptions: {parser: parsers.typescript},
		},
	],
});

// `array.reduce((a, b) => [...a, ...b], [])`
test.snapshot({
	valid: [
		'new array.reduce((a, b) => [...a, ...b], [])',
		'array[reduce]((a, b) => [...a, ...b], [])',
		'reduce((a, b) => [...a, ...b], [])',
		'array.notReduce((a, b) => [...a, ...b], [])',
		'array.reduce((a, b) => [...a, ...b], [], EXTRA_ARGUMENT)',
		'array.reduce((a, b) => [...a, ...b], NOT_EMPTY_ARRAY)',
		'array.reduce((a, b, extraParameter) => [...a, ...b], [])',
		'array.reduce((a,) => [...a, ...b], [])',
		'array.reduce(() => [...a, ...b], [])',
		'array.reduce((a, b) => {return [...a, ...b]; }, [])', // Can be detected
		'array.reduce(function (a, b) { return [...a, ...b]; }, [])', // Can be detected
		'array.reduce((a, b) => [...b, ...b], [])',
		'array.reduce((a, b) => [...a, ...a], [])',
		'array.reduce((a, b) => [...b, ...a], [])',
		'array.reduce((a, b) => [a, ...b], [])',
		'array.reduce((a, b) => [...a, b], [])',
		'array.reduce((a, b) => [a, b], [])',
		'array.reduce((a, b) => [...a, ...b, c], [])',
		'array.reduce((a, b) => [...a, ...b,,], [])',
		'array.reduce((a, b) => [,...a, ...b], [])',
		'array.reduce((a, b) => [, ], [])',
		'array.reduce((a, b) => [, ,], [])',
		// Spreading every element is not `.flat()`: `['ab'].reduce((a, b) => [...a, ...b], [])` is `['a', 'b']`
		'array.reduce((a, b) => [...a, ...b], [])',
		'array.reduce((a, b) => [...a, ...b,], [])',
		'function foo(){return[].reduce((a, b) => [...a, ...b,], [])}',
		{
			code: 'function f(foo: number[][]) { foo.reduce((a, b) => [...a, ...b], []); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'function f(foo: Set<number[]>) { foo.reduce((a, b) => [...a, ...b], []); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'function f(foo: Uint8Array) { foo.reduce((a, b) => [...a, ...b], []); }',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [],
});

// Plain `[].concat(value)` normalization
test.snapshot({
	valid: [
		'[].concat',
		'new [].concat(array)',
		'[][concat](array)',
		'[].notConcat(array)',
		'[,].concat(array)',
		'({}).concat(array)',
		'[].concat()',
		'[].concat(array, EXTRA_ARGUMENT)',
		'[]?.concat(array)',
		'[].concat?.(array)',
		'[].concat(maybeArray)',
		'[].concat( ((0, maybeArray)) )',
		'[].concat( ((maybeArray)) )',
		'[].concat( [foo] )',
		'[].concat( [[foo]] )',
		'function foo(){return[].concat(maybeArray)}',
	],
	invalid: [],
});

// `[].concat(...array)`
test.snapshot({
	valid: [
		'new [].concat(...array)',
		'[][concat](...array)',
		'[].notConcat(...array)',
		'[,].concat(...array)',
		'({}).concat(...array)',
		'[].concat(...array, EXTRA_ARGUMENT)',
		'[]?.concat(...array)',
		'[].concat?.(...array)',
	],
	invalid: [
		'[].concat(...array)',
		'[].concat(...(( array )))',
		'[].concat(...(( [foo] )))',
		'[].concat(...(( [[foo]] )))',
		'function foo(){return[].concat(...array)}',
		'class A extends[].concat(...array){}',
		'const A = class extends[].concat(...array){}',
	],
});

// - `[].concat.apply([], array)`
// - `[].concat.call([], ...array)`
test.snapshot({
	valid: [
		'new [].concat.apply([], array)',
		'[].concat.apply',
		'[].concat.apply([], ...array)',
		'[].concat.apply([], array, EXTRA_ARGUMENT)',
		'[].concat.apply([])',
		'[].concat.apply(NOT_EMPTY_ARRAY, array)',
		'[].concat.apply([,], array)',
		'[,].concat.apply([], array)',
		'[].concat[apply]([], array)',
		'[][concat].apply([], array)',
		'[].concat.notApply([], array)',
		'[].notConcat.apply([], array)',
		'[].concat.apply?.([], array)',
		'[].concat?.apply([], array)',
		'[]?.concat.apply([], array)',
		'[].concat.call([], maybeArray)',
		'[].concat.call([], ((0, maybeArray)))',
		'[].concat.call([], ((maybeArray)))',
		'[].concat.call([], [foo])',
		'[].concat.call([], [[foo]])',
	],
	invalid: [
		'[].concat.apply([], array)',
		'[].concat.apply([], ((0, array)))',
		'[].concat.apply([], ((array)))',
		'[].concat.apply([], [foo])',
		'[].concat.apply([], [[foo]])',

		'[].concat.call([], ...array)',
		'[].concat.call([], ...((0, array)))',
		'[].concat.call([], ...((array)))',
		'[].concat.call([], ...[foo])',
		'[].concat.call([], ...[[foo]])',

		'function foo(){return[].concat.call([], ...array)}',
	],
});

// - `Array.prototype.concat.apply([], array)`
// - `Array.prototype.concat.call([], ...array)`
test.snapshot({
	valid: [
		'new Array.prototype.concat.apply([], array)',
		'Array.prototype.concat.apply',
		'Array.prototype.concat.apply([], ...array)',
		'Array.prototype.concat.apply([], array, EXTRA_ARGUMENT)',
		'Array.prototype.concat.apply([])',
		'Array.prototype.concat.apply(NOT_EMPTY_ARRAY, array)',
		'Array.prototype.concat.apply([,], array)',
		'Array.prototype.concat[apply]([], array)',
		'Array.prototype[concat].apply([], array)',
		'Array[prototype].concat.apply([], array)',
		'Array.prototype.concat.notApply([], array)',
		'Array.prototype.notConcat.apply([], array)',
		'Array.notPrototype.concat.apply([], array)',
		'NotArray.prototype.concat.apply([], array)',
		'Array.prototype.concat.apply?.([], array)',
		'Array.prototype.concat?.apply([], array)',
		'Array.prototype?.concat.apply([], array)',
		'Array?.prototype.concat.apply([], array)',
		'object.Array.prototype.concat.apply([], array)',
		'Array.prototype.concat.call([], maybeArray)',
		'Array.prototype.concat.call([], ((0, maybeArray)))',
		'Array.prototype.concat.call([], ((maybeArray)))',
		'Array.prototype.concat.call([], [foo])',
		'Array.prototype.concat.call([], [[foo]])',
	],
	invalid: [
		'Array.prototype.concat.apply([], array)',
		'Array.prototype.concat.apply([], ((0, array)))',
		'Array.prototype.concat.apply([], ((array)))',
		'Array.prototype.concat.apply([], [foo])',
		'Array.prototype.concat.apply([], [[foo]])',

		'Array.prototype.concat.call([], ...array)',
		'Array.prototype.concat.call([], ...((0, array)))',
		'Array.prototype.concat.call([], ...((array)))',
		'Array.prototype.concat.call([], ...[foo])',
		'Array.prototype.concat.call([], ...[[foo]])',
	],
});

// #1146
test({
	testerOptions: {
		languageOptions: {
			ecmaVersion: 2019,
		},
	},
	valid: [],
	invalid: [
		{
			code: '/**/[].concat.apply([], array)',
			output: '/**/array.flat()',
			errors: 1,
		},
		{
			code: 'Array.prototype.concat.apply([], array)',
			output: 'array.flat()',
			errors: 1,
		},
	],
});

// `_.flatten(array)`
test.snapshot({
	valid: [
		'new _.flatten(array)',
		'_.flatten',
		'_.flatten(array, EXTRA_ARGUMENT)',
		'_.flatten(...array)',
		'_[flatten](array)',
		'_.notFlatten(array)',
		'NOT_LODASH.flatten(array)',
		'_.flatten?.(array)',
		'_?.flatten(array)',
		'object._.flatten(array)',
	],
	invalid: [
		'_.flatten(array)',
		'lodash.flatten(array)',
		'underscore.flatten(array)',
	],
});

// `options`
const options = [{functions: ['flat', 'utils.flat', 'globalThis.lodash.flatten']}];
test.snapshot({
	valid: [
		'flat',
		'new flat(array)',
		'flat?.(array)',
		'object.flat?.(array)',
		'utils.flat',
		'new utils.flat(array)',
		'utils.flat?.(array)',
		'utils?.flat(array)',
		'utils.flat2(array)',
		'utils2.flat(array)',
		'object.utils.flat(array)',
		'globalThis.lodash.flatten',
		'new globalThis.lodash.flatten(array)',
		'globalThis.lodash.flatten?.(array)',
		'globalThis.lodash?.flatten(array)',
		'globalThis?.lodash.flatten(array)',
		'object.globalThis.lodash.flatten(array)',
		'GLOBALTHIS.lodash.flatten(array)',
		'globalthis.lodash.flatten(array)',
		'GLOBALTHIS.LODASH.FLATTEN(array)',
		'flat(array, EXTRA_ARGUMENT)',
		'flat(...array)',
	].map(code => ({
		code,
		options,
	})),
	invalid: [
		'flat(array)',
		'flat(array,)',
		'utils.flat(array)',
		'globalThis.lodash.flatten(array)',
		'flat(array).map(array => utils.flat(array))',
		outdent`
			import {flatten as flat} from 'lodash-es';
			const foo = flat(bar);
		`,
		// Should not effect other cases
		'_.flatten(array).length',
		'Array.prototype.concat.apply([], array)',
	].map(code => ({
		code,
		options,
	})),
});

const spacesInFunctions = [{functions: ['', ' ', ' flat1 ', 'utils..flat2', 'utils . flat3', 'utils.fl at4', 'utils.flat5  ', '  utils.flat6']}];
test.snapshot({
	valid: [
		'utils.flat2(x)',
		'utils.flat3(x)',
		'utils.flat4(x)',
	].map(code => ({
		code,
		options: spacesInFunctions,
	})),
	invalid: [
		'flat1(x)',
		'utils.flat5(x)',
		'utils.flat6(x)',
	].map(code => ({
		code,
		options: spacesInFunctions,
	})),
});

test.snapshot({
	valid: [
		'array.flat()',
		'array.flat(1)',
		outdent`
			before()
			Array.prototype.concat.call([], +1)
		`,
		'Array.prototype.concat.call([], (0, array))',
		'async function a() { return [].concat(await getArray()); }',
		outdent`
			before()
			Array.prototype.concat.call([], 1)
		`,
		outdent`
			before()
			Array.prototype.concat.call([], 1.)
		`,
		outdent`
			before()
			Array.prototype.concat.call([], .1)
		`,
		outdent`
			before()
			Array.prototype.concat.call([], 1.0)
		`,
		'[].concat(some./**/array)',
		'[/**/].concat(some./**/array)',
		'[/**/].concat(some.array)',
	],
	invalid: [
		// ASI
		outdent`
			before()
			Array.prototype.concat.apply([], [array].concat(array))
		`,

		// Parentheses
		'Array.prototype.concat.apply([], (0, array))',
		'_.flatten((0, array))',
		'async function a() { return _.flatten(await getArray()); }',
		'async function a() { return _.flatten((await getArray())); }',
	],
});

// `concat()` keeps a string element whole, the same as `.flat()`
test({
	valid: [],
	invalid: [
		{
			code: 'const a = [].concat(...array);',
			output: 'const a = array.flat();',
			errors: 1,
		},
		{
			code: 'const e = [\'ab\'].reduce((a, b) => a.concat(b), []);',
			output: 'const e = [\'ab\'].flat();',
			errors: 1,
		},
	],
});

// `arguments` is not an array, so the `.flat()` replacement throws where the concat worked
test.snapshot({
	valid: [
		'function unicornRun() { return [].concat(...arguments); }',
		'function unicornRun() { return [].concat.call([], ...arguments); }',
		'function unicornRun() { return Array.prototype.concat.apply([], arguments); }',
		'function unicornRun() { return _.flatten(arguments); }',
		'function unicornRun() { return arguments.reduce((a, b) => a.concat(b), []); }',
		'function unicornRun() { return arguments.flatMap(x => x); }',
		'function unicornRun() { return [].concat(...(arguments)); }',
	],
	invalid: [],
});
