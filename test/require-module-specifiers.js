import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

const typescriptCode = code => ({
	code,
	languageOptions: {parser: parsers.typescript},
});

// `import`
test.snapshot({
	valid: [
		'import "foo"',
		'import foo from "foo"',
		'import * as foo from "foo"',
		'import {foo} from "foo"',
		'import foo,{bar} from "foo"',
		typescriptCode('import type foo from "foo"'),
		typescriptCode('import * as foo from "foo"'),
		typescriptCode('import foo,{type bar} from "foo"'),
	],
	invalid: [
		'import {} from "foo";',
		'import{}from"foo";',
		outdent`
			import {
			} from "foo";
		`,
		'import foo, {} from "foo";',
		'import foo,{}from "foo";',
		outdent`
			import foo, {
			} from "foo";
		`,
		'import foo,{}/* comment */from "foo";',
		typescriptCode('import type {} from "foo";'),
		typescriptCode('import type{}from"foo";'),
	],
});

// `export`
test.snapshot({
	valid: [
		'export {}',
		outdent`
			const foo = 1;
			export {foo};
		`,
		'export {foo} from "foo"',
		'export * as foo from "foo"',
		typescriptCode('export type {Foo}'),
		typescriptCode('export type {foo} from "foo"'),
		typescriptCode('export type * as foo from "foo"'),
		typescriptCode(outdent`
			import type foo from "foo";
			export type bar = foo;
			export {}
		`),
		typescriptCode(outdent`
			import {type foo} from "foo";
			export {}
		`),
		typescriptCode(outdent`
			export {type foo} from "foo";
			export {}
		`),
		typescriptCode(outdent`
			export type * from "foo";
			export {}
		`),
		typescriptCode(outdent`
			export type * as foo from "foo";
			export {}
		`),
		typescriptCode(outdent`
			export {};
			import type foo from "foo";
			export type bar = foo;
		`),
		'export const foo = 1',
		'export function foo() {}',
		'export class foo {}',
		typescriptCode('export type foo = Foo'),
		'export const {} = foo',
		'export const [] = foo',
		outdent`
			const foo = 1;
			export {}
		`,
		// In a declaration file, it stops TypeScript from exporting the declarations without `export`.
		...['index.d.ts', 'index.d.mts', 'index.d.cts', 'styles.d.css.ts'].map(filename => ({
			...typescriptCode(outdent`
				import type {Foo} from "foo";
				declare const helper: Foo;
				export function foo(): Foo;
				export {}
			`),
			filename,
		})),
	],
	invalid: [
		outdent`
			import "foo";
			export {}
		`,
		outdent`
			import foo from "foo";
			export {}
		`,
		outdent`
			export const foo = 1;
			export {}
		`,
		outdent`
			export * from "foo";
			export {}
		`,
		outdent`
			export {foo} from "foo";
			export {}
		`,
		outdent`
			export {};
			import "foo";
		`,
		outdent`
			export {};
			export const foo = 1;
		`,
		typescriptCode(outdent`
			import {type foo, bar} from "foo";
			export {}
		`),
		typescriptCode(outdent`
			export {type foo, bar} from "foo";
			export {}
		`),
		outdent`
			export {};
			export {};
		`,
		typescriptCode('export type{}'),
		typescriptCode('export type {} from "foo";'),
		typescriptCode('declare export type {} from "foo";'),
		'export {} from "foo";',
		'export{}from"foo";',
		outdent`
			export {
			} from "foo";
		`,
		'export {} from "foo" with {type: "json"};',
		// Removing the whole declaration would remove the comment, removing only the braces keeps it
		'import "foo";\nexport {/* keep */}',
		typescriptCode('export type {/* keep */} from "foo";'),
		'import a from "foo";\nexport {/* keep */} from "foo";',
		'import a from "foo";\nexport/* keep */ {/* keep */} from "foo";',
		'import/* keep */ {} from "foo";',
		'import foo, /* keep */ {} from "foo";',
		'import foo, {/* keep */} from "foo";',
		typescriptCode('import type {/* keep */} from "foo";'),
	],
});

test({
	valid: [],
	invalid: ['index.d.ts', 'index.d.mts', 'index.d.cts'].map(filename => ({
		...typescriptCode('import type {Foo} from "foo"; import type {} from "foo"; declare const value: Foo;'),
		filename,
		errors: 1,
	})),
});

// Removing a declaration must not join the expressions around it.
test({
	valid: [],
	invalid: [
		{
			...typescriptCode('export const value = 1;\nlog()\nimport type {} from "foo";\n[1].forEach(log);'),
			output: 'export const value = 1;\nlog()\n;\n[1].forEach(log);',
			errors: 1,
		},
		{
			code: 'export const value = 1;\nlog()\nexport {};\n[1].forEach(log);',
			output: 'export const value = 1;\nlog()\n;\n[1].forEach(log);',
			errors: 1,
		},
		{
			code: 'log()\nimport {} from "foo";\n[1].forEach(log);',
			errors: [{
				messageId: 'error',
				suggestions: [
					{messageId: 'suggestion/remove-declaration', output: 'log()\n;\n[1].forEach(log);'},
					{messageId: 'suggestion/to-side-effect-import', output: 'log()\nimport   "foo";\n[1].forEach(log);'},
				],
			}],
		},
	],
});

test({
	valid: [],
	invalid: [
		{
			...typescriptCode('import type {} from "foo";\nawait setup();'),
			output: 'export {};\nawait setup();',
			errors: 1,
		},
		{
			...typescriptCode('import type {} from "./dep";\n"use client";\nexport type Props = {title: string};'),
			output: null,
			errors: 1,
		},
		{
			...typescriptCode('import type {} from "./dep";\n"use client" as const;'),
			output: null,
			errors: 1,
		},
		{
			...typescriptCode('import type {} from "./dep";\n("use client" as string);'),
			output: null,
			errors: 1,
		},
		{
			...typescriptCode('import {type Props} from "./props";\nimport type {} from "./dep";\n"use client";'),
			output: null,
			errors: 1,
		},
		{
			code: 'export {};\n"use client";\nimport "setup";',
			output: null,
			errors: 1,
		},
		{
			...typescriptCode('type Local = string;\nexport type {} from "./dep";\ninterface Props {title: Local}\n"use client";'),
			output: null,
			errors: 1,
		},
		{
			...typescriptCode('declare const local: string;\nexport type {};'),
			filename: 'local.d.ts',
			output: 'declare const local: string;\nexport {};',
			errors: 1,
		},
		{
			...typescriptCode('import "setup";\ndeclare const local: string;\nexport type {};'),
			filename: 'local.d.ts',
			output: 'import "setup";\ndeclare const local: string;\nexport {};',
			errors: 1,
		},
		{
			...typescriptCode('declare module "library" { const local: string; export type {}; }'),
			filename: 'local.d.ts',
			output: 'declare module "library" { const local: string; export {}; }',
			errors: 1,
		},
		{
			...typescriptCode('import "setup";\nimport type {} from "foo";'),
			output: 'import "setup";\n',
			errors: 1,
		},
	],
});
