import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test.typescript({
	valid: [],
	invalid: [
		['export default function <T>(value: T) { return value; }', 'export default function identity<T>(value: T) { return value; }'],
		['export default async function*<T extends () => number>(value: T) { yield value(); }', 'export default async function* identity<T extends () => number>(value: T) { yield value(); }'],
		['module.exports = function /* keep */ <T>(value: T) { return value; };', 'module.exports = function /* keep */ identity<T>(value: T) { return value; };'],
	].map(([code, output]) => ({
		code,
		filename: '/path/to/identity.ts',
		errors: [{
			messageId: 'no-anonymous-default-export/error',
			suggestions: [{
				messageId: 'no-anonymous-default-export/suggestion',
				output,
			}],
		}],
	})),
});

test.typescript({
	valid: ['export default (function identity(value: number) { return value; }) satisfies (value: number) => number;'],
	invalid: [
		[
			'export default ((value: number) => value) satisfies (value: number) => number;',
			'const identity = ((value: number) => value) satisfies (value: number) => number;\nexport default identity;',
		],
		[
			'module.exports = (class {}) as unknown;',
			'module.exports = (class Identity {}) as unknown;',
		],
	].map(([code, output]) => ({
		code,
		filename: '/path/to/identity.ts',
		errors: [{
			messageId: 'no-anonymous-default-export/error',
			suggestions: [{messageId: 'no-anonymous-default-export/suggestion', output}],
		}],
	})),
});

test({
	valid: [],
	invalid: ['await', 'enum', 'eval', 'arguments'].map(name => ({
		code: 'export default function () {}',
		filename: `/path/to/${name}.js`,
		errors: [{
			messageId: 'no-anonymous-default-export/error',
			suggestions: [{
				messageId: 'no-anonymous-default-export/suggestion',
				output: `export default function ${name}_ () {}`,
			}],
		}],
	})),
});

test.snapshot({
	valid: [
		'export default function named() {}',
		'export default class named {}',
		'export default []',
		'export default {}',
		'export default 1',
		'export default false',
		'export default 0n',
		'notExports = class {}',
		'notModule.exports = class {}',
		'module.notExports = class {}',
		'module.exports.foo = class {}',
		'alert(exports = class {})',
		'foo = module.exports = class {}',
	],
	invalid: [
		'export default function () {}',
		'export default class {}',
		'export default () => {}',
		'export default function * () {}',
		'export default async function () {}',
		'export default async function * () {}',
		'export default async () => {}',

		// `ClassDeclaration`
		{
			code: 'export default class {}',
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default class extends class {} {}',
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default class{}',
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default class {}',
			filename: '/path/to/foo-bar.js',
		},
		{
			code: 'export default class {}',
			filename: '/path/to/foo_bar.js',
		},
		{
			code: 'export default class {}',
			filename: '/path/to/foo+bar.js',
		},
		{
			code: 'export default class {}',
			filename: '/path/to/foo+bar123.js',
		},
		{
			code: 'export default class {}',
			filename: '/path/to/foo*.js',
		},
		{
			code: 'export default class {}',
			filename: '/path/to/[foo].js',
		},
		{
			code: 'export default class {}',
			filename: '/path/to/class.js',
		},
		{
			code: 'export default class {}',
			filename: '/path/to/foo.helper.js',
		},
		{
			code: 'export default class {}',
			filename: '/path/to/foo.bar.js',
		},
		{
			code: 'export default class {}',
			filename: '/path/to/foo.test.js',
		},
		{
			code: 'export default class {}',
			filename: '/path/to/.foo.js',
		},
		{
			code: outdent`
				let Foo, Foo_, foo, foo_
				export default class {}
			`,
			filename: '/path/to/foo.js',
		},

		// `ClassExpression`
		{
			code: outdent`
				let Foo, Foo_, foo, foo_
				export default (class{})
			`,
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default (class extends class {} {})',
			filename: '/path/to/foo.js',
		},
		{
			code: outdent`
				let Exports, Exports_, exports, exports_
				exports = class {}
			`,
			filename: '/path/to/exports.js',
		},
		{
			code: 'module.exports = class {}',
			filename: '/path/to/module.js',
		},
		{
			// Arrow function directly assigned to `module.exports`
			code: 'module.exports = () => {}',
			filename: '/path/to/module.js',
		},
		{
			// Arrow function directly assigned to bare `exports`
			code: 'exports = () => {}',
			filename: '/path/to/module.js',
		},

		// `FunctionDeclaration`
		{
			code: 'export default function () {}',
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default function* () {}',
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default async function* () {}',
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default async function*() {}',
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default async function *() {}',
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default async function   *   () {}',
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default async function * /* comment */ () {}',
			filename: '/path/to/foo.js',
		},
		{
			code: outdent`
				export default async function * // comment
				() {}
			`,
			filename: '/path/to/foo.js',
		},
		{
			code: outdent`
				let Foo, Foo_, foo, foo_
				export default async function * () {}
			`,
			filename: '/path/to/foo.js',
		},

		// `FunctionExpression`
		{
			code: outdent`
				let Foo, Foo_, foo, foo_
				export default (async function * () {})
			`,
			filename: '/path/to/foo.js',
		},
		{
			code: outdent`
				let Exports, Exports_, exports, exports_
				exports = function() {}
			`,
			filename: '/path/to/exports.js',
		},
		{
			code: 'module.exports = function() {}',
			filename: '/path/to/module.js',
		},

		// `ArrowFunctionExpression`
		{
			code: 'export default () => {}',
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default async () => {}',
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default () => {};',
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default() => {}',
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default foo => {}',
			filename: '/path/to/foo.js',
		},
		{
			code: 'export default (( () => {} ))',
			filename: '/path/to/foo.js',
		},
		{
			code: '/* comment 1 */ export /* comment 2 */ default /* comment 3 */  () => {}',
			filename: '/path/to/foo.js',
		},
		{
			code: outdent`
				// comment 1
				export
				// comment 2
				default
				// comment 3
				() => {}
			`,
			filename: '/path/to/foo.js',
		},
		{
			code: outdent`
				let Foo, Foo_, foo, foo_
				export default async () => {}
			`,
			filename: '/path/to/foo.js',
		},
		{
			code: outdent`
				let Exports, Exports_, exports, exports_
				exports = (( () => {} ))
			`,
			filename: '/path/to/exports.js',
		},
		{
			code: outdent`
				// comment 1
				module
				// comment 2
				.exports
				// comment 3
				=
				// comment 4
				() => {};
			`,
			filename: '/path/to/module.js',
		},
		{
			code: '(( exports = (( () => {} )) ))',
			filename: '/path/to/foo.js',
		},
		{
			code: '(( module.exports = (( () => {} )) ))',
			filename: '/path/to/foo.js',
		},
		{
			code: '(( exports = (( () => {} )) ));',
			filename: '/path/to/foo.js',
		},
		{
			code: '(( module.exports = (( () => {} )) ));',
			filename: '/path/to/foo.js',
		},
		// The arrow function suggestion adds a declaration, which is only allowed in a statement list
		{
			code: 'if (a) module.exports = () => {};',
			filename: '/path/to/foo.js',
		},
		{
			code: 'label: module.exports = () => {};',
			filename: '/path/to/foo.js',
		},
		{
			code: 'switch (a) {\n\tcase 1:\n\t\tmodule.exports = () => {};\n}',
			filename: '/path/to/foo.js',
		},
		{
			code: 'if (a) module.exports = function () {};',
			filename: '/path/to/foo.js',
		},
	],
});

// Decorators
test.snapshot({
	valid: [],
	invalid: [
		...[
			'@decorator export default class {}',
			'export default @decorator class {}',
			'export default @first @second class {}',
		].map(code => ({
			code,
			filename: '/path/to/foo.ts',
			languageOptions: {parser: parsers.typescript},
		})),
	],
});

// The named declaration uses the file's line ending
test({
	valid: [],
	invalid: [
		{
			code: 'export default () => {\r\n\tbar();\r\n};\r\n',
			filename: '/path/to/foo.js',
			errors: [
				{
					messageId: 'no-anonymous-default-export/error',
					suggestions: [
						{
							messageId: 'no-anonymous-default-export/suggestion',
							output: 'const foo = () => {\r\n\tbar();\r\n};\r\nexport default foo;\r\n',
						},
					],
				},
			],
		},
	],
});

// The moved statement keeps the indentation of the line it came from
test({
	valid: [],
	invalid: [
		{
			code: 'function outer() {\n\tif (a) {\n\t\tmodule.exports = () => {};\n\t}\n}\n',
			filename: '/path/to/foo.js',
			errors: [
				{
					messageId: 'no-anonymous-default-export/error',
					suggestions: [
						{
							messageId: 'no-anonymous-default-export/suggestion',
							output: 'function outer() {\n\tif (a) {\n\t\tconst foo = () => {};\n\t\tmodule.exports = foo;\n\t}\n}\n',
						},
					],
				},
			],
		},
	],
});
