import test from 'node:test';
import {Linter} from 'eslint';
import outdent from 'outdent';
import plugin from '../index.js';
import rule from '../rules/string-content.js';
import {getTester, parsers, languages} from './utils/test.js';

const {test: ruleTest} = getTester(import.meta);

const SUGGESTION_MESSAGE_ID = 'replace';

const patterns = {
	unicorn: {
		suggest: '🦄',
	},
	awesome: {
		suggest: '😎',
	},
	quote: {suggest: '\'"'},
};

const noToYesPattern = {
	no: {
		suggest: 'yes',
	},
};

const createError = (match, suggest) => [
	{
		message: `Prefer \`${suggest}\` over \`${match}\`.`,
		suggestions: undefined,
	},
];

const createSuggestionError = (match, suggest, output) => [
	{
		message: `Prefer \`${suggest}\` over \`${match}\`.`,
		suggestions: [
			{
				messageId: SUGGESTION_MESSAGE_ID,
				data: {
					match,
					suggest,
				},
				output,
			},
		],
	},
];

ruleTest({
	testerOptions: {
		languageOptions: {
			parserOptions: {
				ecmaFeatures: {
					jsx: true,
				},
			},
		},
	},
	valid: [
		'const foo = "";',
		// Escape sequences in `TemplateElement` are not text
		{code: 'const foo = `a\\nb`', options: [{patterns: {n: {suggest: 'N'}}}]},
		{code: 'const foo = `\\x41`', options: [{patterns: {4: {suggest: '5'}}}]},
		{code: 'const foo = `\\u0041`', options: [{patterns: {0: {suggest: '1'}}}]},
		// Patterns are regexes over the whole text, so `^` does not match after an escape sequence, the same as in a string literal
		{code: 'const foo = `\\nbad`', options: [{patterns: {'^bad': {suggest: 'good'}}}]},
		{code: String.raw`const foo = "\nbad"`, options: [{patterns: {'^bad': {suggest: 'good'}}}]},
		// A line continuation with CRLF is one escape sequence, so its line feed is not text
		{code: 'const foo = `a\\\r\nb`', options: [{patterns: {'\n': {suggest: 'X'}}}]},
		{code: 'const foo = `\\u{1F984}`', options: [{patterns: {F: {suggest: 'f'}}}]},
		// A match that overlaps an escape sequence is ignored, and the search continues after that match, so a match starting inside it is missed
		{code: 'const foo = `\\nnn`', options: [{patterns: {nn: {suggest: 'X'}}}]},
		...[
			// `Literal` string
			'const foo = \'🦄\';',
			// Not `a string`
			'const foo = 0;',
			// Not `Literal`
			'const foo = bar;',
			/* eslint-disable no-template-curly-in-string */
			// `TemplateLiteral`
			'const foo = `🦄`',
			// Should not escape
			'const foo = `\\`\\${1}`',
			// Ignored
			outdent`
				const foo = gql\`{
					field(input: 'no')
				}\`;
			`,
			outdent`
				const foo = styled.div\`
					background: url('no')
				\`;
			`,
			outdent`
				const foo = styled(Button)\`
					background: url('no')
				\`;
			`,
			outdent`
				const foo = styled.div.attrs({})\`
					background: url('no')
				\`;
			`,
			outdent`
				const foo = styled(Button).attrs({})\`
					background: url('no')
				\`;
			`,
			outdent`
				const foo = html\`
					<div class='test'>no</div>
				\`;
			`,
			outdent`
				const foo = sql\`
					SELECT * FROM users WHERE email = 'no'
				\`;
			`,
			outdent`
				const foo = svg\`
					<svg xmlns="http://www.w3.org/2000/svg"><text>no</text></svg>
				\`;
			`,
			'const foo = styled`no`;',
			'const foo = sql.unsafe`no`;',
			/* eslint-enable no-template-curly-in-string */
		].map(code => ({
			code,
			options: [{patterns: noToYesPattern}],
		})),
		// `caseSensitive` - default (true) should not match different case
		{
			code: 'const foo = "NO"',
			options: [{patterns: noToYesPattern}],
		},
	],
	invalid: [
		// `Literal` string
		{
			code: 'const foo = \'no\'',
			output: 'const foo = \'yes\'',
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		},
		// Only the root of the tag is checked, `foo.styled` is not the `styled` tag
		{
			code: 'const foo = foo.styled`no`;',
			output: 'const foo = foo.styled`yes`;',
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		},
		// Custom patterns
		{
			code: 'const foo = \'unicorn\'',
			output: 'const foo = \'🦄\'',
			options: [{patterns}],
			errors: createError('unicorn', '🦄'),
		},
		// Escape single quote
		{
			code: 'const foo = \'quote\'',
			output: String.raw`const foo = '\'"'`,
			options: [{patterns}],
			errors: createError('quote', '\'"'),
		},
		{
			code: String.raw`const foo = '\\quote\\'`,
			output: String.raw`const foo = '\\\'"\\'`,
			options: [{patterns}],
			errors: createError('quote', '\'"'),
		},
		// Escape double quote
		{
			code: 'const foo = "quote"',
			output: String.raw`const foo = "'\""`,
			options: [{patterns}],
			errors: createError('quote', '\'"'),
		},
		{
			code: String.raw`const foo = "\\quote\\"`,
			output: String.raw`const foo = "\\'\"\\"`,
			options: [{patterns}],
			errors: createError('quote', '\'"'),
		},
		// Not fix
		{
			code: 'const foo = "unicorn"',
			options: [{patterns: {unicorn: {...patterns.unicorn, fix: false}}}],
			errors: createSuggestionError(
				'unicorn',
				'🦄',
				'const foo = "🦄"',
			),
		},
		// Conflict patterns
		{
			code: 'const foo = "a"',
			output: 'const foo = "A"',
			options: [{patterns: {a: 'A', A: 'a'}}],
			errors: createError('a', 'A'),
		},
		{
			code: 'const foo = "A"',
			output: 'const foo = "a"',
			options: [{patterns: {a: 'A', A: 'a'}}],
			errors: createError('A', 'a'),
		},
		{
			code: 'const foo = "aA"',
			output: 'const foo = "AA"',
			options: [{patterns: {a: 'A', A: 'a'}}],
			errors: createError('a', 'A'),
		},
		{
			code: 'const foo = "aA"',
			output: 'const foo = "aa"',
			options: [{patterns: {A: 'a', a: 'A'}}],
			errors: createError('A', 'a'),
		},

		// Escaped pattern
		{
			code: 'const foo = "foo.bar"',
			output: 'const foo = "_______"',
			options: [{patterns: {'.': '_'}}], // <- not escaped
			errors: createError('.', '_'),
		},
		{
			code: 'const foo = "foo.bar"',
			output: 'const foo = "foo_bar"',
			options: [{patterns: {'\\.': '_'}}], // <- escaped
			errors: createError(String.raw`\.`, '_'),
		},

		// Custom message
		{
			code: 'const foo = "foo"',
			output: 'const foo = "bar"',
			options: [{patterns: {foo: {suggest: 'bar', message: '`bar` is better than `foo`.'}}}],
			errors: [{message: '`bar` is better than `foo`.'}],
		},

		// Should not crash on multiline string
		// https://github.com/avajs/ava/blob/7f99aef61f3aed2389ca9407115ad4c9aecada92/test/assert.js#L1477
		{
			code: String.raw`const foo = "no\n"`,
			output: String.raw`const foo = "yes\n"`,
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		},
		// https://github.com/sindresorhus/execa/blob/df08cfb2d849adb31dc764ca3ab5f29e5b191d50/test/error.js#L20
		{
			code: String.raw`const foo = "no\r"`,
			output: String.raw`const foo = "yes\r"`,
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		},

		/* eslint-disable no-template-curly-in-string */
		// `TemplateLiteral`
		{
			code: 'const foo = `no`',
			output: 'const foo = `yes`',
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		},
		// `TemplateElement` position
		{
			code: 'const foo = `no${foo}no${foo}no`',
			output: 'const foo = `yes${foo}yes${foo}yes`',
			options: [{patterns: noToYesPattern}],
			errors: Array.from({length: 3}, () => createError('no', 'yes')[0]),
		},
		{
			code: 'type Id = `${string}${number}no${string}`;',
			output: 'type Id = `${string}${number}yes${string}`;',
			languageOptions: {parser: parsers.typescript},
			options: [{patterns: {'^$': 'default', no: 'yes'}}],
			errors: createError('no', 'yes'),
		},
		{
			code: 'const foo = `no\r\n${foo}no`',
			output: 'const foo = `yes\r\n${foo}yes`',
			options: [{patterns: noToYesPattern}],
			errors: Array.from({length: 2}, () => createError('no', 'yes')[0]),
		},
		// Escape
		{
			code: 'const foo = `foo_foo`',
			output: 'const foo = `bar\\`bar_bar\\`bar`',
			options: [{patterns: {foo: 'bar`bar'}}],
			errors: createError('foo', 'bar`bar'),
		},
		{
			code: 'const foo = `foo_foo`',
			output: 'const foo = `\\${bar}_\\${bar}`',
			options: [{patterns: {foo: '${bar}'}}],
			errors: createError('foo', '${bar}'),
		},
		{
			code: 'const foo = `$foo`', // <-- not escaped $
			output: 'const foo = `\\${bar}`',
			options: [{patterns: {foo: '{bar}'}}],
			errors: createError('foo', '{bar}'),
		},
		{
			code: 'const foo = `\\\\$foo`', // <-- escaped $
			output: 'const foo = `\\\\\\${bar}`',
			options: [{patterns: {foo: '{bar}'}}],
			errors: createError('foo', '{bar}'),
		},
		// Not ignored tag
		{
			code: 'const foo = notIgnoredTag`no`',
			output: 'const foo = notIgnoredTag`yes`',
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		},
		{
			code: outdent`
				const foo = html\`
					<div>no</div>
				\`;
				const bar = notIgnoredTag\`no\`;
			`,
			output: outdent`
				const foo = html\`
					<div>no</div>
				\`;
				const bar = notIgnoredTag\`yes\`;
			`,
			options: [{
				patterns: noToYesPattern,
				selectors: ['TaggedTemplateExpression TemplateElement'],
			}],
			errors: createError('no', 'yes'),
		},

		// Object is not `Identifier`
		{
			code: outdent`
				const foo = 'styled'[div]\`
					background: url('no')
				\`;
			`,
			output: outdent`
				const foo = 'styled'[div]\`
					background: url('yes')
				\`;
			`,
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		},
		{
			code: outdent`
				const foo = bar.html\`
					background: url('no')
				\`;
			`,
			output: outdent`
				const foo = bar.html\`
					background: url('yes')
				\`;
			`,
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		},
		/* eslint-enable no-template-curly-in-string */
		{
			code: outdent`
				const foo = <div className='
					no
				' />
			`,
			output: outdent`
				const foo = <div className='
					yes
				' />
			`,
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		},
		// JSX attribute values can't use backslash escapes; encode the delimiter quote as an HTML entity
		{
			code: 'const foo = <div className=\'quote\' />',
			output: 'const foo = <div className=\'&#39;"\' />',
			options: [{patterns}],
			errors: createError('quote', '\'"'),
		},
		{
			code: 'const foo = <div className="quote" />',
			output: 'const foo = <div className="\'&quot;" />',
			options: [{patterns}],
			errors: createError('quote', '\'"'),
		},
		{
			code: '<span title="no &amp;copy; &quot;" />',
			output: '<span title="yes &amp;copy; &quot;" />',
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		},
		{
			code: '<span title=\'placeholder\' />',
			output: '<span title=\'&amp;#39;\' />',
			options: [{patterns: {placeholder: '&#39;'}}],
			errors: createError('placeholder', '&#39;'),
		},
		{
			code: '<span title="placeholder" />',
			output: null,
			options: [{patterns: {placeholder: {suggest: '&lt;', fix: false}}}],
			errors: createSuggestionError('placeholder', '&lt;', '<span title="&amp;lt;" />'),
		},
		{
			code: '<span title={\'placeholder\'} />',
			output: '<span title={\'&lt;\'} />',
			options: [{patterns: {placeholder: '&lt;'}}],
			errors: createError('placeholder', '&lt;'),
		},
		{
			code: outdent`
				const description = 'no';
				const title = 'no';
			`,
			output: outdent`
				const description = 'yes';
				const title = 'no';
			`,
			options: [{
				patterns: noToYesPattern,
				selectors: ['VariableDeclarator[id.name="description"] > Literal'],
			}],
			errors: createError('no', 'yes'),
		},
		{
			code: outdent`
				const description = \`no\`;
				const title = \`no\`;
			`,
			output: outdent`
				const description = \`yes\`;
				const title = \`no\`;
			`,
			options: [{
				patterns: noToYesPattern,
				selectors: ['VariableDeclarator[id.name="description"] TemplateElement'],
			}],
			errors: createError('no', 'yes'),
		},
		{
			code: outdent`
				const metadata = {
					description: 'no',
					title: 'no',
				};
			`,
			output: outdent`
				const metadata = {
					description: 'yes',
					title: 'no',
				};
			`,
			options: [{
				patterns: noToYesPattern,
				selectors: ['Property[key.name="description"] > Literal'],
			}],
			errors: createError('no', 'yes'),
		},
		{
			code: outdent`
				type FeatureMeta = {
					description: 'no';
					title: 'no';
				};
			`,
			output: outdent`
				type FeatureMeta = {
					description: 'yes';
					title: 'no';
				};
			`,
			options: [{
				patterns: noToYesPattern,
				selectors: ['TSPropertySignature[key.name="description"] TSLiteralType > Literal'],
			}],
			languageOptions: {
				parser: parsers.typescript,
			},
			errors: createError('no', 'yes'),
		},
		{
			code: outdent`
				const description = 'no';
				const title = 'no';
			`,
			output: outdent`
				const description = 'yes';
				const title = 'no';
			`,
			options: [{
				patterns: noToYesPattern,
				selectors: [
					'VariableDeclarator[id.name="description"] > Literal',
					'VariableDeclarator[id.name=/description/] > Literal',
				],
			}],
			errors: createError('no', 'yes'),
		},

		// `caseSensitive: false`
		{
			code: 'const foo = "End of Day"',
			output: 'const foo = "EOD"',
			options: [{patterns: {'end of day': {suggest: 'EOD', caseSensitive: false}}}],
			errors: createError('end of day', 'EOD'),
		},
		{
			code: 'const foo = "END OF DAY"',
			output: 'const foo = "EOD"',
			options: [{patterns: {'end of day': {suggest: 'EOD', caseSensitive: false}}}],
			errors: createError('end of day', 'EOD'),
		},
		// Multiple case variants in one string
		{
			code: 'const foo = "no No NO"',
			output: 'const foo = "yes yes yes"',
			options: [{patterns: {no: {suggest: 'yes', caseSensitive: false}}}],
			errors: createError('no', 'yes'),
		},
		// `caseSensitive: false` with `fix: false`
		{
			code: 'const foo = "NO"',
			options: [{patterns: {no: {suggest: 'yes', caseSensitive: false, fix: false}}}],
			errors: createSuggestionError(
				'no',
				'yes',
				'const foo = "yes"',
			),
		},
		// `caseSensitive: false` with template literal
		{
			code: 'const foo = `NO`',
			output: 'const foo = `yes`',
			options: [{patterns: {no: {suggest: 'yes', caseSensitive: false}}}],
			errors: createError('no', 'yes'),
		},
		// Text after an escaped backslash is still text, and only text is replaced
		{
			code: 'const foo = `\\\\n\\nn`',
			output: 'const foo = `\\\\N\\nN`',
			options: [{patterns: {n: {suggest: 'N'}}}],
			errors: createError('n', 'N'),
		},
		// A lone surrogate can't be written raw in a template, and only a `Literal` can escape it
		{
			code: 'const foo = `no`',
			options: [{patterns: {no: {suggest: '\uD800'}}}],
			errors: createError('no', '\uD800'),
		},
		// The `^` anchor still matches at the start of the template text
		{
			code: 'const foo = `bad\\nx`',
			output: 'const foo = `good\\nx`',
			options: [{patterns: {'^bad': {suggest: 'good'}}}],
			errors: createError('^bad', 'good'),
		},
		// A backslash in the replacement is text, so it is escaped and can't escape the closing backtick
		{
			code: 'const foo = `no`',
			output: 'const foo = `a\\\\n\\\\`',
			options: [{patterns: {no: {suggest: 'a\\n\\'}}}],
			errors: createError('no', 'a\\n\\'),
		},
		// A raw carriage return in a template is read as `\n`, so it is escaped
		{
			code: 'const foo = `no`',
			output: 'const foo = `a\\r\nb`',
			options: [{patterns: {no: {suggest: 'a\r\nb'}}}],
			errors: createError('no', 'a\r\nb'),
		},
	],
});

ruleTest({
	testerOptions: {
		language: languages.toml.language,
		plugins: languages.toml.plugins,
	},
	valid: [
		{code: 'value = "no"', filename: 'example.toml'},
		...[
			'value = "yes"',
			'value = "NO"',
			'# no\n"no" = 1\n[table]\n\'no\'.value = true\n[no-table]\nvalue = 1979-05-27T07:32:00Z',
			'value = [1, 1.5, true, 1979-05-27, 07:32:00]',
			'["no"]\nvalue = { "no" = false }',
		].map(code => ({code, filename: 'example.toml', options: [{patterns: noToYesPattern}]})),
	],
	invalid: [
		...[
			'value = "no"',
			'value = \'no\'',
			'value = """no"""',
			'value = \'\'\'no\'\'\'',
			String.raw`value = "\u006E\u006F"`,
		].map(code => ({
			code,
			output: 'value = "yes"',
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		})),
		{
			code: 'value = """\nno\nnext line""" # no',
			output: String.raw`value = "yes\nnext line" # no`,
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		},
		{
			code: 'value = \'\'\'\nno\nnext line\'\'\'',
			output: String.raw`value = "yes\nnext line"`,
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		},
		{
			code: String.raw`value = '\no'`,
			output: String.raw`value = "\\yes"`,
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		},
		{
			code: 'value = "no"',
			output: String.raw`value = "'\"\\\n\r\t\b\f\u0000\u001f\u007F"`,
			options: [{patterns: {no: '\'"\\\n\r\t\b\f\u0000\u001F\u007F'}}],
			errors: createError('no', '\'"\\\n\r\t\b\f\u0000\u001F\u007F'),
		},
		{
			code: 'value = "unicorn"',
			output: 'value = "🦄"',
			options: [{patterns}],
			errors: createError('unicorn', '🦄'),
		},
		{
			code: 'value = ["no", { "no" = [\'no\'] }]',
			output: 'value = ["yes", { "no" = ["yes"] }]',
			options: [{patterns: noToYesPattern}],
			errors: [...createError('no', 'yes'), ...createError('no', 'yes')],
		},
		{
			code: 'description = "no"\ntitle = "no"',
			output: 'description = "yes"\ntitle = "no"',
			options: [{
				patterns: noToYesPattern,
				selectors: [
					'TOMLKeyValue[key.keys.0.name="description"] > TOMLValue',
					'TOMLKeyValue[key.keys.0.name=/description/] > TOMLValue',
				],
			}],
			errors: createError('no', 'yes'),
		},
		{
			code: 'value = "no No NO"',
			output: 'value = "yes yes yes"',
			options: [{patterns: {no: {suggest: 'yes', caseSensitive: false}}}],
			errors: createError('no', 'yes'),
		},
		{
			code: 'value = "no"',
			output: 'value = "yes"',
			options: [{patterns: {no: {suggest: 'yes', message: 'Use yes.'}}}],
			errors: [{message: 'Use yes.'}],
		},
		{
			code: 'value = \'\'\'NO\'\'\'',
			options: [{patterns: {no: {suggest: 'yes', fix: false, caseSensitive: false}}}],
			errors: createSuggestionError('no', 'yes', 'value = "yes"'),
		},
		...[true, false].map(fix => ({
			code: 'value = "no"',
			options: [{patterns: {no: {suggest: '\uD800', fix}}}],
			errors: createError('no', '\uD800'),
		})),
	].map(testCase => ({filename: 'example.toml', ...testCase})),
});

for (const languageName of ['json', 'jsonc', 'json5']) {
	const {language, plugins} = languages[languageName];
	ruleTest({
		testerOptions: {language, plugins},
		valid: [
			'"no"',
			{code: '["yes", 1, true, null]', options: [{patterns: noToYesPattern}]},
		].map(testCase => ({name: `${languageName}: ${typeof testCase === 'string' ? testCase : testCase.code}`, ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
		invalid: [
			{
				code: String.raw`{"no": ["\u006eo"]}`,
				output: '{"yes": ["yes"]}',
				options: [{patterns: noToYesPattern}],
				errors: [...createError('no', 'yes'), ...createError('no', 'yes')],
			},
			{
				code: '"no"',
				output: String.raw`"\"\\\n\u0000"`,
				options: [{patterns: {no: '"\\\n\u0000'}}],
				errors: createError('no', '"\\\n\u0000'),
			},
			{
				code: '"NO"',
				options: [{patterns: {no: {suggest: 'yes', fix: false, caseSensitive: false}}}],
				errors: createSuggestionError('no', 'yes', '"yes"'),
			},
		].map(testCase => ({name: `${languageName}: ${testCase.code}`, ...testCase})),
	});
}

ruleTest.snapshot({
	valid: [],
	invalid: [{code: String.raw`{'\u006eo': 'no'}`, language: languages.json5, options: [{patterns: noToYesPattern}]}],
});

ruleTest({
	testerOptions: {language: languages.json5.language, plugins: languages.json5.plugins},
	valid: [],
	invalid: [{
		code: '\'no\'',
		output: '"yes\u2028\u2029"',
		options: [{patterns: {no: 'yes\u2028\u2029'}}],
		errors: createError('no', 'yes\u2028\u2029'),
	}],
});

ruleTest.snapshot({
	valid: [
		'a { content: "yes"; font-family: no; } /* no */',
		'.no { --no: no; }',
		{code: 'a { content: "no"; }', options: []},
		{code: 'a { content: "no"; }', options: [{patterns: noToYesPattern, selectors: ['Url']}]},
	].map(testCase => ({language: languages.css, options: [{patterns: noToYesPattern}], ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
	invalid: [
		'a { content: "no"; font-family: "no"; }',
		'a[data-name="no"] { background: url(no.png); }',
		String.raw`a { content: "\6e o"; background: url("\6e o.png"); }`,
		'a { content: \'no\'; background: url( no.png ); }',
		{code: 'a { content: "no"; background: url(no); }', options: [{patterns: {no: '\'"\\\n\r\f\t() a'}}]},
		{code: 'a { content: "NO"; background: url(no); }', options: [{patterns: {no: {suggest: 'yes', fix: false, caseSensitive: false}}}]},
		{code: 'a { content: "no"; background: url(no); }', options: [{patterns: noToYesPattern, selectors: ['Url']}]},
		{code: '{unquoted: "no", "no": \'no\'}', language: languages.json5},
	].map(testCase => ({language: languages.css, options: [{patterns: noToYesPattern}], ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
});

ruleTest({
	testerOptions: {language: languages.css.language, plugins: languages.css.plugins},
	valid: [],
	invalid: [true, false].flatMap(fix => ['\u0000', '\uD800'].map(suggest => ({
		name: `CSS unrepresentable replacement ${JSON.stringify(suggest)}, fix: ${fix}`,
		code: 'a { content: "no"; background: url(no); }',
		options: [{patterns: {no: {suggest, fix}}}],
		errors: [...createError('no', suggest), ...createError('no', suggest)],
	}))),
});

ruleTest({
	testerOptions: {language: languages.css.language, plugins: languages.css.plugins},
	valid: [
		{code: 'a { --message: "no"; --image: url(no); }', options: [{patterns: noToYesPattern}]},
	],
	invalid: [
		...[true, false].map(fix => ({
			name: `CSS URL comment preservation, fix: ${fix}`,
			code: 'a { background: url("no"/* keep */); }',
			options: [{patterns: {no: {suggest: 'yes', fix}}}],
			errors: createError('no', 'yes'),
		})),
		// A report without a fix must not leave `lastIndex` state on the global regex for the next string
		{
			code: 'a { background: url("no"/* keep */); content: "no"; }',
			output: 'a { background: url("no"/* keep */); content: "yes"; }',
			options: [{patterns: noToYesPattern}],
			errors: [...createError('no', 'yes'), ...createError('no', 'yes')],
		},
	],
});

ruleTest({
	testerOptions: {language: languages.yaml.language, plugins: languages.yaml.plugins},
	valid: [
		'value: |\n  no\n',
		'value: >\n  no\n',
		'value: !!str no',
		'value: [1, true, null]',
		'# no\nvalue: yes',
	].map(code => ({code, options: [{patterns: noToYesPattern}]})),
	invalid: [
		...['value: no', 'value: \'no\''].map(code => ({
			code,
			output: 'value: "yes"',
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		})),
		{
			code: 'no: ["no"] # no',
			output: '"yes": ["yes"] # no',
			options: [{patterns: noToYesPattern}],
			errors: [...createError('no', 'yes'), ...createError('no', 'yes')],
		},
		{
			code: String.raw`value: &message "\u006eo"`,
			output: 'value: &message "yes"',
			options: [{patterns: noToYesPattern}],
			errors: createError('no', 'yes'),
		},
		{
			code: 'value: NO',
			options: [{patterns: {no: {suggest: 'yes', caseSensitive: false, fix: false}}}],
			errors: createSuggestionError('no', 'yes', 'value: "yes"'),
		},
		{
			code: 'value: no',
			output: String.raw`value: "\"\\\n\u0000\u007f\u0085\u2028\uffff"`,
			options: [{patterns: {no: '"\\\n\u0000\u007F\u0085\u2028\uFFFF'}}],
			errors: createError('no', '"\\\n\u0000\u007F\u0085\u2028\uFFFF'),
		},
		{
			code: 'value: no',
			options: [{patterns: {no: '\uD800'}}],
			errors: createError('no', '\uD800'),
		},
	],
});

// Same constraint as `template-indent` and `isolated-functions`, which crash on a blank selector.
test('an empty `selectors` entry is rejected by the schema', t => {
	const linter = new Linter();

	for (const selector of ['', ' ']) {
		t.assert.throws(
			() =>
				linter.verify('const a = "teh";', {
					files: ['**'],
					plugins: {unicorn: plugin},
					rules: {'unicorn/string-content': ['error', {selectors: [selector]}]},
				}, 'index.js'),
			{message: /should be string|should match pattern|should NOT be shorter/u},
			`selector ${JSON.stringify(selector)}`,
		);
	}
});

ruleTest.snapshot({
	valid: [
		{code: '\'bad\': \'good\'', options: [{patterns: {bad: 'good'}}]},
		{code: 'value: 1', options: [{patterns: {bad: 'good'}}]},
	].map(testCase => ({language: languages.soml, ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
	invalid: [
		{code: 'value: \'bad\' # keep', options: [{patterns: {bad: 'good'}}]},
		{code: String.raw`value: "\u{62}ad"`, options: [{patterns: {bad: 'good'}}]},
		{code: 'value:\n\t\'\'\'\n\tbad\n\t\'\'\'', options: [{patterns: {bad: 'good'}}]},
		{code: 'value:\n\t"""\n\tbad\n\t"""', options: [{patterns: {bad: 'good'}}]},
		{code: 'value: [\'bad\', {nested: \'bad\'}]', options: [{patterns: {bad: 'good'}}]},
		{code: 'value: \'bad\'', options: [{patterns: {bad: {suggest: '"\\\n\t\b\f\u0000\u007f', message: 'Replace the string content.'}}}]},
		{code: 'value: \'bad\'', options: [{patterns: {bad: String.raw`\u0001`}}]},
		{code: 'value: \'bad\'', options: [{patterns: {bad: '\r'}}]},
		{code: 'value: \'bad\'', options: [{patterns: {bad: {suggest: '\ud800', message: 'Replacement is not representable in SOML.'}}}]},
		{code: 'value: \'bad\'', options: [{patterns: {bad: {suggest: 'good', fix: false}}}]},
		{code: 'value: \'bad\'', options: [{patterns: {bad: {suggest: '\ud800', message: 'Replacement is not representable in SOML.', fix: false}}}]},
		{code: 'value:\n\t""""\n\t\\nbad"""\\n\n\t""""', options: [{patterns: {bad: 'good'}}]},
		{code: 'value: \'bad\'', options: [{patterns: {bad: {suggest: '\n"\\', fix: false}}}]},
	].map(testCase => ({language: languages.soml, ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
});

for (const type of ['Duration', 'Instant']) {
	test(`ignores ${type} values when a selector matches non-string nodes`, t => {
		let listener;
		rule.create({
			options: [{patterns: {bad: 'good'}, selectors: ['*']}],
			sourceCode: {ast: {type: 'Document'}},
			on(selector, registeredListener) {
				t.assert.deepStrictEqual(selector, ['*']);
				listener = registeredListener;
			},
		});

		const node = {
			type,
			get value() {
				throw new Error('Non-string values must not be read.');
			},
		};
		t.assert.strictEqual(listener(node), undefined);
	});
}

ruleTest({
	testerOptions: {language: languages.soml.language, plugins: languages.soml.plugins},
	valid: [
		{code: 'duration: 1h\ninstant: 2026-10-09T10:00:00Z', options: [{patterns: {bad: 'good'}, selectors: ['*']}]},
	],
	invalid: [
		{
			code: 'direct: \'bad\'\narray: [\'bad\']',
			output: 'direct: "good"\narray: [\'bad\']',
			options: [{patterns: {bad: 'good'}, selectors: ['Member > String']}],
			errors: createError('bad', 'good'),
		},
	],
});

ruleTest({
	valid: [
		{
			code: 'const country = "USA";',
			options: [{patterns: {usa: {suggest: 'USA', caseSensitive: false}}}],
		},
		{
			code: 'country: USA',
			...languages.yaml,
			options: [{patterns: {usa: {suggest: 'USA', caseSensitive: false}}}],
		},
		{
			code: 'const value = `\\n`;',
			options: [{patterns: {n: {suggest: 'n', message: 'Avoid this wording.'}}}],
		},
	],
	invalid: [
		{
			code: 'const country = `USA address`;',
			options: [{patterns: {usa: {suggest: 'USA', caseSensitive: false}, address: 'location'}}],
			errors: createError('address', 'location'),
			output: 'const country = `USA location`;',
		},
		...[
			'const value = "legacy";',
			'const value = `legacy`;',
		].map(code => ({
			code,
			options: [{patterns: {legacy: {suggest: 'legacy', message: 'Avoid this wording.'}}}],
			errors: [{message: 'Avoid this wording.', suggestions: []}],
		})),
	],
});

ruleTest({
	valid: [
		{
			code: 'const nonemptyTemplate = `${value}`;', // eslint-disable-line no-template-curly-in-string
			options: [{patterns: {'^$': 'default'}}],
		},
		{
			code: 'value: null',
			...languages.yaml,
			options: [{patterns: {'^$': 'default'}}],
		},
	],
	invalid: [
		{code: 'const empty = "";', output: 'const empty = "default";'},
		{code: 'const empty = ``;', output: 'const empty = `default`;'},
		{code: '{"empty":""}', output: '{"empty":"default"}', ...languages.json},
		{code: 'empty = ""', output: 'empty = "default"', ...languages.toml},
		{code: 'empty: ""', output: 'empty: "default"', ...languages.yaml},
		{code: 'a { content: ""; }', output: 'a { content: "default"; }', ...languages.css},
	].map(testCase => ({...testCase, options: [{patterns: {'^$': 'default'}}], errors: createError('^$', 'default')})),
});

ruleTest({
	valid: [],
	invalid: [
		{code: 'function read(value = 0) { ""; return value; }'},
		{code: '""; with (object) {}', languageOptions: {sourceType: 'script'}},
		{code: 'function read(value = 0) { type Value = number; ("" as const); return value as Value; }', languageOptions: {parser: parsers.typescript}},
		{code: 'const value = "";', output: 'const value = "use strict";'},
	].map(testCase => ({...testCase, options: [{patterns: {'^$': 'use strict'}}], errors: createError('^$', 'use strict')})),
});

ruleTest({
	valid: [],
	invalid: [
		{code: 'function read() { "use strict"; return this; }', languageOptions: {sourceType: 'script'}},
		{code: 'function read() { type Value = number; ("use strict" as const); return this; }', languageOptions: {parser: parsers.typescript}},
		{code: String.raw`function read() { "use\x20strict"; return this; }`, output: 'function read() { "custom directive"; return this; }', languageOptions: {sourceType: 'script'}},
		{code: 'const value = "use strict";', output: 'const value = "custom directive";'},
	].map(testCase => ({...testCase, options: [{patterns: {'^use strict$': 'custom directive'}}], errors: createError('^use strict$', 'custom directive')})),
});
