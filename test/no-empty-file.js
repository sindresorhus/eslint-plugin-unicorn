import nodeTest from 'node:test';
import {Linter} from 'eslint';
import outdent from 'outdent';
import {getTester, parsers, languages} from './utils/test.js';

const {test, rule} = getTester(import.meta);

// A plain-text parser like `eslint-parser-plain` (used for files like `.gitignore` and `.editorconfig`) produces an empty `Program` regardless of the file's content.
const parserPlain = {
	meta: {name: 'parser-plain'},
	parseForESLint: code => ({
		ast: {
			type: 'Program',
			loc: {start: 0, end: code.length},
			range: [0, code.length],
			body: [],
			comments: [],
			tokens: [],
		},
		visitorKeys: {Program: []},
	}),
};

test.snapshot({
	valid: [
		...[
			'const x = 0;',
			';; const x = 0;',
			'{{{;;const x = 0;}}}',
			outdent`
				'use strict';
				const x = 0;
			`,
			';;\'use strict\';',
			'{\'use strict\';}',
			'("use strict")',
			'`use strict`',
			'({})',
			outdent`
				#!/usr/bin/env node
				console.log('done');
			`,
			'false',
			'("")',
			'NaN',
			'undefined',
			'null',
			'[]',
			'(() => {})()',
		].map(code => ({code, filename: 'example.js'})),
		...[
			'd.ts',
			'ts',
		].map(extension => ({code: '/// <reference types="example" />', filename: `example.${extension}`})),
		// A Vue.js SFC with a `<template>` is not an empty file, even when `<script>` is empty.
		{code: '<template><div/></template>', filename: 'example.vue', languageOptions: {parser: parsers.vue}},
		{code: '<template><div/></template>\n<script></script>', filename: 'example.vue', languageOptions: {parser: parsers.vue}},
		// An HTML file with content is not reported.
		{code: '<div>Hello</div>', filename: 'example.html', languageOptions: {parser: parsers.html}},
		{code: '<!DOCTYPE html>', filename: 'example.html', languageOptions: {parser: parsers.html}},
		// A comment-only HTML file is allowed with `allowComments`.
		{
			code: '<!-- comment -->', filename: 'example.html', options: [{allowComments: true}], languageOptions: {parser: parsers.html},
		},
		// A CSS file with content is not reported.
		{code: 'a { color: red; }', filename: 'example.css', language: languages.css},
		// A comment-only CSS file is allowed with `allowComments`.
		{
			code: '/* comment */', filename: 'example.css', options: [{allowComments: true}], language: languages.css,
		},
		// A Markdown file with content is not reported.
		{code: '# Title', filename: 'example.md', language: languages.markdown},
		// Visible text between two comments is content, even on one line.
		{code: '<!-- a --> text <!-- b -->', filename: 'example.md', language: languages.markdown},
		// A comment-only Markdown file is allowed with `allowComments`.
		{
			code: '<!-- comment -->', filename: 'example.md', options: [{allowComments: true}], language: languages.markdown,
		},
		{code: 'key: value', filename: 'example.yaml', language: languages.yaml},
		{code: '&anchor value', filename: 'example.yaml', language: languages.yaml},
		{code: '---\n---\nkey: value', filename: 'example.yaml', language: languages.yaml},
		{
			code: '# comment', filename: 'example.yaml', options: [{allowComments: true}], language: languages.yaml,
		},
		...[
			'// comment',
			'/* comment */',
			outdent`
				/**
				 * @typedef {object} Foo
				 * @property {string} bar
				 */
			`,
		].map(code => ({code, filename: 'example.js', options: [{allowComments: true}]})),
		{code: '// No need to write tests here.', filename: 'example.test.ts', options: [{allowComments: true}]},
		// A non-empty file parsed by a plain-text parser (e.g. `.gitignore`, `.editorconfig`) is not empty even though its AST has no tokens or comments.
		{code: '# Logs\nnode_modules\n', filename: '.gitignore', languageOptions: {parser: parserPlain}},
		...[
			'key = "value"',
			'[table]',
			'[[table]]',
			'items = []',
			'table = {}',
		].map(code => ({code, filename: 'example.toml', language: languages.toml})),
		{
			code: '# comment', filename: 'example.toml', language: languages.toml, options: [{allowComments: true}],
		},
	],
	invalid: [
		...[
			'',
			'\u{FEFF}',
			' ',
			'\t',
			'\n',
			'\r',
			'\r\n',
			outdent`

			`,
			'// comment',
			'/* comment */',
			'#!/usr/bin/env node',
			'\'use asm\';',
			'\'use strict\';',
			'"use strict"',
			'""',
			';',
			';;',
			'{}',
			'{;;}',
			'{{}}',
		].map(code => ({code, filename: 'example.js'})),
		...[
			'',
			' ',
			'#!/usr/bin/env node',
			outdent`
				#!/usr/bin/env node
				// comment
			`,
			'; // comment',
			'\'use strict\'; // comment',
			'{/* comment */}',
		].map(code => ({code, filename: 'example.js', options: [{allowComments: true}]})),
		...[
			'mjs',
			'cJs',
			'ts',
			'tsx',
			'jsx',
			'MTS',
			'cts',
		].map(extension => ({code: '{}', filename: `example.${extension}`})),
		// Empty standalone files of any extension are reported.
		...[
			'md',
			'vue',
			'svelte',
			'astro',
			'css',
			'txt',
		].map(extension => ({code: '', filename: `example.${extension}`})),
		// A fully empty Vue.js SFC is reported.
		{code: '', filename: 'example.vue', languageOptions: {parser: parsers.vue}},
		// Empty, whitespace-only, and comment-only HTML files are reported.
		{code: '', filename: 'example.html', languageOptions: {parser: parsers.html}},
		{code: '   \n\t ', filename: 'example.html', languageOptions: {parser: parsers.html}},
		{code: '<!-- comment -->', filename: 'example.html', languageOptions: {parser: parsers.html}},
		// Empty, whitespace-only, and comment-only CSS files are reported.
		{code: '', filename: 'example.css', language: languages.css},
		{code: '   \n\t ', filename: 'example.css', language: languages.css},
		{code: '/* comment */', filename: 'example.css', language: languages.css},
		// Empty, whitespace-only, and comment-only Markdown files are reported.
		{code: '', filename: 'example.md', language: languages.markdown},
		{code: '   \n\t ', filename: 'example.md', language: languages.markdown},
		{code: '<!-- comment -->', filename: 'example.md', language: languages.markdown},
		{code: '', filename: 'example.yaml', language: languages.yaml},
		{code: '   \n\t ', filename: 'example.yaml', language: languages.yaml},
		{code: '# comment', filename: 'example.yaml', language: languages.yaml},
		{
			code: '%YAML 1.2\n# comment', filename: 'example.yaml', options: [{allowComments: true}], language: languages.yaml,
		},
		{code: '&anchor', filename: 'example.yaml', language: languages.yaml},
		{
			code: '&anchor\n# comment', filename: 'example.yaml', options: [{allowComments: true}], language: languages.yaml,
		},
		{
			code: '!tag\n# comment', filename: 'example.yaml', options: [{allowComments: true}], language: languages.yaml,
		},
		{
			code: '---\n# comment', filename: 'example.yaml', options: [{allowComments: true}], language: languages.yaml,
		},
		{
			code: '...\n# comment', filename: 'example.yaml', options: [{allowComments: true}], language: languages.yaml,
		},
		{code: '---\n---', filename: 'example.yaml', language: languages.yaml},
		// A genuinely empty file is still reported even under a plain-text parser.
		{code: '', filename: '.gitignore', languageOptions: {parser: parserPlain}},
		// A whitespace-only file is still reported even under a plain-text parser.
		{code: '   \n\t ', filename: '.gitignore', languageOptions: {parser: parserPlain}},
		...['', '   \n\t ', '# comment'].map(code => ({code, filename: 'example.toml', language: languages.toml})),
		...['', '   \n\t '].map(code => ({
			code, filename: 'example.toml', language: languages.toml, options: [{allowComments: true}],
		})),
	],
});

test({
	valid: [
		{code: '// Compiler metadata follows.\n/// <reference lib="dom" />\n;', filename: 'example.ts'},
		{code: '/// <REFERENCE path="./types.d.ts" />', filename: 'example.ts'},
		{code: '/// <AMD-Module name="example" />', filename: 'example.ts'},
		{code: '/// <amd-module name="example" />', filename: 'example.ts'},
		{code: '/// <reference path="./types>generated.d.ts" />', filename: 'example.ts'},
		{
			code: '<script lang="ts">\n/// <reference types="vite/client" />\n</script>',
			filename: 'example.vue',
			languageOptions: {parser: parsers.vue},
		},
		{code: '/// Notes for later.', filename: 'example.ts', options: [{allowComments: true}]},
	],
	invalid: [
		...[
			'/// Notes for later.',
			'//// <reference types="example" />',
			'/// <summary>Example</summary>',
			'/// <reference/>',
			';\n/// <reference types="example" />',
			'"use strict";\n/// <reference types="example" />',
		].map(code => ({code, filename: 'example.ts', errors: [{messageId: 'no-empty-file'}]})),
		{
			code: '<script lang="ts">\n;\n/// <reference types="vite/client" />\n</script>',
			filename: 'example.vue',
			languageOptions: {parser: parsers.vue},
			errors: [{messageId: 'no-empty-file'}],
		},
	],
});

// Test for https://github.com/sindresorhus/eslint-plugin-unicorn/issues/2175
test.typescript({
	valid: [
		{code: '(() => {})();', filename: 'example.ts'},
	],
	invalid: [
		{code: '"";', filename: 'example.ts', errors: 1},
		{code: '"use strict";', filename: 'example.ts', errors: 1},
	],
});

nodeTest('ignores empty virtual files from processors', t => {
	const linter = new Linter();
	const messages = linter.verify('Physical file', [
		{
			files: ['**/*.txt'],
			processor: {
				preprocess: () => [{text: '', filename: 'block.js'}],
				postprocess: messages => messages.flat(),
			},
		},
		{
			files: ['**/*.js'],
			plugins: {unicorn: {rules: {'no-empty-file': rule}}},
			rules: {'unicorn/no-empty-file': 'error'},
		},
	], {filename: 'document.txt'});
	t.assert.deepStrictEqual(messages, []);
});
