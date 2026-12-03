import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import outdent from 'outdent';
import plugin from '../index.js';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test: ruleTest} = getTester(import.meta);

test('effectful regexp constructor calls retain evaluation order', t => {
	const code = outdent`
		const regexp = /unfrozen/;
		/** @returns {string} */
		function read() {
			return Object.isFrozen(regexp) ? 'frozen' : 'unfrozen';
		}
		Boolean(read().match(RegExp(Object.freeze(regexp))));
	`;
	const linter = new Linter();
	const result = linter.verifyAndFix(code, {plugins: {unicorn: plugin}, rules: {'unicorn/prefer-regexp-test': 'error'}});
	t.assert.strictEqual(result.fixed, false);
	t.assert.strictEqual(result.messages.length, 1);
	t.assert.strictEqual(result.messages[0].messageId, 'string-match');
	t.assert.strictEqual(runInNewContext(result.output), true);
});

ruleTest({
	valid: [],
	invalid: ['`a` | number', '`a` | RegExp'].map(annotation => ({
		code: `function foo(value: ${annotation}) { if (/a/.exec(value)) {} }`,
		output: `function foo(value: ${annotation}) { if (/a/.test(value)) {} }`,
		languageOptions: {parser: parsers.typescript},
		errors: [{messageId: 'regexp-exec'}],
	})),
});

ruleTest({
	valid: [],
	invalid: [{
		code: 'function foo() { if (string[0].match(/a/)) {} } const string = `abc`;',
		output: 'function foo() { if (/a/.test(string[0])) {} } const string = `abc`;',
		errors: 1,
	}],
});

test('optional match receivers retain short-circuiting', t => {
	const linter = new Linter();
	const config = {
		plugins: {unicorn: plugin},
		rules: {'unicorn/prefer-regexp-test': 'error'},
	};
	for (const [receiver, expected] of [['null', [false, 0]], ['undefined', [false, 0]], ['{value: "x"}', [true, 1]]]) {
		const code = `const object = ${receiver}; let calls = 0; function getPattern() {calls++; return /./;} [Boolean(object?.value.match(getPattern()).length), calls];`;
		const result = linter.verifyAndFix(code, config);
		t.assert.deepStrictEqual(result.messages, []);
		t.assert.strictEqual(result.fixed, false);
		t.assert.deepStrictEqual([...runInNewContext(result.output)], expected);
	}
});

ruleTest({
	valid: [],
	invalid: [
		{
			code: 'if ((object?.value).match(/x/)) {}',
			errors: [{messageId: 'string-match', suggestions: [{messageId: 'suggestion', output: 'if ((/x/).test(object?.value)) {}'}]}],
		},
		{
			code: 'if ((object?.value).search(/x/) !== -1) {}',
			errors: [{messageId: 'string-search', suggestions: [{messageId: 'suggestion', output: 'if ((/x/).test(object?.value)) {}'}]}],
		},
	],
});

ruleTest({
	valid: [
		'if (object?.value.match(/./).length) {}',
		'if (object?.value.match(/./).length > 0) {}',
		'if (getObject()?.value.match(getPattern())?.length) {}',
		'if (object?.getValue().match(/./).length) {}',
		'if (object?.value.match(/./)?.length > 0) {}',
		{code: 'if (object?.value!.match(/./).length) {}', languageOptions: {parser: parsers.typescript}},
	],
	invalid: [{
		code: 'if ((object?.value).match(/./).length) {}',
		errors: [{messageId: 'string-match', suggestions: [{messageId: 'suggestion', output: 'if ((/./).test(object?.value)) {}'}]}],
	}, {
		code: 'if (object?.regexp.exec(value).length) {}',
		errors: [{messageId: 'regexp-exec', suggestions: [{messageId: 'suggestion', output: 'if (object?.regexp.test(value)) {}'}]}],
	}],
});

ruleTest({
	valid: [],
	invalid: [
		{
			code: 'text.search({regexp: /x/}.regexp) !== -1;',
			output: '({regexp: /x/}.regexp).test(text);',
			errors: 1,
		},
		{
			code: 'text.search(({regexp: /x/}.regexp)) !== -1;',
			output: '({regexp: /x/}.regexp).test((text));',
			errors: 1,
		},
		{
			code: 'text.search({regexp: /x/}.regexp!) !== -1;',
			output: '({regexp: /x/}.regexp!).test(text);',
			languageOptions: {parser: parsers.typescript},
			errors: 1,
		},
	],
});

const fixtureDirectory = fileURLToPath(new URL('fixtures/prefer-regexp-test/', import.meta.url));
const typeAware = code => ({
	code,
	filename: 'file.ts',
	languageOptions: {
		parser: typescriptEslintParser,
		parserOptions: {
			tsconfigRootDir: fixtureDirectory,
			projectService: {
				allowDefaultProject: ['*.ts'],
				defaultProject: 'tsconfig.json',
			},
		},
	},
});

for (const languageOptions of [{}, {parser: parsers.typescript}, typeAware('').languageOptions]) {
	ruleTest({
		testerOptions: {languageOptions},
		valid: [
			'/** @param {string} pattern */ function run(pattern) { if (text.match(pattern)) {} }',
			'/** @returns {string} */ function read() { return source; } if (text.search(read()) !== -1) {}',
			'/** @param {() => string} read */ function run(read) { if (text.match(read())) {} }',
			'/** @param {string} regexp */ function run(regexp) { if (regexp.exec(text)) {} }',
		].map(code => ({code, filename: 'file.ts'})),
		invalid: [
			{
				code: '/** @param {string} text */ function run(text) { if (text.match(/x/)) {} }',
				output: '/** @param {string} text */ function run(text) { if (/x/.test(text)) {} }',
				errors: [{messageId: 'string-match'}],
			},
			{
				code: '/** @returns {string} */ function read() { return source; } if (read().search(/x/) !== -1) {}',
				output: '/** @returns {string} */ function read() { return source; } if (/x/.test(read())) {}',
				errors: [{messageId: 'string-search'}],
			},
			{
				code: '/** @param {() => string} read */ function run(read) { if (read().match(/x/g)) {} }',
				errors: [{
					messageId: 'string-match', suggestions: [{
						messageId: 'suggestion',
						output: '/** @param {() => string} read */ function run(read) { if (/x/g.test(read())) {} }',
					}],
				}],
			},
			{
				code: '/** @param {string} text */ function run(text) { return text.search(/x/) /* keep */ !== -1; }',
				errors: [{messageId: 'string-search', suggestions: 0}],
			},
		].map(testCase => ({...testCase, filename: 'file.ts'})),
	});
}

for (const languageOptions of [{parser: parsers.typescript}, typeAware('').languageOptions]) {
	ruleTest({
		testerOptions: {languageOptions},
		valid: [{
			code: '/** @param {boolean} pattern */ function run(pattern: string) { if (text.match(pattern)) {} }',
			filename: 'file.ts',
		}],
		invalid: [{
			code: '/** @param {string} pattern */ function run(pattern: RegExp) { if (text.match(pattern)) {} }',
			filename: 'file.ts',
			errors: [{
				messageId: 'string-match', suggestions: [{
					messageId: 'suggestion',
					output: '/** @param {string} pattern */ function run(pattern: RegExp) { if (pattern.test(text)) {} }',
				}],
			}],
		}],
	});
}

// Keyword spacing and inserted `!`
ruleTest({
	valid: [],
	invalid: [
		{
			code: 'const pattern = /a/; function run() { return"a".search(pattern) !== -1; }',
			output: 'const pattern = /a/; function run() { return pattern.test("a"); }',
			errors: 1,
		},
		{
			code: 'const pattern = /a/; function run() { return"a".search(pattern) === -1; }',
			output: 'const pattern = /a/; function run() { return !pattern.test("a"); }',
			errors: 1,
		},
		{
			code: 'foo\n"a".search(/a/) === -1',
			output: 'foo\n;!/a/.test("a")',
			errors: 1,
		},
		{
			code: 'function run() { return"a".match(/a/) ? true : false; }',
			output: 'function run() { return /a/.test("a") ? true : false; }',
			errors: 1,
		},
		{
			code: 'for (const value of"a".match(/a/) ? [1] : [2]);',
			output: 'for (const value of /a/.test("a") ? [1] : [2]);',
			errors: 1,
		},
		{
			code: 'function run(pattern: RegExp) { return"a".search(pattern) !== -1; }',
			languageOptions: {parser: parsers.typescript},
			errors: [{
				messageId: 'string-search',
				suggestions: [{messageId: 'suggestion', output: 'function run(pattern: RegExp) { return pattern.test("a"); }'}],
			}],
		},
	],
});

ruleTest.snapshot({
	valid: [
		'const bar = !re.test(foo)',
		// Not `boolean`
		'const matches = foo.match(re) || []',
		'const matches = foo.match(re)',
		'const matches = re.exec(foo)',
		'string.search(regex)',
		'const index = string.search(regex)',
		'if (string.search(regex)) {}',
		'while (foo = re.exec(bar)) {}',
		'while ((foo = re.exec(bar))) {}',

		// Method not match
		'if (foo.notMatch(re)) {}',
		'if (re.notExec(foo)) {}',
		// Not `CallExpression`
		'if (foo.match) {}',
		'if (re.exec) {}',
		// Computed
		'if (foo[match](re)) {}',
		'if (re[exec](foo)) {}',
		'if (foo["match"](re)) {}',
		'if (re["exec"](foo)) {}',
		// Not `MemberExpression`
		'if (match(re)) {}',
		'if (exec(foo)) {}',
		// More/Less arguments
		'if (foo.match()) {}',
		'if (re.exec()) {}',
		'if (foo.search() !== -1) {}',
		'if (foo.match(re, another)) {}',
		'if (re.exec(foo, another)) {}',
		'if (foo.search(re, another) !== -1) {}',
		'if (foo.match(...[regexp])) {}',
		'if (re.exec(...[string])) {}',
		'if (foo.search(...[regexp]) !== -1) {}',
		// Not regex
		'if (foo.match(1)) {}',
		'if (foo.match("1")) {}',
		'if (foo.match(null)) {}',
		'if (foo.match(undefined)) {}',
		'if (foo.match(void 0)) {}',
		'const pattern = undefined; if (foo.match(pattern)) {}',
		'const pattern = void 0; if (foo.match(pattern)) {}',
		'if (foo.match(1n)) {}',
		'if (foo.match(true)) {}',
		'if (foo.search(undefined) !== -1) {}',
		'if (foo.search(void 0) !== -1) {}',
		'if (foo.search("1") !== -1) {}',
		'if (foo.search(`1`) !== -1) {}',
		outdent`
			if (foo.search(\`\${pattern}\`) !== -1) {}
		`,
		'const pattern = "1"; if (foo.search(pattern) !== -1) {}',
		'const pattern = `1`; if (foo.search(pattern) !== -1) {}',
		outdent`
			const pattern = \`\${value}\`;
			if (foo.search(pattern) !== -1) {}
		`,
		{
			code: 'type Pattern = string; function foo(pattern: Pattern) { return text.search(pattern) !== -1; }',
			languageOptions: {parser: typescriptEslintParser},
		},
		'const pattern = 1; if (foo.search(pattern) !== -1) {}',
		'if (foo.search(1 + 2) !== -1) {}',

		// Unsupported `String#search()` comparisons
		'if (foo.search(/re/) <= -1) {}',
		'if (-1 !== foo.search(/re/)) {}',
		'if (-1 === foo.search(/re/)) {}',
		'if (0 <= foo.search(/re/)) {}',
		'if (0 > foo.search(/re/)) {}',

		// Known non-string receivers
		'if (({}).match(action)) {}',
		'if ((() => {}).match(action)) {}',
		'if (/string/.match(/regexp/)) {}',
		'if (/string/.search(/regexp/) !== -1) {}',
		'const actionCreator = {}; if (actionCreator.match(action)) {}',
		'const actionCreator = () => {}; if (actionCreator.match(action)) {}',

		// Known non-RegExp arguments
		'const pattern = "1"; if (foo.match(pattern)) {}',
		'const pattern = `1`; if (foo.match(pattern)) {}',
		outdent`
			const pattern = \`\${value}\`;
			if (foo.match(pattern)) {}
		`,
		'const pattern = {}; if (foo.match(pattern)) {}',
		'const pattern = () => {}; if (foo.match(pattern)) {}',
		'const pattern = 1 + 2; if (foo.match(pattern)) {}',
		outdent`
			const object = {pattern: /regexp/};
			Object.defineProperty(object, 'pattern', {get() { return 'regexp'; }});
			if (foo.match(object.pattern)) {}
		`,

		// Known non-RegExp receivers
		'if ("regexp".exec(foo)) {}',
		'const regexp = "regexp"; if (regexp.exec(foo)) {}',
		'const regexp = {}; if (regexp.exec(foo)) {}',
		'const regexp = () => {}; if (regexp.exec(foo)) {}',

		// Known non-string arguments
		'if (regexp.exec({})) {}',
		'if (regexp.exec(/string/)) {}',
		'if (regexp.exec(undefined)) {}',
		'if (regexp.exec(void 0)) {}',
		'const value = {}; if (regexp.exec(value)) {}',
		'const value = () => {}; if (regexp.exec(value)) {}',

		// Unsupported length checks
		'if (uri.match(/unicorn/).length >= 1) {}',
		'if (uri.match(/unicorn/).length === 0) {}',
		'if (0 < uri.match(/unicorn/).length) {}',
		'const Boolean = value => value; const re = /a/; const bar = Boolean(foo.match(re))',
		'const Boolean = value => value; const isNotEmpty = Boolean(uri.match(/unicorn/).length)',
		'function unicorn(Boolean) { const re = /a/; if (Boolean(foo.match(re))) {} }',
		'if (uri.match?.(/unicorn/)?.length) {}',
		'if (!uri.match(/unicorn/).length) {}',
		'if (!uri.match(/unicorn/)?.length) {}',
		'if (!uri.match(/unicorn/).length > 0) {}',
		'if (!(uri.match(/unicorn/).length > 0)) {}',
		'if (!(foo || uri.match(/unicorn/).length)) {}',
		'if (!(foo || uri.match(/unicorn/).length > 0)) {}',
		'if (!Boolean(uri.match(/unicorn/).length)) {}',
		'if (!Boolean(uri.match(/unicorn/).length > 0)) {}',
		'if (!Boolean(foo || uri.match(/unicorn/).length)) {}',
		// Every branch is a string or `null`, so the argument is not a `RegExp`
		'if (foo.match(a ? (b ? "x" : null) : "y")) {}',
		// The type annotation shows the pattern or receiver is not the expected type
		{code: 'function foo(pattern: 1) { if ("string".match(pattern)) {} }', languageOptions: {parser: parsers.typescript}},
		{code: 'function foo(pattern: "a" | 1) { if ("string".match(pattern)) {} }', languageOptions: {parser: parsers.typescript}},
		{code: 'function foo(regexp: String, value: string) { if (regexp.exec(value)) {} }', languageOptions: {parser: parsers.typescript}},
		{code: 'function foo(regexp: (string & {brand: 1}) | number, value: string) { if (regexp.exec(value)) {} }', languageOptions: {parser: parsers.typescript}},
		{code: 'function foo(value: RegExp & {brand: 1}) { if (value.match(/a/)) {} }', languageOptions: {parser: parsers.typescript}},
		{code: 'function foo(pattern) { if ("string".match(<number>pattern)) {} }', languageOptions: {parser: parsers.typescript}},
		{code: 'function foo(pattern) { if ("string".match(pattern satisfies number)) {} }', languageOptions: {parser: parsers.typescript}},
		{code: 'function foo(regexp: String | "a", value: string) { if (regexp.exec(value)) {} }', languageOptions: {parser: parsers.typescript}},
		// `String#match()` turns a number into a `RegExp`, but `1.test(foo)` is not the same
		'if (foo.match(a ? 1 : null)) {}',
	],
	invalid: [
		// `String#match()`
		'const re = /a/; const bar = !foo.match(re)',
		'const re = /a/; const bar = Boolean(foo.match(re))',
		'const re = /a/; const bar = !!Boolean(foo.match(re))',
		'const re = /a/; if (foo.match(re)) {}',
		'const re = /a/; const bar = foo.match(re) ? 1 : 2',
		'const re = /a/; while (foo.match(re)) foo = foo.slice(1);',
		'const re = /a/; do {foo = foo.slice(1)} while (foo.match(re));',
		'const re = /a/; for (; foo.match(re); ) foo = foo.slice(1);',
		'if (object.match(/regexp/)) {}',
		'const pattern = /regexp/; if (object.match(pattern)) {}',
		'const pattern = /regexp/g; if (object.match(pattern)) {}',
		'if (uri.match(/unicorn/).length) {}',
		'if (uri.match(/unicorn/).length > 0) {}',
		'if (Boolean(uri.match(/unicorn/).length)) {}',
		'if (uri.match(/unicorn/)?.length) {}',
		'if (uri.match(/unicorn/)?.length > 0) {}',
		'if (uri.match(/unicorn/).length /* keep */ > 0) {}',
		outdent`
			if (
				uri.match(/unicorn/).length ||
				uri.match(/unicorn/).length > 0 ||
				uri.match(/unicorn/)?.length ||
				uri.match(/unicorn/)?.length > 0
			) {}
		`,

		// `String#search()`
		'const re = /a/; const bar = foo.search(re) !== -1',
		'const re = /a/; const bar = foo.search(re) != -1',
		'const re = /a/; const bar = foo.search(re) > -1',
		'const re = /a/; const bar = foo.search(re) >= 0',
		'const re = /a/; const bar = foo.search(re) === -1',
		'const re = /a/; const bar = foo.search(re) == -1',
		'const re = /a/; const bar = foo.search(re) < 0',
		'if (foo.search(/re/) !== -1) {}',
		'if ((foo).search(/re/) !== -1) {}',
		'if ((foo.search(/re/)) === -1) {}',
		'if (foo.search(bar.baz()) !== -1) {}',
		'if (foo.search(new RegExp("re", "g")) !== -1) {}',
		'if (foo.search(unknown) !== -1) {}',
		'if (foo.search(/re/) /* keep */ !== -1) {}',
		'if (foo.search(/re/) /* keep */ === -1) {}',
		outdent`
			const regex = /weird/g;
			if (foo.search(regex) !== -1);
		`,
		outdent`
			const regex = /weird/g;
			if (foo.search(regex) === -1);
		`,
		outdent`
			const re = /a/y;
			if (foo.search(re) !== -1);
		`,

		// `RegExp#exec()`
		'const re = /a/; const bar = !re.exec(foo)',
		'const re = /a/; const bar = Boolean(re.exec(foo))',
		'const re = /a/; if (re.exec(foo)) {}',
		'const re = /a/; const bar = re.exec(foo) ? 1 : 2',
		'const re = /a/; while (re.exec(foo)) foo = foo.slice(1);',
		'const re = /a/; do {foo = foo.slice(1)} while (re.exec(foo));',
		'const re = /a/; for (; re.exec(foo); ) foo = foo.slice(1);',
		'if (/unicorn/.exec(uri).length) {}',
		'if (/unicorn/.exec(uri)?.length > 0) {}',

		// Parentheses
		'const re = /a/; if ((0, foo).match(re)) {}',
		'const re = /a/; if ((0, foo).match((re))) {}',
		'const re = /a/; if ((foo).match(re)) {}',
		'const re = /a/; if ((foo).match((re))) {}',
		'if (foo.match(/re/)) {}',
		'const bar = {bar: /a/}; if (foo.match(bar.baz)) {}',
		'if (foo.match(bar.baz())) {}',
		'if (foo.match(new RegExp("re", "g"))) {}',
		outdent`
			const options = {toString() { sideEffect(); return 'a'; }};
			if (getString().match(new RegExp(options))) {}
		`,
		'if (foo.match(new SomeRegExp())) {}',
		'if (foo.match(new SomeRegExp)) {}',
		'if (foo.match(bar?.baz)) {}',
		'if (foo.match(bar?.baz())) {}',
		'if (foo.match(bar || baz)) {}',
		outdent`
			async function a() {
				if (foo.match(await bar())) {}
			}
		`,
		'if ((foo).match(/re/)) {}',
		'if ((foo).match(new SomeRegExp)) {}',
		'if ((foo).match(bar?.baz)) {}',
		'if ((foo).match(bar?.baz())) {}',
		'const bar = false; const baz = /a/; if ((foo).match(bar || baz)) {}',
		outdent`
			async function a() {
				if ((foo).match(await bar())) {}
			}
		`,
		// Should not need handle ASI problem
		'const re = [/a/]; if (foo.match([re][0])) {}',

		// Comments
		outdent`
			async function a() {
				if (
					/* 1 */ foo() /* 2 */
						./* 3 */ match /* 4 */ (
							/* 5 */ await /* 6 */ bar() /* 7 */
							,
							/* 8 */
						)
				) {}
			}
		`,
		// This will still be fixed to `.test()`.
		outdent`
			const regex = new RegExp('[.!?]\\s*$');
			if (foo.match(regex)) {}
		`,
		'if (foo.match(unknown)) {}',
		// `g` and `y` flags
		'if (foo.match(/a/g));',
		'if (foo.match(/a/y));',
		'if (foo.match(/a/gy));',
		'if (foo.match(/a/ig));',
		'if (foo.match(new RegExp("a", "g")));',
		'if (/a/g.exec(foo));',
		'if (/a/y.exec(foo));',
		'if (/a/gy.exec(foo));',
		'if (/a/yi.exec(foo));',
		'if (new RegExp("a", "g").exec(foo));',
		'if (new RegExp("a", "y").exec(foo));',
		outdent`
			const regex = /weird/g;
			if (foo.match(regex));
		`,
		outdent`
			const regex = /weird/g;
			if (regex.exec(foo));
		`,
		outdent`
			const regex = /weird/y;
			if (regex.exec(foo));
		`,
		outdent`
			const regex = /weird/gyi;
			if (regex.exec(foo));
		`,
		outdent`
			let re = new RegExp('foo', 'g');
			if(str.match(re));
		`,
		'!/a/u.exec(foo)',
		'!/a/v.exec(foo)',
		// The constant is declared after the function, so only its static value is known
		'function foo() { if (string[0].match(/a/)) {} } const string = "abc";',
		'if (foo.match(a ? (b ? /x/ : null) : /y/)) {}',
		'if (foo.match(a ? /x/ : /y/)) {}',
		// The type annotation does not rule out a `RegExp`
		{code: 'function foo(pattern: string | Foo) { if ("string".match(pattern)) {} }', languageOptions: {parser: parsers.typescript}},
		{code: 'function foo(pattern: Foo & RegExp) { if ("string".match(pattern)) {} }', languageOptions: {parser: parsers.typescript}},
		{code: 'function foo(pattern: ({a: 1} & {b: 1}) | RegExp) { if ("string".match(pattern)) {} }', languageOptions: {parser: parsers.typescript}},
		{code: 'function foo(pattern: Foo.Bar) { if ("string".match(pattern)) {} }', languageOptions: {parser: parsers.typescript}},
		{code: 'function foo(pattern) { if ("string".match(pattern as RegExp)) {} }', languageOptions: {parser: parsers.typescript}},
		{code: 'function foo(pattern) { if ("string".match(pattern as Foo)) {} }', languageOptions: {parser: parsers.typescript}},
		{code: 'function foo(pattern: RegExp | undefined) { if ("string".match(pattern!)) {} }', languageOptions: {parser: parsers.typescript}},
	],
});

ruleTest.vue({
	valid: [],
	invalid: [
		{
			code: '<template><div v-if="/re/.exec(string)"></div></template>',
			output: '<template><div v-if="/re/.test(string)"></div></template>',
			errors: 1,
		},
		{
			code: '<template><div v-if="\'string\'.match(/re/)"></div></template>',
			output: '<template><div v-if="/re/.test(\'string\')"></div></template>',
			errors: 1,
		},
		{
			code: '<template><div v-if="\'string\'.search(/re/) !== -1"></div></template>',
			output: '<template><div v-if="/re/.test(\'string\')"></div></template>',
			errors: 1,
		},
		{
			code: '<script>if(/re/.exec(string));</script>',
			output: '<script>if(/re/.test(string));</script>',
			errors: 1,
		},
	],
});

ruleTest.vue({
	valid: [],
	invalid: [
		...[
			'setup()\nvalue.search(/x/) !== -1',
			'setup()\r\nvalue.search(/x/) !== -1',
			'setup()\nvalue.match(/x/) ? found() : missing()',
			'if (q) run();\nvalue.search(/x/) !== -1',
		].map(code => ({
			code: `<template><button @click="${code}"></button></template>`,
			errors: [{messageId: code.includes('.search(') ? 'string-search' : 'string-match', suggestions: 0}],
		})),
		{
			code: '<template><div>{{ (() => { setup()\nvalue.search(/x/) !== -1 })() }}</div></template>',
			errors: [{messageId: 'string-search', suggestions: 0}],
		},
		{
			code: '<template><button @click="() => value.search(/x/) !== -1"></button></template>',
			output: '<template><button @click="() => /x/.test(value)"></button></template>',
			errors: 1,
		},
		{
			code: '<template><button @click="setup(); if (/x/.exec(value)) run()"></button></template>',
			output: '<template><button @click="setup(); if (/x/.test(value)) run()"></button></template>',
			errors: 1,
		},
	],
});

ruleTest.typescript({
	valid: [
		outdent`
			function stringSearchPattern(pattern: string) {
				if ("string".search(pattern) !== -1) {}
			}

			function stringMatchPattern(pattern: string) {
				if ("string".match(pattern)) {}
			}

			function stringSearchAssertionPattern(pattern: string) {
				if ("string".search((\`\${pattern}\` as string)) !== -1) {}
			}

			function stringMatchAssertionPattern(pattern: string) {
				if ("string".match((\`\${pattern}\` as string))) {}
			}

			function actionCreatorMatcher(actionCreator: {match(action: unknown): boolean}, action: unknown) {
				if (actionCreator.match(action)) {}
			}

			function functionActionCreatorMatcher(actionCreator: (() => void) & {match(action: unknown): boolean}, action: unknown) {
				if (actionCreator.match(action)) {}
			}

			function stringExecReceiver(regexp: string, value: string) {
				if (regexp.exec(value)) {}
			}

			function stringOrObjectExecReceiver(regexp: string | object, value: string) {
				if (regexp.exec(value)) {}
			}

			function objectExecReceiver(regexp: {exec(value: string): unknown}, value: string) {
				if (regexp.exec(value)) {}
			}

			function objectExecArgument(regexp: RegExp, value: object) {
				if (regexp.exec(value)) {}
			}

			function regexpOrObjectExecArgument(regexp: RegExp, value: RegExp | object) {
				if (regexp.exec(value)) {}
			}

			function objectMatchReceiver(value: object, pattern: RegExp) {
				if (value.match(pattern)) {}
			}

			function stringOrNumberMatchPattern(pattern: string | number) {
				if ("string".match(pattern)) {}
			}

			function stringOrRegExpMatchPattern(pattern: string | RegExp) {
				if ("string".match(pattern)) {}
			}

			function stringOrUndefinedSearchPattern(pattern: string | undefined) {
				if ("string".search(pattern) !== -1) {}
			}

			function arrayMatchPattern(pattern: string[]) {
				if ("string".match(pattern)) {}
			}

			function tupleSearchPattern(pattern: [string]) {
				if ("string".search(pattern) !== -1) {}
			}

			function genericArrayMatchPattern(pattern: Array<string>) {
				if ("string".match(pattern)) {}
			}

			function genericReadonlyArraySearchPattern(pattern: ReadonlyArray<string>) {
				if ("string".search(pattern) !== -1) {}
			}
		`,
	],
	invalid: [
		{
			code: 'function foo(pattern: unknown) { if ("string".match(pattern)) {} }',
			errors: [
				{
					message: 'Prefer `RegExp#test(…)` over `String#match(…)`.',
					suggestions: 1,
				},
			],
		},
		{
			code: 'function foo(pattern: Action) { if ("string".match(pattern)) {} }',
			errors: [
				{
					message: 'Prefer `RegExp#test(…)` over `String#match(…)`.',
					suggestions: 1,
				},
			],
		},
		{
			code: 'function foo(regexp: RegExp, value: string) { if (regexp.exec(value)) {} }',
			errors: [
				{
					message: 'Prefer `.test(…)` over `.exec(…)`.',
					suggestions: [
						{
							desc: 'Switch to `RegExp#test(…)`.',
							output: 'function foo(regexp: RegExp, value: string) { if (regexp.test(value)) {} }',
						},
					],
				},
			],
		},
	],
});

ruleTest({
	valid: [
		typeAware(outdent`
			type UnknownAction = {
				type: string;
			};

			type ActionCreatorWithMatcher<Type extends string> = (() => {type: Type}) & {
				match(action: UnknownAction): action is {type: Type};
			};

			declare function createAction<Type extends string>(type: Type): ActionCreatorWithMatcher<Type>;

			const increment = createAction('counter/increment');
			declare const action: UnknownAction;

			if (increment.match(action)) {}
		`),
		typeAware(outdent`
			declare function getPattern(): string | number;
			if ("string".match(getPattern())) {}
		`),
	],
	invalid: [
		{
			...typeAware(outdent`
				declare const pattern: any;

				if ("string".match(pattern)) {}
			`),
			errors: [
				{
					message: 'Prefer `RegExp#test(…)` over `String#match(…)`.',
					suggestions: 1,
				},
			],
		},
		{
			...typeAware(outdent`
				declare const pattern: unknown;

				if ("string".match(pattern)) {}
			`),
			errors: [
				{
					message: 'Prefer `RegExp#test(…)` over `String#match(…)`.',
					suggestions: 1,
				},
			],
		},
		...[
			'declare function getPattern(): RegExp | number; if ("string".match(getPattern())) {}',
			'declare class Pattern extends RegExp {} declare function getPattern(): Pattern; if ("string".match(getPattern())) {}',
			'function foo<Type extends RegExp>(getPattern: () => Type | null) { if ("string".match(getPattern())) {} }',
			// An unconstrained type parameter can be anything
			'function foo<Type>(getPattern: () => Type) { if ("string".match(getPattern())) {} }',
			'function foo<Type>(getPattern: () => NonNullable<Type>) { if ("string".match(getPattern())) {} }',
		].map(code => ({
			...typeAware(code),
			errors: [
				{
					message: 'Prefer `RegExp#test(…)` over `String#match(…)`.',
					suggestions: [
						{
							desc: 'Switch to `RegExp#test(…)`.',
							output: code.replace('"string".match(getPattern())', 'getPattern().test("string")'),
						},
					],
				},
			],
		})),
	],
});

const supportsUnicodeSets = (() => {
	try {
		// eslint-disable-next-line prefer-regex-literals -- Can't test with regex literal
		const regexp = new RegExp('.', 'v');
		return regexp.unicodeSets;
	} catch {
		return false;
	}
})();
// These cases can be auto-fixed in environments that support the `v` flag (e.g. Node.js v20), but use suggestions in environments that don't support the `v` flag.
ruleTest({
	valid: [],
	invalid: [
		{
			code: 'const re = /a/v; !re.exec(foo)',
			output: 'const re = /a/v; !re.test(foo)',
		},
		{
			code: 'const re = new RegExp("a", "v"); !re.exec(foo)',
			output: 'const re = new RegExp("a", "v"); !re.test(foo)',
		},
	].map(({code, output}) =>
		supportsUnicodeSets
			? {
				code,
				output,
				errors: 1,
			}
			: {
				code,
				errors: [
					{
						message: 'Prefer `.test(…)` over `.exec(…)`.',
						suggestions: [
							{
								desc: 'Switch to `RegExp#test(…)`.',
								output,
							},
						],
					},
				],
			}),
});

ruleTest({
	valid: [],
	invalid: [
		{
			code: 'const re = /a/y; if (foo.search(re) !== -1);',
			errors: [{messageId: 'string-search', suggestions: 1}],
		},
		{
			code: 'const re = new RegExp("a", "y"); if (foo.search(re) !== -1);',
			errors: [{messageId: 'string-search', suggestions: 1}],
		},
		{
			code: 'if (foo.search(new RegExp("a", "y")) !== -1);',
			errors: [{messageId: 'string-search', suggestions: 1}],
		},
	],
});

// The replacement starts with `/`, so when the receiver begins a line the previous statement can swallow it and the file no longer parses.
ruleTest({
	valid: [],
	invalid: [
		{
			code: 'a\nfoo.search(/b/) >= 0;',
			output: 'a\n;/b/.test(foo);',
			errors: [{messageId: 'string-search'}],
		},
		{
			code: 'foo()\nfoo.search(/b/) > -1;',
			output: 'foo()\n;/b/.test(foo);',
			errors: [{messageId: 'string-search'}],
		},
		{
			code: 'if (q) foo()\nfoo.match(/b/) ? 1 : 2;',
			output: 'if (q) foo()\n;/b/.test(foo) ? 1 : 2;',
			errors: [{messageId: 'string-match'}],
		},
		{
			code: 'const re = /b/;\nfoo.search(re) >= 0;',
			output: 'const re = /b/;\nre.test(foo);',
			errors: [{messageId: 'string-search'}],
		},
	],
});

// `switch` compares its discriminant against the case values with `===`, so the value there is the element the regexp is tested against, not a boolean. Rewriting `foo.match(/b/)` to `/b/.test(foo)` there would make the case stop matching.
ruleTest({
	valid: [
		// The element itself is what the case is compared against
		'switch (foo.match(/b/)) { case null: break; }',
		'switch (foo.search(/b/)) { case -1: break; }',
		'switch (foo.match(/b/)) { case foo.match(/b/): break; }',
	],
	invalid: [
		// A ternary turns the result into a boolean first, so that is what the case compares
		{
			code: 'switch (foo.match(/b/) ? 1 : 2) { case 1: break; }',
			output: 'switch (/b/.test(foo) ? 1 : 2) { case 1: break; }',
			errors: 1,
		},
	],
});

// The semicolon is only needed when the receiver can continue the previous line. These pin the negative side, and the CRLF case, since the replacement text is inserted verbatim.
test('no redundant semicolon, and CRLF input', t => {
	const linter = new Linter();
	const config = {
		plugins: {unicorn: plugin},
		rules: {'unicorn/prefer-regexp-test': 'error'},
	};

	for (const [code, expected] of [
		['a;\nfoo.search(/b/) >= 0;', 'a;\n/b/.test(foo);'],
		['  foo.search(/b/) >= 0;', '  /b/.test(foo);'],
		['a\r\nfoo.search(/b/) >= 0;', 'a\r\n;/b/.test(foo);'],
		['const a = 1; foo.search(/b/) >= 0;', 'const a = 1; /b/.test(foo);'],
		// An `if` body cannot be continued, so nothing needs to be separated there
		['if (q) foo();\nfoo.search(/b/) >= 0;', 'if (q) foo();\n/b/.test(foo);'],
	]) {
		const result = linter.verifyAndFix(code, config, 'index.js');

		t.assert.strictEqual(result.output, expected, `output for \`${code}\``);
	}
});

ruleTest.svelte({
	valid: [],
	invalid: [
		['{value.search(/x/) !== -1}', '{(/x/).test(value)}'],
		['<div>{value.match(/x/) ? yes : no}</div>', '<div>{(/x/).test(value) ? yes : no}</div>'],
		['{#if value}{value.search(/x/) !== -1}{/if}', '{#if value}{(/x/).test(value)}{/if}'],
		['{ value.search(/x/) !== -1}', '{ (/x/).test(value)}'],
		['{/* keep */ value.search(/x/) !== -1}', '{/* keep */ /x/.test(value)}'],
		['{@html value.search(/x/) !== -1}', '{@html /x/.test(value)}'],
		['<div style:color={value.search(/x/) !== -1}></div>', '<div style:color={/x/.test(value)}></div>'],
		['{(value.search(/x/) !== -1)}', '{(/x/.test(value))}'],
		['{value.search(/x/) === -1}', '{!/x/.test(value)}'],
		['<div title={value.search(/x/) !== -1}></div>', '<div title={/x/.test(value)}></div>'],
		['{#if value.search(/x/) !== -1}yes{/if}', '{#if /x/.test(value)}yes{/if}'],
		['<button onclick={() => value.search(/x/) !== -1}>test</button>', '<button onclick={() => /x/.test(value)}>test</button>'],
		['{value.search(/* keep */ /x/) !== -1}', '{(/x/).test(/* keep */ value)}'],
	].map(([code, output]) => ({
		code: `<script>const value = "x";</script>${code}`,
		output: `<script>const value = "x";</script>${output}`,
		errors: 1,
	})),
});

ruleTest.vue({
	valid: [],
	invalid: [
		'value.search(/x/) /* keep */ !== -1',
		'value.search(/x/) === /* keep */ -1',
		'value.match(/x/) /* keep */ .length',
		'value.match(/x/).length /* keep */ > 0',
	].map(expression => ({
		code: `<template><div v-if="${expression}"></div></template>`,
		errors: [{messageId: expression.includes('.search(') ? 'string-search' : 'string-match', suggestions: 0}],
	})),
});
