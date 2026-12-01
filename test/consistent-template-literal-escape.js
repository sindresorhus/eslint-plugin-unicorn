import {test as nodeTest} from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import {getTester} from './utils/test.js';

const {test, rule} = getTester(import.meta);

nodeTest('template escape fixes preserve cooked segments after backslash runs', t => {
	const linter = new Linter();
	const config = {
		plugins: {fixture: {rules: {'consistent-template-literal-escape': rule}}},
		rules: {'fixture/consistent-template-literal-escape': 'error'},
	};
	for (const length of [0, 1, 2, 3, 257, 258]) {
		const backslashes = '\\'.repeat(length);
		const code = `\`${backslashes}$\\{start}\${value}${backslashes}$\\{end}\``;
		const {fixed, messages, output} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(output, {value: 42}), runInNewContext(code, {value: 42}));
	}
});

test.snapshot({
	valid: [
		// Correct: escape the dollar sign
		// eslint-disable-next-line no-template-curly-in-string
		'const foo = `\\${a}`',
		// No escaping needed
		'const foo = `hello`',
		'const foo = `$`',
		'const foo = `{`',
		// Empty template literal
		'const foo = ``',
		// Actual template expression (not escaped)
		// eslint-disable-next-line no-template-curly-in-string
		'const foo = `${a}`',
		// Template with only expressions
		// eslint-disable-next-line no-template-curly-in-string
		'const foo = `${a}${b}`',
		// String.raw tagged template (skipped)
		'const foo = String.raw`$\\{a}`',
		// Tagged templates are skipped because tags can observe `strings.raw`
		'const foo = html`$\\{a}`',
		// Escaped backslash before \${ (the backslash is escaped, \${ is correct)
		// eslint-disable-next-line no-template-curly-in-string
		'const foo = `\\\\\\${a}`',
		// Regular string (not a template literal)
		String.raw`const foo = '$\{a}'`,
	],
	invalid: [
		// Brace escaped instead of dollar: $\{ → \${
		'const foo = `$\\{a}`',
		// Both escaped: \$\{ → \${
		'const foo = `\\$\\{a}`',
		// Multiple occurrences
		'const foo = `$\\{a} and $\\{b}`',
		// Escaped backslash before $\{ (\\$\{ — the $\{ part is still wrong)
		'const foo = `\\\\$\\{a}`',
		// Both escaped with preceding escaped backslash
		'const foo = `\\\\\\$\\{a}`',
		// Bad escape in head element (before expression)
		// eslint-disable-next-line no-template-curly-in-string
		'const foo = `$\\{a}${expr}`',
		// Bad escape in tail element (after expression)
		// eslint-disable-next-line no-template-curly-in-string
		'const foo = `${expr}$\\{a}`',
		// Bad escape in both head and tail elements
		// eslint-disable-next-line no-template-curly-in-string
		'const foo = `$\\{a}${expr}$\\{b}`',
	],
});

test({
	valid: [],
	invalid: [
		{
			code: 'const foo = `a$\\{b}\r\nc`;',
			// eslint-disable-next-line no-template-curly-in-string
			output: 'const foo = `a\\${b}\r\nc`;',
			errors: 1,
		},
	],
});
