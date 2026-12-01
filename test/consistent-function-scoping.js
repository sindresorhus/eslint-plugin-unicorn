import nodeTest from 'node:test';
import {Linter} from 'eslint';
import outdent from 'outdent';
import {getTester} from './utils/test.js';

const {test, rule} = getTester(import.meta);

const MESSAGE_ID = 'consistent-function-scoping';

nodeTest('checks a local binding once even when many references resolve to it', t => {
	let scopeReads = 0;
	const referenceCount = 100;
	const code = [
		'function outer() {',
		'function inner() {',
		'const value = 1;',
		...Array.from({length: referenceCount}, () => 'consume(value);'),
		'}',
		'inner();',
		'}',
	].join('\n');
	const instrumentReferences = {
		create(context) {
			return {
				Program() {
					const scope = context.sourceCode.scopeManager.scopes.find(scope => scope.set.has('value'));
					for (const reference of scope.set.get('value').references) {
						const {from} = reference;
						Object.defineProperty(reference, 'from', {
							get() {
								scopeReads++;
								return from;
							},
						});
					}
				},
			};
		},
	};
	const messages = new Linter().verify(code, {
		plugins: {test: {rules: {instrument: instrumentReferences, [MESSAGE_ID]: rule}}},
		rules: {'test/instrument': 'error', [`test/${MESSAGE_ID}`]: 'error'},
	});

	t.assert.deepStrictEqual(messages.map(({messageId, line}) => [messageId, line]), [[MESSAGE_ID, 2]]);
	t.assert.ok(scopeReads < 5 * referenceCount, `Read ${scopeReads} reference scopes.`);
});

test({
	valid: [
		'function outer() { const secret = 1; function inner() { return eval("secret"); } return inner(); }',
		'function outer() { const secret = 1; function inner(value = eval("secret")) { return value; } return inner(); }',
	],
	invalid: [],
});

const createError = (functionNameWithKind, loc) => ({
	messageId: MESSAGE_ID,
	data: {
		functionNameWithKind,
	},
	...loc,
});

test({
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
		outdent`
			function doFoo(foo) {
				return foo;
			}
		`,
		outdent`
			function doFoo(foo) {
				return bar;
			}
		`,
		outdent`
			const doFoo = function() {};
		`,
		outdent`
			const doFoo = foo => foo;
		`,
		outdent`
			foo => foo;
		`,
		outdent`
			function doFoo(foo) {
				function doBar(bar) {
					return foo + bar;
				}
				return foo;
			}
		`,
		outdent`
			const doFoo = function(foo) {
				function doBar(bar) {
					return foo + bar;
				}
				return foo;
			};
		`,
		outdent`
			const doFoo = function(foo) {
				const doBar = function(bar) {
					return foo + bar;
				};
				return foo;
			};
		`,
		outdent`
			function doFoo(foo) {
				const doBar = function(bar) {
					return foo + bar;
				};
				return foo;
			}
		`,
		outdent`
			function doFoo(foo) {
				function doBar(bar) {
					return foo + bar;
				}
			}
		`,
		outdent`
			function doFoo(foo = 'foo') {
				function doBar(bar) {
					return foo + bar;
				}
			}
		`,
		outdent`
			function doFoo() {
				const foo = 'foo';
				function doBar(bar) {
					return foo + bar;
				}
				return foo;
			}
		`,
		outdent`
			function doFoo(foo) {
				function doBar(bar) {
					function doZaz(zaz) {
						return foo + bar + zaz;
					}
					return bar;
				}
				return foo;
			}
		`,
		outdent`
			for (let foo = 0; foo < 1; foo++) {
				function doBar(bar) {
					return bar + foo;
				}
			}
		`,
		// #792
		outdent`
			export const myMap = new Map();

			for (const value of values) {
				const regexp = new RegExp(\`^\${value}\\\\/?$\`);
				const match = href => regexp.test(href);

				myMap.set(value, {value, regexp, match});
			}
		`,
		outdent`
			function doFoo(values) {
				for (const value in values) {
					const foo = 1;
					const match = () => foo;
				}
			}
		`,
		outdent`
			function doFoo() {
				for (let index = 0; index < 9; index++) {
					const foo = 1;
					const match = () => foo;
				}
			}
		`,
		outdent`
			function doFoo() {
				while (condition) {
					const foo = 1;
					const match = () => foo;
				}
			}
		`,
		outdent`
			function doFoo() {
				do {
					const foo = 1;
					const match = () => foo;
				} while (condition);
			}
		`,
		outdent`
			function doFoo() {
				for (;;) {
					{
						const foo = 1;
						const match = () => foo;
					}
				}
			}
		`,
		outdent`
			function doFoo() {
				for (;;) {
					const foo = 1;
					{
						const match = () => foo;
					}
				}
			}
		`,
		outdent`
			function doFoo() {
				for (;;) {
					{
						const foo = 1;
						{
							const match = () => foo;
						}
					}
				}
			}
		`,
		outdent`
			function doFoo() {
				for (;;) {
					const foo = 1;
					{
						{
							const match = () => foo;
						}
					}
				}
			}
		`,
		outdent`
			function doFoo(values) {
				for (const value of values) {
					{
						const match = () => value;
					}
				}
			}
		`,
		outdent`
			let foo = 0;
			function doFoo() {
				foo = 1;
				function doBar(bar) {
					return foo + bar;
				}
				return foo;
			}
		`,
		outdent`
			const doFoo = foo => {
				return foo;
			}
		`,
		outdent`
			const doFoo =
				foo =>
				bar =>
				foo + bar;
		`,
		outdent`
			const doFoo = foo => {
				const doBar = bar => {
					return foo + bar;
				}
				return foo;
			}
		`,
		outdent`
			function doFoo() {
				{
					const foo = 'foo';
					function doBar(bar) {
						return bar + foo;
					}
				}
			}
		`,
		outdent`
			function doFoo(foo) {
				{
					function doBar(bar) {
						return bar;
					}
				}
				return foo;
			}
		`,
		outdent`
			function doFoo(foo) {
				function doBar(bar) {
					foo.bar = bar;
				}
				function doZaz(zaz) {
					doBar(zaz);
				}

				doZaz('zaz');
			};
		`,
		outdent`
			function doFoo() {
				return function doBar() {};
			}
		`,
		outdent`
			function doFoo(Foo) {
				function doBar() {
					return new Foo();
				}
				return doBar;
			};
		`,
		outdent`
			function doFoo(FooComponent) {
				return <FooComponent />;
			}
		`,
		outdent`
			function doFoo(FooComponent) {
				function Bar() {
					return <FooComponent />;
				}
				return Bar;
			};
		`,
		outdent`
			const foo = <JSX/>;
		`,
		outdent`
			function foo() {
				function bar() {
					return <JSX a={foo()}/>;
				}
			}
		`,
		outdent`
			function doFoo(Components) {
				function Bar() {
					return <Components.Foo />;
				}
				return Bar;
			}
		`,
		// `this`
		outdent`
			function doFoo(Foo) {
				const doBar = () => this;
				return doBar();
			};
		`,
		outdent`
			function doFoo(Foo) {
				const doBar = () => () => this;
				return doBar();
			};
		`,
		outdent`
			function doFoo(Foo) {
				const doBar = () => () => () => this;
				return doBar();
			};
		`,
		outdent`
			function doFoo(Foo) {
				const doBar = (value = this) => value;
				return doBar();
			};
		`,
		outdent`
			function doFoo(Foo) {
				const doBar = () => class C {
					[this.x]() {}
				};
				return doBar();
			};
		`,
		// `arguments`
		outdent`
			function doFoo(Foo) {
				const doBar = () => arguments;
				return doBar();
			};
		`,
		// React Hooks
		outdent`
			useEffect(() => {
				function foo() {}
			}, [])
		`,
		outdent`
			React.useEffect(() => {
				function foo() {}
			}, [])
		`,
		// IIFE
		outdent`
			(function() {
				function bar() {}
			})();
		`,
		outdent`
			(function() {
				function bar() {}
			}());
		`,
		outdent`
			!function() {
				function bar() {}
			}();
		`,
		outdent`
			(() => {
				function bar() {}
			})();
		`,
		outdent`
			(async function() {
				function bar() {}
			})();
		`,
		outdent`
			(async function * () {
				function bar() {}
			})();
		`,
		outdent`
			function doFoo() {
				const doBar = (function(bar) {
					return bar;
				})();
			}
		`,
		// #391
		outdent`
			const enrichErrors = (packageName, cliArgs, f) => async (...args) => {
				try {
					return await f(...args);
				} catch (error) {
					error.packageName = packageName;
					error.cliArgs = cliArgs;
					throw error;
				}
			};
		`,
		// #391 comment https://github.com/sindresorhus/eslint-plugin-unicorn/issues/391#issuecomment-536916771
		outdent`
			export const canStepForward = ([X, Y]) => ([x, y]) => direction => {
				switch (direction) {
					case 0:
						return y !== 0
					case 1:
						return x !== X - 1
					case 2:
						return y !== Y - 1
					case 3:
						return x !== 0
					default:
						throw new Error('unknown direction')
				}
			}
		`,
		// #374
		outdent`
			'use strict';

			module.exports = function recordErrors(eventEmitter, stateArgument) {
				const stateVariable = stateArgument;
				function onError(error) {
					stateVariable.inputError = error;
				}
				eventEmitter.once('error', onError);
			};
		`,
		// #375
		outdent`
			module.exports = function recordErrors(eventEmitter, stateArgument) {
				function onError(error) {
					stateArgument.inputError = error;
				}
				function onError2(error) {
					onError(error);
				}

				eventEmitter.once('error', onError2);
			};
		`,
		// #586
		outdent`
			function outer(stream) {
				let content;

				function inner() {
					process.stdout.write(content);
				}

				inner();
			}
		`,
		// #931 - valid cases: arrow functions that capture variables from outer scope
		outdent`
			function createHandler(config) {
				return (event) => {
					return config.handle(event);
				};
			}
		`,
		outdent`
			export function middleware(store) {
				return next => action => {
					store.dispatch(action);
					return next(action);
				};
			}
		`,
		outdent`
			function createThunk(type) {
				return (dispatch) => dispatch({ type });
			}
		`,
		// #805 - Jest mock factories cannot reference out-of-scope variables.
		'jest.mock("next/dynamic", () => () => "dynamic-drawer");',
		outdent`
			jest.mock("module", () => {
				function createMock() {
					return "mock";
				}

				return createMock;
			});
		`,
		outdent`
			jest.mock("module", function() {
				function createMock() {
					return "mock";
				}

				return createMock;
			});
		`,
		outdent`
			jest.mock("module", () => ({
				default: function MockComponent() {
					const createMock = () => "mock";
					return createMock();
				},
			}));
		`,
		// Should ignore functions inside arrow functions
		{
			code: outdent`
				function outer () {
					const inner = () => {}
				}
			`,
			options: [{checkArrowFunctions: false}],
		},
		// `super` and `new.target` are lexical to the enclosing function, like `this`
		outdent`
			class A extends B {
				m() {
					return () => super.method();
				}
			}
		`,
		outdent`
			function F() {
				return () => new.target;
			}
		`,
		outdent`
			function F() {
				return () => {
					doFoo();
					return new.target;
				};
			}
		`,
	],
	invalid: [
		{
			code: outdent`
				function doFoo(foo) {
					function doBar(bar) {
						return bar;
					}
					return foo;
				}
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				function doFoo() {
					const foo = 'foo';
					function doBar(bar) {
						return bar;
					}
					return foo;
				}
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				function doFoo() {
					function doBar(bar) {
						return bar;
					}
				}
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				const doFoo = function() {
					function doBar(bar) {
						return bar;
					}
				};
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				const doFoo = function() {
					const doBar = function(bar) {
						return bar;
					};
				};
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				function doFoo() {
					const doBar = function(bar) {
						return bar;
					};
				}
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				function doFoo() {
					const doBar = function(bar) {
						return bar;
					};
					doBar();
				}
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				const doFoo = () => {
					const doBar = bar => {
						return bar;
					}
				}
			`,
			errors: [createError('arrow function \'doBar\'')],
		},
		// `this`
		{
			code: outdent`
				function doFoo(Foo) {
					function doBar() {
						return this;
					}
					return doBar();
				};
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				function doFoo(Foo) {
					const doBar = () => (function() {return this})();
					return doBar();
				};
			`,
			errors: [createError('arrow function \'doBar\'')],
		},
		{
			code: outdent`
				function doFoo(Foo) {
					const doBar = () => (function() {return () => this})();
					return doBar();
				};
			`,
			errors: [createError('arrow function \'doBar\'')],
		},
		// `arguments`
		{
			code: outdent`
				function doFoo(Foo) {
					function doBar() {
						return arguments;
					}
					return doBar();
				};
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				function doFoo(Foo) {
					const doBar = () => (function() {return arguments})();
					return doBar();
				};
			`,
			errors: [createError('arrow function \'doBar\'')],
		},
		{
			code: outdent`
				function doFoo(foo) {
					function doBar(bar) {
						return doBar(bar);
					}
					return foo;
				}
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				function doFoo(foo) {
					function doBar(bar) {
						return bar;
					}
					return doBar;
				}
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				function doFoo() {
					function doBar() {}
				}
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				function doFoo(foo) {
					{
						{
							function doBar(bar) {
								return bar;
							}
						}
					}
					return foo;
				}
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				{
					{
						function doBar(bar) {
							return bar;
						}
					}
				}
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				for (let foo = 0; foo < 1; foo++) {
					function doBar(bar) {
						return bar;
					}
				}
			`,
			errors: [createError('function \'doBar\'')],
		},
		{
			code: outdent`
				for (const value of values) {
					const match = () => true;

					console.log(value, match);
				}
			`,
			errors: [createError('arrow function \'match\'')],
		},
		{
			code: outdent`
				while (condition) {
					const match = () => true;

					console.log(match);
				}
			`,
			errors: [createError('arrow function \'match\'')],
		},
		{
			code: outdent`
				for (;;) {
					const match = () => true;

					console.log(match);
				}
			`,
			errors: [createError('arrow function \'match\'')],
		},
		{
			code: outdent`
				do {
					const match = () => true;

					console.log(match);
				} while (condition);
			`,
			errors: [createError('arrow function \'match\'')],
		},
		{
			code: outdent`
				for (;;) {
					{
						const match = () => true;

						console.log(match);
					}
				}
			`,
			errors: [createError('arrow function \'match\'')],
		},
		// Function kinds and names, loc
		{
			code: 'function foo() { function bar() {} }',
			errors: [
				createError('function \'bar\'', {
					line: 1,
					column: 18,
					endLine: 1,
					endColumn: 30,
				}),
			],
		},
		{
			code: 'function foo() { async function bar() {} }',
			errors: [
				createError('async function \'bar\'', {
					line: 1,
					column: 18,
					endLine: 1,
					endColumn: 36,
				}),
			],
		},
		{
			code: 'function foo() { function* bar() {} }',
			errors: [
				createError('generator function \'bar\'', {
					line: 1,
					column: 18,
					endLine: 1,
					endColumn: 31,
				}),
			],
		},
		{
			code: 'function foo() { async function* bar() {} }',
			errors: [
				createError('async generator function \'bar\'', {
					line: 1,
					column: 18,
					endLine: 1,
					endColumn: 37,
				}),
			],
		},
		{
			code: 'function foo() { const bar = () => {} }',
			errors: [
				createError('arrow function \'bar\'', {
					line: 1,
					column: 33,
					endLine: 1,
					endColumn: 35,
				}),
			],
		},
		{
			code: 'const doFoo = () => bar => bar;',
			errors: [
				createError('arrow function', {
					line: 1,
					column: 25,
					endLine: 1,
					endColumn: 27,
				}),
			],
		},
		{
			code: 'function foo() { const bar = async () => {} }',
			errors: [
				createError('async arrow function \'bar\'', {
					line: 1,
					column: 39,
					endLine: 1,
					endColumn: 41,
				}),
			],
		},
		// Actual message
		{
			code: 'function foo() { async function* baz() {} }',
			errors: [{
				message: 'Move async generator function \'baz\' to the outer scope.',
			}],
		},
		// React Hooks
		{
			code: outdent`
				useEffect(() => {
					function foo() {
						function bar() {
						}
					}
				}, [])
			`,
			errors: [createError('function \'bar\'')],
		},
		{
			code: outdent`
				NotReact.useEffect(() => {
					function foo() {}
				}, [])
			`,
			errors: [createError('function \'foo\'')],
		},
		// IIFE
		{
			code: outdent`
				(function() {
					function foo() {
						function bar() {
						}
					}
				})();
			`,
			errors: [createError('function \'bar\'')],
		},
		// #770
		{
			code: outdent`
				process.nextTick(() => {
					function returnsZero() {
						return true;
					}
					process.exitCode = returnsZero();
				});
			`,
			errors: [createError('function \'returnsZero\'')],
		},
		{
			code: outdent`
				foo(
					// This is not IIFE
					function() {
						function bar() {
						}
					},
					// This is IIFE
					(function() {
						function baz() {
						}
					})(),
				)
			`,
			errors: [createError('function \'bar\'')],
		},
		{
			code: outdent`
				// This is IIFE
				(function() {
					function bar() {
					}
				})(
					// This is not IIFE
					function() {
						function baz() {
						}
					},
				)
			`,
			errors: [createError('function \'baz\'')],
		},
		{
			code: outdent`
				function Foo() {
					const Bar = <div />
					function doBaz() {
						return 42
					}
					return <div>{ doBaz() }</div>
				}
			`,
			errors: [createError('function \'doBaz\'')],
		},
		{
			code: outdent`
				function Foo() {
					function Bar () {
						return <div />
					}
					return <div>{ Bar() }</div>
				}
			`,
			errors: [createError('function \'Bar\'')],
		},
		{
			code: outdent`
				function foo() {
					function bar() {
						return <JSX/>;
					}
				}
			`,
			errors: [createError('function \'bar\'')],
		},
		// Lowercase JSX tags are intrinsic elements, not references.
		{
			code: outdent`
				function foo(foo) {
					function bar() {
						return <foo />;
					}
				}
			`,
			errors: [createError('function \'bar\'')],
		},
		{
			code: outdent`
				function Foo() {
					function Bar () {
						return <div />
					}
					function doBaz() {
						return 42
					}
					return <div>{ doBaz() }</div>
				}
			`,
			errors: [
				createError('function \'Bar\''),
				createError('function \'doBaz\''),
			],
		},
		// JSX
		{
			code: outdent`
				function fn1() {
					function a() {
						return <JSX a={b()}/>;
					}
					function b() {}
					function c() {}
				}
				function fn2() {
					function foo() {}
				}
			`,
			errors: ['b', 'c', 'foo'].map(functionName => createError(`function '${functionName}'`)),
		},
		// Should check functions inside arrow functions
		{
			code: outdent`
				const outer = () => {
					function inner() {}
				}
			`,
			errors: [createError('function \'inner\'')],
			options: [{checkArrowFunctions: false}],
		},
		// #931 - arrow functions returned from function declarations should be flagged
		{
			code: outdent`
				export function someAction() {
					return (dispatch) => dispatch({ type: 'SOME_TYPE' });
				}
			`,
			errors: [createError('arrow function')],
		},
		{
			code: outdent`
				function outer() {
					return bar => bar;
				}
			`,
			errors: [createError('arrow function')],
		},
		{
			code: 'jest.doMock("module", () => () => "mock");',
			errors: [createError('arrow function')],
		},
		{
			code: outdent`
				jest.doMock("module", () => {
					function createMock() {}
					return createMock;
				});
			`,
			errors: [createError('function \'createMock\'')],
		},
		...['vi.mock("module", () => () => 1);', 'vi.hoisted(() => () => 1);'].map(call => ({
			code: outdent`
				function outer() {
					function setup() {
						${call}
						function sibling() {}
					}
				}
			`,
			errors: [createError('function \'setup\''), createError('function \'sibling\'')],
		})),
		{
			code: outdent`
				const outer = function() {
					return bar => bar;
				};
			`,
			errors: [createError('arrow function')],
		},
		{
			code: outdent`
				export function thunk() {
					return async (dispatch, getState) => {
						return dispatch({ type: 'ACTION' });
					};
				}
			`,
			errors: [createError('async arrow function')],
		},
		{
			code: outdent`
				function middleware() {
					return next => action => {
						return next(action);
					};
				}
			`,
			errors: [
				createError('arrow function'),
				createError('arrow function'),
			],
		},
		{
			code: outdent`
				const doFoo = () => {
					return bar => bar;
				}
			`,
			errors: [createError('arrow function')],
		},
		// Additional test cases for edge cases
		{
			code: outdent`
				class TestClass {
					method() {
						return x => x * 2;
					}
				}
			`,
			errors: [createError('arrow function')],
		},
		{
			code: outdent`
				const obj = {
					method() {
						return y => y + 1;
					}
				};
			`,
			errors: [createError('arrow function')],
		},
		{
			code: outdent`
				export default function() {
					return z => z.toString();
				}
			`,
			errors: [createError('arrow function')],
		},
		// Moving the function one level out, out of the loop, keeps the capture
		{
			code: outdent`
				function processItems(items) {
					const threshold = 10;
					for (const item of items) {
						function check() {
							return threshold > 5;
						}

						use(check);
					}
				}
			`,
			errors: [createError('function \'check\'')],
		},
		{
			code: outdent`
				function processItems(items) {
					for (const item of items) {
						const threshold = 10;
						while (item.pending) {
							function check() {
								return threshold > 5;
							}

							use(check);
						}
					}
				}
			`,
			errors: [createError('function \'check\'')],
		},
	],
});

// #3902 - Vitest factories run before the module's top-level code.
test.snapshot({
	valid: [
		outdent`
			import {vi} from 'vitest';

			vi.mock('./foo.js', () => {
				const create = () => 1;
				return {create};
			});
		`,
		outdent`
			import {vi} from 'vitest';

			export const mocks = vi.hoisted(() => {
				const create = () => 1;
				return {create};
			});
		`,
		...['vi.mock("module", ', 'vi.hoisted('].flatMap(call => [
			'() => () => 1',
			outdent`
				function() {
					function create() {
						return 1;
					}

					return {create};
				}
			`,
			outdent`
				async () => {
					const create = async () => 1;
					return {create};
				}
			`,
			outdent`
				() => ({
					default: function MockComponent() {
						const create = () => 1;
						return create();
					},
				})
			`,
		].map(factory => `${call}${factory});`)),
		outdent`
			vi.mock(import('./foo.js'), () => {
				const create = () => 1;
				return {create};
			});
		`,
	],
	invalid: [
		'vi.doMock("module", () => () => 1);',
		'other.mock("module", () => () => 1);',
		'other.hoisted(() => () => 1);',
		'vi.mock(() => () => 1);',
		'vi.hoisted("module", () => () => 1);',
	],
});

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
	valid: [
		{
			code: outdent`
				function doFoo(FooComponent) {
					function Bar() {
						return <FooComponent />;
					}
					return Bar;
				}
			`,
			filename: 'index.tsx',
		},
	],
	invalid: [],
});

test.typescript({
	valid: [
		'vi.mock<typeof import("./foo.js")>("./foo.js", () => { const create = (): number => 1; return {create}; });',
		'vi.hoisted<{create: () => number}>(() => { const create = (): number => 1; return {create}; });',
		...['jest.mock("module", ', 'vi.mock("module", ', 'vi.hoisted('].flatMap(call =>
			['as', 'satisfies'].map(operator => `${call}(() => { const create = () => 1; return {create}; }) ${operator} () => unknown);`)),
		// #372
		outdent`
			type Data<T> = T extends 'error' ? Error : Record<string, unknown> | unknown[]

			type Method = 'info' | 'error'

			export function createLogger(name: string) {
					// Two lint errors are on the next line.
					const log = <T extends Method>(method: T) => (data: Data<T>) => {
							try {
									// eslint-disable-next-line no-console
									console[method](JSON.stringify({ name, data }))
							} catch (error) {
									console.error(error)
							}
					}

					return {
							info: log('info'),
							error: log('error'),
					}
			}
		`,
		// #372 comment https://github.com/sindresorhus/eslint-plugin-unicorn/issues/372#issuecomment-546915612
		outdent`
			test('it works', async function(assert) {
				function assertHeader(assertions) {
					for (const [key, value] of Object.entries(assertions)) {
						assert.strictEqual(
							native[key],
							value
						);
					}
				}

				// ...
			});
		`,
		// #372 comment https://github.com/sindresorhus/eslint-plugin-unicorn/issues/372#issuecomment-546915612
		outdent`
			export function a(x: number) {
				const b = (y: number) => (z: number): number => x + y + z;
				return b(1)(2);
			}
		`,
		outdent`
			export const foo = (foos: readonly string[]): void => {
				for (const blockScopedConstant of foos) {
					const fineClosure = (): void => {
						console.log(blockScopedConstant);
					};
					const sameBlockScopedConstant = blockScopedConstant;

					const sameBlockClosure = (): void => {
						console.log(sameBlockScopedConstant);
					};
				}
			};
		`,
		// #2088
		outdent`
			class Foo {
				public bar = new FinalizationRegistry(() => {
					console.log(this);
				})
			}
		`,
		// #2088
		outdent`
			function foo(this: unknown) {
				const bar = () => console.log(this);
				return [].map(() => bar);
			}
		`,
	],
	invalid: [
		{
			code: 'vi.doMock("module", (() => () => 1) as () => unknown);',
			errors: [createError('arrow function')],
		},
		{
			code: 'vi.mock("module", {get spy() { const shouldSpy = () => true; return shouldSpy(); }} as {spy: boolean});',
			errors: [createError('arrow function \'shouldSpy\'')],
		},
	],
});

test.snapshot({
	valid: [],
	invalid: [
		outdent`
			function foo() {
				function bar() {}
			}
		`,
		outdent`
			function foo() {
				async function bar() {}
			}
		`,
		outdent`
			function foo() {
				function * bar() {}
			}
		`,
		outdent`
			function foo() {
				async function * bar() {}
			}
		`,
		outdent`
			function foo() {
				const bar = () => {}
			}
		`,
		'const doFoo = () => bar => bar;',
		outdent`
			function foo() {
				const bar = async () => {}
			}
		`,
		outdent`
			function doFoo() {
				const doBar = function(bar) {
					return bar;
				};
			}
		`,
	],
});
