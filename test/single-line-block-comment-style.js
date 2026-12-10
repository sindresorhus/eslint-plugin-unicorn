import test from 'node:test';
import {Linter} from 'eslint';
import outdent from 'outdent';
import {getTester, languages} from './utils/test.js';

const {test: ruleTest, rule} = getTester(import.meta);
const error = {messageId: 'single-line-block-comment-style'};

ruleTest.snapshot({
	valid: [
		outdent`
			/**
			Get the value.
			*/
		`,
		outdent`
			/*
			Get the value.
			*/
		`,
		outdent`
			/**
			First line.
			Second line.
			*/
		`,
		'/*\nFirst line.\nSecond line.\n*/',
		'const value = /* Get the value. */ 1;',
		'const value = /** Get the value. */ 1;',
		'/** Get the value. */ const value = 1;',
		'const value = 1; /** Get the value. */',
		'/* eslint-disable no-console */',
		'/* eslint-enable no-console */',
		'/* eslint-disable-next-line no-console */',
		'/* eslint-disable-line no-console */',
		'/* jshint esversion: 6 */',
		'/* jslint browser */',
		'/* jscs:disable */',
		'/* tslint:disable */',
		'/* flowlint sketchy-null:off */',
		'/* flowlint-next-line sketchy-null:off */',
		'/*:: type MyAlias = string; */',
		'/*: MyAlias */',
		'/*:string*/',
		'/*flow-include prop: string; */',
		outdent`
			/*::
			type MyAlias = string;
			*/
		`,
		outdent`
			/*
			 * flowlint-line sketchy-null:off
			 */
		`,
		'/** jshint esversion: 6 */',
		'/** prettier-ignore */',
		'/** @noformat */',
		'/* global value */',
		'/* prettier-ignore */',
		'/* @ts-ignore */',
		'/*# sourceMappingURL=app.js.map */',
		'/*@ sourceMappingURL=legacy.js.map */',
		'/*# sourceURL=app.js */',
		'/* @ts-ignore: explanation */',
		'/* @ts-ignore-foo */',
		'/* @ts-expect-error: explanation */',
		'/* @jsxImportSource preact */',
		'/* @flow strict */',
		'/* @jest-environment node */',
		'/* @noformat */',
		'/* @noprettier */',
		'/* $FlowFixMe[prop-missing] */',
		'/* $FlowExpectedError[incompatible-type] */',
		'/* c8 ignore next */',
		'/* istanbul ignore next */',
		'/* nyc ignore next */',
		'/* v8 ignore next */',
		'/* node:coverage ignore next */',
		'/* node:coverage ignore next 3 */',
		'/* node:coverage ignore file */',
		'/* node:coverage disable */',
		'/* node:coverage enable */',
		'/* Display options.\tvim: set list: */',
		'/* biome-ignore lint/suspicious/noExplicitAny */',
		'/* deno-lint-ignore no-explicit-any */',
		'/* deno-lint-ignore-file */',
		'/* dprint-ignore */',
		'/* dprint-ignore-file */',
		'/* oxlint-disable-line no-console */',
		'/* oxlint-disable no-console */',
		'/* oxlint-enable no-console */',
		'/* biome-ignore-all lint/suspicious/noExplicitAny */',
		'/* cspell:ignore foo */',
		'/* Allow the name with spell:ignore example */',
		'/* spell-checker:ignore foo */',
		'/**/',
		'/* */',
		'/*\n*\n*/',
		'/***\n** Value\n*/',
		'/**\n *\n */',
		'/**\n*\n*/',
		'/**\n* Value.\n*/',
		'/*\n\n*/',
		'/**\n\n*/',
		'/**\n * Value.\n */',
		'/*\n*\nValue.\n*/',
		'/** @jsxFrag Fragment */',
		outdent`
			/**
			 * @ts-ignore
			 */
		`,
		'\u2028/**\u2028Value.\u2028*/\u2028',
		'// Get the value.',
		'/*! License. */',
		'/*@__PURE__*/\nfoo();',
		'/*#__NO_SIDE_EFFECTS__*/\nfunction foo() {}',
		{
			code: '/** Another value. */',
			options: ['single-line'],
		},
		{
			code: '/**\n * Value.\n */',
			options: ['single-line'],
		},
		{
			code: '/** * Value. */',
			options: ['multiline'],
		},
		{
			code: '\t/** Value. */',
			options: ['single-line'],
		},
		{
			code: '\t/* Value. */',
			options: ['single-line'],
		},
		{
			code: '/**\n * First.\n * Second.\n */',
			options: ['single-line'],
		},
		{
			code: '/**\nFirst line.\nSecond line.\n*/',
			options: ['single-line'],
		},
		{
			code: '/*\n\n*/',
			options: ['single-line'],
		},
		{
			code: '/**\n\n*/',
			options: ['single-line'],
		},
		{
			code: '/* Another value. */',
			options: ['single-line'],
		},
		{
			code: '/**\r\nGet the value.\r\n*/',
		},
		'/* Get the value. */ const value = 1;',
		'const value = 1; /* Get the value. */',
	],
	invalid: [
		'/** Get the value. */',
		'/* Get the value. */',
		'\t/** Get the value. */',
		'/** Carriage return value. */\r\nconst value = 1;',
		'/*** Value */',
		'/** Value.\n*/',
		'/* Value.\n*/',
		'\u2028/** Value. */\u2028const value = 1;',
		{
			code: outdent`
				/**
				Another value.
				*/
			`,
			options: ['single-line'],
		},
		{
			code: outdent`
				/*
				Another value.
				*/
			`,
			options: ['single-line'],
		},
		{
			code: '/**\r\nCarriage return value.\r\n*/',
			options: ['single-line'],
		},
		{
			code: '\t/**\r\nCarriage return value.\r\n\t*/',
			options: ['single-line'],
		},
		{
			code: '/**\nValue. */',
			options: ['single-line'],
		},
		{
			code: '/*\nValue. */',
			options: ['single-line'],
		},
		// Not a Node.js coverage directive
		'/* node:coverage report */',
	],
});

const getConfig = options => ({
	languageOptions: {
		ecmaVersion: 'latest',
	},
	plugins: {
		rule: {
			rules: {
				'single-line-block-comment-style': rule,
			},
		},
	},
	rules: {
		'rule/single-line-block-comment-style': ['error', ...options],
	},
});

ruleTest.vue({
	valid: [],
	invalid: [{
		filename: 'component.vue',
		code: '<template><!-- 🦄 /* Keep. */ --></template>\r\n<script setup>\r\n/* First. */\r\n/* Second. */\r\n</script>',
		output: '<template><!-- 🦄 /* Keep. */ --></template>\r\n<script setup>\r\n/*\r\nFirst.\r\n*/\r\n/*\r\nSecond.\r\n*/\r\n</script>',
		errors: [error, error],
	}],
});

ruleTest({
	valid: [],
	invalid: [
		{
			code: '\uFEFF/* First. */\r/* Second. */\r',
			output: '\uFEFF/*\rFirst.\r*/\r/*\rSecond.\r*/\r',
			errors: [error, error],
		},
		{
			code: '\u00A0/* First. */\u00A0\n',
			output: '\u00A0/*\n\u00A0First.\n\u00A0*/\u00A0\n',
			errors: [error],
		},
	],
});

const css = {language: languages.css.language, plugins: languages.css.plugins};
const formattedCssWithUnterminatedComment = '/*\nFirst.\n*/\n/* Second.';

ruleTest({
	valid: [{code: formattedCssWithUnterminatedComment, ...css}],
	invalid: [
		{
			code: '/* First. */\u2028/* Second. */\na {}',
			output: '/*\u2028First.\u2028*/\u2028/*\nSecond.\n*/\na {}',
			errors: [error, error],
		},
		{
			code: '/* First. */\u2029/* Second. */\na {}',
			output: '/*\u2029First.\u2029*/\u2029/*\nSecond.\n*/\na {}',
			errors: [error, error],
		},
		{
			code: 'div\u2028/* First. */\n/* Second. */\u2029span {}',
			output: 'div\u2028/*\nFirst.\n*/\n/*\u2029Second.\u2029*/\u2029span {}',
			errors: [error, error],
		},
		{
			code: '/* First.\fSecond. */\n/* Third. */\na {}',
			output: '/*\nFirst.\fSecond.\n*/\n/*\nThird.\n*/\na {}',
			errors: [error, error],
		},
		{
			code: '/* First. */\n/* Second.',
			output: formattedCssWithUnterminatedComment,
			errors: [error],
		},
		{
			code: '/* Overview. */\n/* #region Layout */\na {}\n/* #endregion */',
			output: '/*\nOverview.\n*/\n/* #region Layout */\na {}\n/* #endregion */',
			errors: [error],
		},
	].map(testCase => ({
		...testCase,
		...css,
	})),
});

ruleTest({
	valid: [
		{
			code: outdent`
				/**
				First line.
				Second line.
				*/
			`,
			options: ['single-line'],
		},
		{
			code: 'const value = /* Get the value. */ 1;',
			options: ['single-line'],
		},
		{
			code: '/* eslint-disable no-console */',
			options: ['single-line'],
		},
		{
			code: '/* eslint-enable no-console */',
			options: ['single-line'],
		},
		{
			code: '/* */',
			options: ['single-line'],
		},
		{
			code: '/*! License. */',
			options: ['single-line'],
		},
		{
			code: '/*!\r\nLicense.\r\n*/',
			options: ['single-line'],
		},
		{
			code: '/**/',
			options: ['single-line'],
		},
		{
			code: '/***/',
			options: ['single-line'],
		},
		{
			code: '/**\n *\n */',
			options: ['single-line'],
		},
		{
			code: '/** * */',
			options: ['single-line'],
		},
		{
			code: '/*\nFirst line.\nSecond line.\n*/',
			options: ['single-line'],
		},
		{
			code: '/* @ts-ignore: explanation */',
			options: ['single-line'],
		},
		{
			code: '/* @ts-expect-error: explanation */',
			options: ['single-line'],
		},
		{
			code: '/* Notes on @JSXRuntime automatic*/\nconst view = <div />;',
			languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
		},
		{
			code: '/*\n@ts-ignore-foo\n*/',
			options: ['single-line'],
		},
		{
			code: '/*@__PURE__*/\nfoo();',
			options: ['single-line'],
		},
		{
			code: '/*#__NO_SIDE_EFFECTS__*/\nfunction foo() {}',
			options: ['single-line'],
		},
		{
			code: '/*** Value */',
			options: ['single-line'],
		},
		{
			code: '/* eslint rule-to-test/single-line-block-comment-style: [\'error\', \'multiline\'] */',
		},
		{
			code: '/* Generated comment. */',
			options: ['multiline', {ignore: ['^Generated']}],
		},
		{
			code: '/** Generated documentation comment. */',
			options: ['multiline', {ignore: [/^Generated/u]}],
		},
		{
			code: '/**\r\n  Generated. \t\r\n */',
			options: ['single-line', {ignore: [/^\nGenerated\. \t\n$/u]}],
		},
		{
			code: '/* Generated first. */\n/* Generated second. */',
			options: ['multiline', {ignore: [/^Generated/g]}],
		},
	],
	invalid: [
		{
			code: '/* Value. */',
			output: '/*\nValue.\n*/',
			errors: [{...error, line: 1, column: 1}],
		},
		{
			code: '/** Value. */',
			output: '/**\nValue.\n*/',
			errors: [error],
		},
		{
			code: '/*** Value */',
			output: '/*\n** Value\n*/',
			errors: [error],
		},
		{
			code: '/*\nValue.\n*/',
			options: ['single-line'],
			output: '/* Value. */',
			errors: [error],
		},
		{
			code: '/**\nValue.\n*/',
			options: ['single-line'],
			output: '/** Value. */',
			errors: [error],
		},
		{
			code: '\t/** Value. */',
			output: '\t/**\n\tValue.\n\t*/',
			errors: [{...error, line: 1, column: 2}],
		},
		{
			code: '\t/* Value. */',
			output: '\t/*\n\tValue.\n\t*/',
			errors: [error],
		},
		{
			code: '/* Value. */\r\n',
			output: '/*\r\nValue.\r\n*/\r\n',
			errors: [error],
		},
		{
			code: '/* Value. */\r',
			output: '/*\rValue.\r*/\r',
			errors: [error],
		},
		{
			code: '/* Value. */\u2028const value = 1;',
			output: '/*\u2028Value.\u2028*/\u2028const value = 1;',
			errors: [error],
		},
		{
			code: '/** Value. */\u2029const value = 1;',
			output: '/**\u2029Value.\u2029*/\u2029const value = 1;',
			errors: [error],
		},
		{
			code: '\t/**\r\nValue.\r\n\t*/',
			options: ['single-line'],
			output: '\t/** Value. */',
			errors: [error],
		},
		{
			code: '/** Value. */\r\n',
			output: '/**\r\nValue.\r\n*/\r\n',
			errors: [error],
		},
		{
			code: '/*\r\nValue.\r\n*/',
			options: ['single-line'],
			output: '/* Value. */',
			errors: [error],
		},
		{
			code: '/*\rValue.\r*/',
			options: ['single-line'],
			output: '/* Value. */',
			errors: [error],
		},
		{
			code: '/*\u2028Value.\u2028*/\u2028const value = 1;',
			options: ['single-line'],
			output: '/* Value. */\u2028const value = 1;',
			errors: [error],
		},
		{
			code: '/*\n\nValue.\n\n*/',
			output: '/*\nValue.\n*/',
			errors: [error],
		},
		{
			code: '/*\n\nValue.\n\n*/',
			options: ['single-line'],
			output: '/* Value. */',
			errors: [error],
		},
		{
			code: '/**\u2029Value.\u2029*/\u2029const value = 1;',
			options: ['single-line'],
			output: '/** Value. */\u2029const value = 1;',
			errors: [error],
		},
		{
			code: '/* * */',
			output: '/*\n*\n*/',
			errors: [error],
		},
		{
			code: '/*\n*\n*/',
			options: ['single-line'],
			output: '/* * */',
			errors: [error],
		},
		{
			code: '/* eslinted */',
			output: '/*\neslinted\n*/',
			errors: [error],
		},
		{
			code: '/* globalize */',
			output: '/*\nglobalize\n*/',
			errors: [error],
		},
		{
			code: '/* exportedValue */',
			output: '/*\nexportedValue\n*/',
			errors: [error],
		},
		{
			code: '/* prettier-ignorefoo */',
			output: '/*\nprettier-ignorefoo\n*/',
			errors: [error],
		},
		{
			code: '/* prettier-ignore-foo */',
			output: '/*\nprettier-ignore-foo\n*/',
			errors: [error],
		},
		{
			code: '/* @__PURE__ extra */',
			output: '/*\n@__PURE__ extra\n*/',
			errors: [error],
		},
		{
			code: '/* * global value */',
			output: '/*\n* global value\n*/',
			errors: [error],
		},
		{
			code: '/*\n * Value.\n */',
			options: ['single-line'],
			output: '/* * Value. */',
			errors: [error],
		},
		{
			code: 'const value = 1;\nconst otherValue = 2;\r\n/** Value. */',
			output: 'const value = 1;\nconst otherValue = 2;\r\n/**\r\nValue.\r\n*/',
			errors: [error],
		},
		{
			code: '/* First. */\n/** Second. */',
			output: '/*\nFirst.\n*/\n/**\nSecond.\n*/',
			errors: [error, error],
		},
		{
			code: '/*\nFirst.\n*/\n/**\nSecond.\n*/',
			options: ['single-line'],
			output: '/* First. */\n/** Second. */',
			errors: [error, error],
		},
		{
			code: '/* Value. */',
			options: ['multiline'],
			output: '/*\nValue.\n*/',
			errors: [error],
		},
		{
			code: '/***/',
			output: '/*\n*\n*/',
			errors: [error],
		},
		{
			code: '/* Named multiline option. */',
			options: ['multiline'],
			output: '/*\nNamed multiline option.\n*/',
			errors: [error],
		},
		{
			code: '/** Named multiline option. */',
			options: ['multiline'],
			output: '/**\nNamed multiline option.\n*/',
			errors: [error],
		},
		{
			code: '/* Mixed position.\n*/',
			output: '/*\nMixed position.\n*/',
			errors: [error],
		},
		{
			code: '/** Mixed position.\n*/',
			output: '/**\nMixed position.\n*/',
			errors: [error],
		},
		{
			code: '/*\nMixed position. */',
			options: ['single-line'],
			output: '/* Mixed position. */',
			errors: [error],
		},
		{
			code: '/**\nMixed position. */',
			options: ['single-line'],
			output: '/** Mixed position. */',
			errors: [error],
		},
		{
			code: '/* $FlowFixMe */',
			output: '/*\n$FlowFixMe\n*/',
			errors: [error],
		},
		{
			code: '/* $FlowFixMe: explanation */',
			output: '/*\n$FlowFixMe: explanation\n*/',
			errors: [error],
		},
		{
			code: '/* $FlowFixMe [prop-missing] */',
			output: '/*\n$FlowFixMe [prop-missing]\n*/',
			errors: [error],
		},
		{
			code: 'if (value) {\r\n\t/* Value. */\n}',
			output: 'if (value) {\r\n\t/*\n\tValue.\n\t*/\n}',
			errors: [{...error, line: 2, column: 2}],
		},
	],
});

test('autofixes are idempotent', t => {
	const testCases = [
		{
			code: '/* Value */',
			output: '/*\nValue\n*/',
			options: [],
		},
		{
			code: '/** Value */',
			output: '/**\nValue\n*/',
			options: [],
		},
		{
			code: '/**\nValue\n*/',
			output: '/** Value */',
			options: ['single-line'],
		},
		{
			code: '/*\nValue\n*/',
			output: '/* Value */',
			options: ['single-line'],
		},
		{
			code: '/* * */',
			output: '/*\n*\n*/',
			options: [],
		},
		{
			code: '/*\n*\n*/',
			output: '/* * */',
			options: ['single-line'],
		},
		{
			code: '\t/**\r\nValue.\r\n\t*/',
			output: '\t/** Value. */',
			options: ['single-line'],
		},
		{
			code: '/** * */',
			output: '/** * */',
			options: [],
		},
		{
			code: '/**\n * Value.\n */',
			output: '/**\n * Value.\n */',
			options: ['single-line'],
		},
		{
			code: '/** * Value. */',
			output: '/** * Value. */',
			options: [],
		},
	];

	for (const {code, output, options} of testCases) {
		const linter = new Linter();
		const config = getConfig(options);
		const firstFix = linter.verifyAndFix(code, config);

		t.assert.strictEqual(firstFix.output, output);
		t.assert.deepStrictEqual(firstFix.messages, []);

		const secondFix = linter.verifyAndFix(firstFix.output, config);
		t.assert.strictEqual(secondFix.output, output);
		t.assert.deepStrictEqual(secondFix.messages, []);
	}
});

ruleTest.snapshot({
	valid: [
		...[languages.jsonc, languages.json5, languages.css].flatMap(language => [
			'/*\nComment.\n*/\n{}',
			'/*! License. */\n{}',
			'/* eslint-disable */\n{}',
			'/* Comment. */ {}',
		].map(code => ({code: language === languages.css ? code.replace('{}', 'a {}') : code, language}))),
		{code: '/*# sourceMappingURL=style.css.map */\na {}', language: languages.css},
	],
	invalid: [languages.jsonc, languages.json5, languages.css].flatMap(language => [
		{code: '/* Comment. */\n{}'},
		{code: '  /* Comment. */\r\n{}'},
		{code: '/*\nComment.\n*/\n{}', options: ['single-line']},
	].map(testCase => ({...testCase, code: language === languages.css ? testCase.code.replace('{}', 'a {}') : testCase.code, language}))),
});

ruleTest({
	valid: [languages.jsonc, languages.json5].flatMap(({language, plugins}) => [
		{
			code: '/*\r\nIgnored.\r\n*/\r\n{}',
			options: ['single-line', {ignore: [/^\nIgnored\.\n$/u]}],
			language,
			plugins,
		},
		...['eslint-disable', 'eslint-enable', 'eslint-disable-next-line'].map(directive => ({
			code: `/*\r\n${directive}*/\r\n{}`,
			language,
			plugins,
			linterOptions: {reportUnusedDisableDirectives: 'off'},
		})),
	]),
	invalid: [languages.jsonc, languages.json5].map(({language, plugins}) => ({
		code: '{\r\n\t/*\r\n\tComment.\r\n\t*/\r\n\t"value": true\r\n}',
		output: '{\r\n\t/* Comment. */\r\n\t"value": true\r\n}',
		options: ['single-line'],
		errors: [error],
		language,
		plugins,
	})),
});

ruleTest.snapshot({
	valid: [
		'/*\nnote\n*/\n{}',
		'# note\n{}',
		'value: 1 /* note */',
		'/* eslint-disable rule-to-test/single-line-block-comment-style */\n{}',
	].map(testCase => ({language: languages.soml, ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
	invalid: [
		'/* note */\n{}',
		'/* note\n*/\n{}',
		{code: '/*\nnote\n*/\n{}', options: ['single-line']},
	].map(testCase => ({language: languages.soml, ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
});

ruleTest({
	valid: [
		{code: '/* stylelint-disable-next-line color-no-invalid-hex */\na { color: #nothex; }'},
		{code: '/*\nstylelint-disable block-no-empty\n*/\na {}', options: ['single-line']},
		{code: '/* stylelint-enable block-no-empty */\na {}'},
	].map(testCase => ({...testCase, ...languages.css})),
	invalid: [],
});
