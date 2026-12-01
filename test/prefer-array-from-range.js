import {test as nodeTest} from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

test({
	valid: [
		'/** @param {string} length */ function range(length) { return [...Array(length).keys()]; }',
		{code: 'function range(length: string) { return Array.from(new Array(length).keys()); }', languageOptions: {parser: parsers.typescript}},
		{code: 'function range(length: bigint) { return [...new Array(length).keys()]; }', languageOptions: {parser: parsers.typescript}},
	],
	invalid: [],
});

// Unknown lengths are still autofixed. The result only differs for invalid lengths, where `Array(length)` throws or creates a one-element array.
test.snapshot({
	valid: [],
	invalid: [
		'[...Array(0).keys()]',
		'Array.from(new Array(3).keys())',
		'const length = 3; [...Array(length).keys()]',
		{
			code: '[...Array((3 as number)).keys()]',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'function range(length: number) { return [...Array(length).keys()]; }',
			languageOptions: {parser: parsers.typescript},
		},
		'function range(length) { return [...Array(length).keys()]; }',
		'[...Array(getLength()).keys()]',
	],
});

test.snapshot({
	valid: [
		'Array.from({length}, (_, index) => index);',
		'Array.from({length: count}, (_, index) => index);',
		'Array.from(Array(length).values());',
		'Array.from(Array(length).entries());',
		'Array.from(Array(length).keys(), index => index);',
		'Array.from(Array(length).keys(), mapFunction);',
		'Array.from(...Array(length).keys());',
		'Array.from?.(Array(length).keys());',
		'Array?.from(Array(length).keys());',
		'NotArray.from(Array(length).keys());',
		'Array.from(array.keys());',
		'Array.from(new Set([1, 2]).keys());',
		'[...Array(length).values()];',
		'[...Array(length).entries()];',
		'[...Array(length).keys(), other];',
		'[other, ...Array(length).keys()];',
		'[...Array[length].keys()];',
		'[...Array(length)[\'keys\']()];',
		'Array[\'from\'](Array(length).keys());',
		'Array.from(Array(length)[\'keys\']());',
		'[...Array(length).keys?.()];',
		'[...Array(length)?.keys()];',
		'[...Array?.(length).keys()];',
		'[...Array(...length).keys()];',
		'[...Array(length, other).keys()];',
		'[...NotArray(length).keys()];',
		'[...new Array(length, other).keys()];',
		'[...new Array(...length).keys()];',
		'[...Array("3").keys()];',
		'[...new Array("3").keys()];',
		'Array.from(Array("3").keys());',
		'[...Array(undefined).keys()];',
		'Array.from(new Array(undefined).keys());',
		'[...Array(null).keys()];',
		'[...Array(true).keys()];',
		'[...Array(1n).keys()];',
		'[...Array(3.5).keys()];',
		'Array.from(Array(3.5).keys());',
		'[...Array(-1).keys()];',
		'[...Array(({value: -1}).value).keys()];',
		'[...Array(2 ** 32).keys()];',
		'const length = "3"; [...Array(length).keys()];',
		'const length = -1; Array.from(new Array(length).keys());',
		`const object = {value: 3};
Object.defineProperty(object, 'value', {get() { return -1; }});
[...Array(object.value).keys()];`,
		'for (const index of Array(length).keys()) {}',
		'const Array = value; [...Array(length).keys()];',
		'function foo(Array) { return [...Array(length).keys()]; }',
		'const Array = value; Array.from(Array(length).keys());',
		'function foo(Array) { return Array.from(Array(length).keys()); }',
		{
			code: '[...NotArray<number>(length).keys()];',
			languageOptions: {
				parser: parsers.typescript,
			},
		},
	],
	invalid: [
		'[...Array(length).keys()];',
		'[...new Array(length).keys()];',
		'Array.from(Array(length).keys());',
		'Array.from(new Array(length).keys());',
		'Array.from(Array(length).keys(),);',
		'[...Array(count + 1).keys()];',
		'Array.from(Array(count + 1).keys());',
		'[...Array((count + 1)).keys()];',
		'[...Array((count, fallback)).keys()];',
		'Array.from((Array(length).keys()));',
		'[...(Array(length).keys())];',
		outdent`
			[
				...Array(
					length
				).keys()
			];
		`,
		outdent`
			Array.from(
				Array(
					length
				).keys()
			);
		`,
		'[...Array(/* keep */ length).keys()];',
		'[.../* keep */Array(length).keys()];',
		'[...Array(length)/* keep */.keys()];',
		'[...Array(length).keys(/* keep */)];',
		'Array.from(/* keep */ Array(length).keys());',
		{
			code: '[...Array<number>(length).keys()];',
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: '[...new Array<number>(length).keys()];',
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: '[...Array(length as number).keys()];',
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: '[...(Array(length) as number[]).keys()];',
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: '[...(new Array(length) as number[]).keys()];',
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: '[...(Array(length)!).keys()];',
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: '[...(Array(length) satisfies number[]).keys()];',
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: 'Array.from((Array(length) as number[]).keys());',
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: '[...(Array(length).keys() as Iterable<number>)];',
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: '[...(Array(length).keys()!)];',
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: '[...(<Iterable<number>>Array(length).keys())];',
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: 'Array.from(Array(length).keys() as Iterable<number>);',
			languageOptions: {
				parser: parsers.typescript,
			},
		},
	],
});

test({
	valid: [],
	invalid: [
		['new [...Array(3).keys()].constructor(2);', 'new (Array.from({length: 3}, (_, index) => index)).constructor(2);'],
		['new ([...Array(3).keys()]).constructor(2);', 'new (Array.from({length: 3}, (_, index) => index)).constructor(2);'],
		['const range = [...Array(3).keys()];', 'const range = Array.from({length: 3}, (_, index) => index);'],
	].map(([code, output]) => ({code, output, errors: 1})),
});

test({
	valid: [],
	invalid: [{
		code: 'new [...Array(3).keys()]!.constructor(2);',
		output: 'new (Array.from({length: 3}, (_, index) => index))!.constructor(2);',
		languageOptions: {parser: parsers.typescript},
		errors: 1,
	}],
});

nodeTest('range fixes preserve the actual array constructor', t => {
	const linter = new Linter();
	const config = {
		plugins: {unicorn: {rules: {'prefer-array-from-range': rule}}},
		rules: {'unicorn/prefer-array-from-range': 'error'},
	};
	for (const code of ['new [...Array(3).keys()].constructor(2);', 'new ([...Array(3).keys()]).constructor(2);']) {
		const {fixed, output, messages} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		const original = runInNewContext(code);
		const corrected = runInNewContext(output);
		t.assert.strictEqual(Array.isArray(corrected), true);
		t.assert.strictEqual(corrected.length, original.length);
		t.assert.strictEqual(corrected.length, 2);
	}
});

test({
	valid: [],
	invalid: [
		['function range() { return[...Array(3).keys()]; }', 'function range() { return Array.from({length: 3}, (_, index) => index); }'],
		['for (const index of[...Array(3).keys()]) {}', 'for (const index of Array.from({length: 3}, (_, index) => index)) {}'],
		['function * range() { yield[...Array(3).keys()]; }', 'function * range() { yield Array.from({length: 3}, (_, index) => index); }'],
	].map(([code, output]) => ({code, output, errors: 1})),
});

test({
	valid: [],
	invalid: [
		'const range = Array.from<number | string>(Array(3).keys()); range.push(\'end\');',
		'const range = Array.from<unknown>(new Array(3).keys());',
	].map(code => ({code, languageOptions: {parser: parsers.typescript}, errors: 1})),
});
