import outdent from 'outdent';
import {getTester, languages, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test.snapshot({
	valid: [
		'// This is a single comment.',
		outdent`
			// This is a long comment.
			// I don't like long lines.
		`,
		outdent`
			// This is a long comment!
			// I don't like long lines.
		`,
		outdent`
			// This is a long comment?
			// I don't like long lines.
		`,
		outdent`
			// ⚠ Warning callout ⚠
			// This is some extra information
		`,
		outdent`
			// ⚠️ Warning callout ⚠️
			// This is some extra information
		`,
		outdent`
			// ⚠︎ Warning callout ⚠︎
			// This is some extra information
		`,
		outdent`
			// Finished ✅
			// This is some extra information
		`,
		outdent`
			// Launch 🚀
			// This is some extra information
		`,
		outdent`
			// Ready 👍🏽
			// This is some extra information
		`,
		outdent`
			// Deployed 🇺🇸
			// This is some extra information
		`,
		outdent`
			// Step 1️⃣
			// This is some extra information
		`,
		outdent`
			// Family 👨‍👩‍👧
			// This is some extra information
		`,
		outdent`
			// This comment is intentionally separate.
			// This one is separate too!
			// This one is also separate?
		`,
		outdent`
			// This is a long comment but

			// I don't like long lines.
		`,
		outdent`
			// This is a long comment but
			//
			// I don't like long lines.
		`,
		outdent`
			// ----------
			// Section
			// ----------
		`,
		outdent`
			// \`array.reduce(callback)\`
			// \`Array.prototype.reduce.call(array, callback)\`
		`,
		outdent`
			// - \`promise.then(onFulfilled, onRejected)\`
			// - \`promise.catch(onRejected)\`
		`,
		outdent`
			// https://example.com/reference
			// Only meta characters which can't be deciphered from \`String.fromCharCode()\`
		`,
		outdent`
			// {then() {}}
			// {get then() {}}
		`,
		outdent`
			// This is a long comment but
				// I don't like long lines.
		`,
		outdent`
			console.log("unicorn"); // This is a long comment but
			// I don't like long lines.
		`,
		outdent`
			// This is a long comment but
			console.log("unicorn"); // I don't like long lines.
		`,
		outdent`
			// Send a notification for any change
			// requiresToken: true,
			subscribe();
		`,
		outdent`
			// Update the toast order
			// rAF also allows the browser to paint.
			showToast();
		`,
		outdent`
			// const first = 1
			// const second = 2
			run();
		`,
		'// Return the previous result\n// return previousResult;\nrun();',
		'// highlight-start\nprepare();\n// highlight-end\n// run the request after preparation\nrun();',
		'const previousResult = 1;\n// ---cut---\n// show the previous result\nconsole.log(previousResult);',
		outdent`
			// Example:
			// show one line
			// beside another line
			run();
		`,
		outdent`
			/* preceding notes */ /* other notes */
			// Keep the previous result
			// until the request completes.
			run();
		`,
		outdent`
			run(); /* preceding notes
			continue here */ /* other notes */
			// Keep the previous result
			// until the request completes.
			run();
		`,
		outdent`
			//    this line has extra indentation
			//    and so does this line
			run();
		`,
		'// This line ends with a Markdown break  \n// and this is a new line.\nrun();',
		'// This line ends with a Markdown break\\\n// and this is a new line.\nrun();',
		outdent`
			async function* wrap(inputs) {
				// for await (const input of inputs)
				// yield input
				return;
			}
		`,
		outdent`
			async function* wrap(inputs) {
				// for await (const input of inputs) yield input
				// return latestResult
				return;
			}
		`,
		'// Factory (key in map) instanceof Function\n// result instanceof Type\nrun();',
		'// A comment (with nested (parentheses) inside) that\n// continues here.\nrun();',
		'// A comment that was wrapped by hand (with parens), so it stays\n// wrapped\nconst d = 4;',
		'/* This is a long comment but I don\'t like long lines. */',
		outdent`
			/* This is a long comment.
			I don't like long lines. */
		`,
		outdent`
			/*
			This is a long comment but

			I don't like long lines
			*/
		`,
		outdent`
			/**
			 * This is a long comment but
			 *
			 * I don't like long lines
			 */
		`,
		outdent`
			/**
			 * @param {string} foo - This is a long description but
			 *   it continues here
			 */
		`,
		outdent`
			/**
			 * This is a long comment but
			 * I don't like long lines
			 * @param {string} foo
			 */
		`,
		outdent`
			/**
			 * - \`promise.then(onFulfilled, onRejected)\`
			 * - \`promise.catch(onRejected)\`
			 */
		`,
		outdent`
			/**
			 * TODO: Add retry handling
			 * FIXME: Cache invalidation is not implemented
			 */
		`,
		outdent`
			/**
			 * This is a long comment but
			 * I don't like long lines
			 * TODO: Fix this.
			 */
		`,
		outdent`
			// This is a long comment but
			/* This is an aside */
			// I don't like long lines
		`,
		outdent`
			/**
			 * @param {string} foo
			 * This is a long comment but
			 * I don't like long lines
			 */
		`,
		outdent`
			/**
			 * See the documentation at
			 * https://example.com/docs
			 * for more details
			 */
		`,
		outdent`
			/* eslint-disable-next-line rule-to-test/no-manually-wrapped-comments -- This is a long reason but
			   I don't like long lines */
			console.log("unicorn");
		`,
		outdent`
			/*
			 * Copyright 2026 Beslogic Inc
			 * All rights reserved
			 */
		`,
		outdent`
			/*
			 * Copyright 2026 Beslogic Inc
			 *
			 * Unless required by applicable law or agreed to in writing, software
			 * distributed under the License is distributed on an "AS IS" BASIS,
			 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
			 */
		`,
		outdent`
			/**
			 * @license MIT
			 *
			 * Unless required by applicable law or agreed to in writing, software
			 * distributed under the License is distributed on an "AS IS" BASIS
			 */
		`,
		outdent`
			/*
			 * Unless required by applicable law or agreed to in writing, software
			 * distributed under the License is distributed on an "AS IS" BASIS
			 *
			 * SPDX-License-Identifier: Apache-2.0
			 */
		`,
		outdent`
			/*
			 * ----------
			 * Section
			 * ----------
			 */
		`,
		outdent`
			console.log("unicorn"); /* This is a long comment but
			I don't like long lines */
		`,
		{
			code: outdent`
				const element = <div>{/* This is a long comment but
				I don't like long lines */}</div>;
			`,
			languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
		},
		outdent`
			/* This is a long comment but */
			/* I don't like long lines */
		`,
		outdent`
			#!/usr/bin/env node
			// This is a single comment.
		`,
		'#!node\n// explain why this runs\nrun();',
		'#!node\u2028// explain why this runs\nrun();',
		'//! Keep this notice with redistributed copies\n// and include it in the documentation.\nexport const value = 1;',
		'// Keep the redistribution notice below\n//! This notice must stay in the build output.\n\nexport const value = 1;',
		outdent`
			/// <reference types="node" />
			/// <reference types="mocha" />
		`,
		outdent`
			// Type checked JavaScript
			// @ts-check
			const value = 1;
		`,
		outdent`
			// Coverage setup
			// c8 ignore next
			const value = 1;
		`,
		'/* node:coverage ignore next\n2 */\nrun();',
		'/* We can ignore\ncoverage for this branch. */\nrun();',
		'// We can ignore\n// file coverage for this module.\nrun();',
		'// This case falls\n// through to the next one.',
		'/* Editor settings: -*- mode: javascript -*-\nThis line explains the settings. */',
		'/* c8\nignore next */\nrun();',
		'// c8\n// ignore next 3\nrun();',
		outdent`
			switch (value) {
				case 1:
					break;

				// no
				// default

			}
		`,
		outdent`
			// Formatting setup
			// prettier-ignore
			const value = 1;
		`,
		outdent`
			// eslint-disable-next-line no-console
			// This is a single comment
			console.log("unicorn");
		`,
		outdent`
			// This is a single comment
			// eslint-disable-next-line no-console
			console.log("unicorn");
		`,
		outdent`
			// Keep this call separate
			// from other logging
			// eslint-disable-next-line no-console
			console.log("unicorn");
		`,
		outdent`
			// Environment setup
			// eslint-env node
			console.log(process);
		`,
		outdent`
			// Rule setup
			// eslint no-console: off
			console.log("unicorn");
		`,
		outdent`
			// Global setup
			// global process
			console.log(process);
		`,
		outdent`
			// Export setup
			// exported value
			const value = 1;
		`,
		outdent`
			switch (value) {
				case 1:
					break;
				// Switch setup
				// no default
			}
		`,
		outdent`
			// SPDX-License-Identifier: MIT
			// Copyright 2026 Beslogic Inc.
		`,
		outdent`
			// Copyright 2026 Beslogic Inc.
			// SPDX-License-Identifier: MIT
		`,
		outdent`
			// SPDX-FileCopyrightText: 2026 Beslogic Inc.
			// I don't like long lines
		`,
		outdent`
			// noinspection JSUnusedGlobalSymbols
			// I don't like long lines
		`,
		outdent`
			// deno-lint-ignore no-explicit-any
			// I don't like long lines
		`,
		outdent`
			// dprint-ignore
			// I don't like long lines
		`,
		outdent`
			// cspell:disable-next-line
			// I don't like long lines
		`,
		'// Allow the project name with cSpell:ignore example\n// foobarglerm appears below.\nrun();',
		'// Allow the project name with LocalWords: example\n// foobarglerm appears below.\nrun();',
		'// The spell checker uses cspell-checker:disable-line\n// only on the current line.\nrun();',
		outdent`
			// spell-checker: disable
			// I don't like long lines
		`,
		outdent`
			// vim: set ft=javascript:
			// I don't like long lines
		`,
		'// To use list mode, set vim: list\n// nowrap number\nrun();',
		'// To use list mode, set vim>700: list\n// nowrap number\nrun();',
		outdent`
			// -*- mode: javascript -*-
			// I don't like long lines
		`,
		outdent`
			// © 2026 Beslogic Inc
			// All rights reserved
		`,
		outdent`
			// Copyright 2026 Beslogic Inc
			// All rights reserved
		`,
		outdent`
			// Options:
			// red
		`,
		outdent`
			// Supported values:
			// I don't like long lines
		`,
		outdent`
			// MARK: - Networking
			// Handles requests, retries, and caching
		`,
		outdent`
			// TODO: Add retry handling
			// FIXME: Cache invalidation is not implemented
			// NOTE: Keep this behavior in sync with the server
		`,
		outdent`
			// TODO(alice): Add retry handling
			// FIXME(issue-123): Cache invalidation is not implemented
		`,
		outdent`
			// language=HTML
			// Template used by the fixture
		`,
		outdent`
			// language=RegExp prefix=^ suffix=$
			// Pattern used by the fixture
		`,
		outdent`
			// region Networking
			// Handles requests, retries, and caching
		`,
		outdent`
			// endregion
			// Handles requests, retries, and caching
		`,
		outdent`
			//<editor-fold desc="Networking">
			// Handles requests, retries, and caching
		`,
		outdent`
			//</editor-fold>
			// Handles requests, retries, and caching
		`,
	],
	invalid: [
		outdent`
			// This is a long comment but
			// I don't like long lines
		`,
		outdent`
			// This is a long comment but
			// I don't like long lines and
			// I still don't want to use long lines
		`,
		outdent`
			if (unicorn) {

				// This is a long comment but
				// I don't like long lines

			}
		`,
		outdent`
			// First sentence.
			// This is wrapped but
			// continued
		`,
		outdent`
			// Global state is initialized but
			// the next step runs later
		`,
		outdent`
			// Region-specific behavior is initialized but
			// the next step runs later
		`,
		outdent`
			//This is a long comment but
			//   spacing should be normalized
		`,
		outdent`
			// This is a long comment but
			// it ends here.
			// This is intentionally separate.
		`,
		outdent`
			// This is a long comment but
			// I don't like long lines

			// This is another long comment but
			// I still don't like long lines
		`,
		outdent`
			/* This is a long comment but
			I don't like long lines. */
		`,
		outdent`
			/*
				This is a long comment but
				I don't like long lines
			*/
		`,
		outdent`
			/**
			 * This is a long comment but
			 * I don't like long lines.
			 */
			function foo() {}
		`,
		outdent`
			/** This is a long comment but
			 * I don't like long lines
			 */
		`,
		outdent`
			/**
			 * This is a long comment but
			 * I don't like long lines and
			 * I still don't want to use long lines
			 */
		`,
		outdent`
			/**
			 * First sentence.
			 * This is wrapped but
			 * continued
			 */
		`,
		outdent`
			/**
			 * This is a long comment but
			 * it ends here.
			 * This is intentionally separate.
			 */
		`,
		outdent`
			/**
			 * This is a long comment but
			 * I don't like long lines
			 *
			 * This is another long comment but
			 * I still don't like long lines
			 */
		`,
		outdent`
			/**
			 * This is a long comment but
			 * I don't like long lines
			 *
			 * @param {string} foo
			 */
		`,
		outdent`
			/**
			 *This is a long comment but
			 *   spacing should be normalized
			 */
		`,
		outdent`
			if (unicorn) {
				/*
				 * This is a long comment but
				 * I don't like long lines
				 */
			}
		`,
		'/* This is a long comment but\r\n   I don\'t like long lines */\r\n',
		'/**\r\n * This is a long comment but\r\n * I don\'t like long lines\r\n */\r\n',
		outdent`
			/**
			 * This is a long comment but
			 * I don't like long lines
			 */
			function foo() {}
		`,
		outdent`
			/**
			 * This is a long comment but
			 * it ends here.
			 * This is another long comment but
			 * I still don't like long lines
			 */
		`,
		outdent`
			/* This is a long comment but
			   I don't like long lines */ const foo = 1;
		`,
		outdent`
			// This is a local explanation but
			// it is attached to the statement below
			console.log("unicorn");
		`,
		outdent`
			console.log("unicorn");
			// This is a local explanation but
			// it is attached to the statement above
		`,
		'// await first\n// await second\nrun();',
		'// Factory instanceof Constructor\n// result instanceof Type\nrun();',
		outdent`
			function getValue() {
				// Keep the fallback for the caller
				// return fallback
				return currentValue;
			}
		`,
		'// Keep the fallback for the caller\n// value instanceof Constructor\nrun();',
		outdent`
			if (false) {
				/* node:coverage ignore next 3 */
				console.log("ignored");
				// Keep the previous result
				// until the request completes.
				console.log("uncovered");
			}
		`,
		'/* c8 ignore next 3 */\n\n/* Keep the previous result\n   until the request completes. */\nrun();',
	],
});

const codeWithBothCommentGroups = outdent`
	function getResult() {
		/* Start with the cached result. */
		const previousResult = getPreviousResult(); /* Cached. */ // Reuse the cached result.
		// Keep the previous result (when available) until
		// the request completes.
		return previousResult; // Return the cached value.
	}

	// Keep this independent
	// comment on one line.
`;

const codeWithVimModeline = outdent`
	// Keep the previous result
	// until the request completes.
	prepare();
	run();
	readResult();
	// vim: nowrap
	notify();
	saveResult();
	clearCache();
	reset();
	finish();
	cleanup();
`;

const codeWithEslintDisableNextLine = outdent`
	prepare(); // eslint-disable-next-line no-warning-comments
	// Keep the cached result
	// until TODO is ready.
	run();

	// Report the current result
	// to the rest of the application.
	notify();
`;

const issueExample = outdent`
	const a = 1;

	// Sanitize package contents immediately, so we don't risk propagating
	// possibly-sensitive fields the user may have in their package.json
	const b = 2;

	// Sanitize package contents immediately, so we don't risk propagating
	// possibly-sensitive fields the user may have in their package.json

	const c = 3;

	function foo() {
		// Sanitize package contents immediately, so we don't risk propagating
		// possibly-sensitive fields the user may have in their package.json
		return 1;
	}
`;

test({
	valid: [
		'// Use this marker /* node:coverage\n// ignore next 3 */ when testing.\nrun();',
		'// Use this marker /* node:coverage\n// disable */ when testing.\n\nrun();',
		'// Use /* node:coverage disable */ during setup\n// then use /* node:coverage enable */ before running.\nrun();',
		'// We use v8 ignore\n// start for this example.\nrun();',
		'/* When using istanbul ignore\n   start for a range, also use a stop marker. */\nrun();',
		'// node:coverage ignore\n// file for this module.\nrun();',
		'/* node:coverage\n   ignore file for this module. */\nrun();',
	],
	invalid: [{
		code: codeWithBothCommentGroups,
		output: codeWithBothCommentGroups.replace('\n// comment on one line.', ' comment on one line.'),
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: codeWithBothCommentGroups.replace('\n\t// the request completes.', ' the request completes.'),
			}],
		}, {messageId: 'no-manually-wrapped-comments'}],
	}, {
		code: issueExample,
		output: issueExample.replaceAll(/\n\t?\/\/ possibly-sensitive/gv, ' possibly-sensitive'),
		errors: 3,
	}, {
		code: codeWithVimModeline,
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: codeWithVimModeline.replace('\n// until', ' until'),
			}],
		}],
	}, {
		code: codeWithEslintDisableNextLine,
		output: codeWithEslintDisableNextLine.replace('\n// to the rest', ' to the rest'),
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: codeWithEslintDisableNextLine.replace('\n// until', ' until'),
			}],
		}, {messageId: 'no-manually-wrapped-comments'}],
	}, {
		code: 'prepare(); /* eslint-disable-next-line no-warning-comments */\n/* Keep the cached result\n   until TODO is ready. */\nrun();',
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: 'prepare(); /* eslint-disable-next-line no-warning-comments */\n/* Keep the cached result until TODO is ready. */\nrun();',
			}],
		}],
	}, {
		code: '/* Keep the cached result\n   until TODO is ready. */ /* eslint-disable-line no-warning-comments */\nrun();',
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: '/* Keep the cached result until TODO is ready. */ /* eslint-disable-line no-warning-comments */\nrun();',
			}],
		}],
	}, {
		code: 'prepare(); // cSpell:disable-next-line\n// Keep the cached result\n// until the request completes.\nrun();',
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: 'prepare(); // cSpell:disable-next-line\n// Keep the cached result until the request completes.\nrun();',
			}],
		}],
	}, {
		code: 'prepare(); // cSpell:ignore example\n// Keep the cached result\n// until the request completes.\nrun();',
		output: 'prepare(); // cSpell:ignore example\n// Keep the cached result until the request completes.\nrun();',
		errors: 1,
	}, {
		code: 'console.log("/* node:coverage ignore next 3 */");\n// Keep the previous result\n// until the request completes.\nrun();',
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: 'console.log("/* node:coverage ignore next 3 */");\n// Keep the previous result until the request completes.\nrun();',
			}],
		}],
	}, {
		code: 'prepare(); /* node:coverage disable */\u2028// Keep the previous result\n// until the request completes.\u2028finish(); /* node:coverage enable */\nrun();',
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: 'prepare(); /* node:coverage disable */\u2028// Keep the previous result until the request completes.\u2028finish(); /* node:coverage enable */\nrun();',
			}],
		}],
	}, {
		code: '/* c8 ignore start */\n\n/* Keep the previous result\n   until the request completes. */\nrun();\n/* c8 ignore stop */',
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: '/* c8 ignore start */\n\n/* Keep the previous result until the request completes. */\nrun();\n/* c8 ignore stop */',
			}],
		}],
	}, {
		code: 'const marker = "istanbul ignore start";\n// Keep the previous result\n// until the request completes.\nrun();',
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: 'const marker = "istanbul ignore start";\n// Keep the previous result until the request completes.\nrun();',
			}],
		}],
	}, {
		code: 'type Source =\n\t// Keep the existing keys for the caller\n\t// keyof Registry\n\tstring;',
		languageOptions: {parser: parsers.typescript},
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: 'type Source =\n\t// Keep the existing keys for the caller keyof Registry\n\tstring;',
			}],
		}],
	}, {
		code: '// Documentation\n// for the request handler.',
		output: '// Documentation for the request handler.',
		errors: [{messageId: 'no-manually-wrapped-comments'}],
	}, {
		code: '// A comment that was wrapped by hand (with parens), so it stays\n// wrapped\n\nconst d = 4;',
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: '// A comment that was wrapped by hand (with parens), so it stays wrapped\n\nconst d = 4;',
			}],
		}],
	}, {
		code: '// Use the schedules from the\n// Évora office (during winter) unless the\n// local team overrides them.',
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: '// Use the schedules from the Évora office (during winter) unless the local team overrides them.',
			}],
		}],
	}, {
		code: '// A comment (with parentheses) that\n// continues here.\nrun();',
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: '// A comment (with parentheses) that continues here.\nrun();',
			}],
		}],
	}, {
		code: '\uFEFF// Keep the previous result\r\n// until the request completes.\r\n{}',
		output: '\uFEFF// Keep the previous result until the request completes.\r\n{}',
		language: languages.jsonc.language,
		plugins: languages.jsonc.plugins,
		errors: [{messageId: 'no-manually-wrapped-comments'}],
	}, {
		code: '# Use the cached result (when available) for\r\n# the next request.\r\nkey: 1',
		language: languages.yaml.language,
		plugins: languages.yaml.plugins,
		errors: [{
			messageId: 'no-manually-wrapped-comments',
			suggestions: [{
				messageId: 'join-comment-lines',
				output: '# Use the cached result (when available) for the next request.\r\nkey: 1',
			}],
		}],
	}, {
		code: '# This uses a Unicode\u2028line separator\n# while setting up the request.\n\nvalue = 1',
		output: '# This uses a Unicode\u2028line separator while setting up the request.\n\nvalue = 1',
		language: languages.toml.language,
		plugins: languages.toml.plugins,
		errors: [{messageId: 'no-manually-wrapped-comments'}],
	}, {
		code: '# Keep the previous result\n# because, in offline mode,\n# the request can fail.\nvalue: 1',
		output: '# Keep the previous result because, in offline mode, the request can fail.\nvalue: 1',
		language: languages.soml.language,
		plugins: languages.soml.plugins,
		errors: [{messageId: 'no-manually-wrapped-comments'}],
	}, {
		code: 'a {}\f/* Keep the previous result\funtil the request completes. */\fb {}',
		output: 'a {}\f/* Keep the previous result until the request completes. */\fb {}',
		language: languages.css.language,
		plugins: languages.css.plugins,
		errors: [{messageId: 'no-manually-wrapped-comments'}],
	}],
});

test({
	testerOptions: {languageOptions: {sourceType: 'script'}},
	valid: [
		'"use strict";\n\n<!-- Keep the previous result\n--> until the request completes.\nrun();',
	],
	invalid: [{
		code: '"use strict";\n\n<!-- Keep the previous result\n--> until the request completes.\n\nrun();',
		output: '"use strict";\n\n// Keep the previous result until the request completes.\n\nrun();',
		errors: [{messageId: 'no-manually-wrapped-comments'}],
	}],
});

// CSS support
test.snapshot({
	valid: [
		'/* A complete sentence. */',
		'/* A complete sentence.\n   Another complete sentence. */',
		'/* A wrapped sentence\n\n   separated by a blank line */',
		'a {}\f/* This is a long comment but\f\ncontinued on another line */',
		'a { color: red; /* A wrapped sentence\n   after code */ }',
		'/* TODO: Some work\n   FIXME: Other work */',
		'/* eslint-disable rule-to-test/no-manually-wrapped-comments */\n/* A wrapped sentence\n   continued here */',
	].map(code => ({code, filename: 'example.css', language: languages.css})),
	invalid: [
		'/* A wrapped sentence\n   continued here */',
		'/* First sentence.\n   A wrapped sentence\n   continued here */',
		'a {\n\t/* A wrapped sentence\n\t   continued here */\n\tcolor: red;\n}',
		'/**\n * A wrapped sentence\n * continued here\n */',
	].map(code => ({code, filename: 'example.css', language: languages.css})),
});

// JSONC / JSON5 support
test.snapshot({
	valid: [
		{
			code: '{} // Keep the previous result\n   // until the request completes.',
			language: languages.jsonc,
		},
		{
			code: '{\n  // Keep the previous result\u2028  old: 1,\n  // until the request completes.\n}',
			language: languages.json5,
		},
		{
			code: '{\n\n  // Keep the previous result\u2029  old: 1,\n  // until the request completes.\n\n}',
			language: languages.json5,
		},
		// A single comment is valid
		{
			code: outdent`
				// Single JSONC comment.

				{"key": "value"}
			`,
			language: languages.jsonc,
		},
		// Separate comments ending with sentence punctuation are valid
		{
			code: outdent`
				// First JSONC comment.
				// Second JSONC comment.

				{"key": "value"}
			`,
			language: languages.jsonc,
		},
	],
	invalid: [
		// Wrapped block comment in JSONC
		{
			code: outdent`
				/* This is a wrapped block comment but
				it should be on one line */

				{"key": "value"}
			`,
			language: languages.jsonc,
		},
		// Wrapped JSDoc-style block comment in JSONC
		{
			code: outdent`
				/**
				 * This is a wrapped block comment but
				 * it should be on one line
				 */

				{"key": "value"}
			`,
			language: languages.jsonc,
		},
		// Wrapped comment in JSONC
		{
			code: outdent`
				// This is a wrapped JSONC comment but
				// it should be on one line

				{"key": "value"}
			`,
			language: languages.jsonc,
		},
		// Wrapped comment in JSON5
		{
			code: outdent`
				// This is a wrapped JSON5 comment but
				// it should be on one line

				{"key": "value"}
			`,
			language: languages.json5,
		},
	],
});

test({
	valid: [],
	invalid: [{
		// A shortened comment range would drop the only character on the second line.
		code: '/* Select option\r\nA*/\r\n{}',
		output: '/* Select option A*/\r\n{}',
		language: languages.jsonc.language,
		plugins: languages.jsonc.plugins,
		errors: [{messageId: 'no-manually-wrapped-comments'}],
	}],
});

// TOML support
test.snapshot({
	valid: [
		'# A complete sentence.\n# Another complete sentence.',
		'# A wrapped sentence\n\n# separated by a blank line',
		'# A wrapped sentence\n#\n# separated by an empty comment',
		'# A wrapped sentence\n  # with different indentation',
		'key = 1 # An inline comment\n# followed by another comment',
		'# Keep the previous result\rold = 1\n# until the request completes.\nnew = 2',
		'# Keep the previous result\rold = 1\n# until the request completes.\n\nnew = 2',
		'# TODO: Some work\n# FIXME: Other work',
		'# - First item\n# - Second item',
		'# SPDX-License-Identifier: MIT\n# Copyright 2026 Example',
		'# eslint-disable rule-to-test/no-manually-wrapped-comments\n\n# A wrapped sentence\n# continued here',
		'text = """\n# A wrapped sentence\n# inside a string\n"""',
	].map(code => ({code, filename: 'example.toml', language: languages.toml})),
	invalid: [
		'# A wrapped sentence\n# continued here',
		'# First sentence.\n# A wrapped sentence\n# continued here',
		'# A wrapped sentence\n# ends here.\n# A separate sentence.',
		'  # A wrapped sentence\n  # continues on another line\n  # and ends here.',
		'#A wrapped sentence\r\n#   continued here\r\n\r\nkey = 1',
		'# A wrapped sentence\n# continued here\n\nkey = 1\n\n# Another sentence\n# continues here',
		'# A comment attached\n# to the following key\nkey = 1',
		'key = 1\n# A comment attached\n# to the previous key',
	].map(code => ({code, filename: 'example.toml', language: languages.toml})),
});

test.snapshot({
	valid: [
		'# A complete YAML sentence.\n# Another complete sentence.',
		'# A YAML sentence\n\n# separated by a blank line',
		'key: 1 # An inline YAML comment\n# followed by another comment',
		'key: value\u2028 # Keep the previous result\n            # until the request completes\nother: 1',
		'# Keep the previous result\rold: 1\n# until the request completes.\nnew: 2',
		'# Keep the previous result\rold: 1\n# until the request completes.\n\nnew: 2',
		'#cloud-config\n# configure the default user\nusers:\n  - default',
		'#cloud-config\n# configure the default user\n\nusers:\n  - default',
		'# TODO: Some YAML work\n# FIXME: Other work',
		'# yamllint disable rule:line-length\n# A separate explanation',
		'# yamllint enable rule:line-length\n# A separate explanation',
		'# yamllint disable-file\n# A separate explanation',
		'# eslint-disable rule-to-test/no-manually-wrapped-comments\n\n# A YAML sentence\n# continued here',
		'text: |\n  # A wrapped sentence\n  # inside a string',
	].map(code => ({code, language: languages.yaml})),
	invalid: [
		'# A YAML sentence\n# continued here',
		'# First YAML sentence.\n# A wrapped sentence\n# continued here',
		'  # A YAML sentence\n  # continues on another line\n  # and ends here.',
		'#A YAML sentence\r\n#   continued here\r\n\r\nkey: 1',
	].map(code => ({code, language: languages.yaml})),
});

test.snapshot({
	valid: [
		'# Complete sentence.\n# Another sentence.\n\n{}',
		'# eslint-disable-next-line rule-to-test/no-manually-wrapped-comments\n{}',
		'value: \'text\' # first\n# second',
		'# Heading:\n# note\n{}',
	].map(testCase => ({language: languages.soml, ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
	invalid: [
		'# This sentence continues\n# on another line.\n\n{}',
		'/*\nThis sentence continues\non another line.\n*/\n{}',
		'# Complete sentence.\n# This sentence continues\n# on another line.\n\n{}',
	].map(testCase => ({language: languages.soml, ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
});

test({
	valid: [],
	invalid: ['\r', '\u2028', '\u2029'].flatMap(linebreak => [
		{
			code: ['// A sentence that', '// continues here.', ''].join(linebreak),
			output: `// A sentence that continues here.${linebreak}`,
			errors: [{messageId: 'no-manually-wrapped-comments'}],
		},
		{
			code: ['const value = 1;', '', '/* A sentence that', '   continues here. */', ''].join(linebreak),
			output: ['const value = 1;', '', '/* A sentence that continues here. */', ''].join(linebreak),
			errors: [{messageId: 'no-manually-wrapped-comments'}],
		},
	]),
});

test({
	valid: [
		{
			code: '/*\nstylelint-disable-next-line color-no-invalid-hex -- Generated values\nare kept in their original form.\n*/\na { color: #nothex; }',
			...languages.css,
		},
	],
	invalid: [],
});
