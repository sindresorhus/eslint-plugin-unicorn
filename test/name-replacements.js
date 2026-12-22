/* eslint-disable @stylistic/max-len, max-lines */
import outdent from 'outdent';
import {getTester, avoidTestTitleConflict, languages} from './utils/test.js';

const {test} = getTester(import.meta);

const createErrors = message => [{message}];
const createRenameSuggestions = suggestions => suggestions.map(([replacement, output]) => ({
	messageId: 'rename',
	data: {replacement},
	output,
}));

const extendedOptions = [
	{
		replacements: {
			e: false,
			c: {
				custom: true,
			},
			cb: {
				callback: false,
				circuitBreacker: true,
			},
		},
	},
];

const noCheckShorthandImportsOptions = [
	{
		checkShorthandImports: false,
	},
];

const noCheckDefaultAndNamespaceImports = [
	{
		checkDefaultAndNamespaceImports: false,
	},
];

const customOptions = [
	{
		checkProperties: true,

		checkDefaultAndNamespaceImports: true,
		checkShorthandImports: true,
		checkShorthandProperties: true,

		extendDefaultReplacements: false,
		replacements: {
			args: {
				arguments: true,
			},
			e: {
				error: true,
				event: true,
				element: true,
			},
			err: {
				error: true,
			},
			y: {
				yield: true,
			},
			errCb: {
				handleError: true,
			},
			proto: {
				prototype: true,
			},
		},
	},
];

const dontCheckVariablesOptions = [
	{
		checkVariables: false,
	},
];

const checkPropertiesOptions = [
	{
		checkProperties: true,
	},
];

const extendDefaultAllowListOptions = [
	{
		allowList: {
			err: true,
		},
		extendDefaultAllowList: true,
	},
];

const noExtendDefaultAllowListOptions = [
	{
		allowList: {
			err: true,
		},
		extendDefaultAllowList: false,
	},
];

const tests = {
	testerOptions: {
		languageOptions: {
			globals: {
				document: 'readonly',
				event: 'readonly',
				Response: 'readonly',
			},
		},
	},
	valid: [
		'let x',
		'({x: 1})',
		'({x() {}})',
		'({[err]() {}})',
		'let error',
		'const {error} = {}',
		'({error: 1})',
		'({[err]: 1})',
		'error => {}',
		'({error}) => ({error})',
		'httpError => {}',
		'({httpError}) => ({httpError})',
		'(function (error) {})',
		'(function ({error}) {})',
		'function f(x) {}',
		'function f({x: y}) {}',
		'(class {})',
		'(class C {})',
		'class C {}',
		'const i18n = new I18n({ locales: ["en", "fr"] })',
		'const i18nData = {}',
		'const l10n = new L10n()',
		'const e2e = 1',
		'const e2eTests = []',
		'const a11y = {}',
		'const iOS = true',
		'const jQueryEvent = true',
		'export const dynamicParams = false;',
		'export async function generateStaticParams() {}',
		outdent`
			(class {
				error() {}
			})
		`,
		outdent`
			(class {
				[err]() {}
			})
		`,
		outdent`
			class C {
				x() {}
			}
		`,
		'foo.error',
		'foo.x',
		'let E',
		'let ESLint',
		'let isJPEG',
		'let NODE_ENV',
		'let id',
		'let url',
		'let cwd',
		'let regex',
		'let min',
		'let max',
		'let repository',
		'let repositoryUrl',

		// Property should not report by default
		'({err: 1})',
		'({e: 1})',
		'this.e = 1',
		'({e() {}})',
		'(class {e() {}})',
		'this.eResDir = 1',
		'this.err = 1',
		'({err() {}})',
		'(class {err() {}})',
		'this.errCbOptsObj = 1',
		'this.successCb = 1',
		'this.btnColor = 1',
		'({evt: 1})',
		'foo.evt = 1',
		outdent`
			const foo = {
				err() {}
			};
		`,
		'foo.err = 1',
		'foo.bar.err = 1',
		outdent`
			class C {
				err() {}
			}
		`,
		'this._err = 1',
		'this.__err__ = 1',
		'this.e_ = 1',
		'({Err: 1})',
		'({Res: 1})',
		'Foo.customProps = {}',
		outdent`
			class Foo {
				static getDerivedContextFromProps() {}
			}
		`,

		// Accessing banned names is allowed (as in `camelcase` rule)
		'foo.err',
		'foo.err()',
		'foo.bar.err',
		'foo.err.bar',
		'this.err',
		'({err: error}) => error',
		'const {err: httpError} = {}',

		// `err` is not defined, should not be reported (could be reported by `no-unused-vars`)
		'console.log(err)',

		// `err` would be reported by `quote-props` if it's a problem for user
		'({"err": 1})',

		// Testing that options apply
		'let c',
		{
			code: 'var c',
			options: customOptions,
		},

		{
			code: 'class cb {}',
			options: customOptions,
		},

		{
			code: 'function e() {}',
			options: extendedOptions,
		},

		{
			code: 'let err',
			options: dontCheckVariablesOptions,
		},

		{
			code: '({__proto__: null})',
			options: customOptions,
		},

		// `extendDefaultAllowList` option
		{
			code: 'const propTypes = 2;const err = 2;',
			options: extendDefaultAllowListOptions,
		},

		// `arr` has only one replacement, disable it makes `arr` valid
		{
			code: 'let arr',
			options: [
				{
					replacements: {
						arr: {
							array: false,
						},
					},
				},
			],
		},
	],

	invalid: [
		{
			code: 'const params = {}; const dynamicParamsCopy = {...params};',
			output: 'const parameters = {}; const dynamicParametersCopy = {...parameters};',
			errors: 2,
		},
		{
			code: 'let e',
			errors: [
				{
					message: 'Please rename the variable `e`. Suggested names are: `error`, `event_`. A more descriptive name will do too.',
					suggestions: createRenameSuggestions([
						['error', 'let error'],
						['event_', 'let event_'],
					]),
				},
			],
		},
		{
			code: 'let eCbOpts',
			errors: [
				{
					message: 'Please rename the variable `eCbOpts`. Suggested names are: `errorCallbackOptions`, `eventCallbackOptions`. A more descriptive name will do too.',
					suggestions: createRenameSuggestions([
						['errorCallbackOptions', 'let errorCallbackOptions'],
						['eventCallbackOptions', 'let eventCallbackOptions'],
					]),
				},
			],
		},
		{
			code: '({e: 1})',
			options: checkPropertiesOptions,
			errors: [
				{
					message: 'Please rename the property `e`. Suggested names are: `error`, `event`. A more descriptive name will do too.',
					suggestions: createRenameSuggestions([
						['error', '({error: 1})'],
						['event', '({event: 1})'],
					]),
				},
			],
		},
		{
			code: 'this.e = 1',
			options: checkPropertiesOptions,
			errors: [
				{
					message: 'Please rename the property `e`. Suggested names are: `error`, `event`. A more descriptive name will do too.',
					suggestions: createRenameSuggestions([
						['error', 'this.error = 1'],
						['event', 'this.event = 1'],
					]),
				},
			],
		},
		{
			code: '({e() {}})',
			options: checkPropertiesOptions,
			errors: [
				{
					message: 'Please rename the property `e`. Suggested names are: `error`, `event`. A more descriptive name will do too.',
					suggestions: 2,
				},
			],
		},
		{
			code: '(class {e() {}})',
			options: checkPropertiesOptions,
			errors: [
				{
					message: 'Please rename the property `e`. Suggested names are: `error`, `event`. A more descriptive name will do too.',
					suggestions: 2,
				},
			],
		},
		{
			code: 'this.eResDir = 1',
			options: checkPropertiesOptions,
			errors: [
				{
					message: 'Please rename the property `eResDir`. Suggested names are: `errorResourceDirection`, `errorResourceDirectory`, `errorResponseDirection`, ... (9 more omitted). A more descriptive name will do too.',
					suggestions: 3,
				},
			],
		},
		{
			code: 'const foo = 1;',
			options: [{extendDefaultReplacements: false, replacements: {foo: Object.fromEntries(Array.from({length: 103}, (_, index) => [`name${index}`, true]))}}],
			errors: [
				{
					message: 'Please rename the variable `foo`. Suggested names are: `name0`, `name1`, `name10`, ... (99+ more omitted). A more descriptive name will do too.',
					suggestions: 3,
				},
			],
		},
		// Replacements that are not valid identifiers are not offered as suggestions
		{
			code: 'this.foo = 1;',
			options: [{checkProperties: true, extendDefaultReplacements: false, replacements: {foo: {'foo-bar': true, 'foo-baz': true}}}],
			errors: [
				{
					message: 'Please rename the property `foo`. Suggested names are: `foo-bar`, `foo-baz`. A more descriptive name will do too.',
					suggestions: [],
				},
			],
		},

		// All suggested names should avoid capture
		{
			code: outdent`
				const a = 1;
				const var_ = 1;
				const used = 1;
			`,
			options: [
				{
					replacements: {
						a: {
							var: true,
							const: true,
							used: true,
						},
						var: false,
					},
				},
			],

			errors: [
				{
					message: 'Please rename the variable `a`. Suggested names are: `const_`, `used_`, `var__`. A more descriptive name will do too.',
					suggestions: createRenameSuggestions([
						['const_', outdent`
							const const_ = 1;
							const var_ = 1;
							const used = 1;
						`],
						['used_', outdent`
							const used_ = 1;
							const var_ = 1;
							const used = 1;
						`],
						['var__', outdent`
							const var__ = 1;
							const var_ = 1;
							const used = 1;
						`],
					]),
				},
			],
		},

		{
			code: 'let err',
			output: 'let error',
			errors: createErrors('The variable `err` should be named `error`. A more descriptive name will do too.'),
		},
		{
			code: 'let errCbOptsObj',
			output: 'let errorCallbackOptionsObject',
			errors: createErrors('The variable `errCbOptsObj` should be named `errorCallbackOptionsObject`. A more descriptive name will do too.'),
		},
		{
			code: 'let stdDev',
			output: 'let standardDeviation',
			errors: createErrors('The variable `stdDev` should be named `standardDeviation`. A more descriptive name will do too.'),
		},
		{
			code: 'let application',
			output: 'let app',
			errors: createErrors('The variable `application` should be named `app`. A more descriptive name will do too.'),
		},
		{
			code: 'let applications',
			output: 'let apps',
			errors: createErrors('The variable `applications` should be named `apps`. A more descriptive name will do too.'),
		},
		{
			code: 'let webApplication',
			output: 'let webApp',
			errors: createErrors('The variable `webApplication` should be named `webApp`. A more descriptive name will do too.'),
		},
		{
			code: 'let webApplications',
			output: 'let webApps',
			errors: createErrors('The variable `webApplications` should be named `webApps`. A more descriptive name will do too.'),
		},
		{
			code: 'let cmd',
			output: 'let command',
			errors: createErrors('The variable `cmd` should be named `command`. A more descriptive name will do too.'),
		},
		{
			code: 'let configuration',
			output: 'let config',
			errors: createErrors('The variable `configuration` should be named `config`. A more descriptive name will do too.'),
		},
		{
			code: 'let buildConfiguration',
			output: 'let buildConfig',
			errors: createErrors('The variable `buildConfiguration` should be named `buildConfig`. A more descriptive name will do too.'),
		},
		{
			code: 'let cfg',
			output: 'let config',
			errors: createErrors('The variable `cfg` should be named `config`. A more descriptive name will do too.'),
		},
		{
			code: 'let dep',
			output: 'let dependency',
			errors: createErrors('The variable `dep` should be named `dependency`. A more descriptive name will do too.'),
		},
		{
			code: 'let deps',
			output: 'let dependencies',
			errors: createErrors('The variable `deps` should be named `dependencies`. A more descriptive name will do too.'),
		},
		{
			code: 'let exportDecls',
			output: 'let exportDeclarations',
			errors: createErrors('The variable `exportDecls` should be named `exportDeclarations`. A more descriptive name will do too.'),
		},
		{
			code: 'let astExpr',
			output: 'let astExpression',
			errors: createErrors('The variable `astExpr` should be named `astExpression`. A more descriptive name will do too.'),
		},
		{
			code: 'let astExprs',
			output: 'let astExpressions',
			errors: createErrors('The variable `astExprs` should be named `astExpressions`. A more descriptive name will do too.'),
		},
		{
			code: 'let exportDecl',
			output: 'let exportDeclaration',
			errors: createErrors('The variable `exportDecl` should be named `exportDeclaration`. A more descriptive name will do too.'),
		},
		{
			code: 'let ident',
			output: 'let identifier',
			errors: createErrors('The variable `ident` should be named `identifier`. A more descriptive name will do too.'),
		},
		{
			code: 'let idents',
			output: 'let identifiers',
			errors: createErrors('The variable `idents` should be named `identifiers`. A more descriptive name will do too.'),
		},
		{
			code: 'let nodeStmt',
			output: 'let nodeStatement',
			errors: createErrors('The variable `nodeStmt` should be named `nodeStatement`. A more descriptive name will do too.'),
		},
		{
			code: 'let stmts',
			output: 'let statements',
			errors: createErrors('The variable `stmts` should be named `statements`. A more descriptive name will do too.'),
		},
		{
			code: 'let perfBudget',
			output: 'let performanceBudget',
			errors: createErrors('The variable `perfBudget` should be named `performanceBudget`. A more descriptive name will do too.'),
		},
		{
			code: 'let repo',
			output: 'let repository',
			errors: createErrors('The variable `repo` should be named `repository`. A more descriptive name will do too.'),
		},
		{
			code: 'let repoUrl',
			output: 'let repositoryUrl',
			errors: createErrors('The variable `repoUrl` should be named `repositoryUrl`. A more descriptive name will do too.'),
		},
		{
			code: 'let proto',
			output: 'let prototype',
			errors: createErrors('The variable `proto` should be named `prototype`. A more descriptive name will do too.'),
		},
		{
			code: 'let bufferBuf',
			output: 'let bufferBuffer',
			errors: createErrors('The variable `bufferBuf` should be named `bufferBuffer`. A more descriptive name will do too.'),
		},
		{
			code: '({err: 1})',
			options: checkPropertiesOptions,
			errors: createErrors('The property `err` should be named `error`. A more descriptive name will do too.'),
		},
		{
			code: 'this.cmd = 1',
			options: checkPropertiesOptions,
			errors: createErrors('The property `cmd` should be named `command`. A more descriptive name will do too.'),
		},
		{
			code: 'this.err = 1',
			options: checkPropertiesOptions,
			errors: createErrors('The property `err` should be named `error`. A more descriptive name will do too.'),
		},
		{
			code: '({err() {}})',
			options: checkPropertiesOptions,
			errors: createErrors('The property `err` should be named `error`. A more descriptive name will do too.'),
		},
		{
			code: '(class {err() {}})',
			options: checkPropertiesOptions,
			errors: createErrors('The property `err` should be named `error`. A more descriptive name will do too.'),
		},
		{
			code: 'this.errCbOptsObj = 1',
			options: checkPropertiesOptions,
			errors: createErrors('The property `errCbOptsObj` should be named `errorCallbackOptionsObject`. A more descriptive name will do too.'),
		},

		{
			code: 'let successCb',
			output: 'let successCallback',
			errors: 1,
		},
		{
			code: 'let btnColor',
			output: 'let buttonColor',
			errors: 1,
		},

		{
			code: 'this.successCb = 1',
			options: checkPropertiesOptions,
			errors: 1,
		},
		{
			code: 'this.btnColor = 1',
			options: checkPropertiesOptions,
			errors: 1,
		},

		// This tests that the rule does not hang up on combinatoric explosion of possible replacements
		{
			code: 'let ' + 'CbE'.repeat(1024),
			output: 'let ' + 'CallbackE'.repeat(1024),
			errors: 1,
		},

		{
			code: 'let evt',
			output: 'let event_',
			errors: createErrors('The variable `evt` should be named `event_`. A more descriptive name will do too.'),
		},
		{
			code: '({evt: 1})',
			options: checkPropertiesOptions,
			errors: createErrors('The property `evt` should be named `event`. A more descriptive name will do too.'),
		},
		{
			code: 'foo.evt = 1',
			options: checkPropertiesOptions,
			errors: createErrors('The property `evt` should be named `event`. A more descriptive name will do too.'),
		},

		// Testing that options apply
		{
			code: 'let args',
			output: 'let arguments_',
			errors: 1,
		},
		{
			code: 'let args',
			output: 'let arguments_',
			options: extendedOptions,
			errors: 1,
		},
		{
			code: 'let args',
			output: 'let arguments_',
			options: customOptions,
			errors: 1,
		},

		{
			code: 'let c',
			output: 'let custom',
			options: extendedOptions,
			errors: 1,
		},

		{
			code: 'function cb() {}',
			output: 'function callback() {}',
			errors: 1,
		},
		{
			code: 'class cb {}',
			output: 'class circuitBreacker {}',
			options: extendedOptions,
			errors: 1,
		},
		{
			code: 'let e',
			options: customOptions,
			errors: 1,
		},

		{
			code: 'let err',
			output: 'let error',
			options: extendedOptions,
			errors: 1,
		},
		{
			code: 'let err',
			output: 'let error',
			options: customOptions,
			errors: 1,
		},

		{
			code: 'let errCb',
			output: 'let errorCallback',
			errors: 1,
		},
		{
			code: 'let errCb',
			output: 'let errorCircuitBreacker',
			options: extendedOptions,
			errors: 1,
		},
		{
			code: 'let errCb',
			output: 'let handleError',
			options: customOptions,
			errors: 1,
		},
		{
			code: 'let ErrCb',
			output: 'let HandleError',
			options: customOptions,
			errors: 1,
		},
		{
			code: 'let ErrCb',
			output: 'let ErrorCircuitBreacker',
			options: extendedOptions,
			errors: 1,
		},

		// `errCb` should not match this
		{
			code: 'let fooErrCb',
			output: 'let fooErrorCb',
			options: customOptions,
			errors: 1,
		},
		{
			code: 'let errCbFoo',
			output: 'let errorCbFoo',
			options: customOptions,
			errors: 1,
		},

		{
			code: outdent`
				let e;
				console.log(e);
			`,
			errors: [
				{
					message: 'Please rename the variable `e`. Suggested names are: `error`, `event_`. A more descriptive name will do too.',
					suggestions: createRenameSuggestions([
						['error', outdent`
							let error;
							console.log(error);
						`],
						['event_', outdent`
							let event_;
							console.log(event_);
						`],
					]),
				},
			],
		},

		{
			code: outdent`
				let err;
				console.log(err);
			`,
			output: outdent`
				let error;
				console.log(error);
			`,
			errors: 1,
		},

		{
			code: outdent`
				let error;
				{
					let err;
				}
			`,
			output: outdent`
				let error;
				{
					let error_;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				let error;
				let error_;
				{
					let err;
				}
			`,
			output: outdent`
				let error;
				let error_;
				{
					let error__;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				let error;
				{
					let err;
					console.log(error);
				}
			`,
			output: outdent`
				let error;
				{
					let error_;
					console.log(error);
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				let error;
				{
					let err;
					console.log(error, err);
				}
			`,
			output: outdent`
				let error;
				{
					let error_;
					console.log(error, error_);
				}
			`,
			errors: 1,
		},

		{
			code: 'err => err',
			output: 'error => error',
			errors: 1,
		},
		{
			code: 'ctx => ctx.body',
			output: 'context => context.body',
			errors: 1,
		},
		{
			code: outdent`
				function middleware(ctx) {
					return ctx.body;
				}
			`,
			output: outdent`
				function middleware(context) {
					return context.body;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				/**
				 * @param {object} ctx Koa context.
				 */
				function middleware(ctx) {
					return ctx.body;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				/**
				 * @param {unknown} e Value.
				 */
				function handle(e) {
					return e;
				}
			`,
			errors: [
				{
					message: 'Please rename the variable `e`. Suggested names are: `error`, `event_`. A more descriptive name will do too.',
					suggestions: [],
				},
			],
		},
		{
			code: outdent`
				/**
				 * @param {object} ctx Koa context.
				 */
				const middleware = ctx => ctx.body;
			`,
			errors: 1,
		},
		{
			code: outdent`
				/**
				 * @param {object} ctx Koa context.
				 */
				export function middleware(ctx) {
					return ctx.body;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				/**
				 * @param {object} ctx Koa context.
				 */
				export default function middleware(ctx) {
					return ctx.body;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				const middleware = {
					/**
					 * @param {object} ctx Koa context.
					 */
					handle(ctx) {
						return ctx.body;
					},
				};
			`,
			errors: 1,
		},
		{
			code: outdent`
				class Middleware {
					/**
					 * @param {object} ctx Koa context.
					 */
					handle(ctx) {
						return ctx.body;
					}
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				class Middleware {
					/**
					 * @param {object} ctx Koa context.
					 */
					handle = ctx => ctx.body;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				/**
				 * @param {object} ctx Koa context.
				 */
				module.exports = function middleware(ctx) {
					return ctx.body;
				};
			`,
			errors: 1,
		},
		{
			code: outdent`
				/**
				 * @param {object} ctx Koa context.
				 */

				function middleware(ctx) {
					return ctx.body;
				}
			`,
			output: outdent`
				/**
				 * @param {object} ctx Koa context.
				 */

				function middleware(context) {
					return context.body;
				}
			`,
			errors: 1,
		},

		{
			code: outdent`
				const opts = {};
				console.log(opts);
			`,
			output: outdent`
				const options = {};
				console.log(options);
			`,
			errors: 1,
		},
		{
			code: outdent`
				var opts = 1;
				var opts = 2;
				console.log(opts);
			`,
			output: outdent`
				var options = 1;
				var options = 2;
				console.log(options);
			`,
			errors: 1,
		},

		{
			code: outdent`
				const err = {};
				const foo = {err};
			`,
			output: outdent`
				const error = {};
				const foo = {err: error};
			`,
			errors: 1,
		},
		{
			code: outdent`
				const err = {};
				const foo = {
					a: 1,
					err,
					b: 2
				};
			`,
			output: outdent`
				const error = {};
				const foo = {
					a: 1,
					err: error,
					b: 2
				};
			`,
			errors: 1,
		},

		{
			code: '({err}) => err',
			output: '({err: error}) => error',
			options: customOptions,
			errors: 1,
		},
		{
			code: 'err => ({err})',
			output: 'error => ({err: error})',
			options: customOptions,
			errors: 1,
		},
		{
			code: 'const {err} = foo;',
			output: 'const {err: error} = foo;',
			options: customOptions,
			errors: 1,
		},

		{
			code: 'const foo = {err: 1}',
			options: checkPropertiesOptions,
			errors: 1,
		},
		{
			code: outdent`
				const foo = {
					err() {}
				};
			`,
			options: checkPropertiesOptions,
			errors: 1,
		},
		{
			code: 'foo.err = 1',
			options: checkPropertiesOptions,
			errors: 1,
		},
		{
			code: 'foo.bar.err = 1',
			options: checkPropertiesOptions,
			errors: 1,
		},

		{
			code: outdent`
				class C {
					err() {}
				}
			`,
			options: checkPropertiesOptions,
			errors: 1,
		},

		{
			code: 'this._err = 1',
			options: checkPropertiesOptions,
			errors: createErrors('The property `_err` should be named `_error`. A more descriptive name will do too.'),
		},
		{
			code: 'this.__err__ = 1',
			options: checkPropertiesOptions,
			errors: createErrors('The property `__err__` should be named `__error__`. A more descriptive name will do too.'),
		},
		{
			code: 'this.e_ = 1',
			options: checkPropertiesOptions,
			errors: [
				{
					message: 'Please rename the property `e_`. Suggested names are: `error_`, `event_`. A more descriptive name will do too.',
					suggestions: 2,
				},
			],
		},

		{
			code: 'let err_',
			output: 'let error_',
			errors: 1,
		},
		{
			code: 'let __err__',
			output: 'let __error__',
			errors: 1,
		},
		{
			code: 'let _e',
			errors: [
				{
					message: 'Please rename the variable `_e`. Suggested names are: `_error`, `_event`. A more descriptive name will do too.',
					suggestions: 2,
				},
			],
		},

		{
			code: 'class Err {}',
			output: 'class Error_ {}',
			errors: createErrors('The variable `Err` should be named `Error_`. A more descriptive name will do too.'),
		},
		{
			code: 'class Cb {}',
			output: 'class Callback {}',
			errors: createErrors('The variable `Cb` should be named `Callback`. A more descriptive name will do too.'),
		},
		{
			code: 'class Res {}',
			errors: [
				{
					message: 'Please rename the variable `Res`. Suggested names are: `Resource`, `Response_`, `Result`. A more descriptive name will do too.',
					suggestions: 3,
				},
			],
		},
		{
			code: 'const Err = 1;',
			output: 'const Error_ = 1;',
			errors: 1,
		},
		{
			code: 'const _Err_ = 1;',
			output: 'const _Error_ = 1;',
			errors: 1,
		},
		{
			code: '({Err: 1})',
			options: checkPropertiesOptions,
			errors: createErrors('The property `Err` should be named `Error`. A more descriptive name will do too.'),
		},
		{
			code: '({Res: 1})',
			options: checkPropertiesOptions,
			errors: [
				{
					message: 'Please rename the property `Res`. Suggested names are: `Resource`, `Response`, `Result`. A more descriptive name will do too.',
					suggestions: 3,
				},
			],
		},

		{
			code: 'let doc',
			output: 'let document_',
			errors: 1,
		},

		// This test need run ESLint 3 times to get the correct result
		{
			code: outdent`
				function fn() {
					for (let i = 0; i<10; i++) {
						for (let j = 0; j<10; j++) {
							console.log(i, j)
						}
					}
				}
				const func = fn;
			`,
			output: outdent`
				function function_() {
					for (let i = 0; i<10; i++) {
						for (let j = 0; j<10; j++) {
							console.log(i, j)
						}
					}
				}
				const func = function_;
			`,
			errors: [
				...createErrors('The variable `fn` should be named `function_`. A more descriptive name will do too.'),
				...createErrors('The variable `i` should be named `index`. A more descriptive name will do too.'),
				...createErrors('The variable `j` should be named `index_`. A more descriptive name will do too.'),
				...createErrors('The variable `func` should be named `function__`. A more descriptive name will do too.'),
			],
		},
		{
			code: outdent`
				function function_() {
					for (let i = 0; i<10; i++) {
						for (let j = 0; j<10; j++) {
							console.log(i, j)
						}
					}
				}
				const func = function_;
			`,
			output: outdent`
				function function_() {
					for (let index = 0; index<10; index++) {
						for (let j = 0; j<10; j++) {
							console.log(index, j)
						}
					}
				}
				const function__ = function_;
			`,
			errors: [
				...createErrors('The variable `i` should be named `index`. A more descriptive name will do too.'),
				...createErrors('The variable `j` should be named `index_`. A more descriptive name will do too.'),
				...createErrors('The variable `func` should be named `function__`. A more descriptive name will do too.'),
			],
		},
		{
			code: outdent`
				function function_() {
					for (let index = 0; index<10; index++) {
						for (let j = 0; j<10; j++) {
							console.log(index, j)
						}
					}
				}
				const function__ = function_;
			`,
			output: outdent`
				function function_() {
					for (let index = 0; index<10; index++) {
						for (let index_ = 0; index_<10; index_++) {
							console.log(index, index_)
						}
					}
				}
				const function__ = function_;
			`,
			errors: createErrors('The variable `j` should be named `index_`. A more descriptive name will do too.'),
		},

		// `package` is a reserved word in strict mode
		{
			code: 'let pkg',
			output: 'let package_',
			errors: 1,
		},
		{
			code: outdent`
				"use strict";
				let pkg;
			`,
			output: outdent`
				"use strict";
				let package_;
			`,
			errors: createErrors('The variable `pkg` should be named `package_`. A more descriptive name will do too.'),
		},
		{
			code: outdent`
				"use strict";
				let pkg = 1;
				let package_ = 2;
			`,
			output: outdent`
				"use strict";
				let package__ = 1;
				let package_ = 2;
			`,
			errors: createErrors('The variable `pkg` should be named `package__`. A more descriptive name will do too.'),
		},
		{
			code: outdent`
				"use strict";
				function foo() {
					const args = [...arguments];
					const pkg = 1;
				}
			`,
			output: outdent`
				"use strict";
				function foo() {
					const arguments_ = [...arguments];
					const package_ = 1;
				}
			`,
			errors: [
				...createErrors('The variable `args` should be named `arguments_`. A more descriptive name will do too.'),
				...createErrors('The variable `pkg` should be named `package_`. A more descriptive name will do too.'),
			],
		},

		{
			code: 'let y',
			output: 'let yield_',
			options: customOptions,
			errors: 1,
		},

		{
			code: 'let errCb, errorCb',
			output: 'let errorCallback, errorCallback_',
			errors: 2,
		},
		{
			code: '{ let errCb }; { let errorCb }',
			output: '{ let errorCallback }; { let errorCallback }',
			errors: 2,
		},

		// The following test should have looked like this (commented one), but ESLint's `RuleTester`
		// does not apply all fixes at once. See https://github.com/eslint/eslint/issues/11187#issuecomment-446380824
		/*
		{
			code: outdent`
				let errCb;
				{
					let errorCb;
					console.log(errCb, errorCb);
				}
			`,
			output: outdent`
				let errorCallback;
				{
					let errorCallback_;
					console.log(errorCallback, errorCallback_);
				}
			`,
			errors: 1.concat(1)
		},
		*/
		{
			code: outdent`
				let errCb;
				{
					let errorCb;
					console.log(errCb, errorCb);
				}
			`,
			output: outdent`
				let errorCallback;
				{
					let errorCb;
					console.log(errorCallback, errorCb);
				}
			`,
			errors: 2,
		},

		{
			code: outdent`
				let err;
				({a: err = 1} = 2);
			`,
			output: outdent`
				let error;
				({a: error = 1} = 2);
			`,
			errors: 1,
		},

		// Renaming to `arguments` would result in a `SyntaxError`, so it should rename to `arguments_`
		{
			code: outdent`
				'use strict';
				let args;
			`,
			output: outdent`
				'use strict';
				let arguments_;
			`,
			errors: 1,
		},
		{
			code: outdent`
				class A {
					method(...args) {
						return super.method(...args) + 1;
					}
				}
			`,
			output: outdent`
				class A {
					method(...arguments_) {
						return super.method(...arguments_) + 1;
					}
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				class A extends B {
					constructor(...args) {
						super(...args);
					}
				}
			`,
			output: outdent`
				class A extends B {
					constructor(...arguments_) {
						super(...arguments_);
					}
				}
			`,
			errors: 1,
		},

		{
			code: outdent`
				const f = (...args) => {
					return args;
				}
			`,
			output: outdent`
				const f = (...arguments_) => {
					return arguments_;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				let args;
				const f = () => {
					return args;
				}
			`,
			output: outdent`
				let arguments_;
				const f = () => {
					return arguments_;
				}
			`,
			errors: 1,
		},

		// Renaming to `arguments` whould result in `f` returning it's arguments instead of the outer variable
		{
			code: outdent`
				let args;
				function f() {
					return args;
				}
			`,
			output: outdent`
				let arguments_;
				function f() {
					return arguments_;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				let args;
				function f() {
					return arguments + args;
				}
			`,
			output: outdent`
				let arguments_;
				function f() {
					return arguments + arguments_;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				let args;
				function f() {
					return g.apply(this, arguments) + args;
				}
			`,
			output: outdent`
				let arguments_;
				function f() {
					return g.apply(this, arguments) + arguments_;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				function unicorn (unicorn) {
					const {prop = {}} = unicorn;
					return property;
				}
			`,
			output: outdent`
				function unicorn (unicorn) {
					const {prop: property_ = {}} = unicorn;
					return property;
				}
			`,
			errors: 1,
		},

		{
			code: 'const {prop} = {};',
			output: 'const {prop: property} = {};',
			options: [{checkShorthandProperties: true}],
			errors: 1,
		},
		{
			code: 'const [prop] = [];',
			output: 'const [property] = [];',
			errors: 1,
		},
		{
			code: 'const {prop: prop} = {};',
			output: 'const {prop: property} = {};',
			errors: 1,
		},
		{
			code: 'const {prop = 1} = {};',
			output: 'const {prop: property = 1} = {};',
			errors: 1,
		},
		{
			code: 'const [prop = 1] = [];',
			output: 'const [property = 1] = [];',
			errors: 1,
		},
		{
			code: 'const {prop: prop = 1} = {};',
			output: 'const {prop: property = 1} = {};',
			errors: 1,
		},

		{
			code: outdent`
				const property = '';
				function unicorn() {
					const prop = 1;
					return property;
				}
			`,
			output: outdent`
				const property = '';
				function unicorn() {
					const property_ = 1;
					return property;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				function unicorn() {
					const prop = 1;
					return function () {
						return property;
					};
				}
			`,
			output: outdent`
				function unicorn() {
					const property_ = 1;
					return function () {
						return property;
					};
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				let property;
				function unicorn() {
					const prop = 1;
					return property;
				}
			`,
			output: outdent`
				let property;
				function unicorn() {
					const property_ = 1;
					return property;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				/*global property:true*/
				function unicorn() {
					const prop = 1;
					return property;
				}
			`,
			output: outdent`
				/*global property:true*/
				function unicorn() {
					const property_ = 1;
					return property;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				/*global property:false*/
				function unicorn() {
					const prop = 1;
					return property;
				}
			`,
			output: outdent`
				/*global property:false*/
				function unicorn() {
					const property_ = 1;
					return property;
				}
			`,
			errors: 1,
		},

		// `extendDefaultAllowList` option
		{
			code: 'const propTypes = 2;const err = 2;',
			output: 'const propertyTypes = 2;const err = 2;',
			options: noExtendDefaultAllowListOptions,
			errors: 1,
		},

		// #1937
		{
			code: 'const expectedRetVal = "that should be ok";',
			output: 'const expectedReturnValue = "that should be ok";',
			errors: 1,
		},
		{
			code: 'const retVal = "that should be ok";',
			output: 'const returnValue = "that should be ok";',
			errors: 1,
		},
		{
			code: 'const retValue = "that should be ok";',
			output: 'const returnValue = "that should be ok";',
			errors: 1,
		},
		{
			code: 'const returnVal = "that should be ok";',
			output: 'const returnValue = "that should be ok";',
			errors: 1,
		},
		{
			code: 'const sendDmMessage = () => {};',
			output: 'const sendDirectMessage = () => {};',
			options: [{replacements: {dm: {directMessage: true}}}],
			errors: 1,
		},
		{
			code: 'const ret_val = "that should be ok";',
			output: 'const returnValue_value = "that should be ok";',
			errors: 1,
		},
		// `docs` has two replacements, disable one should autofixable
		{
			code: 'let docs',
			output: 'let documents',
			options: [
				{
					replacements: {
						docs: {
							documentation: false,
						},
					},
				},
			],
			errors: 1,
		},
	],
};

test(tests);

const importExportTests = {
	valid: [
		'import {err as foo} from "foo"',

		// Property should not report by default
		outdent`
			let foo;
			export {foo as err};
		`,

		// Path includes `node_modules`
		'import err from "./node_modules/err"',

		// Default import names are allowed
		'import err from "err"',
		'import err, {foo as bar} from "err"',
		'import {default as err, foo as bar} from "err"',

		// Namespace import names are allowed
		'import * as err from "err"',
		'import foo, * as err from "err"',
		'const err = require("err")',

		// Named import name is allowed
		'import {err} from "err"',
		'import foo, {err} from "err"',
		'import {default as foo, err} from "err"',

		// Names from object destructuring are allowed
		'const {err} = require("err")',
		'const {err} = foo',
		'function f({err}) {}',

		// Option checkDefaultAndNamespaceImports: false
		{
			code: 'const err = require("err")',
			options: noCheckDefaultAndNamespaceImports,
		},
		{
			code: 'const err = require("./err")',
			options: noCheckDefaultAndNamespaceImports,
		},
		{
			code: 'import foo, * as err from "err"',
			options: noCheckDefaultAndNamespaceImports,
		},
		{
			code: 'import foo, * as err from "./err"',
			options: noCheckDefaultAndNamespaceImports,
		},
		{
			code: 'import { default as err, foo as bar } from "err"',
			options: noCheckDefaultAndNamespaceImports,
		},
		{
			code: 'import { default as err, foo as bar } from "./err"',
			options: noCheckDefaultAndNamespaceImports,
		},
		{
			code: 'import err, { foo as bar } from "err"',
			options: noCheckDefaultAndNamespaceImports,
		},
		{
			code: 'import err, { foo as bar } from "./err"',
			options: noCheckDefaultAndNamespaceImports,
		},
		{
			code: 'import * as err from "err"',
			options: noCheckDefaultAndNamespaceImports,
		},
		{
			code: 'import * as err from "./err"',
			options: noCheckDefaultAndNamespaceImports,
		},
		{
			code: 'import err from "err"',
			options: noCheckDefaultAndNamespaceImports,
		},
		{
			code: 'import err from "./err"',
			options: noCheckDefaultAndNamespaceImports,
		},

		// Option checkShorthandImports: false
		{
			code: 'import { err } from "err"',
			options: noCheckShorthandImportsOptions,
		},
		{
			code: 'import { err } from "./err"',
			options: noCheckShorthandImportsOptions,
		},
		{
			code: 'import { default as foo, err } from "err"',
			options: noCheckShorthandImportsOptions,
		},
		{
			code: 'import { default as foo, err } from "./err"',
			options: noCheckShorthandImportsOptions,
		},
	],

	invalid: [
		{
			code: outdent`
				import err from 'err';
			`,
			output: outdent`
				import error from 'err';
			`,
			options: customOptions,
			errors: 1,
		},
		{
			code: outdent`
				import {err} from 'err';
			`,
			output: outdent`
				import {err as error} from 'err';
			`,
			options: customOptions,
			errors: 1,
		},
		{
			code: 'import {err as err} from "err";',
			output: 'import {err as error} from "err";',
			options: customOptions,
			errors: 1,
		},
		{
			code: outdent`
				import {
					bar,
					err,
					buz,
				} from 'foo';
			`,
			output: outdent`
				import {
					bar,
					err as error,
					buz,
				} from 'foo';
			`,
			options: customOptions,
			errors: 1,
		},

		{
			code: outdent`
				import {err as cb} from 'err';
			`,
			output: outdent`
				import {err as callback} from 'err';
			`,
			errors: 1,
		},
		{
			code: outdent`
				const {err: cb} = foo;
			`,
			output: outdent`
				const {err: callback} = foo;
			`,
			errors: 1,
		},

		// Internal import
		{
			code: 'const err = require("../err")',
			output: 'const error = require("../err")',
			errors: 1,
		},
		{
			code: 'const err = require("/err")',
			output: 'const error = require("/err")',
			errors: 1,
		},
		{
			code: 'import err from "./err"',
			output: 'import error from "./err"',
			errors: 1,
		},
		{
			code: 'import err, {foo as bar} from "./err"',
			output: 'import error, {foo as bar} from "./err"',
			errors: 1,
		},
		{
			code: 'import {default as err, foo as bar} from "./err"',
			output: 'import {default as error, foo as bar} from "./err"',
			errors: 1,
		},
		{
			code: 'import * as err from "./err"',
			output: 'import * as error from "./err"',
			errors: 1,
		},
		{
			code: 'import foo, * as err from "./err"',
			output: 'import foo, * as error from "./err"',
			errors: 1,
		},
		{
			code: 'import {err} from "./err"',
			output: 'import {err as error} from "./err"',
			errors: 1,
		},
		{
			code: 'import {default as foo, err} from "./err"',
			output: 'import {default as foo, err as error} from "./err"',
			errors: 1,
		},

		{
			code: outdent`
				let err;
				export {err};
			`,
			output: outdent`
				let error;
				export {error as err};
			`,
			errors: 1,
		},

		{
			code: outdent`
				let err;
				export {err as err};
			`,
			output: outdent`
				let error;
				export {error as err};
			`,
			errors: 1,
		},

		{
			code: 'export const err = {}',
			errors: 1,
		},
		{
			code: 'export let err',
			errors: 1,
		},
		{
			code: 'export var err',
			errors: 1,
		},
		{
			code: 'export function err() {}',
			errors: 1,
		},
		{
			code: 'export class err {}',
			errors: 1,
		},

		{
			code: outdent`
				const err = {};
				export const error = err;
			`,
			output: outdent`
				const error_ = {};
				export const error = error_;
			`,
			errors: 1,
		},

		{
			code: outdent`
				class err {};
				console.log(err);
			`,
			output: outdent`
				class error {};
				console.log(error);
			`,
			errors: 1,
		},

		{
			code: outdent`
				class err {
					constructor() {
						console.log(err);
					}
				};
				console.log(err);
			`,
			output: outdent`
				class error {
					constructor() {
						console.log(error);
					}
				};
				console.log(error);
			`,
			errors: 1,
		},

		{
			code: outdent`
				let foo;
				export {foo as err};
			`,
			options: checkPropertiesOptions,
			errors: 1,
		},
		{
			code: outdent`
				const foo = 1;
				const bar = 2;
				export {foo as e, bar as error};
			`,
			options: checkPropertiesOptions,
			errors: [
				{
					message: 'Please rename the property `e`. Suggested names are: `error`, `event`. A more descriptive name will do too.',
					suggestions: 0,
				},
			],
		},

	],
};
test(importExportTests);

test.typescript({
	testerOptions: {
		languageOptions: {
			globals: {
				document: 'readonly',
				event: 'readonly',
				Response: 'readonly',
			},
		},
	},
	valid: [
		// A replacement that is not a usable identifier is not suggested
		{code: 'const usr = 1; console.log(usr);', options: [{replacements: {usr: {'a-b': true}}}]},
		{code: 'const fast = 1; console.log(fast);', options: [{replacements: {fast: {'2fast': true}}}]},
		// An enum member is a property of the enum, `Foo.err` would not be renamed with it
		outdent`
			enum Foo {
				err,
			}
			console.log(Foo.err);
		`,
		{
			code: outdent`
				enum Foo {
					err,
				}
				console.log(Foo.err);
			`,
			options: [{checkProperties: true}],
		},
		// Vite type declaration
		'interface ImportMetaEnv {}',
		// Node.js environment variables type
		outdent`
			declare namespace NodeJS {
				interface ProcessEnv {
					FILE_PATH: string;
				}
			}
		`,
	],
	invalid: [
		// Types
		...[
			'declare const prop: string;',
			'declare var prop: number;',
			'declare let prop: any;',
			'declare class prop {}',
			'const prop: SomeThing<boolean> = func();',
		].map(code => ({
			code,
			output: code.replace('prop', 'property'),
			errors: 1,
		})),

		// #763
		{
			code: 'const foo = (extraParams?: string) => {}',
			output: 'const foo = (extraParameters?: string) => {}',
			errors: 1,
		},
		{
			code: outdent`
				class ValidationException {
					constructor(private readonly err: JsonRpcErrorLocal) {}

					getError(): JsonRpcErrorLocal {
						return this.err;
					}
				}
			`,
			errors: [{
				message: 'The variable `err` should be named `error`. A more descriptive name will do too.',
				suggestions: [],
			}],
		},
		{
			code: outdent`
				class ValidationException {
					constructor(private err = 123) {}

					getError() {
						return this.err;
					}
				}
			`,
			errors: [{
				message: 'The variable `err` should be named `error`. A more descriptive name will do too.',
				suggestions: [],
			}],
		},
		{
			code: outdent`
				class ValidationException {
					constructor(private readonly e: Error) {}

					getError(): Error {
						return this.e;
					}
				}
			`,
			errors: [{
				message: 'Please rename the variable `e`. Suggested names are: `error`, `event_`. A more descriptive name will do too.',
				suggestions: [],
			}],
		},
		{
			code: outdent`
				function getError(err = 123) {
					return err;
				}
			`,
			output: outdent`
				function getError(error = 123) {
					return error;
				}
			`,
			errors: 1,
		},
		{
			code: String.raw`const foo = (extr\u{61}Params     ?    :    string) => {}`,
			output: 'const foo = (extraParameters     ?    :    string) => {}',
			errors: 1,
		},
		{
			code: 'const isString = (val: unknown) => typeof val === "string"',
			output: 'const isString = (value: unknown) => typeof value === "string"',
			errors: 1,
		},
		{
			code: 'type Callback = (val: unknown) => string',
			output: 'type Callback = (value: unknown) => string',
			errors: 1,
		},
		{
			code: 'type Constructor = new (ctx: object) => object',
			output: 'type Constructor = new (context: object) => object',
			errors: 1,
		},
		{
			code: 'interface Middleware { handle: (ctx: object) => void; }',
			output: 'interface Middleware { handle: (context: object) => void; }',
			errors: 1,
		},
		{
			code: 'declare function middleware(ctx: object): void;',
			output: 'declare function middleware(context: object): void;',
			errors: 1,
		},
		{
			code: 'abstract class Middleware { abstract handle(ctx: object): void; }',
			output: 'abstract class Middleware { abstract handle(context: object): void; }',
			errors: 1,
		},
		{
			code: 'class Middleware { handle = ctx => ctx.body; }',
			output: 'class Middleware { handle = context => context.body; }',
			errors: 1,
		},
		{
			code: 'abstract class Middleware { abstract handle: (ctx: object) => void; }',
			output: 'abstract class Middleware { abstract handle: (context: object) => void; }',
			errors: 1,
		},
		{
			code: 'const isString = (val: unknown): val is string => typeof val === "string"',
			output: 'const isString = (value: unknown): value is string => typeof value === "string"',
			errors: 1,
		},
		{
			code: 'type Predicate = (val: unknown) => val is string',
			output: 'type Predicate = (value: unknown) => value is string',
			errors: 1,
		},
		{
			code: 'interface Predicate { (val: unknown): val is string; }',
			output: 'interface Predicate { (value: unknown): value is string; }',
			errors: 1,
		},
		{
			code: 'interface Predicate { isString(val: unknown): val is string; }',
			output: 'interface Predicate { isString(value: unknown): value is string; }',
			errors: 1,
		},
		{
			code: 'declare function isString(val: unknown): val is string;',
			output: 'declare function isString(value: unknown): value is string;',
			errors: 1,
		},
		{
			code: 'abstract class Predicate { abstract isString(val: unknown): val is string; }',
			output: 'abstract class Predicate { abstract isString(value: unknown): value is string; }',
			errors: 1,
		},
		{
			code: outdent`
				function assertString(val: unknown): asserts val is string {
					if (typeof val !== "string") {
						throw new TypeError();
					}
				}
			`,
			output: outdent`
				function assertString(value: unknown): asserts value is string {
					if (typeof value !== "string") {
						throw new TypeError();
					}
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				function assertValue(val: unknown): asserts val {
					if (!val) {
						throw new TypeError();
					}
				}
			`,
			output: outdent`
				function assertValue(value: unknown): asserts value {
					if (!value) {
						throw new TypeError();
					}
				}
			`,
			errors: 1,
		},
		{
			code: 'type AssertString = (val: unknown) => asserts val is string',
			output: 'type AssertString = (value: unknown) => asserts value is string',
			errors: 1,
		},
		{
			code: 'interface AssertString { (val: unknown): asserts val is string; }',
			output: 'interface AssertString { (value: unknown): asserts value is string; }',
			errors: 1,
		},
		{
			code: 'interface AssertString { assertString(val: unknown): asserts val is string; }',
			output: 'interface AssertString { assertString(value: unknown): asserts value is string; }',
			errors: 1,
		},
		{
			code: 'declare function assertString(val: unknown): asserts val is string;',
			output: 'declare function assertString(value: unknown): asserts value is string;',
			errors: 1,
		},
		{
			code: 'abstract class AssertString { abstract assertString(val: unknown): asserts val is string; }',
			output: 'abstract class AssertString { abstract assertString(value: unknown): asserts value is string; }',
			errors: 1,
		},
		{
			code: 'const isError = (e: unknown): e is Error => e instanceof Error',
			errors: [
				{
					message: 'Please rename the variable `e`. Suggested names are: `error`, `event_`. A more descriptive name will do too.',
					suggestions: createRenameSuggestions([
						['error', 'const isError = (error: unknown): error is Error => error instanceof Error'],
						['event_', 'const isError = (event_: unknown): event_ is Error => event_ instanceof Error'],
					]),
				},
			],
		},
		{
			code: outdent`
				/**
				 * @param val Value.
				 */
				function isString(val: unknown): val is string {
					return typeof val === "string";
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				/**
				 * @param e Value.
				 */
				function isError(e: unknown): e is Error {
					return e instanceof Error;
				}
			`,
			errors: [
				{
					message: 'Please rename the variable `e`. Suggested names are: `error`, `event_`. A more descriptive name will do too.',
					suggestions: [],
				},
			],
		},
		{
			code: outdent`
				/**
				 * @param ctx Koa context.
				 */
				type Middleware = (ctx: object) => void;
			`,
			errors: 1,
		},
		{
			code: outdent`
				/**
				 * @param e Value.
				 */
				type Constructor = new (e: unknown) => object;
			`,
			errors: [
				{
					message: 'Please rename the variable `e`. Suggested names are: `error`, `event_`. A more descriptive name will do too.',
					suggestions: [],
				},
			],
		},
		{
			code: outdent`
				/**
				 * @param ctx Koa context.
				 */
				declare function middleware(ctx: object): void;
			`,
			errors: 1,
		},
		{
			code: outdent`
				interface Middleware {
					/**
					 * @param ctx Koa context.
					 */
					handle: (ctx: object) => void;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				interface Middleware {
					/**
					 * @param ctx Koa context.
					 */
					handle(ctx: object): void;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				type Middleware = {
					/**
					 * @param ctx Koa context.
					 */
					handle: (ctx: object) => void;
				};
			`,
			errors: 1,
		},
		{
			code: outdent`
				abstract class Middleware {
					/**
					 * @param ctx Koa context.
					 */
					abstract handle(ctx: object): void;
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				abstract class Middleware {
					/**
					 * @param ctx Koa context.
					 */
					abstract handle: (ctx: object) => void;
				}
			`,
			errors: 1,
		},

		// #912
		{
			code: outdent`
				interface Prop {
						id: number;
				}

				const Prop: Prop = { id: 1 };

				export default Prop;
			`,
			output: outdent`
				interface Property {
						id: number;
				}

				const Property: Property = { id: 1 };

				export default Property;
			`,
			errors: 1,
		},

		// #1102
		{
			code: 'export type Props = string',
			errors: 1,
		},

		// #347
		{
			code: outdent`
				function onKeyDown(e: KeyboardEvent) {
					if (e.keyCode) {}
				}
			`,
			output: outdent`
				function onKeyDown(event_: KeyboardEvent) {
					if (event_.keyCode) {}
				}
			`,
			options: [
				{
					extendDefaultReplacements: false,
					replacements: {
						e: {
							event: true,
						},
					},
				},
			],
			errors: 1,
		},

		// https://github.com/facebook/relay/blob/597d2a17aa29d401830407b6814a5f8d148f632d/packages/relay-experimental/EntryPointTypes.flow.js#L138
		{
			code: outdent`
				export type PreloadProps<TExtraProps = null> = {}
			`,
			output: outdent`
				export type PreloadProps<TExtraProperties = null> = {}
			`,
			errors: 2,
		},

		// https://github.com/facebook/relay/blob/597d2a17aa29d401830407b6814a5f8d148f632d/packages/relay-experimental/EntryPointTypes.flow.js#L138
		{
			code: outdent`
				export type PreloadProps<TExtraProps = null> = {};
			`,
			output: outdent`
				export type PreloadProps<TExtraProperties = null> = {};
			`,
			errors: 2,
		},

		// TypeScript type references should be autofixed
		{
			code: outdent`
				enum Btn {
					Primary,
				}
				let test: Btn;
			`,
			output: outdent`
				enum Button {
					Primary,
				}
				let test: Button;
			`,
			errors: 1,
		},
		{
			code: outdent`
				class Btn {}
				let test: Btn;
			`,
			output: outdent`
				class Button {}
				let test: Button;
			`,
			errors: 1,
		},
		{
			code: outdent`
				interface Btn {
					id: number;
				}
				let test: Btn;
			`,
			output: outdent`
				interface Button {
					id: number;
				}
				let test: Button;
			`,
			errors: 1,
		},
		{
			code: 'type Btn = {};',
			output: 'type Button = {};',
			errors: 1,
		},
		{
			code: 'interface Btn {}',
			output: 'interface Button {}',
			errors: 1,
		},

		// Exported TypeScript interface/enum should NOT be autofixed
		{
			code: outdent`
				export interface Btn {
					id: number;
				}
				let test: Btn;
			`,
			errors: 1,
		},
		{
			code: outdent`
				export enum Btn {
					Primary,
				}
				let test: Btn;
			`,
			errors: 1,
		},
	],
});

// JSX
test.typescript({
	testerOptions: {
		languageOptions: {
			parserOptions: {
				ecmaFeatures: {
					jsx: true,
				},
			},
		},
	},
	valid: [],
	invalid: [
		// https://github.com/microsoft/fluentui/blob/ead191a8368bf64ecabffce5ea0e02565f449a95/packages/fluentui/docs/src/views/FocusTrapZoneDoc.tsx#L10
		{
			code: outdent`
				import DocPage from '../components/DocPage';
				export default () => (
					<DocPage title="Focus Trap Zone"></DocPage>
				);
			`,
			errors: 1,
		},
	],
});

// Filename
test({
	valid: [
		{
			code: 'foo();',
			filename: 'http-error.js',
		},
		{
			code: 'foo();',
			filename: 'http-err.js',
			options: [{checkFilenames: false}],
		},
		{
			code: 'foo();',
			filename: 'err/http-error.js',
		},
		{
			code: 'foo();',
			filename: 'Мiръ.html',
		},
		{
			code: 'foo();',
			filename: 'e2e.js',
		},
		// Vite type declaration
		{
			code: 'foo();',
			filename: 'vite-env.d.ts',
		},
		// `ignore` option
		{
			code: outdent`
				const e_at_start = 1;
				const end_with_e = 2;
			`,
			filename: 'some.spec.e2e.test.js',
			options: [
				{
					ignore: [
						/^e_/,
						// eslint-disable-next-line prefer-regex-literals
						new RegExp('_e$', 'i'),
						String.raw`\.e2e\.`,
					],
				},
			],
		},
		{
			code: 'foo();',
			filename: 'tsconfig.lib.json',
			options: [
				{
					ignore: [
						/tsconfig\.lib$/,
					],
				},
			],
		},
		{
			// A `g` flag makes `RegExp#test()` stateful, every name must still be ignored
			code: outdent`
				const e_at_start = 1;
				const end_with_e = 2;
			`,
			filename: 'index.js',
			options: [{ignore: [/^e_/g, /_e$/g]}],
		},
	],
	invalid: [
		{
			code: 'foo();',
			filename: 'err/http-err.js',
			errors: 1,
		},
		{
			code: 'foo();',
			filename: 'http-err.js',
			errors: 1,
		},
		{
			code: 'foo();',
			filename: '/path/to/doc/__prev-Attr$1Err__.conf.js',
			errors: createErrors('The filename `__prev-Attr$1Err__.conf.js` should be named `__previous-Attribute$1Error__.config.js`. A more descriptive name will do too.'),
		},
		{
			code: 'foo();',
			filename: '.http.err.js',
			errors: createErrors('The filename `.http.err.js` should be named `.http.error.js`. A more descriptive name will do too.'),
		},
		{
			code: 'foo();',
			filename: 'e.js',
			errors: [
				{
					message: 'Please rename the filename `e.js`. Suggested names are: `error.js`, `event.js`. A more descriptive name will do too.',
					suggestions: 0,
				},
			],
		},
		{
			code: 'foo();',
			filename: 'c.js',
			options: extendedOptions,
			errors: createErrors('The filename `c.js` should be named `custom.js`. A more descriptive name will do too.'),
		},
		{
			code: 'foo();',
			filename: 'cb.js',
			options: extendedOptions,
			errors: createErrors('The filename `cb.js` should be named `circuitBreacker.js`. A more descriptive name will do too.'),
		},
		// `ignore` option
		{
			code: outdent`
				const e_at_start = 1;
				const end_with_e = 2;
			`,
			filename: 'some.spec.e2e.test.js',
			errors: [
				{
					message: 'Please rename the variable `e_at_start`. Suggested names are: `error_at_start`, `event_at_start`. A more descriptive name will do too.',
					suggestions: 2,
				},
				{
					message: 'Please rename the variable `end_with_e`. Suggested names are: `end_with_error`, `end_with_event`. A more descriptive name will do too.',
					suggestions: 2,
				},
			],
		},
		{
			code: 'foo();',
			filename: 'tsconfig.lib.json',
			options: [
				{
					ignore: [
						/tsconfig\.lib\.json$/,
					],
				},
			],
			errors: createErrors('The filename `tsconfig.lib.json` should be named `tsconfig.library.json`. A more descriptive name will do too.'),
		},
	],
});

test.vue({
	valid: [],
	invalid: [
		{
			code: outdent`
				<template>
					<button @click="goToPrev"/>
				</template>
				<script setup>
				const goToPrev = () => {}
				</script>
			`,
			errors: 1,
		},
		{
			code: outdent`
				<template><button/></template>
				<script setup>
				const goToPrev = () => {}
				</script>
			`,
			output: outdent`
				<template><button/></template>
				<script setup>
				const goToPrevious = () => {}
				</script>
			`,
			errors: 1,
		},
	],
});

test.snapshot({
	valid: [languages.json, languages.jsonc, languages.json5].flatMap(language => [
		{code: '{"btn": "err"}'},
		{code: '{"button": "btn"}', options: [{checkProperties: true}]},
		{code: '{"btn": 1}', options: [{checkProperties: true, allowList: {btn: true}}]},
	].map(testCase => ({...testCase, language}))),
	invalid: [languages.json, languages.jsonc, languages.json5].flatMap(language => [
		'{"btn": 1}',
		'{"btn-group": {"err": 1}}',
		String.raw`{"b\u0074n": 1}`,
	].map(code => ({code, language, options: [{checkProperties: true}]}))),
});

test.snapshot({
	valid: [
		{code: '.button { --button: red; }'},
		{code: '.btn {}', options: [{checkVariables: false}]},
		{code: '.btn {}', options: [{allowList: {btn: true}}]},
		{code: 'a { color: red; content: "btn"; }'},
	].map(testCase => ({...testCase, language: languages.css})),
	invalid: [
		'.btn {}',
		'#btn-group {}',
		'a { --btn: var(--err); }',
		'@keyframes btn {}',
		'@layer btn {}',
		'@media (--btn) {}',
		'a { container: btn / inline-size; }',
	].map(code => ({code, language: languages.css})),
});

test.snapshot({
	valid: [],
	invalid: [{code: '{btn: 1}', language: languages.json5, options: [{checkProperties: true}]}],
});

test.snapshot({
	valid: [
		{code: '.btn {}', language: languages.css, options: [{ignore: ['^btn$']}]},
		{code: 'a { --btn: 1; }', language: languages.css, options: [{allowList: {'--btn': true}}]},
		{code: '.btn { color: red; }', language: languages.css, options: [{extendDefaultReplacements: false}]},
		{
			code: '{}', language: languages.json, filename: 'btn.json', options: [{checkFilenames: false}],
		},
	],
	invalid: [
		{code: '{}', language: languages.json, filename: 'btn.json'},
		{code: 'a {}', language: languages.css, filename: 'btn.css'},
		{code: '.widget {}', language: languages.css, options: [{extendDefaultReplacements: false, replacements: {widget: {component: true}}}]},
	],
});

test.snapshot({
	valid: [
		{code: 'btn: err', language: languages.yaml},
		{code: 'button: btn\n123: err\n? [btn, err]\n: value', language: languages.yaml, options: [{checkProperties: true}]},
		{code: 'btn = "err"', language: languages.toml},
		{code: 'button = "btn"', language: languages.toml, options: [{checkProperties: true}]},
		{code: '<div id="button" class="error button-group" title="btn"></div>', language: languages.html},
		{code: '<div id="btn" class="err"></div>', language: languages.html, options: [{checkVariables: false}]},
		{code: '<div class="btn"></div>', language: languages.html, options: [{allowList: {btn: true}}]},
		{code: '<div id="prefix-{{btn}}" class="{{btn}}"></div>', language: languages.html},
		{code: '<div class="<%= btn %>"></div>', language: languages.html},
	],
	invalid: [
		{code: 'btn: 1\nnested: {err: 2}\n"b\\u0074n-group": 3', language: languages.yaml, options: [{checkProperties: true}]},
		{code: '[btn."err-group"]\n"b\\u0074n".args = "btn"', language: languages.toml, options: [{checkProperties: true}]},
		{code: '[[btn]]\nvalue = {err = 1}', language: languages.toml, options: [{checkProperties: true}]},
		{code: '<div id="btn" class="good err-group\targs"></div>', language: languages.html},
		{code: '<div ID=btn CLASS="b&#116;n&#32;err"></div>', language: languages.html},
	],
});

test.snapshot({
	valid: [
		{code: 'a { animation-name: button, "error", none; }'},
		{code: 'a { animation: btn 1s; }'},
		{code: 'a { animation-name: btn; }', options: [{checkVariables: false}]},
	].map(testCase => ({...testCase, language: languages.css})),
	invalid: [
		'a { animation-name: btn; }',
		'a { animation-name: btn, "err"; }',
		String.raw`a { animation-name: b\74 n; }`,
		'a { -webkit-animation-name: "btn"; }',
	].map(code => ({code, language: languages.css})),
});

test({
	valid: ['markdown/commonmark', 'markdown/gfm'].flatMap(language => [
		{code: '# Markdown filename', filename: 'error.md'},
		{code: '# Markdown filename', filename: 'err.md', options: [{checkFilenames: false}]},
	].map(testCase => ({...testCase, language, plugins: languages.markdown.plugins}))),
	invalid: ['markdown/commonmark', 'markdown/gfm'].map(language => ({
		code: '# Markdown filename',
		filename: 'err.md',
		language,
		plugins: languages.markdown.plugins,
		errors: [{message: 'The filename `err.md` should be named `error.md`. A more descriptive name will do too.'}],
	})),
});

test.snapshot({
	valid: [
		'error: 1',
		'err: 1',
		'value: \'err\'',
	].map(testCase => ({language: languages.soml, ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
	invalid: [
		{code: 'err: 1', options: [{checkProperties: true}]},
		{code: 'settings: {cb: 1}', options: [{checkProperties: true}]},
		{code: '\'err\': {opts: 1}', options: [{checkProperties: true}]},
		{code: 'value: 1', filename: 'err.soml'},
		{code: String.raw`settings: {"\u{65}rr": 1}`, options: [{checkProperties: true}]},
	].map(testCase => ({language: languages.soml, ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
});

test({
	valid: [
		'const cb = require(`package`); cb();',
		'const cb = require(`pack\\u0061ge`); cb();',
		{code: 'const cb = require(`./file`); cb();', options: [{checkDefaultAndNamespaceImports: false}]},
		{code: 'const cb = require(`.\\u002ffile`); cb();', options: [{checkDefaultAndNamespaceImports: false}]},
	],
	invalid: [{
		code: 'const cb = require(`.\\u002ffile`); cb();',
		output: 'const callback = require(`.\\u002ffile`); callback();',
		errors: 1,
	}],
});
