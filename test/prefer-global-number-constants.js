import outdent from 'outdent';
import {getTester} from './utils/test.js';

const {test} = getTester(import.meta);

test({
	valid: [],
	invalid: [
		{code: 'function fallback() { return(Number).NaN; }', output: 'function fallback() { return NaN; }', errors: 1},
		{code: 'function fail() { throw(Number)["POSITIVE_INFINITY"]; }', output: 'function fail() { throw Infinity; }', errors: 1},
	],
});

test.typescript({
	valid: [
		'const NaN = 0; const result = Number.NaN;',
		'import type {value as NaN} from "./types.js"; const result = Number.NaN;',
		'import {type value as Infinity} from "./types.js"; const result = Number.POSITIVE_INFINITY;',
		'const NaN = 7; function run() { type NaN = number; return Number.NaN; }',
		'const Infinity = 7; function run() { interface Infinity {} return Number.POSITIVE_INFINITY; }',
	],
	invalid: [
		{code: 'type NaN = number; const result: NaN = Number.NaN;', output: 'type NaN = number; const result: NaN = NaN;', errors: 1},
		{code: 'interface Infinity {} const result = Number.POSITIVE_INFINITY;', output: 'interface Infinity {} const result = Infinity;', errors: 1},
	],
});

test.snapshot({
	valid: [
		'const foo = NaN;',
		'const foo = Infinity;',
		'const foo = -Infinity;',
		'const foo = Number.MAX_SAFE_INTEGER;',
		'const foo = object.Number.NaN;',
		'Number.NaN = 1;',
		'Number.POSITIVE_INFINITY ||= 1;',
		'[Number.NEGATIVE_INFINITY] = [];',
		outdent`
			const Number = {
				NaN: 1,
				POSITIVE_INFINITY: 2,
				NEGATIVE_INFINITY: -2,
			};
			const foo = Number.NaN + Number.POSITIVE_INFINITY + Number.NEGATIVE_INFINITY;
		`,
		outdent`
			function foo() {
				const NaN = 1;
				const value = Number.NaN;
			}
		`,
		outdent`
			function foo() {
				const Infinity = 1;
				const positive = Number.POSITIVE_INFINITY;
				const negative = Number.NEGATIVE_INFINITY;
			}
		`,
		{
			code: 'const NaN = 1; const value = Number.NaN;',
			languageOptions: {sourceType: 'script'},
		},
		{
			code: 'const Infinity = 1; const positive = Number.POSITIVE_INFINITY; const negative = Number.NEGATIVE_INFINITY;',
			languageOptions: {sourceType: 'script'},
		},
	],
	invalid: [
		'const foo = Number.NaN;',
		'const foo = window.Number.NaN;',
		'const foo = Number["NaN"];',
		'const foo = Number.POSITIVE_INFINITY;',
		'const foo = Number.NEGATIVE_INFINITY;',
		'const foo = Number.NEGATIVE_INFINITY.toString();',
		'const foo = {value: Number.NaN};',
		'const foo = {[Number.POSITIVE_INFINITY]: Number.NEGATIVE_INFINITY};',
		'const foo = Number /* comment */ .NaN;',
	],
});
