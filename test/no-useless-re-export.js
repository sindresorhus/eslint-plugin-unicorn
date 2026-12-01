import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test({
	valid: [
		'export {value} from "first"; import "second"; export * from "first";',
		'export {value} from "first"; export * as other from "second"; export * from "first";',
		'export {value} from "first" with {mode: "strict"}; import "first" with {mode: "loose"}; export * from "first" with {mode: "strict"};',
		...[
			'export {value} from "first"; import second = require("second"); export * from "first"; console.log(second);',
			'export {value} from "first"; console.log("before the wildcard"); export * from "first";',
			'export {type Options} from "first"; export {value} from "first"; console.log("before the wildcard"); export * from "first";',
			'import {Options} from "first"; export {value} from "first"; console.log("before the wildcard"); export * from "first"; type Config = Options;',
			'export {} from "first"; export {value} from "first"; console.log("before the wildcard"); export * from "first";',
			'import "first"; export {value} from "first"; console.log(module.exports.value); export * from "first";',
			'export * from "first"; console.log(module.exports.value); export {value} from "first";',
			'export {value} from "first"; type Options = string; export * from "first";',
		].map(code => ({code, filename: 'index.cts', languageOptions: {parser: parsers.typescript}})),
		{
			code: 'import {Options} from "first"; export {value} from "first"; import "second"; export * from "first"; type Config = Options;',
			filename: 'index.mts',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'export {value} from "first"; console.log("before the wildcard"); export * from "first";',
			filename: 'index.mts',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		...[
			'export {value} from "first"; export {other} from "first"; import "second"; export * from "first";',
			'import "first"; export {other} from "first"; import "second"; export * from "first";',
			'export * from "first"; import "second"; export {other} from "first";',
		].map(code => ({
			code,
			errors: [{messageId: 'no-useless-re-export', column: code.indexOf('{other}') + 2}],
		})),
		{
			code: 'export {value} from "first"; import type {Options} from "types"; export * from "first";',
			languageOptions: {parser: parsers.typescript},
			errors: [{messageId: 'no-useless-re-export'}],
		},
		{
			code: 'export {value} from "first"; import defer * as namespace from "second"; export * from "first";',
			languageOptions: {parser: parsers.typescript},
			errors: [{messageId: 'no-useless-re-export'}],
		},
		{
			code: 'export {value} from "first"; export * from "first";',
			filename: 'index.cts',
			languageOptions: {parser: parsers.typescript},
			errors: [{messageId: 'no-useless-re-export'}],
		},
		{
			code: 'export * from "first"; export {value} from "first";',
			filename: 'index.cts',
			languageOptions: {parser: parsers.typescript},
			errors: [{messageId: 'no-useless-re-export'}],
		},
		{
			code: 'export {value} from "first"; console.log("before the wildcard"); export * from "first";',
			errors: [{messageId: 'no-useless-re-export'}],
		},
	],
});

test({
	valid: [
		'export * from "lib" with {mode: "strict"}; export {value} from "lib" with {mode: "loose"};',
		'export * from "lib" with {mode: "strict"}; export {value} from "lib";',
	],
	invalid: [
		'export * from "lib" with {mode: "strict", format: "text"}; export {value} from "lib" with {format: "text", mode: "strict"};',
		'export * from "lib" with {mode: "strict"}; export {value} from "lib" with {"mode": \'strict\'};',
		'export * from "lib" with {mode: "strict"}; export * from "lib" with {"mode": "strict"}; export {value} from "lib" with {mode: "strict"};',
		String.raw`export * from "lib" with {mode: "strict"}; export {value} from "lib" with {"\u006dode": "strict"};`,
	].map(code => ({code, errors: [{messageId: 'no-useless-re-export'}]})),
});

test.snapshot({
	valid: [
		outdent`
			export {foo} from './foo.js';
		`,
		outdent`
			import {foo} from './foo.js';
			export {foo};
		`,
		outdent`
			export * as namespace from './foo.js';
		`,
		outdent`
			import foo from './foo.js';
			export {foo as default};
		`,
		outdent`
			export * from './foo.js';
			export {foo as bar} from './foo.js';
		`,
		outdent`
			export * from './foo.js';
			export {foo as foo} from './foo.js';
		`,
		outdent`
			export * from './foo.js';
			export {default} from './foo.js';
		`,
		outdent`
			export * from './foo.js';
			export const foo = 1;
		`,
		outdent`
			export * from './foo.js';
			export * from './foo.js';
		`,
		outdent`
			import {foo} from './bar.js';
			export * from './foo.js';
			export {foo};
		`,
		outdent`
			import {foo} from './foo.js';
			export * from './foo.js';
			export {foo as bar};
		`,
		outdent`
			export * from './foo.js';
			export * from './bar.js';
			export {foo} from './foo.js';
		`,
		outdent`
			import {foo} from './foo.js';
			export * from './foo.js';
			export * from './bar.js';
			export {foo};
		`,
		outdent`
			import {foo} from './foo.js';
			export * from './foo.js';
			export {foo};
		`,
		outdent`
			import {foo as bar} from './foo.js';
			export * from './foo.js';
			export {bar as foo};
		`,
		outdent`
			export * from './foo.json' with {type: 'json'};
			export {foo} from './foo.json';
		`,
		{
			code: outdent`
				export type * from './foo.js';
				export {foo} from './foo.js';
			`,
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: outdent`
				import type {Foo} from './foo.js';
				export * from './foo.js';
				export {type Foo};
			`,
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		outdent`
			export * from './foo.js';
			export {foo} from './foo.js';
		`,
		outdent`
			export {foo} from './foo.js';
			export * from './foo.js';
		`,
		{
			code: outdent`
				export * from './foo.js';
				export type {Foo} from './foo.js';
			`,
			languageOptions: {parser: parsers.typescript},
		},
		// String export name
		outdent`
			export * from './foo.js';
			export {'foo'} from './foo.js';
		`,
	],
});
