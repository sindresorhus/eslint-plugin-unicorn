import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test({
	valid: [],
	invalid: [
		...[
			['Math[`PI`] * 0;', '0;'],
			['`abc`.length * 0;', '0;'],
			['const text = `abc`; text.length * 0;', 'const text = `abc`; 0;'],
			['function run() { return(4) * 0; }', 'function run() { return 0; }'],
			['function run() { throw(4) * 0; }', 'function run() { throw 0; }'],
			['if (ready) {} else(4) * 0;', 'if (ready) {} else 0;'],
		].map(([code, output]) => ({
			code,
			errors: [{
				messageId: 'no-constant-zero-expression/error',
				suggestions: [{messageId: 'no-constant-zero-expression/suggestion', output}],
			}],
		})),
	],
});

test.snapshot({
	valid: [
		// Identity operations
		'x * 1;',
		'x + 0;',
		'x - 0;',
		'x / 1;',

		// `prefer-math-trunc` territory, not this rule
		'x | 0;',
		'x ^ 0;',
		'x << 0;',
		'x >> 0;',

		// Non-erasing division (`x / 0` is `Infinity`/`NaN`)
		'x / 0;',

		// Out of scope operators
		'x % 0;',
		'0 % x;',
		'x ** 0;',
		'0 ** x;',

		// Out of scope: self-operations (a different category)
		'x - x;',
		'x ^ x;',

		// BigInt is not matched (`0n` is not the literal `0`)
		'0n & x;',
		'x & 0n;',
		'x * 0n;',

		// Unary `-0` is not a literal `0`
		'-0 * x;',
		'x * -0;',

		// Comparisons
		'x === 0;',
		'x !== 0;',
	],
	invalid: [
		// Multiplication by zero
		'x * 0;',
		'0 * x;',

		// Alternate `0` literal forms are matched (value, not token)
		'0.0 * x;',

		// Bitwise AND with zero
		'x & 0;',
		'0 & x;',

		// Zero divided by something
		'0 / x;',

		'const y = value * 0;',

		// Nested / parenthesized
		'a + b * 0;',
		'(a + b) * 0;',
		'(x) & 0;',

		// Side-effecting / non-static operands (reported, no suggestion)
		'foo.bar * 0;',
		'foo() * 0;',
		`const object = {value: 1};
Object.defineProperty(object, 'value', {get() { return 1n; }});
object.value * 0;`,
		`const object = {value: 1};
Object.defineProperty(object, 'value', {get() { return 1n; }});
const value = object.value;
value * 0;`,

		// Foldable via a constant binding resolved through scope (suggestion → `0`)
		'const a = 5;\na * 0;',

		// Foldable (reported with suggestion → `0`)
		'5 * 0;',
		'0 * 5;',
		'7 & 0;',
		'0 & 3;',
		'0 / 5;',

		// Reported, but no suggestion (`-0`)
		'-5 * 0;',
		'0 / -5;',

		// Reported, but no suggestion (`NaN`)
		'0 / 0;',

		// Comment inside a foldable expression (no suggestion, to keep the comment)
		'5 /* keep */ * 0;',

		// TypeScript
		{code: '(x as number) * 0;', languageOptions: {parser: parsers.typescript}},
		{code: 'x! & 0;', languageOptions: {parser: parsers.typescript}},
	],
});

test({
	valid: [],
	invalid: [
		{
			code: 'const alias = condition; var condition = true; (alias ? 1 : NaN) * 0;',
			errors: [{messageId: 'no-constant-zero-expression/error', suggestions: 0}],
		},
	],
});
