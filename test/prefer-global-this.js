import nodeTest from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import {transpileModule, ScriptTarget} from 'typescript';
import outdent from 'outdent';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

test.typescript({
	valid: [
		'window!.close();',
		'(window as Window).focus();',
		'"close" in (window as Window);',
	],
	invalid: [{
		code: '(window as Window).fetch(url);',
		output: '(globalThis as Window).fetch(url);',
		errors: [{messageId: 'prefer-global-this/error'}],
	}],
});

test.snapshot({
	valid: [
		'globalThis',
		'globalThis.foo',
		'globalThis[foo]',
		'globalThis.foo()',
		'const { foo } = globalThis',
		'function foo (window) {}',
		'function foo (global) {}',
		'var foo = function foo (window) {}',
		'var foo = function foo (global) {}',
		'var window = {}',
		'let global = {}',
		'const global = {}',
		outdent`
			function foo (window) {
				window.foo();
			}
		`,
		outdent`
			var window = {};
			function foo () {
				window.foo();
			}
		`,
		'foo.window',
		'foo.global',
		'import window from "xxx"',
		'import * as window from "xxx"',
		'import window, {foo} from "xxx"',
		'export { window }  from "xxx"',
		'export * as window from "xxx";',
		outdent`
			try {

			} catch (window) {}
		`,

		// Use window specific APIs
		'window.name = "foo"',
		'window.addEventListener',
		'window.innerWidth',
		'window.innerHeight',
		'window.addEventListener("resize", () => {})',
		// A no-interpolation template literal event name is also window-specific
		'window.addEventListener(`resize`, () => {})',
		'window.removeEventListener(`resize`, () => {})',
		'window.onresize = function () {}',
		'\'open\' in window; window.open("https://example.com")',
		'`open` in window; window.open("https://example.com")',
		outdent`
			const {window} = jsdom()
			window.jQuery = jQuery;
		`,
		'({ foo: window.name } =  {})',
		'[window.name] = []',
		'window[foo]',
		'window[title]',
		'window["foo"]',

		// `typeof` existence checks are portable as-is
		'typeof window',
		'typeof window !== "undefined"',
		'typeof self !== "undefined"',
		'typeof global !== "undefined"',
		'typeof window === "undefined"',
		'typeof window === "object"',

		// TypeScript `typeof` type queries are not equivalent to `typeof globalThis`
		{code: 'type Window = typeof window;', languageOptions: {parser: parsers.typescript}},
		{code: 'let foo: typeof self;', languageOptions: {parser: parsers.typescript}},
		{code: 'type Foo = typeof window.foo;', languageOptions: {parser: parsers.typescript}},
		{code: 'type Foo = typeof window.foo.bar;', languageOptions: {parser: parsers.typescript}},
		{code: 'function foo(bar: typeof self.foo) {}', languageOptions: {parser: parsers.typescript}},
	],
	invalid: [
		'global',
		'self',
		'window',
		'window.foo',
		'window.foo()',
		'window > 10',
		'10 > window',
		'window ?? 10',
		'10 ?? window',
		'window.foo = 123',
		'window = 123',
		'obj.a = window',
		outdent`
			function* gen() {
			  yield window
			}
		`,
		outdent`
			async function gen() {
			  await window
			}
		`,
		'window ? foo : bar',
		'foo ? window : bar',
		'foo ? bar : window',
		outdent`
			function foo() {
			  return window
			}
		`,
		'new window()',
		outdent`
			const obj = {
				foo: window.foo,
				bar: window.bar,
				window: window
			}
		`,
		outdent`
			function sequenceTest() {
				let x, y;
				x = (y = 10, y + 5, window);
				console.log(x, y);
			}
		`,
		'window`Hello ${42} World`', // eslint-disable-line no-template-curly-in-string
		'tag`Hello ${window.foo} World`', // eslint-disable-line no-template-curly-in-string
		'var str = `hello ${window.foo} world!`', // eslint-disable-line no-template-curly-in-string
		'delete window.foo',
		'++window',
		'++window.foo',
		outdent`
			for (var attr in window) {

			}
		`,
		outdent`
			for (window.foo = 0; i < 10; window.foo++) {

			}
		`,
		outdent`
			for (const item of window.foo) {
			}
		`,
		outdent`
			for (const item of window) {
			}
		`,
		outdent`
			switch (window) {}
		`,
		outdent`
			switch (true) {
				case window:
					break;
			}
		`,
		outdent`
			switch (true) {
				case window.foo:
					break;
			}
		`,
		outdent`
			while (window) {
			}
		`,
		'do {} while (window) {}',
		'if (window) {}',
		'throw window',
		'var foo = window',
		outdent`
			function foo (name = window) {

			}
		`,
		'self.innerWidth',
		'self.innerHeight',
		'self.location',
		'self.navigator',
		'self.name',
		'self.postMessage("Hello")',
		'self.onconnect = function () {}',
		'self.onerror = function () {}',
		'self.onlanguagechange = function () {}',
		'self.onoffline = function () {}',
		'self.ononline = function () {}',
		'self.addEventListener("message", () => {})',
		'self.removeEventListener("message", () => {})',
		'self.dispatchEvent(new Event("message"))',
		'self.self',
		'self.onrejectionhandled = function () {}',
		'self.onunhandledrejection = function () {}',
		'\'postMessage\' in self',
		'window.crypto',
		'window.addEventListener("play", () => {})',
		'window.onplay = function () {}',
		'function greet({ name = window.foo }) {}',
		'({ foo: window.foo } =  {})',
		'[window.foo] = []',
		'foo[window]',
		'foo[window.foo]',
		'\'foo\' in window',
		'\'foo\' in global',
		'typeof window.something === "function"',
		'typeof self.something === "function"',
		'typeof global.something === "function"',
		'self[foo]',
		'global[foo]',
		// The type query is left as-is, but the value reference is still fixed
		{code: 'const foo: typeof window = window;', languageOptions: {parser: parsers.typescript}},
		// A shorthand property is both a value reference and a key, so only the value is replaced
		'const foo = {window};',
		'const foo = {window, self};',
		'foo({window});',
		'const foo = {[window]: 1};',
		'({window} = foo);',
		'({window = 1} = foo);',
	],
});

test.snapshot({
	testerOptions: {
		languageOptions: {
			globals: {global: 'off', window: 'off', self: 'off'},
		},
	},
	valid: [],
	invalid: [
		'global.global_did_not_declare_in_language_options',
		'window.window_did_not_declare_in_language_options',
		'self.self_did_not_declare_in_language_options',
	],
});

// A write is reported but not fixed, `window` is not writable in a browser while `globalThis` is
test({
	valid: [],
	invalid: [
		...[
			'window = 123;',
			'self = 1;',
			'window += 1;',
			'[window] = foo;',
			'({window} = foo);',
			'for (global of foo);',
		].map(code => ({code, errors: 1})),
		{
			code: 'window.foo = window;',
			output: 'globalThis.foo = globalThis;',
			errors: 2,
		},
	],
});

test.typescript({
	valid: ['window', 'self', 'global'].flatMap(name => [
		`typeof (${name} as unknown);`,
		`typeof (${name} satisfies unknown);`,
		`typeof (<unknown>${name});`,
		`typeof ${name}!;`,
	]),
	invalid: ['window', 'self', 'global'].flatMap(name => [{
		code: `const value = (${name} as unknown);`,
		output: 'const value = (globalThis as unknown);',
		errors: 1,
	}, {
		code: `typeof (${name} as unknown).value;`,
		output: 'typeof (globalThis as unknown).value;',
		errors: 1,
	}]),
});

test.typescript({
	valid: [],
	invalid: [
		{
			code: 'const globalThis = {}; function read() {type globalThis = number; return window.document;}',
			errors: 1,
		},
		{
			code: 'function read() {type globalThis = number; return window.document;}',
			output: 'function read() {type globalThis = number; return globalThis.document;}',
			errors: 1,
		},
	],
});

nodeTest('wrapped typeof operands preserve portable checks for missing globals', t => {
	const linter = new Linter();
	const config = {
		languageOptions: {parser: typescriptEslintParser},
		plugins: {unicorn: {rules: {'prefer-global-this': rule}}},
		rules: {'unicorn/prefer-global-this': 'error'},
	};
	for (const name of ['window', 'self', 'global']) {
		for (const expression of [`(${name} as unknown)`, `(${name} satisfies unknown)`, `(<unknown>${name})`, `${name}!`]) {
			const code = `typeof ${expression};`;
			const {output, messages, fixed} = linter.verifyAndFix(code, config);
			t.assert.strictEqual(fixed, false);
			t.assert.deepStrictEqual(messages, []);
			const {outputText, diagnostics} = transpileModule(output, {compilerOptions: {target: ScriptTarget.ESNext}, reportDiagnostics: true});
			t.assert.deepStrictEqual(diagnostics, []);
			t.assert.strictEqual(runInNewContext(outputText), 'undefined');
		}
	}
});

test({
	valid: [],
	invalid: [{
		code: 'function read(globalThis) { return window.document; }',
		errors: 1,
	}],
});
