import outdent from 'outdent';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);
const dollarSign = '$';

for (const languageOptions of [
	{},
	{parser: parsers.typescript},
	{parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [
			'/** @param {number} value */ function run(value) { return value.replace(/[ab]/g, "x"); }',
			'/** @returns {boolean} */ function read() { return source; } read().replace(/[ab]/g, "x");',
			'/** @param {Object<string, string>} value */ function run(value) { return value.split("_").join("-"); }',
			'/** @param {() => number} read */ function run(read) { return read().split("_").join("-"); }',
			'/** @param {number | null} value */ function run(value) { return value.replace(/[ab]/g, "x"); }',
		].map(code => ({code, filename: 'file.ts'})),
		invalid: [
			[
				'/** @param {string} text */ function run(text) { return text.replace(/[ab]/g, "x"); }',
				'/** @param {string} text */ function run(text) { return text.replaceAll(/[ab]/g, "x"); }',
				'method',
			],
			[
				'/** @returns {string} */ function read() { return source; } read().replace(/[ab]/g, "x");',
				'/** @returns {string} */ function read() { return source; } read().replaceAll(/[ab]/g, "x");',
				'method',
			],
			[
				'/** @type {string} */ const text = source; const alias = text; alias.split("_").join("$&");',
				'/** @type {string} */ const text = source; const alias = text; alias.replaceAll(\'_\', \'$$&\');',
				'split-join',
			],
			[
				'/** @param {string | number} value */ function run(value) { return value.replace(/[ab]/g, "x"); }',
				'/** @param {string | number} value */ function run(value) { return value.replaceAll(/[ab]/g, "x"); }',
				'method',
			],
			[
				'/** @param {string} text */ function run(text) { return text.split("_").join(/* keep */ "-"); }',
				undefined,
				'split-join',
			],
		].map(([code, output, messageId]) => ({
			code, ...(output && {output}), filename: 'file.ts', errors: [{messageId}],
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
			code: '/** @param {string} value */ function run(value: number) { return value.replace(/[ab]/g, "x"); }',
			filename: 'file.ts',
		}],
		invalid: [{
			code: '/** @param {number} value */ function run(value: string) { return value.replace(/[ab]/g, "x"); }',
			output: '/** @param {number} value */ function run(value: string) { return value.replaceAll(/[ab]/g, "x"); }',
			filename: 'file.ts',
			errors: [{messageId: 'method'}],
		}],
	});
}

test({
	valid: [
		String.raw`foo.split(/[\q{}]/v).join("-")`,
		String.raw`foo.split(/[\q{ab|}]/v).join("-")`,
		String.raw`foo.split(/[[\q{}]--[a]]/v).join("-")`,
		String.raw`foo.split(/(?:[\q{}]){2}/v).join("-")`,
	],
	invalid: [
		{
			code: String.raw`foo.split(/[\q{ab|cd}]/v).join("-")`,
			output: String.raw`foo.replaceAll(/[\q{ab|cd}]/gv, '-')`,
			errors: [{messageId: 'split-join'}],
		},
		{
			code: String.raw`foo.split(/a[\q{}]/v).join("-")`,
			output: String.raw`foo.replaceAll(/a[\q{}]/gv, '-')`,
			errors: [{messageId: 'split-join'}],
		},
	],
});

// Unicode regexes do not match half of a surrogate pair, while string searches do
test.snapshot({
	valid: [
		String.raw`foo.replaceAll(/\uD83D/gu, "X")`,
		String.raw`foo.replaceAll(/\uDE00/gv, "X")`,
		String.raw`foo.replaceAll(/(?:\uD83D){1}/gu, "X")`,
	],
	invalid: [
		String.raw`foo.replace(/\uD83D/g, "X")`,
		String.raw`foo.replace(/\uD83D\uDE00/gu, "X")`,
		String.raw`foo.split(/\uD83D/u).join("X")`,
		String.raw`foo.replace(/[\uD83D]/gu, "X")`,
		String.raw`foo.replace(/a\uD83D/gv, "X")`,
		{
			code: String.raw`(foo as string).replace(/\uD83D/gv, "X")`,
			languageOptions: {parser: parsers.typescript},
		},
	],
});

test.snapshot({
	valid: [
		// No global flag
		'foo.replace(/a/, bar)',
		'const modes = new Set([\'foo\']); modes.clear(); foo.replace(modes.size ? /a/g : /a/, bar)',
		'const modes = new Set([\'foo\']); modes.clear(); foo.replace((modes.size && /a/g) || pattern, bar)',
		'const object = {value: true}; Object.defineProperty(object, \'value\', {get() { return false; }}); foo.replace(object.value ? /a/g : pattern, bar)',
		'foo.replaceAll(/a/, bar)',
		// Not regex literal
		'foo.replace("string", bar)',
		'foo.replaceAll("string", bar)',
		// Not 2 arguments
		'foo.replace(/a/g)',
		'foo.replaceAll(/a/g)',
		String.raw`foo.replace(/\\./g)`,
		String.raw`foo.replaceAll(/\\./g)`,
		// Not `CallExpression`
		'new foo.replace(/a/g, bar)',
		'new foo.replaceAll(/a/g, bar)',
		// Not `MemberExpression`
		'replace(/a/g, bar)',
		'replaceAll(/a/g, bar)',
		// Optional call
		'foo.replaceAll?.(/a/g, _)',
		// Computed
		'foo[replace](/a/g, bar);',
		'foo[replaceAll](/a/g, bar);',
		// Handled by `prefer-regexp-escape`
		'foo.replace(/[.*+?^${}()|[\\]\\\\]/g, \'\\\\$&\');',
		'foo.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&");',
		String.raw`foo.replace(/[|\\{}()[\]^${'$'}+*?.]/g, '\\$&');`,
		String.raw`foo.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');`,
		String.raw`foo.replace(/[\/\-\\^$*+?.()|[\]{}]/g, '\\$&');`,
		String.raw`foo.replace(/[\/\\^$*+?.()|[\]{}-]/g, '\\$&');`,
		'foo.replace(/[.*+?^${}()|[\\]\\\\]/gi, \'\\\\$&\');',
		// Optional call
		'foo.replace?.(/a/g, bar)',
		// Not replace
		'foo.methodNotReplace(/a/g, bar);',
		// `callee.property` is not a `Identifier`
		'foo[\'replace\'](/a/g, bar)',
		'foo[\'replaceAll\'](/a/g, bar)',
		// More or less argument(s)
		'foo.replace(/a/g, bar, extra);',
		'foo.replaceAll(/a/g, bar, extra);',
		'foo.replace();',
		'foo.replaceAll();',
		'foo.replace(...argumentsArray, ...argumentsArray2)',
		'foo.replaceAll(...argumentsArray, ...argumentsArray2)',
		// Unknown/non-regexp/non-global value
		'foo.replace(unknown, bar)',
		'const pattern = new RegExp("foo", unknown); foo.replace(pattern, bar)',
		'const pattern = new RegExp("foo"); foo.replace(pattern, bar)',
		'const pattern = new RegExp(); foo.replace(pattern, bar)',
		'const pattern = "string"; foo.replace(pattern, bar)',
		'const pattern = new RegExp("foo", "g"); foo.replace(...[pattern], bar)',
		'const pattern = "not-a-regexp"; foo.replace(pattern, bar)',
		'const pattern = new RegExp("foo", "i"); foo.replace(pattern, bar)',
		'foo.replace(new NotRegExp("foo", "g"), bar)',
		// `replaceAll()` with non-string-convertible regex
		'foo.replaceAll(/a/gi, bar)',
		'foo.replaceAll(/a/gy, bar)',
		'foo.replaceAll(/./gs, bar)',
		'foo.replaceAll(/^a/gm, bar)',
		'foo.replaceAll(/[ab]/g, bar)',
		'foo.replaceAll(/[a-z]/g, bar)',
		'foo.replaceAll(/[^a]/g, bar)',
		'foo.replaceAll(/(a)/g, bar)',
		'foo.replaceAll(/(?:a|b)/g, bar)',

		// `split().join()` unsupported cases
		'foo.split("").join("b")',
		'foo.split("a", 1).join("b")',
		'foo.split("a").join()',
		'foo.split(separator).join("b")',
		'foo.split("a").join(replacement)',
		'foo.split("a").join(`' + dollarSign + '{replacement}`)',
		'foo.split(/(_)/).join("b")',
		'foo.split(/(?<separator>_)/).join("b")',
		'foo.split(/a?/).join("b")',
		'foo.split(/.*/).join("b")',
		'foo.split(/(?=a)/).join("b")',
		'foo.split(/a/y).join("b")',
		'foo.split?.("a").join("b")',
		'foo.split("a").join?.("b")',
		{
			code: 'function foo(collection: {replace(pattern: RegExp, replacement: string): string}) { collection.replace(/a/g, "b"); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'function foo(collection: {split(separator: string): string[]}) { collection.split("a").join("b"); }',
			languageOptions: {parser: parsers.typescript},
		},
		'foo[split]("a").join("b")',
		'foo.split("a")[join]("b")',
	],
	invalid: [
		'foo.replace(/a/g, bar)',
		'foo?.replace(/a/g, bar)',
		'foo?.replace(/[.*+?^${}()|[\\]\\\\]/g, \'\\\\$&\');',
		// Comments
		outdent`
			foo/* comment 1 */
				.replace/* comment 2 */(
					/* comment 3 */
					/a/g // comment 4
					,
					bar
				)
		`,
		// Quotes
		String.raw`foo.replace(/"'/g, '\'')`,
		// Escaped symbols
		String.raw`foo.replace(/\./g, bar)`,
		String.raw`foo.replace(/\\\./g, bar)`,
		String.raw`foo.replace(/\|/g, bar)`,
		// `u` flag
		'foo.replace(/a/gu, bar)',
		'foo.replace(/a/ug, bar)',
		// Special characters
		'foo.replace(/[a]/g, bar)',
		'foo.replace(/[.]/g, bar)',
		String.raw`foo.replace(/[)-|.*+?^$]/g, '\\$&')`,
		String.raw`foo.replace(/[.*+?^${'$'}{}()|]\[\]\\]/g, '\\$&')`,
		String.raw`foo.replace(/[\n]/g, bar)`,
		'foo.replace(/a?/g, bar)',
		'foo.replace(/.*/g, bar)',
		'foo.replace(/a|b/g, bar)',
		String.raw`foo.replace(/\W/g, bar)`,
		String.raw`foo.replace(/\u{61}/g, bar)`,
		String.raw`foo.replace(/\u{61}/gu, bar)`,
		String.raw`foo.replace(/\u{61}/gv, bar)`,
		String.raw`str.replace(/\u200B/g, '')`,
		String.raw`str.replace(/\x20/g, '')`,
		'foo.replace(/]/g, "bar")',
		// Extra flags
		'foo.replace(/a/gs, bar)',
		String.raw`foo.replace(/\./gs, bar)`,
		'foo.replace(/a/gm, bar)',
		'foo.replace(/a/dg, bar)',
		'foo.replace(/a/dgms, bar)',
		'foo.replaceAll(/a/gms, bar)',
		'foo.replace(/a/gi, bar)',
		'foo.replace(/a/dgims, bar)',
		'foo.replace(/a/gy, bar)',
		'foo.replace(/./gs, bar)',
		'foo.replace(/^a/gm, bar)',
		'foo.replace(/a/gui, bar)',
		'foo.replace(/a/uig, bar)',
		'foo.replace(/a/vig, bar)',
		// Variables
		'const pattern = new RegExp("foo", "g"); foo.replace(pattern, bar)',
		'foo.replace(new RegExp("foo", "g"), bar)',

		'foo.replace(/a]/g, _)',
		'foo.replace(/[ab]/g, _)',
		'foo.replace(/[a-z]/g, _)',
		'foo.replace(/[^a]/g, _)',
		'foo.replace(/a{1/g, _)',
		'foo.replace(/a{1}/g, _)',
		'foo.replace(/[a]{1}/g, _)',
		'foo.replace(/(?:a)/g, _)',
		'foo.replace(/(?:[a])/g, _)',
		'foo.replace(/(?:ab)/g, _)',
		'foo.replace(/(?:a)(?:b)/g, _)',
		'foo.replace(/(?:a){1}/g, _)',
		'foo.replace(/(a)/g, _)',
		'foo.replace(/(?:a|b)/g, _)',
		String.raw`foo.replace(/\u0022/g, _)`,
		String.raw`foo.replace(/\u0027/g, _)`,

		// `\r\n\t`
		String.raw`foo.replace(/\cM\cj\cI/g, _)`,

		// Synthesized escapes use uppercase hex: `\cZ` (26) -> `\u{1A}`, `\377` (255) -> `\u{FF}`
		String.raw`foo.replace(/\cZ/g, _)`,
		String.raw`foo.replace(/\377/g, _)`,
		String.raw`foo.replace(/\x0d\x0a\x09/g, _)`,
		String.raw`foo.replace(/\u000d\u000a\u0009/g, _)`,

		String.raw`foo.replace(/\x22/g, _)`,
		String.raw`foo.replace(/\x27/g, _)`,
		String.raw`foo.replace(/\uD83D\ude00/g, _)`,
		String.raw`foo.replace(/\u{1f600}/gu, _)`,
		String.raw`foo.replace(/\n/g, _)`,
		String.raw`foo.replace(/\u{20}/gu, _)`,
		String.raw`foo.replace(/\u{20}/gv, _)`,
		String.raw`foo.replace(/\1/g, _)`,
		String.raw`foo.replace(/\8/g, _)`,
		String.raw`foo.replace(/\00/g, _)`,
		String.raw`foo.replace(/\08/g, _)`,
		String.raw`foo.replace(/\c_/g, _)`,

		'foo.replaceAll(/a]/g, _)',
		'foo?.replaceAll(/a/g, _)',
		String.raw`foo.replaceAll(/\r\n\u{1f600}/gu, _)`,
		String.raw`foo.replaceAll(/\r\n\u{1f600}/gv, _)`,
		`foo.replaceAll(/a${' very'.repeat(30)} long string/g, _)`,

		// Invalid RegExp #2010
		'foo.replace(/(?!a)+/g, "")',

		// `split().join()`
		'foo.split("a").join("b")',
		'foo.split(`a`).join("b")',
		'foo.split("a").join(`b`)',
		'foo.split("_").join("$&")',
		'foo.split("_").join("$1")',
		// A literal `$` in the join argument must be doubled to `$$` in the replacement
		'foo.split("_").join("$$")',
		'(foo).split("a").join("b")',
		'foo.split(/a+/).join("b")',
		'foo.split(/(?:a)/).join("b")',
		'foo.split(/[ab]+/).join("b")',
		String.raw`foo.split(/\s+/).join("b")`,
		'foo.split(/a|b/).join("b")',
		'foo.split(/a/i).join("b")',
		'foo.split(/a/g).join("b")',
		'foo.split(/a/gi).join("b")',
		String.raw`foo.split(/a\b/g).join("c")`,
		'foo.split(/ab/g).join("c")',
		// A property of strings is not a single character, so only the method is changed
		String.raw`foo.replace(/\p{RGI_Emoji}/gv, "b")`,
		// A property escape with the `v` flag
		String.raw`foo.split(/\p{L}/gv).join("b")`,
	],
});

test.snapshot({
	valid: [],
	invalid: [
		outdent`
			foo
				.split(
					/* comment */
					"a"
				)
				.join("b")
		`,
		outdent`
			foo
				.split("a")
				.join(
					/* comment */
					"b"
				)
		`,
	],
});

test({
	valid: [],
	invalid: [
		{code: '({text: "a.a"}.text.split(".")).join("-");', output: '({text: "a.a"}.text).replaceAll(\'.\', \'-\');', errors: 1},
		{code: 'const text = ({value: "a.a"}.value.split(".")).join("-");', output: 'const text = {value: "a.a"}.value.replaceAll(\'.\', \'-\');', errors: 1},
		{code: '(({text: "a.a"}.text)).split(".").join("-");', output: '(({text: "a.a"}.text)).replaceAll(\'.\', \'-\');', errors: 1},
	],
});
