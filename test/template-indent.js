import test from 'node:test';
import {Linter} from 'eslint';
import outdent from 'outdent';
import stripIndent from 'strip-indent';
import plugin from '../index.js';
import {getTester} from './utils/test.js';

/**
The interesting things to test for this rule are whitespace and multiline templates. Both of those are _very_ hard to see in a normal text editor, so replace spaces with •, and tabs with →→.

@param {string} text
*/
const fixInput = text => stripIndent(text)
	.replaceAll('•', ' ')
	.replaceAll('→→', '\t');

const {test: ruleTest} = getTester(import.meta);

const errors = [
	{
		messageId: 'template-indent',
	},
];

ruleTest({
	/**
	@type {import('eslint').RuleTester.InvalidTestCase[]}
	*/
	invalid: [
		{
			name: 'Whitespace-only opening lines remain fixable',
			code: 'dedent`    \n    first line\n      second line\n`',
			options: [{indent: 2}],
			errors,
			output: 'dedent`\n  first line\n    second line\n`',
		},
		{
			name: 'Tab-only opening lines remain fixable with CRLF',
			code: 'dedent`\t\t\r\n\t\tfirst line\r\n\t\t\tsecond line\r\n`',
			options: [{indent: '\t'}],
			errors,
			output: 'dedent`\r\n\tfirst line\r\n\t\tsecond line\r\n`',
		},
		{
			name: 'Nested templates are checked when the outer template is ignored',
			code: fixInput(`
				outdent\`first \${outdent\`
				inner
				\`}
				••second
				\`
			`),
			errors,
			output: fixInput(`
				outdent\`first \${outdent\`
				••inner
				\`}
				••second
				\`
			`),
		},
		{
			name: 'Ignored nested templates are preserved when the outer template is fixed',
			code: fixInput(`
				outdent\`
				first \${outdent\`inner
				••••unchanged
				\`}
				second
				\`
			`),
			errors,
			output: fixInput(`
				outdent\`
				••first \${outdent\`inner
				••••unchanged
				\`}
				••second
				\`
			`),
		},
		{
			code: fixInput(`
				foo = dedent\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
			`),
			errors,
			output: fixInput(`
				foo = dedent\`
				••one
				••two
				••••three
				\`
			`),
		},
		{
			name: 'Preserves CR line endings and relative indentation',
			code: ['dedent`', '\t\tfirst', '\t\t\tsecond', '`'].join('\r'),
			options: [{indent: '\t'}],
			errors,
			output: ['dedent`', '\tfirst', '\t\tsecond', '`'].join('\r'),
		},
		{
			name: 'Preserves content when the boundary line endings differ',
			code: 'dedent`\r\nfirst\rsecond\n`',
			options: [{indent: 2}],
			errors,
			output: 'dedent`\r\n  first\r  second\r\n`',
		},
		{
			name: 'Keeps a blank line between different opening line endings',
			code: 'stripIndent(`\r  \n  first\r`)',
			options: [{indent: 2}],
			errors,
			output: 'stripIndent(`\r\r  first\r`)',
		},
		{
			name: 'Keeps a blank line when the closing backtick follows text',
			code: 'stripIndent(`\r  \n  first`)',
			options: [{indent: 2}],
			errors,
			output: 'stripIndent(`\r\r  first\r`)',
		},
		{
			name: 'Keeps a blank line before the closing line ending',
			code: 'stripIndent(`\n  first\r  \r`)',
			options: [{indent: 2}],
			errors,
			output: 'stripIndent(`\n  first\n\n`)',
		},
		{
			code: ['dedent`', 'one', 'two', '`'].join('\r\n'),
			errors,
			output: ['dedent`', '  one', '  two', '`'].join('\r\n'),
		},
		{
			name: 'Detects tabs used elsewhere in the file',
			code: fixInput(`
				if (foo) {
				→→bar();
				}

				foo = outdent\`
				foo(
				→→bar,
				)
				\`
			`),
			errors,
			output: fixInput(`
				if (foo) {
				→→bar();
				}

				foo = outdent\`
				→→foo(
				→→→→bar,
				→→)
				\`
			`),
		},
		{
			name: 'Detects indentation from lines with inline templates',
			code: fixInput(`
				if (foo) {
				→→const example = \`inline\`;
				}

				foo = outdent\`
				foo
				bar
				\`
			`),
			errors,
			output: fixInput(`
				if (foo) {
				→→const example = \`inline\`;
				}

				foo = outdent\`
				→→foo
				→→bar
				\`
			`),
		},
		{
			name: 'Detects spaces used elsewhere in the file',
			code: fixInput(`
				if (foo) {
				••••bar();
				}

				foo = outdent\`
				foo(
				••••bar,
				)
				\`
			`),
			errors,
			output: fixInput(`
				if (foo) {
				••••bar();
				}

				foo = outdent\`
				••••foo(
				••••••••bar,
				••••)
				\`
			`),
		},
		{
			name: 'Detects tabs from the current template when there is no source indentation',
			code: fixInput(`
				foo = outdent\`
				foo(
				→→bar,
				)
				\`
			`),
			errors,
			output: fixInput(`
				foo = outdent\`
				→→foo(
				→→→→bar,
				→→)
				\`
			`),
		},
		{
			name: 'Ignores whitespace-only lines when detecting tabs from the current template',
			code: fixInput(`
				foo = outdent\`
				••••
				foo(
				→→bar,
				)
				\`
			`),
			errors,
			output: fixInput(`
				foo = outdent\`
				••••
				→→foo(
				→→→→bar,
				→→)
				\`
			`),
		},
		{
			name: 'Ignores indentation inside the template when detecting source indentation',
			code: fixInput(`
				if (foo) {
				••bar();
				}

				foo = outdent\`
				foo(
				→→bar,
				→→baz,
				)
				\`
			`),
			errors,
			output: fixInput(`
				if (foo) {
				••bar();
				}

				foo = outdent\`
				••foo(
				••→→bar,
				••→→baz,
				••)
				\`
			`),
		},
		{
			name: 'Ignores indentation inside other templates when detecting source indentation',
			code: fixInput(`
				foo = outdent\`
				foo
				bar
				\`

				bar = outdent\`
				bar(
				→→baz,
				)
				\`
			`),
			errors: [...errors, ...errors],
			output: fixInput(`
				foo = outdent\`
				••foo
				••bar
				\`

				bar = outdent\`
				→→bar(
				→→→→baz,
				→→)
				\`
			`),
		},
		{
			options: [{
				tags: ['customIndentableTag'],
			}],
			code: fixInput(`
				foo = customIndentableTag\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
				foo = differentTagThatMightBeWhitespaceSensitive\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
				foo = \`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
			`),
			errors,
			output: fixInput(`
				foo = customIndentableTag\`
				••one
				••two
				••••three
				\`
				foo = differentTagThatMightBeWhitespaceSensitive\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
				foo = \`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
			`),
		},
		{
			options: [{
				tags: ['utils.dedent'],
			}],
			code: fixInput(`
				foo = utils.dedent\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
			`),
			errors,
			output: fixInput(`
				foo = utils.dedent\`
				••one
				••two
				••••three
				\`
			`),
		},
		{
			options: [{
				tags: ['customIndentableTag'],
				selectors: [':not(TaggedTemplateExpression) > TemplateLiteral'],
			}],
			code: fixInput(`
				foo = customIndentableTag\`
				••••••••one1
				••••••••two1
				••••••••••three1
				••••••••\`
				foo = differentTagThatMightBeWhitespaceSensitive\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
				foo = \`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
			`),
			errors: [...errors, ...errors],
			output: fixInput(`
				foo = customIndentableTag\`
				••one1
				••two1
				••••three1
				\`
				foo = differentTagThatMightBeWhitespaceSensitive\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
				foo = \`
				••one
				••two
				••••three
				\`
			`),
		},
		{
			code: fixInput(`
				function foo() {
				••return dedent\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
				}
			`),
			errors,
			output: fixInput(`
				function foo() {
				••return dedent\`
				••••one
				••••two
				••••••three
				••\`
				}
			`),
		},
		{
			code: fixInput(`
				// a
				// bb
				// ccc
				// dddd
				function foo() {
				••return dedent\`
				••••••••one
				••••••••two
				••••••••••three \${3} four
				••••••••••••five
				••••••••••••••\${{f: 5}}
				••••••••••••six
				••••••••\`
				}
			`),
			errors,
			output: fixInput(`
				// a
				// bb
				// ccc
				// dddd
				function foo() {
				••return dedent\`
				••••one
				••••two
				••••••three \${3} four
				••••••••five
				••••••••••\${{f: 5}}
				••••••••six
				••\`
				}
			`),
		},
		{
			code: fixInput(`
				foo = gql\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
				foo = sql\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
				foo = dedent\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
				foo = outdent\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
				foo = somethingElse\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
			`),
			errors: [...errors, ...errors, ...errors, ...errors],
			output: fixInput(`
				foo = gql\`
				••one
				••two
				••••three
				\`
				foo = sql\`
				••one
				••two
				••••three
				\`
				foo = dedent\`
				••one
				••two
				••••three
				\`
				foo = outdent\`
				••one
				••two
				••••three
				\`
				foo = somethingElse\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
			`),
		},
		{
			code: fixInput(`
				foo = stripIndent(\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`)
			`),
			errors,
			output: fixInput(`
				foo = stripIndent(\`
				••one
				••two
				••••three
				\`)
			`),
		},
		{
			code: fixInput(`
				html = /* HTML */ \`
				••••••••<div>
				••••••••••<span>hello</span>
				••••••••</div>
				••••••••\`
			`),
			errors,
			output: fixInput(`
				html = /* HTML */ \`
				••<div>
				••••<span>hello</span>
				••</div>
				\`
			`),
		},
		{
			code: fixInput(`
				html = /* html */ \`
				••••••••<div>
				••••••••••<span>hello</span>
				••••••••</div>
				••••••••\`
			`),
			errors,
			output: fixInput(`
				html = /* html */ \`
				••<div>
				••••<span>hello</span>
				••</div>
				\`
			`),
		},
		{
			code: fixInput(`
				html = /* indent */ \`
				••••••••<div>
				••••••••••<span>hello</span>
				••••••••</div>
				••••••••\`
			`),
			errors,
			output: fixInput(`
				html = /* indent */ \`
				••<div>
				••••<span>hello</span>
				••</div>
				\`
			`),
		},
		{
			options: [{
				comments: ['please indent me!'],
			}],
			code: fixInput(`
				html = /* please indent me! */ \`
				••••••••<div>
				••••••••••<span>hello</span>
				••••••••</div>
				••••••••\`
			`),
			errors,
			output: fixInput(`
				html = /* please indent me! */ \`
				••<div>
				••••<span>hello</span>
				••</div>
				\`
			`),
		},
		{
			options: [{
				indent: 10,
			}],
			code: fixInput(`
				foo = dedent\`
				••one
				••two
				••••three
				\`
			`),
			errors,
			output: fixInput(`
				foo = dedent\`
				••••••••••one
				••••••••••two
				••••••••••••three
				\`
			`),
		},
		{
			options: [{
				indent: '\t'.repeat(4),
			}],
			code: fixInput(`
				foo = dedent\`
				••one
				••two
				••••three
				\`
			`),
			errors,
			output: fixInput(`
				foo = dedent\`
				→→→→→→→→one
				→→→→→→→→two
				→→→→→→→→••three
				\`
			`),
		},
		{
			options: [{
				selectors: ['* TemplateLiteral', '* > TemplateLiteral'],
			}],
			code: fixInput(`
				foo = \`
				one
				two
				••three
				\`
			`),
			// Make sure we only report one error, even when multiple selectors match
			errors,
			output: fixInput(`
				foo = \`
				••one
				••two
				••••three
				\`
			`),
		},
		{
			options: [{
				selectors: ['* > TemplateLiteral'],
				comments: ['indentme'],
			}],
			code: fixInput(`
				foo = /* INDENTME */ \`
				one
				two
				••three
				\`
			`),
			// Make sure we only report one error, even when multiple selectors match
			errors,
			output: fixInput(`
				foo = /* INDENTME */ \`
				••one
				••two
				••••three
				\`
			`),
		},
		{
			options: [{
				functions: ['customDedentFunction1', 'utils.customDedentFunction2'],
			}],
			code: fixInput(`
				foo = customDedentFunction1(\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`)
				foo = utils.customDedentFunction2('some-other-arg', \`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`)
			`),
			errors: [...errors, ...errors],
			output: fixInput(`
				foo = customDedentFunction1(\`
				••one
				••two
				••••three
				\`)
				foo = utils.customDedentFunction2('some-other-arg', \`
				••one
				••two
				••••three
				\`)
			`),
		},
		{
			code: fixInput(`
				outdent\`
				before
				before\${
				expression
				}after
				after
				\`
			`),
			errors,
			output: fixInput(`
				outdent\`
				••before
				••before\${
				expression
				}after
				••after
				\`
			`),
		},
		{
			code: fixInput(`
				outdent\`
				••before
				••before\${
				→→→→→→outdent\`
				inner
				→→→→→→\`
				}after
				••after
				\`
			`),
			errors,
			output: fixInput(`
				outdent\`
				••before
				••before\${
				→→→→→→outdent\`
				→→→→→→→→inner
				→→→→→→\`
				}after
				••after
				\`
			`),
		},
		{
			name: 'Lines with whitespaces are kept trimmed',
			code: fixInput(`
				outdent\`
				••Line1
				••
				••Line2
				\`
			`),
			errors,
			output: fixInput(`
				outdent\`
				••Line1

				••Line2
				\`
			`),
		},
		{
			name: 'Indents a template that starts on an indented line by the indent of the file',
			code: fixInput(`
				function foo() {
				••••const text = outdent\`
				select
				••••\`;
				}
			`),
			errors,
			output: fixInput(`
				function foo() {
				••••const text = outdent\`
				••••••••select
				••••\`;
				}
			`),
		},
		{
			name: 'Does not use the indent of the template content for a template on an indented line, since it includes the margin',
			code: fixInput(`
				const text = \`
				→→\${outdent\`
				→→→→→→select
				→→\`}
				\`;
			`),
			errors,
			output: fixInput(`
				const text = \`
				→→\${outdent\`
				→→→→select
				→→\`}
				\`;
			`),
		},
	],
	/**
	@type {import('eslint').RuleTester.ValidTestCase[]}
	*/
	valid: [
		'foo = dedent`one two three`',
		// The fixed output of a template on an indented line is stable on the next pass
		fixInput(`
			const text = \`
			→→\${outdent\`
			→→→→select
			→→\`}
			\`;
		`),
		fixInput(`
			function foo() {
			→→const query = sql\`SELECT *
			→→→→FROM students
			→→\`;
			}
		`),
		fixInput(`
			function foo() {
			→→const text = dedent\`first line
			→→→→second line
			→→\`;
			}
		`),
		'outdent`first line\n  second line\n`',
		'dedent`  first line\n    second line\n`',
		'dedent`\tfirst line\r\n\t\tsecond line\r\n`',
		outdent`
			dedent\`\${value}
			  second line
			\`
		`,
		outdent`
			dedent\` \${
			value
			}
			  second line
			\`
		`,
		'dedent(`first line\n  second line\n`)',
		'stripIndent(`first line\n  second line\n`)',
		'/* HTML */ `<div>\n  </div>\n`',
		{
			code: '`first line\n  second line\n`',
			options: [{selectors: ['TemplateLiteral']}],
		},
		'expect(foo).toMatchInlineSnapshot(`first line\n  second line\n`)',
		fixInput(`
			foo = outdent\`
			→→foo
			→→bar
			\`
		`),
		fixInput(`
			function f() {
			→→foo = dedent\`
			→→→→one
			→→→→two
			→→→→→→three
			→→→→four
			→→\`
			}
		`),
		fixInput([
			'function f() {',
			'→→foo = dedent`',
			'→→→→one',
			'',
			'→→→→two',
			'→→→→→→three',
			'→→→→four',
			'→→`',
			'}',
		].join('\n')),
		fixInput(`
			function f() {
			••foo = dedent\`
			••••one
			••••two
			••••••three
			••••four
			••\`
			}
		`),
		{
			options: [{
				tags: ['somethingOtherThanDedent'],
				functions: ['somethingOtherThanStripIndent'],
			}],
			code: fixInput(`
				foo = stripIndent(\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`)
				foo = dedent\`
				••••••••one
				••••••••two
				••••••••••three
				••••••••\`
			`),
		},
		'stripIndent(foo)',
		{
			options: [{
				selectors: ['TemplateElement'],
			}],
			// Bad selector; no template literal match
			code: fixInput(`
				foo = \`
				••••••one
				••••••two
				••••••••three
				\`
			`),
		},
		'``',
		{
			options: [{
				comments: [],
			}],
			code: fixInput(`
				foo = /* indent */ \`
				••••••one
				••••••two
				••••••••three
				\`
			`),
		},
		fixInput(`
			outdent\`
			••before
			••before\${
			expression
			}after
			••after
			\`
		`),
		fixInput(`
			outdent\`
			••before
			••before\${
			••••••normalTemplate\`
			inner
			••••••\`
			}after
			••after
			\`
		`),
		{
			name: 'Trailing spaces in the last line are preserved',
			code: fixInput(`
				outdent\`
				••Line with trailing spaces••••
				\`
			`),
		},
		{
			name: 'Trailing spaces in non-last line are preserved',
			code: fixInput(`
				outdent\`
				••Line with trailing spaces••••
				••Line without trailing spaces
				\`
			`),
		},
		{
			name: 'Empty lines are preserved',
			code: fixInput(`
				outdent\`
				••Line1

				••Line2
				\`
			`),
		},
	],
});

// `expect().toMatchInlineSnapshot()`
const INVALID_SNAPSHOT = `\`
    one
      three
      \`
`;
ruleTest.snapshot({
	valid: [
		`expect(foo)[toMatchInlineSnapshot](${INVALID_SNAPSHOT})`,
		`expect(foo).toMatchInlineSnapshot?.(${INVALID_SNAPSHOT})`,
		`expect(foo)?.toMatchInlineSnapshot(${INVALID_SNAPSHOT})`,
		`expect?.(foo).toMatchInlineSnapshot(${INVALID_SNAPSHOT})`,
		`expect(foo).toMatchInlineSnapshot(${INVALID_SNAPSHOT}, extraArgument)`,
		`expect(foo).toMatchInlineSnapshot(extraArgument, ${INVALID_SNAPSHOT})`,
		'expect(foo).toMatchInlineSnapshot()',
		`expect(foo, extraArgument).toMatchInlineSnapshot(${INVALID_SNAPSHOT})`,
		`expect().toMatchInlineSnapshot(${INVALID_SNAPSHOT})`,
		`expect(foo).notToMatchInlineSnapshot(${INVALID_SNAPSHOT})`,
		`assert.expect(foo).toMatchInlineSnapshot(${INVALID_SNAPSHOT})`,
		`expect.toMatchInlineSnapshot(${INVALID_SNAPSHOT})`,
		`notExpect(foo).toMatchInlineSnapshot(${INVALID_SNAPSHOT})`,
		`new expect(foo).toMatchInlineSnapshot(${INVALID_SNAPSHOT})`,
		`new (expect(foo).toMatchInlineSnapshot)(${INVALID_SNAPSHOT})`,
		outdent`
			expect(foo).toMatchInlineSnapshot(\`
			  foo
			  bar
			\`)
		`,
	],
	invalid: [
		`expect(foo).toMatchInlineSnapshot(${INVALID_SNAPSHOT})`,
	],
});

// ESLint reports an unusable AST selector as a syntax error naming the selector and the position. An empty or whitespace-only selector skips that check and dies on `undefined` instead, so the schema has to reject it before the rule ever registers a listener.
test('an empty `selectors` entry is rejected by the schema', t => {
	const linter = new Linter();

	for (const ruleName of ['template-indent', 'isolated-functions']) {
		for (const selector of ['', ' ', '\t']) {
			t.assert.throws(
				() =>
					linter.verify('const a = 1;', {
						files: ['**'],
						plugins: {unicorn: plugin},
						rules: {[`unicorn/${ruleName}`]: ['error', {selectors: [selector]}]},
					}, 'index.js'),
				error => {
					t.assert.match(error.message, /should be string|should match pattern|should NOT be shorter/u, `${ruleName} with ${JSON.stringify(selector)}`);
					t.assert.doesNotMatch(error.message, /reading 'type'/u, `${ruleName} with ${JSON.stringify(selector)} must not be a TypeError`);
					return true;
				},
			);
		}

		// A selector ESLint cannot parse is still reported by ESLint itself
		t.assert.throws(
			() =>
				linter.verify('const a = 1;', {
					files: ['**'],
					plugins: {unicorn: plugin},
					rules: {[`unicorn/${ruleName}`]: ['error', {selectors: ['[']}]},
				}, 'index.js'),
			{message: /Syntax error in selector/u},
			`${ruleName} with an unparsable selector`,
		);
	}
});

for (const indent of ['', '\f', ' \u00A0', '\n', ' \r\n', '\t\r', ' \u2028', '\u2029 ']) {
	test(`rejects invalid template indentation ${JSON.stringify(indent)}`, t => {
		const linter = new Linter();
		t.assert.throws(() => linter.verify('dedent`\ntext\n`', {
			plugins: {unicorn: plugin},
			rules: {'unicorn/template-indent': ['error', {indent}]},
		}), /Key "unicorn\/template-indent"/u);
	});
}
