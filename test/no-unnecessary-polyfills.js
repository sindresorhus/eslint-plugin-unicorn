import {getTester} from './utils/test.js';

const {test} = getTester(import.meta);

test({
	valid: [
		'require(``);',
		'import(``);',
		'require(`object-${name}`);', // eslint-disable-line no-template-curly-in-string
		'import(`object-${name}`);', // eslint-disable-line no-template-curly-in-string
		'require(tag`object-assign`);',
		'import(tag`object-assign`);',
	].map(code => ({code, options: [{targets: {node: '20'}}]})),
	invalid: [
		'require(`object-assign`);',
		'import(`object-assign`);',
		'require(`object-\\u{61}ssign`);',
		'import(`core-js/stable/array/flat`);',
	].map(code => ({code, options: [{targets: {node: '20'}}], errors: 1})),
});

test({
	valid: [
		{
			code: 'require("object-assign")',
			options: [{targets: {node: '0.1.0'}}],
		},
		// https://github.com/sindresorhus/eslint-plugin-unicorn/issues/2584
		{
			code: 'import regexpEscape from "regexp.escape"',
			options: [{targets: {node: '18'}}],
		},
		{
			code: 'require("core-js/full/regexp/escape")',
			options: [{targets: {node: '18'}}],
		},
		{
			code: 'import withResolvers from "promise.withresolvers"',
			options: [{targets: {node: '20.15.0'}}],
		},
		// https://github.com/sindresorhus/eslint-plugin-unicorn/issues/2270
		{
			code: 'import arrayFromAsync from "array-from-async"',
			filename: 'test/fixtures/no-unnecessary-polyfills/issue-2270-node-18-range/index.js',
		},
		{
			code: 'import arrayFromAsync from "array-from-async"',
			options: [{targets: {node: '21'}}],
		},
		{
			code: 'require("this-is-not-a-polyfill")',
			options: [{targets: {node: '0.1.0'}}],
		},
		{
			code: 'import assign from "object-assign"',
			options: [{targets: {node: '0.1.0'}}],
		},
		{
			code: 'require("object-assign")',
			filename: 'test/fixtures/no-unnecessary-polyfills/browserslistrc-production-unavailable/index.js',
		},
		{
			code: 'require("object-assign")',
			filename: 'test/fixtures/no-unnecessary-polyfills/browserslistrc-production-available/index.js',
			options: [{targets: {node: '0.12'}}],
		},
		{
			code: 'import("object-assign")',
			options: [{targets: {node: '0.1.0'}}],
		},
		{
			code: 'require("object-assign")',
			options: [{targets: 'node <4'}],
		},
		{
			code: 'require("object-assign")',
			options: [{targets: 'node >3'}],
		},
		{
			code: 'require()',
			options: [{targets: 'node >3'}],
		},
		{
			code: 'import("")',
			options: [{targets: 'node >3'}],
		},
		{
			code: 'import(null)',
			options: [{targets: 'node >3'}],
		},
		{
			code: 'require(null)',
			options: [{targets: 'node >3'}],
		},
		{
			code: 'require("" )',
			options: [{targets: 'node >3'}],
		},
		'import ExtendableError from "es6-error"',
		{
			code: 'import "core-js/stable"',
			options: [{targets: ['>0.2%', 'iOS 14', 'not dead', 'not op_mini all']}],
		},
		// Multi-feature imports where some features are still unavailable
		{
			code: 'require("core-js/features/typed-array")',
			options: [{targets: 'node >16'}],
		},
		{
			code: 'require("core-js/stable/promise")',
			options: [{targets: 'node >15'}],
		},
		// `Promise.try` has changed semantics and remains unavailable in core-js-compat.
		{
			code: 'require("core-js/stable/promise")',
			options: [{targets: 'node >24'}],
		},
		{
			code: 'import "core-js/stable"',
			options: [{targets: 'node >20'}],
		},
		{
			code: 'require("core-js-pure/stable/symbol")',
			options: [{targets: 'node >15'}],
		},
		// Alias polyfill whose mapped `core-js/full` entry still includes unavailable features
		{
			code: 'require("typed-array-float64-array-polyfill")',
			options: [{targets: 'node 17'}],
		},
		// `esnext` feature still needed (not yet graduated)
		{
			code: 'require("core-js/features/regexp/escape")',
			options: [{targets: {node: '18'}}],
		},
		{
			code: 'import "core-js/actual/array/to-spliced"',
			options: [{targets: {node: '18'}}],
		},
		{
			code: 'import "core-js/full/array/to-spliced"',
			options: [{targets: {node: '18'}}],
		},
		{
			code: 'import "core-js/es/array/to-spliced"',
			options: [{targets: {node: '18'}}],
		},
		{
			code: 'import "core-js/stable/array/to-spliced"',
			options: [{targets: {node: '18'}}],
		},
		// No polyfill token starts with `@`
		{
			code: 'require("@sindresorhus/is")',
			options: [{targets: {node: '18'}}],
		},
		// A token prefix matches, but no polyfill pattern does
		{
			code: 'require("arrayish")',
			options: [{targets: {node: '18'}}],
		},
		// The feature checked directly is not available
		{
			code: 'require("es6-promise")',
			options: [{targets: {node: '0.10'}}],
		},
		// Invalid targets are ignored
		{
			code: 'require("es6-promise")',
			options: [{targets: 'invalid browserslist query'}],
		},
		{
			code: 'require("es6-promise")',
			options: [{targets: {node: '*'}}],
		},
		// Starts like the `es` token, but is not an `es` prefix
		{
			code: 'require("events")',
			options: [{targets: {node: '18'}}],
		},
	],
	invalid: [
		{
			code: 'require("setprototypeof")',
			options: [{targets: 'node >4'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("core-js/features/array/last-index-of")',
			options: [{targets: 'node >6.5'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("core-js-pure/features/array/from")',
			options: [{targets: 'node >16'}],
			errors: [{message: 'All polyfilled features imported from `core-js-pure/features/array/from` are available as built-ins. Use the built-ins instead.'}],
		},
		{
			code: 'require("core-js/features/array/from")',
			options: [{targets: 'node >16'}],
			errors: [{message: 'All polyfilled features imported from `core-js/features/array/from` are available as built-ins. Use the built-ins instead.'}],
		},
		// Multi-feature imports where all features are available
		{
			code: 'require("core-js/features/array/flat")',
			options: [{targets: 'node >16'}],
			errors: [{message: 'All polyfilled features imported from `core-js/features/array/flat` are available as built-ins. Use the built-ins instead.'}],
		},
		{
			code: 'import "core-js-pure/stable/array/flat"',
			options: [{targets: 'node >16'}],
			errors: [{message: 'All polyfilled features imported from `core-js-pure/stable/array/flat` are available as built-ins. Use the built-ins instead.'}],
		},
		// `esnext` feature that graduated to `es` (both available)
		{
			code: 'require("core-js/features/regexp/escape")',
			options: [{targets: {node: '24'}}],
			errors: [{message: 'All polyfilled features imported from `core-js/features/regexp/escape` are available as built-ins. Use the built-ins instead.'}],
		},
		{
			code: 'import "core-js/actual/array/to-reversed"',
			options: [{targets: {node: '20'}}],
			errors: [{message: 'All polyfilled features imported from `core-js/actual/array/to-reversed` are available as built-ins. Use the built-ins instead.'}],
		},
		{
			code: 'import "core-js/full/array/to-reversed"',
			options: [{targets: {node: '20'}}],
			errors: [{message: 'All polyfilled features imported from `core-js/full/array/to-reversed` are available as built-ins. Use the built-ins instead.'}],
		},
		{
			code: 'import "core-js/es/array/to-reversed"',
			options: [{targets: {node: '20'}}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'import "core-js/stable/array/to-reversed"',
			options: [{targets: {node: '20'}}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("es6-symbol")',
			options: [{targets: 'node >15'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("code-point-at")',
			options: [{targets: 'node >4'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("object.getownpropertydescriptors")',
			options: [{targets: 'node >8'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("string.prototype.padstart")',
			options: [{targets: 'node >16'}],
			errors: [{message: 'Use built-in instead.'}],

		},
		{
			code: 'require("p-finally")',
			options: [{targets: 'node >10.4'}],
			errors: [{message: 'Use built-in instead.'}],

		},
		{
			code: 'require("promise-polyfill")',
			options: [{targets: 'node >15'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("promiseall-settled-polyfill")',
			options: [{targets: {node: '20'}}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("es6-promise")',
			options: [{targets: 'node >15'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("es.prototype.array.find")',
			options: [{targets: {node: '20'}}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("polyfill-es.prototype.array.find")',
			options: [{targets: {node: '20'}}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("object-assign")',
			options: [{targets: 'node 6'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'import assign from "object-assign"',
			options: [{targets: 'node 6'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'import("object-assign")',
			options: [{targets: 'node 6'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("object-assign")',
			filename: 'test/fixtures/no-unnecessary-polyfills/browserslistrc-production-available/index.js',
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("object-assign")',
			filename: 'test/fixtures/no-unnecessary-polyfills/browserslistrc-custom-stats/index.js',
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("object-assign")',
			filename: 'test/fixtures/no-unnecessary-polyfills/browserslistrc-custom-stats/index.js',
			options: [{targets: '> 0% in my stats'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("object-assign")',
			filename: 'test/fixtures/no-unnecessary-polyfills/package-json-sectioned-browserslist/index.js',
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("object-assign")',
			options: [{targets: 'node >6'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("object-assign")',
			options: [{targets: 'node 8'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("array-from")',
			options: [{targets: 'node >16'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("array-find-index")',
			options: [{targets: 'node >4.0.0'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("array-find-index")',
			options: [{targets: 'node >4'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("array-find-index")',
			options: [{targets: 'node 4'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("arrayevery-polyfill")',
			options: [{targets: {node: '20'}}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("mdn-polyfills/Array.prototype.findIndex")',
			options: [{targets: 'node 4'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("weakmap-polyfill")',
			options: [{targets: 'node 12'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		// https://github.com/sindresorhus/eslint-plugin-unicorn/issues/2584
		{
			code: 'import regexpEscape from "regexp.escape"',
			options: [{targets: {node: '24'}}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'require("core-js/full/regexp/escape")',
			options: [{targets: {node: '24'}}],
			errors: [{message: 'All polyfilled features imported from `core-js/full/regexp/escape` are available as built-ins. Use the built-ins instead.'}],
		},
		{
			code: 'import withResolvers from "promise.withresolvers"',
			options: [{targets: {node: '22.0.0'}}],
			errors: [{message: 'Use built-in instead.'}],
		},
		// https://github.com/sindresorhus/eslint-plugin-unicorn/issues/2270
		{
			code: 'import withResolvers from "promise.withresolvers"',
			filename: 'test/fixtures/no-unnecessary-polyfills/issue-2270-node-22/index.js',
			errors: [{message: 'Use built-in instead.'}],
		},
	],
});

// Core-js ships real `.js` files, so the extension is optional
test({
	valid: [
		{
			code: 'import "core-js/modules/es.array.flat.jsx";',
			options: [{targets: 'chrome 100'}],
		},
		{
			code: 'import "core-js/modules/es.array.flat.js";',
			options: [{targets: 'chrome 60'}],
		},
	],
	invalid: [
		{
			code: 'import "core-js/modules/es.array.flat.js"',
			options: [{targets: 'chrome 100'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'import "core-js/full/array/flat.js"',
			options: [{targets: 'chrome 100'}],
			errors: 1,
		},
		{
			code: 'require("core-js-pure/modules/es.array.flat.js")',
			options: [{targets: 'chrome 100'}],
			errors: [{message: 'Use built-in instead.'}],
		},
		{
			code: 'import "core-js/full/array/to-reversed.js"',
			options: [{targets: {node: '25'}}],
			errors: [{message: 'All polyfilled features imported from `core-js/full/array/to-reversed.js` are available as built-ins. Use the built-ins instead.'}],
		},
	],
});

// An `esnext.*` feature is unavailable when its `es.*` counterpart is
test({
	valid: [
		...[
			'import "core-js/modules/esnext.map.get-or-insert";',
			'import "core-js/modules/esnext.array.to-reversed";',
			'import "core-js/modules/esnext.symbol.dispose";',
			'import "core-js/full/array/to-reversed";',
			// A multi-feature module that lists only the `esnext.*` features
			'import "core-js/proposals/array-buffer-base64";',
		].map(code => ({code, options: [{targets: {node: '18'}}]})),
	],
	invalid: [
		// The feature really is available on this target
		{
			code: 'import "core-js/modules/esnext.array.to-reversed";',
			options: [{targets: {node: '25'}}],
			errors: 1,
		},
		{
			code: 'import "core-js/modules/es.array.to-reversed";',
			options: [{targets: {node: '25'}}],
			errors: 1,
		},
	],
});
