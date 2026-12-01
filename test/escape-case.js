/* eslint-disable no-template-curly-in-string */
import nodeTest from 'node:test';
import {Linter} from 'eslint';
import unicorn from '../index.js';
import {getTester, languages, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

const MESSAGE_ID_UPPERCASE = 'escape-uppercase';
const MESSAGE_ID_LOWERCASE = 'escape-lowercase';

nodeTest('scans long backslash runs efficiently', t => {
	const backslashes = '\\\\'.repeat(40_000);
	const code = String.raw`const value = '${backslashes}u00a9${backslashes}\u00a9';`;
	const linter = new Linter();
	const config = {
		plugins: {unicorn},
		rules: {'unicorn/escape-case': 'error'},
	};
	const startUsage = process.cpuUsage();
	const messages = linter.verify(code, config);
	const {user, system} = process.cpuUsage(startUsage);
	const duration = (user + system) / 1000;

	t.assert.strictEqual(messages.length, 1);
	t.assert.strictEqual(messages[0].fix.text, String.raw`'${backslashes}u00a9${backslashes}\u00A9'`);
	t.assert.strictEqual(duration < 2000, true, `Expected linting to use less than 2 seconds of CPU time, but it used ${duration} milliseconds.`);
});

test({
	testerOptions: {languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}}},
	valid: [
		String.raw`<Icon title="\xa9\ud834\u{1d306}" />;`,
		{code: String.raw`<Icon title='\xA9\uD834\u{1D306}' />;`, options: ['lowercase']},
		{code: String.raw`<Icon<string> title="\xa9" />;`, languageOptions: {parser: parsers.typescript}},
	],
	invalid: [
		{
			code: String.raw`<Icon title={'\xa9'} />;`,
			output: String.raw`<Icon title={'\xA9'} />;`,
			errors: [{messageId: MESSAGE_ID_UPPERCASE}],
		},
	],
});

for (const option of ['uppercase', 'lowercase']) {
	test({
		testerOptions: {language: languages.soml.language, plugins: languages.soml.plugins},
		valid: [
			String.raw`value: "\u{e9}\u{1f600}"`,
			String.raw`"\u{e9}": "\u{a}"`,
			String.raw`value: "\\u{AF}"`,
			String.raw`value: '\u{AF}'`,
			String.raw`'\u{AF}': 1`,
			'value: """\n  \\u{e9}\n"""',
		].map(code => ({code, options: [option]})),
		invalid: [],
	});
}

// 'uppercase'
test({
	valid: [
		// Literal string
		String.raw`const foo = "\xA9";`,
		String.raw`const foo = "\uD834";`,
		String.raw`const foo = "\u{1D306}";`,
		String.raw`const foo = "\uD834foo";`,
		String.raw`const foo = "foo\uD834";`,
		String.raw`const foo = "foo \uD834";`,
		String.raw`const foo = "foo \u2500";`,
		String.raw`const foo = "foo \x46";`,
		String.raw`const foo = "foo\\xbar";`,
		String.raw`const foo = "foo\\ubarbaz";`,
		String.raw`const foo = "foo\\\\xbar";`,
		String.raw`const foo = "foo\\\\ubarbaz";`,
		String.raw`const foo = "\ca";`,

		// TemplateLiteral
		'const foo = `\\xA9`;',
		'const foo = `\\uD834`;',
		'const foo = `\\u{1D306}`;',
		'const foo = `\\uD834foo`;',
		'const foo = `foo\\uD834`;',
		'const foo = `foo \\uD834`;',
		'const foo = `${"\u{D834} foo"} \\uD834`;',
		'const foo = `foo \\u2500`;',
		'const foo = `foo \\x46`;',
		'const foo = `foo\\\\xbar`;',
		'const foo = `foo\\\\ubarbaz`;',
		'const foo = `foo\\\\\\\\xbar`;',
		'const foo = `foo\\\\\\\\ubarbaz`;',
		'const foo = `\\ca`;',
		'const foo = String.raw`\\uAaAa`;',
		// Tagged template literals are ignored because tags can observe raw escapes.
		// #2341
		'const foo = tagged`\\xa9`;',
		'const foo = tagged`\\uAaAa`;',
		'const foo = tagged`\\u{00b1}`;',

		// Literal regex
		String.raw`const foo = /foo\xA9/`,
		String.raw`const foo = /foo\uD834/`,
		String.raw`const foo = /foo\u{1D306}/u`,
		String.raw`const foo = /foo\cA/`,
		String.raw`const foo = /\u{AaAa}/;`,
		String.raw`const foo = /\u{abcd}/g;`,
		// Escape
		String.raw`const foo = /foo\\xa9/;`,
		String.raw`const foo = /foo\\\\xa9/;`,
		String.raw`const foo = /foo\\uD834/`,
		String.raw`const foo = /foo\\u{1}/u`,
		String.raw`const foo = /foo\\cA/`,

		// RegExp
		String.raw`const foo = new RegExp("/\xA9")`,
		String.raw`const foo = new RegExp("/\uD834/")`,
		String.raw`const foo = new RegExp("/\u{1D306}/", "u")`,
		String.raw`const foo = new RegExp("/\ca/")`,
		String.raw`const foo = new RegExp("/\cA/")`,
	],
	invalid: [
		// Literal string
		{
			code: String.raw`const foo = "\xa9";`,
			output: String.raw`const foo = "\xA9";`,
		},

		// Mixed cases
		{
			code: String.raw`const foo = "\xAa";`,
			output: String.raw`const foo = "\xAA";`,
		},
		{
			code: String.raw`const foo = "\uAaAa";`,
			output: String.raw`const foo = "\uAAAA";`,
		},
		{
			code: String.raw`const foo = "\u{AaAa}";`,
			output: String.raw`const foo = "\u{AAAA}";`,
		},

		// Many
		{
			code: String.raw`const foo = "\xAab\xaab\xAAb\uAaAab\uaaaab\uAAAAb\u{AaAa}b\u{aaaa}b\u{AAAA}";`,
			output: String.raw`const foo = "\xAAb\xAAb\xAAb\uAAAAb\uAAAAb\uAAAAb\u{AAAA}b\u{AAAA}b\u{AAAA}";`,
		},

		{
			code: String.raw`const foo = "\ud834";`,
			output: String.raw`const foo = "\uD834";`,
		},
		{
			code: String.raw`const foo = "\u{1d306}";`,
			output: String.raw`const foo = "\u{1D306}";`,
		},
		{
			// Single hex digit in `\u{…}`
			code: String.raw`const foo = "\u{a}";`,
			output: String.raw`const foo = "\u{A}";`,
		},
		{
			code: String.raw`const foo = "\ud834foo";`,
			output: String.raw`const foo = "\uD834foo";`,
		},
		{
			code: String.raw`const foo = "foo\ud834";`,
			output: String.raw`const foo = "foo\uD834";`,
		},
		{
			code: String.raw`const foo = "foo \ud834";`,
			output: String.raw`const foo = "foo \uD834";`,
		},
		{
			code: String.raw`const foo = "\\\ud834foo";`,
			output: String.raw`const foo = "\\\uD834foo";`,
		},
		{
			code: String.raw`const foo = "foo\\\ud834";`,
			output: String.raw`const foo = "foo\\\uD834";`,
		},
		{
			code: String.raw`const foo = "foo \\\ud834";`,
			output: String.raw`const foo = "foo \\\uD834";`,
		},

		// TemplateLiteral
		{
			code: 'const foo = `\\xa9`;',
			output: 'const foo = `\\xA9`;',
		},
		{
			code: 'const foo = `a\\xa9\r\n${foo}b`;',
			output: 'const foo = `a\\xA9\r\n${foo}b`;',
		},
		{
			code: 'const foo = `\\ud834`;',
			output: 'const foo = `\\uD834`;',
		},
		{
			code: 'const foo = `\\u{1d306}`;',
			output: 'const foo = `\\u{1D306}`;',
		},
		{
			code: 'const foo = `\\ud834foo`;',
			output: 'const foo = `\\uD834foo`;',
		},
		{
			code: 'const foo = `foo\\ud834`;',
			output: 'const foo = `foo\\uD834`;',
		},
		{
			code: 'const foo = `foo \\ud834`;',
			output: 'const foo = `foo \\uD834`;',
		},
		{
			code: 'const foo = `${"\u{D834} foo"} \\ud834`;',
			output: 'const foo = `${"\u{D834} foo"} \\uD834`;',
		},
		{
			code: 'const foo = `\\ud834${foo}\\ud834${foo}\\ud834`;',
			output: 'const foo = `\\uD834${foo}\\uD834${foo}\\uD834`;',
			errors: Array.from({length: 3}, () => ({messageId: MESSAGE_ID_UPPERCASE})),
		},
		{
			code: 'const foo = `\\\\\\ud834foo`;',
			output: 'const foo = `\\\\\\uD834foo`;',
		},
		{
			code: 'const foo = `foo\\\\\\ud834`;',
			output: 'const foo = `foo\\\\\\uD834`;',
		},
		{
			code: 'const foo = `foo \\\\\\ud834`;',
			output: 'const foo = `foo \\\\\\uD834`;',
		},
		{
			code: 'const foo = `\\uAaAa```;',
			output: 'const foo = `\\uAAAA```;',
		},

		// Mixed cases
		{
			code: 'const foo = `\\xAa`;',
			output: 'const foo = `\\xAA`;',
		},
		{
			code: 'const foo = `\\uAaAa`;',
			output: 'const foo = `\\uAAAA`;',
		},
		{
			code: 'const foo = `\\u{AaAa}`;',
			output: 'const foo = `\\u{AAAA}`;',
		},

		// Many
		{
			code: 'const foo = `\\xAab\\xaab\\xAA${foo}\\uAaAab\\uaaaab\\uAAAAb\\u{AaAa}${foo}\\u{aaaa}b\\u{AAAA}`;',
			output: 'const foo = `\\xAAb\\xAAb\\xAA${foo}\\uAAAAb\\uAAAAb\\uAAAAb\\u{AAAA}${foo}\\u{AAAA}b\\u{AAAA}`;',
			errors: Array.from({length: 3}, () => ({messageId: MESSAGE_ID_UPPERCASE})),
		},

		// Literal regex
		{
			code: String.raw`const foo = /\xa9/;`,
			output: String.raw`const foo = /\xA9/;`,
		},
		{
			code: String.raw`const foo = /\ud834/`,
			output: String.raw`const foo = /\uD834/`,
		},
		{
			code: String.raw`const foo = /\u{1d306}/u`,
			output: String.raw`const foo = /\u{1D306}/u`,
		},
		{
			// Single hex digit in `\u{…}` (regex)
			code: String.raw`const foo = /\u{a}/u`,
			output: String.raw`const foo = /\u{A}/u`,
		},
		{
			code: String.raw`const foo = /\ca/`,
			output: String.raw`const foo = /\cA/`,
		},
		{
			code: String.raw`const foo = /foo\\\xa9/;`,
			output: String.raw`const foo = /foo\\\xA9/;`,
		},
		{
			code: String.raw`const foo = /foo\\\\\xa9/;`,
			output: String.raw`const foo = /foo\\\\\xA9/;`,
		},

		// Mixed cases
		{
			code: String.raw`const foo = /\xAa/;`,
			output: String.raw`const foo = /\xAA/;`,
		},
		{
			code: String.raw`const foo = /\uAaAa/;`,
			output: String.raw`const foo = /\uAAAA/;`,
		},
		{
			code: String.raw`const foo = /[\u{AaAa}]/v;`,
			output: String.raw`const foo = /[\u{AAAA}]/v;`,
		},

		// Many
		{
			code: String.raw`const foo = /\xAab\xaab\xAAb\uAaAab\uaaaab\uAAAAb\u{AaAa}b\u{aaaa}b\u{AAAA}b\ca/;`,
			output: String.raw`const foo = /\xAAb\xAAb\xAAb\uAAAAb\uAAAAb\uAAAAb\u{AaAa}b\u{aaaa}b\u{AAAA}b\cA/;`,
		},

		// RegExp
		{
			code: String.raw`const foo = new RegExp("/\xa9")`,
			output: String.raw`const foo = new RegExp("/\xA9")`,
		},
		{
			code: String.raw`const foo = new RegExp("/\ud834/")`,
			output: String.raw`const foo = new RegExp("/\uD834/")`,
		},
		{
			code: String.raw`const foo = new RegExp("/\u{1d306}/", "u")`,
			output: String.raw`const foo = new RegExp("/\u{1D306}/", "u")`,
		},
	].map(item => ({errors: [{messageId: MESSAGE_ID_UPPERCASE}], ...item})),
});

// 'lowercase'
test({
	valid: [
		// Literal string
		String.raw`const foo = "\xa9";`,
		String.raw`const foo = "\ud834";`,
		String.raw`const foo = "\u{1d306}";`,
		String.raw`const foo = "\ud834foo";`,
		String.raw`const foo = "foo\ud834";`,
		String.raw`const foo = "foo \ud834";`,
		String.raw`const foo = "foo\\xBAR";`,
		String.raw`const foo = "foo\\uBARBAZ";`,
		String.raw`const foo = "foo\\\\xBAR";`,
		String.raw`const foo = "foo\\\\uBARBAZ";`,
		String.raw`const foo = "\cA";`,

		// TemplateLiteral
		'const foo = `\\xa9`;',
		'const foo = `\\ud834`;',
		'const foo = `\\u{1d306}`;',
		'const foo = `\\ud834FOO`;',
		'const foo = `foo\\ud834`;',
		'const foo = `foo \\ud834`;',
		'const foo = `${"\u{D834} foo"} \\ud834`;',
		'const foo = `foo\\\\xBAR`;',
		'const foo = `foo\\\\uBARBAZ`;',
		'const foo = `foo\\\\\\\\xBAR`;',
		'const foo = `foo\\\\\\\\uBARBAZ`;',
		'const foo = `\\ca`;',
		'const foo = String.raw`\\uAaAa`;',
		// Tagged template literals are ignored because tags can observe raw escapes.
		// #2341
		'const foo = tagged`\\xA9`;',
		'const foo = tagged`\\uaAaA`;',
		'const foo = tagged`\\u{00B1}`;',

		// Literal regex
		String.raw`const foo = /foo\xa9/`,
		String.raw`const foo = /foo\ud834/`,
		String.raw`const foo = /foo\u{1d306}/u`,
		String.raw`const foo = /foo\ca/`,
		String.raw`const foo = /\u{aAaA}/;`,
		// Escape
		String.raw`const foo = /foo\\xA9/;`,
		String.raw`const foo = /foo\\\\xA9/;`,
		String.raw`const foo = /foo\\ud834/`,
		String.raw`const foo = /foo\\u{1}/u`,
		String.raw`const foo = /foo\\ca/`,

		// RegExp
		String.raw`const foo = new RegExp("/\xa9")`,
		String.raw`const foo = new RegExp("/\ud834/")`,
		String.raw`const foo = new RegExp("/\u{1d306}/", "u")`,
		String.raw`const foo = new RegExp("/\ca/")`,
		String.raw`const foo = new RegExp("/\cA/")`,
	].map(code => ({code, options: ['lowercase']})),
	invalid: [
		// Literal string
		{
			code: String.raw`const foo = "\xA9";`,
			output: String.raw`const foo = "\xa9";`,
		},

		// Mixed cases
		{
			code: String.raw`const foo = "\xaA";`,
			output: String.raw`const foo = "\xaa";`,
		},
		{
			code: String.raw`const foo = "\uaAaA";`,
			output: String.raw`const foo = "\uaaaa";`,
		},
		{
			code: String.raw`const foo = "\u{aAaA}";`,
			output: String.raw`const foo = "\u{aaaa}";`,
		},

		// Many
		{
			code: String.raw`const foo = "\xAab\xaAb\xaab\xAAb\uAaAab\uaaaab\uAAAAb\u{AaAa}b\u{aaaa}b\u{AAAA}";`,
			output: String.raw`const foo = "\xaab\xaab\xaab\xaab\uaaaab\uaaaab\uaaaab\u{aaaa}b\u{aaaa}b\u{aaaa}";`,
		},

		{
			code: String.raw`const foo = "\uD834";`,
			output: String.raw`const foo = "\ud834";`,
		},
		{
			code: String.raw`const foo = "\u{1D306}";`,
			output: String.raw`const foo = "\u{1d306}";`,
		},
		{
			code: String.raw`const foo = "\uD834FOO";`,
			output: String.raw`const foo = "\ud834FOO";`,
		},
		{
			code: String.raw`const foo = "FOO\uD834";`,
			output: String.raw`const foo = "FOO\ud834";`,
		},
		{
			code: String.raw`const foo = "FOO \uD834";`,
			output: String.raw`const foo = "FOO \ud834";`,
		},
		{
			code: String.raw`const foo = "\\\uD834FOO";`,
			output: String.raw`const foo = "\\\ud834FOO";`,
		},
		{
			code: String.raw`const foo = "FOO\\\uD834";`,
			output: String.raw`const foo = "FOO\\\ud834";`,
		},
		{
			code: String.raw`const foo = "FOO \\\uD834";`,
			output: String.raw`const foo = "FOO \\\ud834";`,
		},

		// TemplateLiteral
		{
			code: 'const foo = `\\xA9`;',
			output: 'const foo = `\\xa9`;',
		},
		{
			code: 'const foo = `\\uD834`;',
			output: 'const foo = `\\ud834`;',
		},
		{
			code: 'const foo = `\\u{1D306}`;',
			output: 'const foo = `\\u{1d306}`;',
		},
		{
			code: 'const foo = `\\uD834FOO`;',
			output: 'const foo = `\\ud834FOO`;',
		},
		{
			code: 'const foo = `FOO\\uD834`;',
			output: 'const foo = `FOO\\ud834`;',
		},
		{
			code: 'const foo = `FOO \\uD834`;',
			output: 'const foo = `FOO \\ud834`;',
		},
		{
			code: 'const foo = `${"\u{D834} FOO"} \\uD834`;',
			output: 'const foo = `${"\u{D834} FOO"} \\ud834`;',
		},
		{
			code: 'const foo = `\\uD834${FOO}\\uD834${FOO}\\uD834`;',
			output: 'const foo = `\\ud834${FOO}\\ud834${FOO}\\ud834`;',
			errors: Array.from({length: 3}, () => ({messageId: MESSAGE_ID_LOWERCASE})),
		},
		{
			code: 'const foo = `\\\\\\uD834FOO`;',
			output: 'const foo = `\\\\\\ud834FOO`;',
		},
		{
			code: 'const foo = `FOO\\\\\\uD834`;',
			output: 'const foo = `FOO\\\\\\ud834`;',
		},
		{
			code: 'const foo = `FOO \\\\\\uD834`;',
			output: 'const foo = `FOO \\\\\\ud834`;',
		},
		{
			code: 'const foo = `\\uaAaA```;',
			output: 'const foo = `\\uaaaa```;',
		},

		// Mixed cases
		{
			code: 'const foo = `\\xaA`;',
			output: 'const foo = `\\xaa`;',
		},
		{
			code: 'const foo = `\\uaAaA`;',
			output: 'const foo = `\\uaaaa`;',
		},
		{
			code: 'const foo = `\\u{aAaA}`;',
			output: 'const foo = `\\u{aaaa}`;',
		},

		// Many
		{
			code: 'const foo = `\\xAab\\xaab\\xaAb\\xAA${foo}\\uAaAab\\uaaaab\\uAAAAb\\u{AaAa}${foo}\\u{aaaa}b\\u{AAAA}`;',
			output: 'const foo = `\\xaab\\xaab\\xaab\\xaa${foo}\\uaaaab\\uaaaab\\uaaaab\\u{aaaa}${foo}\\u{aaaa}b\\u{aaaa}`;',
			errors: Array.from({length: 3}, () => ({messageId: MESSAGE_ID_LOWERCASE})),
		},

		// Literal regex
		{
			code: String.raw`const foo = /\xA9/;`,
			output: String.raw`const foo = /\xa9/;`,
		},
		{
			code: String.raw`const foo = /\uD834/`,
			output: String.raw`const foo = /\ud834/`,
		},
		{
			code: String.raw`const foo = /\u{1D306}/u`,
			output: String.raw`const foo = /\u{1d306}/u`,
		},
		{
			code: String.raw`const foo = /\cA/`,
			output: String.raw`const foo = /\ca/`,
		},
		{
			code: String.raw`const foo = /FOO\\\xA9/;`,
			output: String.raw`const foo = /FOO\\\xa9/;`,
		},
		{
			code: String.raw`const foo = /FOO\\\\\xA9/;`,
			output: String.raw`const foo = /FOO\\\\\xa9/;`,
		},

		// Mixed cases
		{
			code: String.raw`const foo = /\xaA/;`,
			output: String.raw`const foo = /\xaa/;`,
		},
		{
			code: String.raw`const foo = /\uaAaA/;`,
			output: String.raw`const foo = /\uaaaa/;`,
		},
		{
			code: String.raw`const foo = /[\u{aAaA}]/v;`,
			output: String.raw`const foo = /[\u{aaaa}]/v;`,
		},

		// Many
		{
			code: String.raw`const foo = /\xAab\xaAb\xaab\xAAb\uAaAab\uaaaab\uAAAAb\u{AaAa}b\u{aaaa}b\u{AAAA}b\cA/;`,
			output: String.raw`const foo = /\xaab\xaab\xaab\xaab\uaaaab\uaaaab\uaaaab\u{AaAa}b\u{aaaa}b\u{AAAA}b\ca/;`,
		},

		// RegExp
		{
			code: String.raw`const foo = new RegExp("/\xA9")`,
			output: String.raw`const foo = new RegExp("/\xa9")`,
		},
		{
			code: String.raw`const foo = new RegExp("/\uD834/")`,
			output: String.raw`const foo = new RegExp("/\ud834/")`,
		},
		{
			code: String.raw`const foo = new RegExp("/\u{1D306}/", "u")`,
			output: String.raw`const foo = new RegExp("/\u{1d306}/", "u")`,
		},
	].map(item => ({errors: [{messageId: MESSAGE_ID_LOWERCASE}], ...item, options: ['lowercase']})),
});

for (const option of ['uppercase', 'lowercase']) {
	const uppercase = option === 'uppercase';
	const escapes = uppercase ? String.raw`\u00E9\U0001F600\xA9` : String.raw`\u00e9\U0001f600\xa9`;

	test({
		valid: [
			`value = "${escapes}"`,
			`"${escapes}" = 1`,
			String.raw`value = "\\u00e9\\U0001f600\\xa9\\u00E9\\U0001F600\\xA9"`,
			String.raw`"\\u00e9\\U0001f600\\xa9\\u00E9\\U0001F600\\xA9" = 1`,
			String.raw`value = '\u00e9\U0001f600\xa9\u00E9\U0001F600\xA9'`,
			String.raw`'\u00e9\U0001f600\xa9\u00E9\U0001F600\xA9' = 1`,
			String.raw`value = '''\u00e9\U0001f600\xa9\u00E9\U0001F600\xA9'''`,
			'value = 42',
			'value = true',
			'value = 1979-05-27',
		].map(code => ({
			code, name: `TOML ${option}: ${code}`, language: languages.toml.language, plugins: languages.toml.plugins, options: [option],
		})),
		invalid: [
			{
				code: String.raw`value = "\u00eA\U0001f60A\xaB" # Preserve this comment`,
				output: uppercase ? String.raw`value = "\u00EA\U0001F60A\xAB" # Preserve this comment` : String.raw`value = "\u00ea\U0001f60a\xab" # Preserve this comment`,
			},
			{
				code: String.raw`"\u00eA\U0001f60A\xaB" = 1`,
				output: uppercase ? String.raw`"\u00EA\U0001F60A\xAB" = 1` : String.raw`"\u00ea\U0001f60a\xab" = 1`,
			},
			{
				code: 'value = """\n\\u00eA\\U0001f60A\\xaB\n"""',
				output: uppercase ? 'value = """\n\\u00EA\\U0001F60A\\xAB\n"""' : 'value = """\n\\u00ea\\U0001f60a\\xab\n"""',
			},
			{
				code: String.raw`value = "\\\u00eA\\\U0001f60A"`,
				output: uppercase ? String.raw`value = "\\\u00EA\\\U0001F60A"` : String.raw`value = "\\\u00ea\\\U0001f60a"`,
			},
			{
				code: String.raw`["\u00eA"]`,
				output: uppercase ? String.raw`["\u00EA"]` : String.raw`["\u00ea"]`,
			},
			{
				code: String.raw`value = ["\u00eA", {key = "\U0001f60A"}]`,
				output: uppercase ? String.raw`value = ["\u00EA", {key = "\U0001F60A"}]` : String.raw`value = ["\u00ea", {key = "\U0001f60a"}]`,
				errors: Array.from({length: 2}, () => ({messageId: uppercase ? MESSAGE_ID_UPPERCASE : MESSAGE_ID_LOWERCASE})),
			},
		].map(item => ({
			errors: [{messageId: uppercase ? MESSAGE_ID_UPPERCASE : MESSAGE_ID_LOWERCASE}],
			...item,
			name: `TOML ${option}: ${item.code}`,
			language: languages.toml.language, plugins: languages.toml.plugins,
			options: [option],
		})),
	});
}

for (const languageName of ['json', 'jsonc', 'json5']) {
	const {language, plugins} = languages[languageName];
	test({
		testerOptions: {language, plugins},
		valid: [
			String.raw`{"value": "\u00AF", "escaped": "\\u00af"}`,
			'[1, true, null]',
			{code: String.raw`"\u00af"`, options: ['lowercase']},
		].map(testCase => ({name: `${languageName}: ${typeof testCase === 'string' ? testCase : testCase.code}`, ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
		invalid: [
			{
				code: String.raw`{"\u00af": "\u00e9"}`,
				output: String.raw`{"\u00AF": "\u00E9"}`,
				errors: [{messageId: MESSAGE_ID_UPPERCASE}, {messageId: MESSAGE_ID_UPPERCASE}],
			},
			{
				code: String.raw`"\u00AF"`,
				output: String.raw`"\u00af"`,
				options: ['lowercase'],
				errors: [{messageId: MESSAGE_ID_LOWERCASE}],
			},
		].map(testCase => ({name: `${languageName}: ${testCase.code}`, ...testCase})),
	});
}

test.snapshot({
	valid: [
		String.raw`a { content: "\\a9"; }`,
		String.raw`/* \a9 */ a { content: "\A9"; }`,
		String.raw`.\A9 { --\A9: url(\A9.png); }`,
	].map(code => ({code, language: languages.css})),
	invalid: [
		String.raw`a { content: "\a\a9\00a9\1f600\0000afaf"; }`,
		String.raw`.\a9#\e9 { --\a9: url(\e9.png); content: "\\\a9"; }`,
		String.raw`@\6d edia all { a { content: "\a9"; } }`,
		String.raw`a { content: "/* \a9 */"; width: 1p\78; }`,
		{code: String.raw`a { content: "\Aa\1F600"; }`, options: ['lowercase']},
		{code: String.raw`{'value': '\xaf', /* \u00af */ '\u00af': 1}`, language: languages.json5},
	].map(testCase => ({language: languages.css, ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
});

test.snapshot({
	valid: [
		String.raw`value: "\xAF\u00AF\U000000AF"`,
		String.raw`value: '\xaf\u00af\U000000af'`,
		String.raw`value: \xaf`,
		String.raw`value: "\\xaf\\u00af" # \xaf`,
		'value: |\n  \\xaf\n',
		'value: >\n  \\xaf\n',
	].map(code => ({code, language: languages.yaml})),
	invalid: [
		String.raw`value: "\xaf\u00af\U000000af"`,
		String.raw`"\u00af": "\xaf" # preserve`,
		String.raw`value: &anchor "\u00af"`,
		{code: String.raw`value: "\xAF\u00AF\U000000AF"`, options: ['lowercase']},
	].map(testCase => ({language: languages.yaml, ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
});
