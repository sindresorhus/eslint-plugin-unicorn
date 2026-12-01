import {
	getTester,
	normalizeTestCase,
	languages,
	parsers,
} from './utils/test.js';

const {test} = getTester(import.meta);

test({
	valid: [],
	invalid: [
		...[
			'const catalog = {readFile(_file, key) { return key; }}; catalog.readFile(file, "UTF-8");',
			'const fs = {readFileSync(_file, key) { return key; }}; fs.readFileSync(file, "UTF-8");',
			'import * as fs from "custom-storage"; fs.promises.readFile(file, "UTF-8");',
			'const fs = require("custom-storage"); fs.readFile(file, "UTF-8");',
			'function load(fs) { return fs.readFile(file, "UTF-8"); }',
		].map(code => ({
			code,
			errors: [{
				messageId: 'text-encoding-identifier/error',
				suggestions: [{messageId: 'text-encoding-identifier/suggestion', output: code.replace('"UTF-8"', '"utf8"')}],
			}],
		})),
		...[
			'import * as filesystem from "node:fs"; filesystem.readFileSync(file, "UTF-8");',
			'import filesystem from "node:fs"; filesystem.promises.readFile(file, "UTF-8");',
			'import {promises as filesystem} from "fs"; filesystem.readFile(file, "UTF-8");',
			'const filesystem = require("node:fs/promises"); filesystem.readFile(file, "UTF-8");',
			'const fs = require("fs"); fs.readFileSync(file, "UTF-8");',
			'require("node:fs/promises").readFile(file, "UTF-8");',
		].map(code => ({
			code,
			output: code.replace('"UTF-8"', '"utf8"'),
			errors: [{messageId: 'text-encoding-identifier/error', suggestions: []}],
		})),
	],
});

test.typescript({
	valid: [
		'require.resolve("utf-8" as string);',
		'import.meta.resolve("UTF-8"!);',
		'import("ASCII" satisfies string);',
		'(require as NodeRequire)("UTF-8" as string);',
	],
	invalid: [
		{
			code: 'import fs = require("node:fs"); fs.readFileSync(file, "UTF-8");',
			output: 'import fs = require("node:fs"); fs.readFileSync(file, "utf8");',
			errors: [{messageId: 'text-encoding-identifier/error', suggestions: []}],
		},
		{
			code: 'import fs = require("custom-storage"); fs.readFileSync(file, "UTF-8");',
			errors: [{
				messageId: 'text-encoding-identifier/error',
				suggestions: [{messageId: 'text-encoding-identifier/suggestion', output: 'import fs = require("custom-storage"); fs.readFileSync(file, "utf8");'}],
			}],
		},
	],
});

test.snapshot({
	valid: [
		'`utf8`',
		// eslint-disable-next-line no-template-curly-in-string
		'`UTF-${8}`',
		'`\\u0055tf8`',
		'tag`\\unicode`',
		'tag`UTF-8`',
		'"utf8"',
		'"utf+8"',
		// A module specifier is a package name, never a character encoding
		'import readme from "utf-8";',
		'import * as readme from "utf-8";',
		'export * from "utf-8";',
		'export {readme} from "utf-8";',
		'const readme = require("utf-8");',
		'const readme = await import("utf-8");',
		'const readme = import("utf-8");',
		'const packagePath = require.resolve("utf-8");',
		'const packagePath = require.resolve("ASCII", {paths: [process.cwd()]});',
		'const packagePaths = require.resolve.paths("utf-8");',
		'const readme = module.require("utf-8");',
		'const packageUrl = import.meta.resolve(`UTF-8`);',
		...[
			'import readme = require("utf-8");',
			'declare module "utf-8" {}',
			'type Readme = import("utf-8").Readme;',
		].map(code => ({code, languageOptions: {parser: parsers.typescript}})),
		'"   utf8   "',
		'\'utf8\'',
		String.raw`"\u0055tf8"`,
		String.raw`foo.replace(/\1/g, _)`,
		'const ASCII = 1',
		'const UTF8 = 1',
	],
	invalid: [
		'"UTF-8"',
		'"utf-8"',
		'\'utf-8\'',
		'"Utf8"',
		'"ASCII"',
		'`UTF-8`',
		'`utf-8`',
		'`Utf8`',
		'`ASCII`',
		'fs.readFile?.(file, "UTF-8")',
		'fs?.readFile(file, "UTF-8")',
		'readFile(file, "UTF-8")',
		'fs.readFile(...file, "UTF-8")',
		'new fs.readFile(file, "UTF-8")',
		'fs.readFile(file, {encoding: "UTF-8"})',
		'fs.readFile("UTF-8")',
		'fs.readFile(file, "UTF-8", () => {})',
		'fs.readFileSync(file, "UTF-8")',
		'fs[readFile](file, "UTF-8")',
		'fs["readFile"](file, "UTF-8")',
		'await fs.readFile(file, "UTF-8",)',
		'fs.promises.readFile(file, "UTF-8",)',
		'whatever.readFile(file, "UTF-8",)',
	],
});

// `withDash` option
test.snapshot({
	valid: [
		'`utf-8`',
		// eslint-disable-next-line no-template-curly-in-string
		'`Utf-${8}`',
		'"utf-8";',
		'"   Utf8   ";',
		'\'utf-8\';',
		String.raw`foo.replace(/\1/g, _)`,
		'const utf8 = 2;',
	].map(code => ({code, options: [{withDash: true}]})),
	invalid: [
		'"UTF-8";',
		'"UTF8";',
		'"utf8";',
		'\'utf8\';',
		'"Utf8";',
		'"ASCII";',
		'`UTF-8`;',
		'`UTF8`;',
		'`utf8`;',
		'`Utf8`;',
		'`ASCII`;',
		'fs.readFile(file, "utf8",);',
		'whatever.readFile(file, "UTF8",)',
	].map(code => ({code, options: [{withDash: true}]})),
});

const setWithDashOption = (testCase, withDash) => ({
	...normalizeTestCase(testCase, /* shouldNormalizeLanguageOptions */ false),
	options: [{withDash}],
});
const withDash = testCase => setWithDashOption(testCase, true);
const noDash = testCase => setWithDashOption(testCase, false);

// Cases requires `utf-8`
test.snapshot({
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
		withDash('<meta charset="utf-8" />'),
		noDash('<meta charset="utf-8" />'),

		withDash('<META CHARSET="utf-8" />'),
		noDash('<META CHARSET="utf-8" />'),

		withDash('<form acceptCharset="utf-8" />'),
		noDash('<form acceptCharset="utf-8" />'),

		withDash('<form accept-charset="utf-8" />'),
		noDash('<form accept-charset="utf-8" />'),

		withDash('new TextDecoder("utf-8")'),
		noDash('new TextDecoder("utf-8")'),

		withDash('<not-meta charset="utf-8" />'),
		withDash('<not-meta notCharset="utf-8" />'),
		noDash('<not-meta charset="utf8" />'),
		noDash('<not-meta notCharset="utf8" />'),
	],
	invalid: [
		withDash('<meta charset="ASCII" />'),
		noDash('<meta charset="ASCII" />'),

		withDash('<META CHARSET="ASCII" />'),
		noDash('<META CHARSET="ASCII" />'),

		withDash('<meta charset="utf8" />'),
		noDash('<meta charset="utf8" />'),

		withDash('<meta charset="UTF-8" />'),
		noDash('<meta charset="UTF-8" />'),

		withDash('<form acceptCharset="utf8" />'),
		noDash('<form acceptCharset="utf8" />'),

		withDash('<form accept-charset="UTF-8" />'),
		noDash('<form accept-charset="UTF-8" />'),

		withDash('new TextDecoder("UTF-8")'),
		noDash('new TextDecoder("UTF-8")'),

		withDash('new TextDecoder("UTF-8", options)'),
		noDash('new TextDecoder("UTF-8", options)'),

		withDash('<not-meta charset="utf8" />'),
		withDash('<not-meta notCharset="utf8" />'),
		noDash('<not-meta charset="utf-8" />'),
		noDash('<not-meta notCharset="utf-8" />'),
	],
});

// CSS @charset support
test.snapshot({
	valid: [
		// Already correct (dash form)
		{code: '@charset "utf-8";', language: languages.css},
		// Already correct ASCII (not an encoding this rule handles with dash)
		{code: '@charset "ascii";', language: languages.css},
		// Non-charset @rules are not affected
		{code: '@import "utf8.css";', language: languages.css},
		// Only a string prelude is checked
		{code: '@charset utf8;', language: languages.css},
		{code: '@charset;', language: languages.css},
	],
	invalid: [
		// Wrong case
		{code: '@charset "UTF-8";', language: languages.css},
		// No-dash form should become dash form for CSS
		{code: '@charset "utf8";', language: languages.css},
		{code: '@charset "Utf8";', language: languages.css},
		// At-rule name is case-insensitive
		{code: '@CHARSET "utf8";', language: languages.css},
		// ASCII is normalized to lowercase through the CSS path too
		{code: '@charset "ASCII";', language: languages.css},
	],
});

// HTML <meta charset> and <form accept-charset> support
test.snapshot({
	valid: [
		// Already correct
		{code: '<meta charset="utf-8">', language: languages.html},
		{code: '<form accept-charset="utf-8"></form>', language: languages.html},
		// Other tags not affected
		{code: '<div charset="UTF-8"></div>', language: languages.html},
		// Other attributes not affected
		{code: '<meta name="UTF-8">', language: languages.html},
		// Valueless charset attribute does not crash
		{code: '<meta charset>', language: languages.html},
		// `textarea` and `title` content is text, not markup
		{code: '<textarea><meta charset="utf8"></textarea>', language: languages.html},
		{code: '<title><meta charset="utf8"></title>', language: languages.html},
	],
	invalid: [
		{code: '<meta charset="UTF-8">', language: languages.html},
		{code: '<meta charset="utf8">', language: languages.html},
		{code: '<META CHARSET="UTF-8">', language: languages.html},
		{code: '<form accept-charset="UTF-8"></form>', language: languages.html},
		// No-dash form on `<form accept-charset>` becomes dash form
		{code: '<form accept-charset="utf8"></form>', language: languages.html},
		// The right attribute is picked when several are present
		{code: '<meta http-equiv="content-type" charset="utf8">', language: languages.html},
	],
});

test({
	valid: [
		'require(`UTF-8`);',
		'require?.("UTF-8");',
		'require?.resolve("UTF-8");',
		'import.meta["resolve"]("utf-8");',
		'require["resolve"]?.[`paths`]("ASCII");',
		'module?.["require"]?.("UTF-8");',
		'(require?.resolve)("UTF-8");',
	],
	invalid: [
		'buffer.resolve("UTF-8");',
		'buffer?.["resolve"]("UTF-8");',
		'require["resolve.paths"]("UTF-8");',
		'require[method]("UTF-8");',
		'require.resolve("module", {label: "UTF-8"});',
	].map(code => ({
		code,
		errors: [{
			messageId: 'text-encoding-identifier/error',
			suggestions: [{messageId: 'text-encoding-identifier/suggestion', output: code.replace(/UTF-8/v, 'utf8')}],
		}],
	})),
});
