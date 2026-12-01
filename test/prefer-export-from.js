import {test as nodeTest} from 'node:test';
import {Linter} from 'eslint';
import outdent from 'outdent';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

const suggestionErrors = output => [{messageId: 'error', suggestions: [{messageId: 'suggestion', output}]}];

test({
	valid: [],
	invalid: [{
		code: 'import {value} from "./source.js";\nimport "./observer.js";\nexport const snapshot = value;',
		errors: suggestionErrors('export {value as snapshot} from "./source.js";\nimport "./observer.js";\n'),
	}],
});

nodeTest('checks the program for later dependencies once', t => {
	let statementReads = 0;
	const instrumentedRule = {
		...rule,
		create(context) {
			const listeners = rule.create(context);
			const programExit = listeners['Program:exit'];
			return {
				...listeners,
				'Program:exit'(program) {
					const body = new Proxy(program.body, {
						get(statements, property, receiver) {
							if (typeof property === 'string' && /^\d+$/v.test(property)) {
								statementReads++;
							}

							return Reflect.get(statements, property, receiver);
						},
					});
					programExit({...program, body});
				},
			};
		},
	};
	const statements = Array.from({length: 40}, (_, index) => `import {value as value${index}} from 'dep'; export {value${index}};`);
	const messages = new Linter().verify(statements.join('\n'), {
		plugins: {fixture: {rules: {'prefer-export-from': instrumentedRule}}},
		rules: {'fixture/prefer-export-from': 'error'},
	});

	t.assert.strictEqual(messages.length, statements.length);
	t.assert.ok(messages.every(message => message.fix));
	t.assert.strictEqual(statementReads, statements.length * 2);
});

test.typescript({
	valid: [
		'import defer * as namespace from "source"; export {namespace};',
		'import defer * as namespace from "source"; export const alias = namespace;',
	],
	invalid: [
		{
			code: 'import value from "./dep";\nread(module.exports.default);\nexport default value;',
			filename: 'file.cts',
			errors: [{messageId: 'error', suggestions: []}],
		},
		{
			code: 'import {value} from "./dep";\nread(module.exports.snapshot);\nexport const snapshot = value;',
			filename: 'file.ts',
			errors: [{messageId: 'error', suggestions: []}],
		},
		{
			code: 'import {value, unused} from "./dep";\nrun();\nexport const snapshot = value;',
			filename: 'file.cts',
			options: [{checkUsedVariables: false}],
			errors: [{messageId: 'error', suggestions: []}],
		},
		{
			code: 'import value from "./dep";\nexport default value;',
			filename: 'file.cts',
			errors: suggestionErrors('export {default} from "./dep";\n'),
		},
		{
			code: 'export {type Options} from "./first";\nimport "./second";\nimport {value} from "./first";\nexport {value};',
			output: 'export {type Options} from "./first";\nimport "./second";\nexport {value} from "./first";\n',
			errors: 1,
		},
		{
			code: 'import {first} from "./first";\nrequire("./second");\nexport {first};',
			filename: 'file.cts',
			output: 'export {first} from "./first";\nrequire("./second");\n',
			errors: 1,
		},
		{
			code: 'import {Value} from "./source";\nexport type {Value};',
			output: 'export {type Value} from "./source";\n',
			errors: 1,
		},
		{
			code: 'import Value from "./source";\nimport "./second";\nexport type {Value};',
			output: 'export {type default as Value} from "./source";\nimport "./second";\n',
			errors: 1,
		},
		{
			code: 'import type {Thing} from "source" with {"resolution-mode": "require"};\nexport type {Thing};',
			output: '\n\nexport type {Thing} from "source" with {"resolution-mode": "require"};',
			errors: 1,
		},
		{
			code: 'import type {Thing} from "source";\n"use client";\nexport type {Thing};\nexport const version = 1;',
			output: '\n"use client";\n\nexport const version = 1;\nexport type {Thing} from "source";',
			errors: 1,
		},
		{
			code: 'import {type Thing} from "source";\nexport type {Other} from "source";\nexport type {Thing};',
			output: 'export {type Thing} from "source";\nexport type {Other} from "source";\n',
			errors: 1,
		},
		{
			code: 'import type {Thing} from "source";\nexport {value} from "source";\nexport type {Thing};',
			output: '\nexport {value, type Thing} from "source";\n',
			errors: 1,
		},
	],
});

test({
	valid: [],
	invalid: [
		{
			code: 'import {value} from "./dependency";\nimport defer * as namespace from "./dependency";\nexport {value, namespace};',
			output: 'export {value} from "./dependency";\nimport defer * as namespace from "./dependency";\nexport { namespace};',
			errors: 1,
			languageOptions: {
				parser: {
					// Use a parser that supports deferred imports but omit its TypeScript parser services.
					parseForESLint(...arguments_) {
						const {ast, scopeManager, visitorKeys} = typescriptEslintParser.parseForESLint(...arguments_);
						return {ast, scopeManager, visitorKeys};
					},
				},
			},
		},
		{
			code: 'import {value} from "first";\nimport "second";\nexport {value};',
			output: 'export {value} from "first";\nimport "second";\n',
			errors: 1,
		},
		{
			code: 'import {value} from "source";\n"use client";\nexport {value};',
			output: ';\n"use client";\n\nexport {value} from "source";',
			errors: 1,
		},
		{
			code: 'import value from "source";\nexport default value;\n"use client";',
			errors: suggestionErrors('\n;\n"use client";\nexport {default} from "source";'),
		},
		{
			code: 'export {value};\n"use client";\nimport * as value from "source";',
			output: ';\n"use client";\n\nexport * as value from "source";',
			errors: 1,
		},
		{
			code: 'import * as first from "first";\r\nexport * from "second";\r\nexport {first};',
			output: 'export * as first from "first";\r\nexport * from "second";\r\n',
			errors: 1,
		},
		{
			code: 'import {first} from "first";\nimport "second";\nexport {other} from "first";\nexport {first};',
			output: 'export {first} from "first";\nimport "second";\nexport {other} from "first";\n',
			errors: 1,
		},
		{
			code: 'import {first, retained} from "first";\nimport "second";\nuse(retained);\nexport {first};',
			output: 'import { retained} from "first";\nimport "second";\nuse(retained);\n\nexport {first} from "first";',
			errors: 1,
		},
	],
});

test.typescript({
	valid: [],
	invalid: [
		{
			code: 'import {first} from "./first";\nimport second = require("./second");\nuse(second);\nexport {first};',
			output: 'export {first} from "./first";\nimport second = require("./second");\nuse(second);\n',
			errors: 1,
		},
		{
			code: 'import {first, type Options} from "./first";\nimport "./second";\nexport {first};\nexport type Local = Options;',
			output: 'import { type Options} from "./first";\nexport {first} from "./first";\nimport "./second";\n\nexport type Local = Options;',
			errors: 1,
		},
		{
			code: 'import {first} from "./first";\nimport "./second";\nexport {first};\nexport type Alias = typeof first;',
			output: 'import {first} from "./first";\nexport {first} from "./first";\nimport "./second";\n\nexport type Alias = typeof first;',
			errors: 1,
		},
		{
			code: 'import {first, type Options} from "./first"; // @ts-expect-error\nimport "./second";\nexport {first};\nexport type Local = Options;',
			output: null,
			errors: 1,
		},
		{
			code: '// Options for the public alias.\r\nimport {first, Options} from "./first";\r\nimport "./second";\r\nexport {first};\r\nexport type Local = Options;',
			output: [
				'// Options for the public alias.',
				'import { Options} from "./first";',
				'export {first} from "./first";',
				'import "./second";',
				'',
				'export type Local = Options;',
			].join('\r\n'),
			errors: 1,
		},
	],
});

// `export default` and `export const` capture the current value, so live re-exports are suggestions.
test.snapshot({
	valid: [],
	invalid: [
		'import value from "source";\nexport default (value);',
		'import value from "source";\nexport const snapshot = (value);',
		'import {value} from "source";\nexport default /* keep */ value;',
		'import {value} from "source";\nexport const snapshot = /* keep */ value;',
	],
});

test.snapshot({
	valid: [
		'import "foo";',
		'import {} from "foo";',
		'import * as namespace from "foo";',
		'import defaultExport from "foo";',
		'import {named} from "foo";',
		outdent`
			const named = import(foo);
			export {named};
		`,
		'export * from "foo";',
		'export {default} from "foo";',
		'export {named} from "foo";',
		outdent`
			const defaultExport = require('foo');
			export default defaultExport;
		`,
		outdent`
			import {foo} from 'foo';

			/**
			 * Add documentation to the re-export.
			 */
			export const baz = foo;
		`,
		outdent`
			import {foo} from 'foo';
			/** Add documentation to the re-export. */ export const baz = foo;
		`,

		// Variable is not `const`
		outdent`
			import defaultExport from 'foo';
			export var variable = defaultExport;
		`,
		outdent`
			import defaultExport from 'foo';
			export let variable = defaultExport;
		`,

		// Exported variable is reused
		outdent`
			import defaultExport from 'foo';
			export const variable = defaultExport;
			use(variable);
		`,
		outdent`
			import defaultExport from 'foo';
			export let variable = defaultExport;
			variable = 1;
		`,
		// Export namespace as default
		outdent`
			import * as namespace from 'foo';
			export default namespace;
		`,
		outdent`
			import * as namespace from 'foo';
			export {namespace as default};
		`,
		// Cases we are not handling
		outdent`
			import defaultExport from 'foo';
			const variable = defaultExport;
			export {variable}
		`,
		outdent`
			import defaultExport from 'foo';
			export const {variable} = {variable: defaultExport};
		`,
	],
	invalid: [
		// `default`
		outdent`
			import defaultExport from 'foo';
			export default defaultExport;
		`,
		outdent`
			import defaultExport from 'foo';
			export {defaultExport as default};
		`,
		outdent`
			import defaultExport from 'foo';
			export {defaultExport as named};
		`,
		outdent`
			import defaultExport from 'foo';
			export const variable = defaultExport;
		`,
		outdent`
			import {default as defaultExport} from 'foo';
			export default defaultExport;
		`,
		outdent`
			import {default as defaultExport} from 'foo';
			export {defaultExport as default};
		`,
		outdent`
			import {default as defaultExport} from 'foo';
			export {defaultExport as named};
		`,
		outdent`
			import defaultExport from 'foo';
			defaultExport.bar = 1;
			export {defaultExport as named};
			export {defaultExport as default};
			export const variable = defaultExport;
		`,
		// `named`
		outdent`
			import {named} from 'foo';
			export default named;
		`,
		outdent`
			import {named} from 'foo';
			export {named as default};
		`,
		outdent`
			import {named} from 'foo';
			export {named as named};
		`,
		outdent`
			import {named} from 'foo';
			export {named as renamed};
		`,
		outdent`
			import {named} from 'foo';
			export const variable = named;
		`,
		outdent`
			import {named} from 'foo';
			named.bar = 1;
			export {named as named};
			export {named as default};
			export const variable = named;
		`,
		// Namespace
		outdent`
			import * as namespace from 'foo';
			export {namespace as namespace};
		`,
		outdent`
			import * as namespace from 'foo';
			export {namespace as renamed};
		`,
		outdent`
			import * as namespace from 'foo';
			export const variable = namespace;
		`,
		outdent`
			import * as namespace from 'foo';
			namespace.bar = 1;
			export {namespace as named};
			export {namespace as default};
			export const variable = namespace;
		`,
		// Some not exported
		outdent`
			import {named1, named2} from 'foo';
			export {named1};
		`,
		outdent`
			import defaultExport, {named} from 'foo';
			export {defaultExport};
		`,
		outdent`
			import defaultExport, {named} from 'foo';
			export {named};
		`,
		outdent`
			import defaultExport, * as namespace from 'foo';
			export {defaultExport};
		`,
		// Existing export
		outdent`
			import * as foo from 'foo';
			export {foo};
			export * as bar from 'foo';
		`,
		outdent`
			import * as foo from 'foo';
			export {foo};
			export {bar} from 'foo';
		`,
		outdent`
			import * as foo from 'foo';
			export {foo};
			export {} from 'foo';
		`,
		outdent`
			import * as foo from 'foo';
			export {foo};
			export * from 'foo';
		`,
		outdent`
			import foo from 'foo';
			export {foo};
			export * as bar from 'foo';
		`,
		outdent`
			import foo from 'foo';
			export {foo};
			export {bar} from 'foo';
		`,
		outdent`
			import foo from 'foo';
			export {foo};
			export {bar,} from 'foo';
		`,
		outdent`
			import foo from 'foo';
			export {foo};
			export {} from 'foo';
		`,
		outdent`
			import foo from 'foo';
			export {foo};
			export * from 'foo';
		`,
		// Multiple
		outdent`
			import {named1, named2} from 'foo';
			export {named1, named2};
		`,
		outdent`
			import {named} from 'foo';
			export {named as default, named};
		`,
		outdent`
			import {named, named as renamed} from 'foo';
			export {named, renamed};
		`,
		outdent`
			import defaultExport, {named1, named2} from 'foo';
			export {named1 as default};
			export {named2};
			export {defaultExport};
		`,
		outdent`
			import * as foo from 'foo';
			import * as bar from 'foo';
			export {foo, bar};
		`,
		outdent`
			import * as foo from 'foo';
			export {foo, foo as bar};
		`,
		outdent`
			import defaultExport from 'foo';
			export * from 'foo';
			export default defaultExport;
		`,
		outdent`
			import defaultExport from 'foo';
			export {named} from 'foo';
			export * from 'foo';
			export default defaultExport;
		`,
		outdent`
			import defaultExport from './foo.js';
			export {named} from './foo.js';
			export default defaultExport;
		`,
		outdent`
			import defaultExport from './foo.js';
			export {named} from './foo.js?query';
			export default defaultExport;
		`,
		outdent`
			import * as namespace from 'foo';
			export default namespace;
			export {namespace};
		`,
		outdent`
			import * as namespace from 'foo';
			export {namespace};
			export default namespace;
		`,
		// String literal specifier
		outdent`
			import {'foo' as foo} from 'foo';
			export default foo;
		`,
		outdent`
			import {'foo' as foo} from 'foo';
			export {foo};
		`,
		outdent`
			import {'foo' as foo} from 'foo';
			export const bar = foo;
		`,
		outdent`
			import {'foo' as foo} from 'foo';
			export {foo as 'foo'};
		`,
		outdent`
			import {foo} from 'foo';
			export {foo as 'bar'};
		`,
		outdent`
			import {'foo' as foo} from 'foo';
			export {foo as "foo"};
		`,
		outdent`
			import {'fo\\u{20}o' as foo} from 'foo';
			export {foo as "fo o"};
		`,
		outdent`
			import {'fo\\no' as foo} from 'foo';
			export {foo as "fo\\u000ao"};
		`,
		outdent`
			import {'default' as foo} from 'foo';
			export {foo};
		`,
		outdent`
			import {'default' as foo} from 'foo';
			export default foo;
		`,
		outdent`
			import {'*' as foo} from 'foo';
			export {foo};
		`,
		// Used imported variable is still reported by default (`checkUsedVariables: true`)
		outdent`
			import {named} from 'foo';
			use(named);
			export {named};
		`,
		outdent`
			import {foo} from 'foo';
			// This is not JSDoc.
			export const baz = foo;
		`,
		outdent`
			import {foo} from 'foo';

			/**
			 * Documentation for the direct export.
			 */
			export {foo};
		`,
		outdent`
			import {foo} from 'foo';
			/*
			 * This is not JSDoc.
			 */
			export const baz = foo;
		`,
		outdent`
			import {foo} from 'foo';
			/*** This is not JSDoc. */
			export const baz = foo;
		`,
		outdent`
			import {foo} from 'foo'; /** This comment belongs to the import. */
			export const baz = foo;
		`,
		outdent`
			import {foo} from 'foo';

			/**
			 * This comment is detached from the declaration.
			 */

			export const baz = foo;
		`,
	],
});

test.snapshot({
	testerOptions: {
		languageOptions: {parser: parsers.typescript},
	},
	valid: [
		// #1579
		outdent`
			import {useDispatch as reduxUseDispatch} from 'react-redux'
			type MyDispatchType = Dispatch<MyActions>

			export const useDispatch: () => DispatchAllActions = reduxUseDispatch
		`,
		outdent`
			import {foo} from 'foo';
			type Baz = string;

			/**
			 * Add documentation to the re-export.
			 */
			export const baz = foo;
		`,
		// #1645
		outdent`
			import React from "react";
			import React from "react";
			export {React}
		`,
		outdent`
			type AceEditor = import("ace-builds").Ace.Editor;
			import AceEditor from "./advanced-editor";
		`,
		outdent`
			type AceEditor = import("ace-builds").Ace.Editor;
			import AceEditor from "./advanced-editor";
			export {AceEditor};
		`,
		outdent`
			import AceEditor from "./advanced-editor";
			type AceEditor = import("ace-builds").Ace.Editor;
			export {AceEditor};
		`,
		'export type { bar, foo } from "foo";',
	],
	invalid: [
		outdent`
			import { foo } from "foo";
			export { foo };
			export type { bar } from "foo";
		`,
		outdent`
			import { foo } from "foo";
			export { foo };
			export { type bar } from "foo";
		`,
		outdent`
			import { foo } from 'foo';
			export { foo };
			export type { bar } from "foo";
			export { baz } from "foo";
		`,
		outdent`
			import { foo } from 'foo';
			export { foo };
			export { type bar } from "foo";
			export { baz } from "foo";
		`,
		outdent`
			import type { foo } from "foo";
			export type { foo };
			export type { bar } from "foo";
		`,
		outdent`
			import { foo } from 'foo';
			export { foo };
			export { baz } from "foo";
			export { type bar } from "foo";
		`,
		outdent`
			import type { foo } from "foo";
			export type { foo };
			export { type bar } from "foo";
		`,
		outdent`
			import type { foo } from 'foo';
			export type { foo };
			export type { bar } from "foo";
			export { baz } from "foo";
		`,
		outdent`
			import type { foo } from 'foo';
			export type { foo };
			export { baz } from "foo";
			export type { bar } from "foo";
		`,
		outdent`
			import type { foo } from 'foo';
			export type { foo };
			export { type bar } from "foo";
			export { baz } from "foo";
		`,
		outdent`
			import type { foo } from 'foo';
			export type { foo };
			export { baz } from "foo";
			export { type bar } from "foo";
		`,
		outdent`
			import { type foo } from 'foo';
			export type { foo };
		`,
		outdent`
			import { foo } from 'foo';
			export type { foo };
		`,
		outdent`
			import type { foo } from 'foo';
			export { type foo };
		`,
		outdent`
			import type foo from "foo";
			export default foo
		`,
		outdent`
			import {type foo} from 'foo';
			export {type foo as bar};
		`,
		outdent`
			import {type foo} from 'foo';
			export {type foo as bar};
			export {type bar} from 'foo';
		`,
		outdent`
			import {type foo as bar} from 'foo';
			export {type bar as baz};
		`,
		outdent`
			import {type foo as foo} from 'foo';
			export {type foo as bar};
		`,
		outdent`
			import {type foo as bar} from 'foo';
			export {type bar as bar};
		`,
		outdent`
			import {type foo as bar} from 'foo';
			export {type bar as foo};
		`,
		outdent`
			import json from './foo.json' assert { type: 'json' };
			export default json;
		`,
		outdent`
			import * as json from './foo.json' assert { type: 'json' };
			export {json};
		`,
		outdent`
			import {foo} from './foo.json' assert { type: 'unknown' };
			export {foo};
			export {bar} from './foo.json';
		`,
		outdent`
			import {foo} from './foo.json';
			export {foo};
			export {bar} from './foo.json' assert { type: 'unknown' };
		`,
		outdent`
			import type * as X from 'foo';
			export { X };
		`,
		outdent`
			import * as X from 'foo';
			export type { X };
		`,
		outdent`
			import type * as X from 'foo';
			export type { X };
		`,
		outdent`
			import * as X from 'foo';
			export { X };
		`,
	],
});

// Import attributes
test({
	valid: [],
	invalid: [
		{
			code: 'import {foo} from "source" with {type: "one"};\nexport {foo};\nexport {bar} from "source" with {type: "two"};',
			output: 'export {foo} from "source" with {type: "one"};\n\nexport {bar} from "source" with {type: "two"};',
			errors: 1,
		},
		{
			code: 'import {foo} from "source" with {type: "one"};\nexport {foo};\nexport {bar} from "source" with {custom: "one"};',
			output: 'export {foo} from "source" with {type: "one"};\n\nexport {bar} from "source" with {custom: "one"};',
			errors: 1,
		},
		{
			code: 'import {foo} from "source" with {type: "one", custom: "two"};\nexport {foo};\nexport {bar} from "source" with {"custom": "two", "type": "one"};',
			output: '\n\nexport {bar, foo} from "source" with {"custom": "two", "type": "one"};',
			errors: 1,
		},
	],
});

test.snapshot({
	valid: [
	],
	invalid: [
		outdent`
			import json from './foo.json' with { type: 'json' };
			export default json;
		`,
		outdent`
			import * as json from './foo.json' with { type: 'json' };
			export {json};
		`,
		outdent`
			import {foo} from './foo.json' with { type: 'unknown' };
			export {foo};
			export {bar} from './foo.json';
		`,
		outdent`
			import {foo} from './foo.json';
			export {foo};
			export {bar} from './foo.json' with { type: 'unknown' };
		`,
	],
});

// `checkUsedVariables`
test.snapshot({
	valid: [
		outdent`
			import defaultExport from 'foo';
			use(defaultExport);
			export default defaultExport;
		`,
		outdent`
			import defaultExport from 'foo';
			use(defaultExport);
			export {defaultExport};
		`,
		outdent`
			import {named} from 'foo';
			use(named);
			export {named};
		`,
		outdent`
			import {named} from 'foo';
			use(named);
			export default named;
		`,
		outdent`
			import * as namespace from 'foo';
			use(namespace);
			export {namespace};
		`,
		outdent`
			import * as namespace from 'foo';
			use(namespace);
			export default namespace;
		`,
		outdent`
			import * as namespace from 'foo';
			export {namespace as default};
			export {namespace as named};
		`,
		outdent`
			import * as namespace from 'foo';
			export default namespace;
			export {namespace as named};
		`,
		outdent`
			import defaultExport, {named} from 'foo';
			use(defaultExport);
			export {named};
		`,
		outdent`
			import defaultExport, {named} from 'foo';
			use(named);
			export {defaultExport};
		`,
		outdent`
			import {named1, named2} from 'foo';
			use(named1);
			export {named2};
		`,
		outdent`
			import defaultExport, {named1, named2} from 'foo';
			use(defaultExport);
			export {named1, named2};
		`,
		outdent`
			import defaultExport, {named1, named2} from 'foo';
			use(named1);
			export {defaultExport, named2};
		`,
	].map(code => ({code, options: [{checkUsedVariables: false}]})),
	invalid: [
		outdent`
			import defaultExport from 'foo';
			export {defaultExport as default};
			export {defaultExport as named};
		`,
		outdent`
			import {named} from 'foo';
			export {named as default};
			export {named as named};
		`,
		outdent`
			import {named} from 'foo';
			export default named;
			export {named as named};
		`,
		outdent`
			import defaultExport, {named} from 'foo';
			export default defaultExport;
			export {named};
		`,
		outdent`
			import defaultExport, {named} from 'foo';
			export {defaultExport as default, named};
		`,
		outdent`
			import defaultExport from 'foo';
			export const variable = defaultExport;
		`,
		outdent`
			import {notUsedNotExported, exported} from 'foo';
			export {exported};
		`,
		outdent`
			import {documented, other, unused} from 'foo';

			/**
			 * Preserve this documentation.
			 */
			export const documentedAlias = documented;
			export {other};
		`,
	].map(code => ({code, options: [{checkUsedVariables: false}]})),
});

// The inserted export uses the file's line ending
test({
	valid: [],
	invalid: [
		{
			code: 'import value, * as namespace from "source";\nuse(value);\nexport {namespace};',
			output: 'import value from "source";\nuse(value);\n\nexport * as namespace from "source";',
			errors: 1,
		},
		{
			code: 'import value,\r\n  * as namespace from "source";\r\nexport {namespace as alias};\r\nuse(value);',
			output: 'import value from "source";\r\n\r\nuse(value);\r\nexport * as alias from "source";',
			errors: 1,
		},
		{
			code: 'import {foo} from "foo";\r\nexport {foo};\r\n',
			output: '\r\n\r\n\r\nexport {foo} from "foo";',
			errors: 1,
		},
		{
			code: 'import * as namespace from "foo";\r\nexport {namespace};\r\n',
			output: '\r\n\r\n\r\nexport * as namespace from "foo";',
			errors: 1,
		},
	],
});

test({
	valid: [],
	invalid: [
		// A comment in the removed import or export would be dropped
		{
			code: 'import {a} from "foo";\nexport {/* c1 */ a /* c2 */};',
			errors: 1,
		},
		{
			code: 'import {a /* c */} from "foo";\nexport {a};',
			errors: 1,
		},
		{
			// A comment outside both declarations is kept
			code: 'import {a} from "foo";\n// c\nexport {a};',
			output: '\n// c\n\nexport {a} from "foo";',
			errors: 1,
		},
	],
});

test({
	valid: [],
	invalid: [
		// A comment in the export declaration would be dropped
		{
			code: 'import {a, b} from "foo";\nexport {/* c */ a /* c */};\nuse(b);',
			errors: 1,
		},
		// The suggestion would drop the comment too
		{
			code: 'import {a, b} from "foo";\nexport {/* c */ a};',
			options: [{checkUsedVariables: false}],
			errors: [{messageId: 'error', suggestions: []}],
		},
	],
});

// Both the import and export can separate expressions without semicolons.
test({
	valid: [],
	invalid: [
		...[
			['export {foo};', 'foo'],
			['export default foo;', 'foo as default'],
			['export const bar = foo;', 'foo as bar'],
		].map(([declaration, specifier]) => {
			const code = `import {foo} from "foo";\nlog()\n${declaration}\n[1].forEach(log);`;
			const output = `\nlog()\n;\n[1].forEach(log);\nexport {${specifier}} from "foo";`;
			return declaration === 'export {foo};'
				? {code, output, errors: 1}
				: {code, errors: suggestionErrors(output)};
		}),
		{
			code: 'log()\nimport {foo} from "foo";\n[1].forEach(log);\nexport {foo};',
			output: 'log()\n;\n[1].forEach(log);\n\nexport {foo} from "foo";',
			errors: 1,
		},
	],
});

test({
	valid: [],
	invalid: [{
		code: 'log()\nimport {foo} from "foo";\nexport {foo};\n[1].forEach(log);',
		output: 'log()\n;\n\n[1].forEach(log);\nexport {foo} from "foo";',
		errors: 1,
	}],
});
