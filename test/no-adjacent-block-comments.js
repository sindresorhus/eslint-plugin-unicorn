import test from 'node:test';
import {ESLint, Linter} from 'eslint';
import unicorn from '../index.js';
import {getTester, languages} from './utils/test.js';

const {test: ruleTest} = getTester(import.meta);
const error = {messageId: 'no-adjacent-block-comments'};
const mergeRule = 'unicorn/no-adjacent-block-comments';
const layoutRule = 'unicorn/single-line-block-comment-style';

ruleTest({
	valid: [
		...[
			'',
			' \t',
			'prepare();',
			'// An intervening comment.',
			'/*\nMultiple\ncontent lines.\n*/',
			'/** Documentation. */',
			'/*** Section heading ***/',
			'/* Section heading ***/',
			'/*! License. */',
			'/* Copyright (c) Example. */',
			'/* © Example. */',
			'/* @LICENSE MIT */',
			'/* SPDX-License-Identifier: MIT */',
			'/* Fixme: Add a fallback. */',
			'/* xxx: Verify the limit. */',
			'/* @__PURE__ extra */',
			'/* */',
			'/* prettier-ignore */',
			'/* ignore coverage */',
			'/* ignore file coverage */',
			'/* oxfmt-ignore */',
			'/* sort-imports-ignore */',
			'/* svelte-ignore state_referenced_locally */',
			'/* Stryker disable next-line EqualityOperator */',
			'/* Stryker restore all */',
			'/* fallow-ignore-next-line unused-export */',
			'/* fallow-ignore-file */',
			'/* fallow-ignore-start code-duplication */',
			'/* fallow-ignore-end code-duplication */',
			'/* i18next-extract-disable-next-line */',
			'/* i18next-extract-disable */',
			'/* i18next-extract-enable */',
			'/* beautify ignore:start */',
			'/* beautify ignore:end */',
			'/* beautify preserve:start */',
			'/* beautify preserve:end */',
			'/* @format */',
			'/* * @prettier */',
			'/*/ @ts-expect-error: Intentional fixture. */',
			'/* stylelint-disable-next-line color-no-invalid-hex */',
			'/* AUTOPREFIXER: IGNORE NEXT */',
			'/*rtl:ignore*/',
			'/* !rtl:ignore */',
			'/* @vite-ignore */',
			'/* #region Layout */',
			'/* Display options. Vim: set list: */',
			'/* Allow the name with spellchecker: ignore example */',
			'/* webpackChunkName: "details" */',
		].map(boundary => `/* First. */\n${boundary}\n/* Second. */`),
		'/* First. */\n  /* Second. */',
		'doSomething(); /* First. */\n/* Second. */',
		'/* First. */\n/* Second. */ doSomething();',
		'/*\nFirst.\nSecond.\n*/\n/* Third. */',
		'/* v8 */\n/* ignore next */',
		'/* falls */\n/* through */',
		'/* Intentional. */\n/* react-doctor-disable-next-line no-eval */\neval(code);',
		'/* ts-prune-ignore-next */\n/* Public API. */\nexport const value = 1;',
		'/* Web only. */\n/* #ifdef H5 */\nrender();\n/* End of web code. */\n/* #endif */',
		'/* Choose a build. */\n/* #if DEBUG */\ninspect();\n/* Production. */\n/* #else */\nrun();\n/* #endif */',
		'/* node:coverage */\n/* ignore file for this module. */',
		{
			code: '/* Notes on @jsx*/\n/* h */\nconst view = <div />;',
			languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
		},
		'/* Begin: purgecss start ignore */\n/* End: purgecss end ignore */',
		...[
			'clean-css ignore:start',
			'clean-css ignore:end',
			'beasties:exclude',
			'beasties:include start',
			'beasties:exclude end',
			'postcss-pxtransform disable',
			'postcss-pxtransform rn eject enable',
			'postcss-pxtransform rn eject disable',
			'font-magician: ignore-next',
			'#ifndef rn',
			'#endif',
		].map(directive => ({
			code: `/* First. */\n/* ${directive} */\n/* Second. */\na {}`,
			language: languages.css.language,
			plugins: languages.css.plugins,
		})),
		{
			code: 'a {\n/* font-magician: */\n/* ignore next */\nfont-family: Alice;\n}',
			language: languages.css.language,
			plugins: languages.css.plugins,
		},
		'import(\n  /* webpackChunkName: "details" */\n  /* webpackMode: "lazy" */\n  "./details.js"\n);',
		...[
			'turbopackIgnore: true',
			'turbopackOptional: true',
			'rspackChunkName: "details"',
			'webpackChunkName : "details"',
			'"webpackChunkName": "details"',
		].map(directive => `import(\n  /* ${directive} */\n  /* Load the details page. */\n  "./details.js"\n);`),
		'// eslint-disable-next-line rule-to-test/no-adjacent-block-comments\n/* First. */\n/* Second. */',
		{
			code: '/* First. */\n/*\nGenerated.\n*/\n/* Second. */',
			options: [{ignore: ['^Generated']}],
		},
		{
			code: '/* First. */\n/* Second. */',
			options: [{ignore: [/^First\.\nSecond\.$/u]}],
		},
		...[
			'/* First. */\u2028/* Second. */\na {}',
			'/* First. */\u2029/* Second. */\na {}',
			'div\u2028/* First. */\n/* Second. */\u2029span {}',
			'/* First.\fSecond. */\n/* Third. */\na {}',
			'/* First. */\n/* Second.',
		].map(code => ({code, language: languages.css.language, plugins: languages.css.plugins})),
	],
	invalid: [
		{
			code: '/* First. */\n/* Second. */',
			output: '/*\nFirst.\nSecond.\n*/',
			errors: [error],
		},
		{
			code: '/*\nFirst.\n*/\n/*\nSecond.\n*/',
			output: '/*\nFirst.\nSecond.\n*/',
			errors: [error],
		},
		{
			code: 'function read() {\n\treturn\n\t/* First. */\n\t/* Second. */\n\t42;\n}',
			output: 'function read() {\n\treturn\n\t/*\n\tFirst.\n\tSecond.\n\t*/\n\t42;\n}',
			errors: [error],
		},
		{
			code: '  /* First. */\r\n  /*\r\n  Second.\r\n  */\r\n  /* Third. */\r\n  doSomething();',
			output: '  /*\r\n  First.\r\n  Second.\r\n  Third.\r\n  */\r\n  doSomething();',
			errors: [error],
		},
		{
			code: '/* First. */\n/* Second. */\n// A separate comment.\n/* Third. */\n/* Fourth. */',
			output: '/*\nFirst.\nSecond.\n*/\n// A separate comment.\n/*\nThird.\nFourth.\n*/',
			errors: [error, error],
		},
		{
			code: '\uFEFF/* First. */\r/* Second. */\r',
			output: '\uFEFF/*\rFirst.\rSecond.\r*/\r',
			errors: [error],
		},
		{
			code: 'first: 1\n/* First. */\n/* Second. */\nsecond: 2',
			output: 'first: 1\n/*\nFirst.\nSecond.\n*/\nsecond: 2',
			errors: [error],
			language: languages.soml.language,
			plugins: languages.soml.plugins,
		},
		...[languages.css, languages.jsonc, languages.json5].map(({name, language, plugins}) => {
			const body = name === 'css' ? 'a {}' : '{}';
			return {
				code: ['/* First. */', '/*', 'Second.', '*/', body].join('\r\n'),
				output: ['/*', 'First.', 'Second.', '*/', body].join('\r\n'),
				errors: [error],
				language,
				plugins,
			};
		}),
	],
});

ruleTest.vue({
	valid: [],
	invalid: [{
		filename: 'component.vue',
		code: '<template><!-- 🦄 /* Keep. */ --></template>\r\n<script setup>\r\n/* First. */\r\n/* Second. */\r\n</script>',
		output: '<template><!-- 🦄 /* Keep. */ --></template>\r\n<script setup>\r\n/*\r\nFirst.\r\nSecond.\r\n*/\r\n</script>',
		errors: [error],
	}],
});

test('merges with the block comment layout rule enabled', t => {
	const linter = new Linter();

	for (const [style, code] of [
		['multiline', '/* First. */\n/* Second. */'],
		['single-line', '/*\nFirst.\n*/\n/*\nSecond.\n*/'],
	]) {
		const config = {
			plugins: {unicorn},
			rules: {[layoutRule]: ['error', style], [mergeRule]: 'error'},
		};
		const result = linter.verifyAndFix(code, config);
		t.assert.strictEqual(result.output, '/*\nFirst.\nSecond.\n*/', style);
		t.assert.deepStrictEqual(result.messages, [], style);
	}
});

test('merges JSONC blocks after asterisk prefixes are removed', t => {
	const linter = new Linter();
	const filename = 'config.jsonc';
	const prefixRule = 'unicorn/no-asterisk-prefix-in-documentation-comments';
	const {language, plugins} = languages.jsonc;
	const config = {
		files: [filename],
		language,
		plugins: {...plugins, unicorn},
		rules: {[prefixRule]: 'error', [layoutRule]: 'error', [mergeRule]: 'error'},
	};
	const code = '{\r\n  /*\r\n   * Use the local cache.\r\n   */\r\n  /*\r\n   * Retry requests.\r\n   */\r\n  "enabled": true\r\n}';

	const messages = linter.verify(code, config, {filename});
	t.assert.deepStrictEqual(messages.map(({ruleId}) => ruleId), [prefixRule, prefixRule]);

	const result = linter.verifyAndFix(code, config, {filename});
	t.assert.strictEqual(result.output, '{\r\n  /*\r\n  Use the local cache.\r\n  Retry requests.\r\n  */\r\n  "enabled": true\r\n}');
	t.assert.deepStrictEqual(result.messages, []);
});

test('recommended formats each block separately when fixes are limited to layout', async t => {
	const eslint = new ESLint({
		overrideConfigFile: true,
		overrideConfig: unicorn.configs.recommended,
		fix: true,
		fixTypes: ['layout'],
	});

	const [result] = await eslint.lintText('/* First. */\n/* Second. */\nexport default true;\n');
	t.assert.strictEqual(result.output, '/*\nFirst.\n*/\n/*\nSecond.\n*/\nexport default true;\n');
	t.assert.deepStrictEqual(result.messages.map(({ruleId}) => ruleId), [mergeRule]);
});

test('merging comments does not suppress ESLint fallthrough warnings', t => {
	const code = 'switch (value) {\ncase 1:\nprepare();\n/* Falls through. */\n/* Next case. */\ncase 2:\nrun();\n}';
	const result = new Linter().verifyAndFix(code, {
		plugins: {unicorn},
		rules: {[mergeRule]: 'error', 'no-fallthrough': 'error'},
	});

	t.assert.strictEqual(result.output, code);
	t.assert.deepStrictEqual(result.messages.map(({ruleId}) => ruleId), ['no-fallthrough']);
});

test('recommended preserves ESLint warning comments', t => {
	const preset = unicorn.configs.recommended;
	const linter = new Linter();
	const result = linter.verifyAndFix(
		'/* Description. */\n/* TODO: Add a fallback. */\nexport default true;\n',
		{...preset, rules: {...preset.rules, 'no-warning-comments': 'error'}},
	);

	t.assert.strictEqual(result.output, '/*\nDescription.\n*/\n/*\nTODO: Add a fallback.\n*/\nexport default true;\n');
	t.assert.deepStrictEqual(result.messages.map(({ruleId}) => ruleId), ['no-warning-comments']);
});

test('keeps merge boundaries intact after layout fixes', t => {
	const linter = new Linter();
	const config = {
		plugins: {unicorn},
		rules: {[layoutRule]: 'error', [mergeRule]: ['error', {ignore: ['^Generated']}]},
	};

	const emacsModeline = '/* config.js -*- mode: js; indent-tabs-mode: t -*- */';
	const vimModeline = '/* vim: set ft=javascript: */';
	const typescriptDirective = '/*/ @ts-expect-error: Intentional fixture. */';

	for (const [comment, formatted] of [
		['/* Generated. */', '/*\nGenerated.\n*/'],
		['/*** Section ***/', '/*\n** Section **\n*/'],
		['/* Section ***/', '/*\nSection **\n*/'],
		[emacsModeline, emacsModeline],
		[vimModeline, vimModeline],
		[typescriptDirective, typescriptDirective],
	]) {
		const result = linter.verifyAndFix(`${comment}\n/* Next. */`, config);
		t.assert.strictEqual(result.output, `${formatted}\n/*\nNext.\n*/`, comment);
		t.assert.deepStrictEqual(result.messages, [], comment);
	}
});
