/* eslint-disable no-template-curly-in-string */
import {test as nodeTest} from 'node:test';
import {Linter} from 'eslint';
import outdent from 'outdent';
import plugin from '../index.js';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

test.snapshot({
	valid: [
		'\'a\' + b',
		'a + \'b\'',
		'a + b',
		'1 + 2',
		'\'a\' + 1',
		'1 + \'a\'',
		'\'a\' - \'b\'',
		// Different lines, often intentional for readability
		outdent`
			"a" +
				"b"
		`,
		// No two adjacent literals
		'a + \'b\' + c',
		'\'a\' + b + \'c\'',
		// Tagged template on the left is not a string-ish operand
		'foo`a` + `b`',
		// Not a concatenation
		'`a${b}`',
		'\'a\'',
		// TypeScript: assertions are not literals
		{code: '(\'a\' as string) + \'b\'', languageOptions: {parser: parsers.typescript}},
		{code: '(\'a\' as const) + \'b\'', languageOptions: {parser: parsers.typescript}},
		{code: '(\'a\' satisfies string) + \'b\'', languageOptions: {parser: parsers.typescript}},
		// Merging would form a `${…}` placeholder, conflicting with `no-template-curly-in-string`; the split is likely intentional
		'\'a\' + \'${b}\'',
		'\'$\' + \'{PLUGINS}\'',
		'\'a\' + \'${b}\' + \'c\'',
		// A placeholder already entirely in one operand still blocks the merge
		'\'${b}\' + \'a\'',
		// Two templates merge into a string literal, so a `${…}` they form is also flagged by `no-template-curly-in-string`
		'`$` + `{b}`',
		'\'$\' + `{${x}}`',
	],
	invalid: [
		'\'a\' + \'b\'',
		'\'1\' + \'0\'',
		'`a` + `b`',
		'\'1\' + `0`',
		'`1` + \'0\'',
		'"a" + "b"',
		'\'\' + \'a\'',
		// Escaping
		String.raw`'a' + 'b\'c'`,
		// A trailing escape must not merge with the next operand into a new escape sequence
		String.raw`'\\' + 'n'`,
		// An empty `${}` is not a placeholder, so it is still merged
		'\'a\' + \'${}\'',
		'`a` + `${b}`',
		'"a`b" + "c"',
		// Templates with expressions
		'`a${x}` + `b`',
		'\'a\' + `b${x}`',
		'`a${x}` + `b${y}`',
		'`a` + `b${x}`',
		// Chains
		'foo + \'a\' + \'b\'',
		'\'a\' + \'b\' + \'c\'',
		'\'a\' + \'b\' + c',
		'foo + \'a\' + \'b\' + \'c\'',
		// Parentheses
		'(\'a\') + \'b\'',
		'\'a\' + (\'b\')',
		'foo + (\'a\') + \'b\'',
		// A parenthesized left side in a chain can't be folded without dropping the parenthesis (fix aborts)
		'(foo + \'a\') + \'b\'',
		// Folding an expression template across a prior addition would reorder side effects (fix aborts)
		'foo + \'a\' + `${bar()}`',
		'foo + `a` + `b${baz()}`',
		// A statement-leading template replacement needs a semicolon to avoid becoming a tagged template
		outdent`
			foo
			'a' + \`b\${x}\`
		`,
		// Comments are preserved (fix aborts)
		'\'a\' /* comment */ + \'b\'',
		'\'a\' + /* comment */ \'b\'',
		// Legacy octal and `\8`/`\9` escapes are valid in sloppy-mode strings but can't move into a template literal (fix aborts)
		{code: '\'\\1\' + `${x}`', languageOptions: {sourceType: 'script'}},
		{code: '`${x}` + \'\\012\'', languageOptions: {sourceType: 'script'}},
		{code: '\'\\8\' + `${x}`', languageOptions: {sourceType: 'script'}},
		// `\0` not followed by a digit is fine in a template literal
		'\'\\0\' + `${x}`',
		// JSX
		{
			code: 'const element = <div>{\'a\' + \'b\'}</div>;',
			languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
		},
		// Keyword spacing
		'function foo() { return `a` + `b${x}` }',
		'function foo() { return \'a\' + \'b\' }',
		'function foo() { throw `a` + `b${x}` }',
		'const fn = () => `a` + `b${x}`;',
		// Empty template literal operand
		'`a` + ``',
	],
});

test({
	valid: [],
	invalid: [
		'function run() { "mar" + "ker"; "use strict"; return this; }',
		'function run() { "mar" + "ker"; "extra"; "use strict"; return this; }',
		'"mar" + "ker"; "use client"; export default 1;',
		'function run() { "mar" + "ker"; ("use strict"); return this; }',
	].map(code => ({code, output: code.replace('"mar" + "ker"', '(\'marker\')'), errors: 1})),
});

nodeTest('simultaneous fixes keep a barrier before later directives', t => {
	const linter = new Linter();
	const config = {
		plugins: {unicorn: {rules: {'no-useless-concat': rule}}},
		rules: {'unicorn/no-useless-concat': 'error'},
	};
	for (const [code, output] of [
		['"a" + "b"; "c" + "d"; "use client"; export default 1;', '(\'ab\'); (\'cd\'); "use client"; export default 1;'],
		['"a" + "b"; "use " + "client"; export default 1;', '(\'ab\'); (\'use client\'); export default 1;'],
	]) {
		const result = linter.verifyAndFix(code, config);
		t.assert.strictEqual(result.output, output);
		t.assert.deepStrictEqual(result.messages, []);
	}
});

// A `BinaryExpression` is never a directive, folding one would turn the function or script strict
test({
	valid: [],
	invalid: [
		{
			code: 'function foo() {\n\t\'use \' + \'strict\';\n\treturn this;\n}',
			output: 'function foo() {\n\t(\'use strict\');\n\treturn this;\n}',
			errors: 1,
		},
		{
			code: 'function foo() {\n\t\'use asm\';\n\t\'use \' + \'strict\';\n}',
			output: 'function foo() {\n\t\'use asm\';\n\t(\'use strict\');\n}',
			errors: 1,
		},
		{
			code: '\'use \' + \'strict\';\nvar a = 1;',
			output: '(\'use strict\');\nvar a = 1;',
			languageOptions: {sourceType: 'script'},
			errors: 1,
		},
		// A module is always strict, but tools read other directives there, like `'use client'`
		{
			code: '\'use \' + \'client\';\nexport default 1;',
			output: '(\'use client\');\nexport default 1;',
			errors: 1,
		},
		// Earlier statements may change in a separate fix.
		{
			code: 'function foo() {\n\tbar()\n\t\'use \' + \'strict\';\n}',
			output: 'function foo() {\n\tbar()\n\t;(\'use strict\');\n}',
			errors: 1,
		},
		// Only an expression statement can be a directive
		{
			code: 'const mode = \'use \' + \'strict\';',
			output: 'const mode = \'use strict\';',
			errors: 1,
		},
		// Only a function body or the program has a prologue
		{
			code: 'if (condition) {\n\t\'use \' + \'strict\';\n}',
			output: 'if (condition) {\n\t\'use strict\';\n}',
			errors: 1,
		},
	],
});

nodeTest('keeps directive barriers when a template is folded in the same pass', t => {
	const linter = new Linter();
	const config = {
		plugins: {unicorn: plugin},
		rules: {'unicorn/no-useless-concat': 'error', 'unicorn/no-useless-template-literals': 'error'},
	};
	for (const code of [
		'"a" + "b"; `${"middle"}`; "use client"; export default 1;',
		'"a" + "b"; `${"use "}${"client"}`; export default 1;',
	]) {
		const {output} = linter.verifyAndFix(code, config);
		t.assert.ok(output.startsWith('(\'ab\');'));
	}
});

nodeTest('preserves the directive boundary when other rules simplify standalone expressions', t => {
	const linter = new Linter();
	for (const [otherRule, expression] of [
		['prefer-string-raw', 'String.raw`use strict`'],
		['no-useless-logical-operand', 'true && "use strict"'],
	]) {
		const result = linter.verifyAndFix(`function run(value = 0) { "mar" + "ker"; ${expression}; return value; }`, {
			plugins: {unicorn: plugin},
			rules: {'unicorn/no-useless-concat': 'error', [`unicorn/${otherRule}`]: 'error'},
		});
		t.assert.deepStrictEqual(result.messages, []);
		t.assert.ok(result.fixed);
	}
});

test.typescript({
	valid: [],
	invalid: [{
		code: 'function run(value = 0) { type Local = string; "mar" + "ker"; "use strict"; }',
		output: 'function run(value = 0) { type Local = string; (\'marker\'); "use strict"; }',
		errors: 1,
	}],
});
