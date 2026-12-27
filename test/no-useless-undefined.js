import {test as nodeTest} from 'node:test';
import {Linter} from 'eslint';
import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {rule, test} = getTester(import.meta);

const messageId = 'no-useless-undefined';
const suggestionMessageId = 'no-useless-undefined/suggestion';

const errors = [{messageId}];
const errorsWithSuggestion = output => [{
	messageId,
	suggestions: [{messageId: suggestionMessageId, output}],
}];
const errorsWithoutSuggestion = [{
	messageId,
	suggestions: [],
}];
const optionsIgnoreArguments = [{checkArguments: false}];
const optionsIgnoreArrowFunctionBody = [{checkArrowFunctionBody: false}];

const typeAware = (code, filename = 'file.ts') => ({
	code,
	filename,
	languageOptions: {
		parser: parsers.typescript,
		parserOptions: {projectService: {allowDefaultProject: ['*.ts', '*.js']}},
	},
});

const mixedReturns = 'function foo(x: boolean) { if (x) { return undefined; } return 1; }';

test({
	valid: [
		{code: mixedReturns, filename: 'file.ts', languageOptions: {parser: parsers.typescript}},
		typeAware('// @ts-check\nfunction foo(x) { if (x) { return undefined; } return 1; }', 'file.js'),
		typeAware('function foo() { return undefined; }'),
		typeAware('function foo(x: boolean) { if (x) { return undefined; } return undefined; }'),
		typeAware('function foo(x: boolean) { if (x) { return undefined; } return foo(true); }'),
		typeAware('async function foo(x: boolean) { if (x) { return undefined; } return await foo(true); }'),
		typeAware('function foo(x: true): number | undefined; function foo(x: boolean) { return undefined; }'),
		typeAware('const foo: () => number | undefined = () => { return undefined; };'),
		typeAware('function foo(x: boolean): number | undefined { if (x) { return undefined; } return 1; }'),
		typeAware('class Foo { ready = false; get value() { if (!this.ready) { return undefined; } return 1; } }'),
		typeAware('function foo(x: unknown, ok: boolean) { if (ok) { return undefined; } return x; }'),
	],
	invalid: [
		{
			...typeAware(mixedReturns),
			output: 'function foo(x: boolean) { if (x) { return; } return 1; }',
			errors,
		},
		{
			...typeAware('const foo = <T>(x: T, ok: boolean) => { if (ok) { return x; } return undefined; };'),
			output: 'const foo = <T>(x: T, ok: boolean) => { if (ok) { return x; } return; };',
			errors,
		},
		{
			...typeAware('async function foo(x: boolean) { if (x) { return undefined; } return 1; }'),
			output: 'async function foo(x: boolean) { if (x) { return; } return 1; }',
			errors,
		},
		{
			...typeAware('class Foo { value(x: number) { if (x < 0) { return undefined; } if (x > 1) { return /* out of range */ (undefined); } return x; } }'),
			output: 'class Foo { value(x: number) { if (x < 0) { return; } if (x > 1) { return /* out of range */; } return x; } }',
			errors: [{messageId}, {messageId}],
		},
	],
});

test({
	valid: [
		'setTimeout(callback, 0, undefined);',
		'window.setInterval(callback, 100, payload, undefined);',
		'setImmediate(callback, undefined);',
		'process.nextTick(callback, undefined);',
		'import {nextTick} from "node:process"; nextTick(callback, payload, undefined);',
		'import {nextTick as tick} from "node:process"; tick(callback, undefined);',
		'import {nextTick as tick} from "process"; tick(callback, undefined);',
		'import {nextTick as tick} from "node:process"; function run(value = tick(callback, undefined)) { const tick = local; return value; }',
		'process.nextTick(...args, undefined);',
		'Promise.try(callback, undefined);',
		'Promise["try"]?.(callback, payload, undefined);',
		'globalThis.Promise.try((...values) => values.length, undefined);',
		'globalThis["Promise"]?.["try"](callback, undefined);',
		'Array.prototype.reduce.call([], reducer, undefined);',
		'(fn?.["call"])(receiver, undefined);',
	],
	invalid: [
		['Promise.resolve(undefined);', 'Promise.resolve();'],
		['fn.call(undefined);', 'fn.call();'],
		['fn["call"]?.(undefined);', 'fn["call"]?.();'],
		['service.try(callback, undefined);', 'service.try(callback);'],
		['import {nextTick as tick} from "node:process"; function run(tick) { tick(callback, undefined); }', 'import {nextTick as tick} from "node:process"; function run(tick) { tick(callback); }'],
	].map(([code, output]) => ({code, output, errors})),
});

test.typescript({
	valid: [
		'(globalThis.Promise as PromiseConstructor).try(callback, undefined);',
		'(fn as Function).call(receiver, undefined);',
	],
	invalid: [],
});

test({
	valid: [],
	invalid: [
		[
			'function foo() {return ( // comment  \n\tundefined);}',
			'function foo() {return // comment  \n;}',
		],
		[
			'function* foo() {yield ( // comment  \r\n\tundefined);}',
			'function* foo() {yield // comment  \r\n;}',
		],
		...['\u2028', '\u2029'].map(linebreak => [
			`const foo = () => ( // comment${linebreak}\tundefined);`,
			`const foo = () => // comment${linebreak} {};`,
		]),
	].map(([code, output]) => ({code, output, errors})),
});

test.typescript({
	valid: [
		...[
			'class Foo { get value(): undefined { return undefined; } }',
			'class Foo { static get value(): undefined { return undefined; } }',
			'const object = {get value(): undefined {return undefined;}};',
			'function foo(first: number | undefined = undefined, second: number) { return second; }',
			'function foo(first: number | undefined = undefined) { return first; }',
			'function foo(first = undefined) { return first; }',
			'function foo({first}: {first: number} = undefined) { return first; }',
			'function foo({first = undefined} = {}) { return first; }',
			'class Foo { constructor(public value: number | undefined = undefined) {} } new Foo();',
			'export let value = undefined;',
			'let value: number | undefined = undefined; const result: undefined = value;',
			// The enclosing function's return type is irrelevant to whether removing a default or local initializer changes type inference
			'function foo(value = undefined): undefined { return value; }',
			'function foo(): undefined { let value = undefined; return value; }',
		].map(code => ({code, filename: 'file.ts'})),
	],
	invalid: [
		{
			code: 'function* values() {yield undefined;}',
			filename: 'file.ts',
			output: 'function* values() {yield;}',
			errors,
		},
		{
			code: 'const noop = () => undefined;',
			filename: 'file.js',
			output: 'const noop = () => {};',
			errors,
		},
	],
});

test({
	valid: [
		'// @ts-check\nfunction foo() { return undefined; }',
		'// @ts-check\nfunction foo({value = undefined} = {}) {return value;}',
		'// @ts-check\nexport let value = undefined;',
		'/** @type {undefined} */ const result = (() => undefined)();',
		'/** @param {undefined} value */ function foo(value) {} foo(undefined);',
		'function foo(undefined) { return undefined; }',
		'function foo(undefined) { return bar(undefined); }',
		'function foo(undefined) { return index >= 0 ? array[index] : undefined; }',
		'function foo(undefined) { const {value = undefined} = {}; let copy = undefined; return [value, copy]; }',
		'const undefined = 1; const foo = () => undefined;',
		'function foo(bar = undefined) {}',
		'const foo = ({bar} = undefined) => bar;',
	],
	invalid: [],
});

nodeTest('preserve undefined in a processed TypeScript block', t => {
	const linter = new Linter();
	const messages = linter.verify('function foo() {return undefined;}', {
		files: ['**/*.ts'],
		plugins: {unicorn: {rules: {[messageId]: rule}}},
		rules: {[`unicorn/${messageId}`]: 'error'},
	}, {
		filename: 'example.md/0_example.ts',
		physicalFilename: 'example.md',
	});
	t.assert.deepStrictEqual(messages, []);
});

for (const component of ['vue', 'svelte']) {
	const filename = `component.${component}`;
	test[component]({
		testerOptions: {
			languageOptions: {parserOptions: {parser: {ts: parsers.typescript.implementation}}},
		},
		valid: [
			{
				code: outdent`
					<script lang="ts">
					function noop() { return undefined; }
					const result: undefined = noop();
					</script>
				`,
				filename,
			},
		],
		invalid: [
			{
				code: '<script>const noop = () => undefined;</script>',
				output: '<script>const noop = () => {};</script>',
				filename,
				errors,
			},
		],
	});
}

// A conditional produces a value, while indexed access can expose a reference
test({
	valid: [],
	invalid: [
		...[
			'(index >= 0 ? array[index] : undefined)();',
			'(index >= 0 ? array[index] : undefined)?.();',
			'(index >= 0 ? array[index] : undefined)`template`;',
			'delete (index >= 0 ? array[index] : undefined);',
		].map(code => ({code, errors: errorsWithoutSuggestion})),
		{
			code: '((index >= 0 ? array[index] : undefined) as Function)();',
			languageOptions: {parser: parsers.typescript},
			errors: errorsWithoutSuggestion,
		},
	],
});

// Indexed access suggestions keep the space after a keyword
test({
	valid: [],
	invalid: [
		{
			code: 'function value(index, array) { return(index) >= 0 ? array[index] : undefined; }',
			errors: errorsWithSuggestion('function value(index, array) { return array[index]; }'),
		},
		{
			code: 'for (const value of(index >= 0 ? array[index] : undefined));',
			errors: errorsWithSuggestion('for (const value of (array[index]));'),
		},
		{
			code: 'function value(index: number, array: number[]) { return(index) >= 0 ? (array[index] as number) : undefined; }',
			languageOptions: {parser: parsers.typescript},
			errors: errorsWithSuggestion('function value(index: number, array: number[]) { return array[index] as number; }'),
		},
	],
});

test({
	valid: [
		'function foo() {return;}',
		'const foo = () => {};',
		'let foo;',
		'var foo;',
		// A `var` initializer can reset an existing binding, including on each loop iteration
		'var a = undefined;',
		'for (const item of items) { var value = undefined; }',
		'const foo = undefined;',
		'foo();',
		'foo(bar,);',
		'foo(undefined, bar);',
		'const {foo} = {};',
		'function foo({bar} = {}) {}',
		'function foo(bar) {}',
		// I guess nobody use this, but `yield* undefined;` is valid code, and `yield*;` is not
		'function* foo() {yield* undefined;}',
		'const foo = index >= 0 ? array[index] : bar;',
		'const foo = index >= 0 ? object.property : undefined;',
		'const foo = index >= 0 ? array?.[index] : undefined;',
		'const foo = index >= 0 ? object?.items[index] : undefined;',
		'const foo = index >= 0 ? getArray()[index] : undefined;',
		'const foo = index >= 0 ? object.items[index] : undefined;',
		'const foo = index >= 0 ? array[index++] : undefined;',
		'const foo = index >= 0 ? array[getIndex()] : undefined;',
		'const foo = index < otherArray.length ? array[index] : undefined;',
		'const foo = index >= 0 ? array[index + 1] : undefined;',
		'const foo = index >= 0 ? array[otherIndex] : undefined;',
		'const foo = index >= 5 ? array[index] : undefined;',
		'const foo = index < array.length ? array[index - 1] : undefined;',
		'const foo = foo?.bar >= 0 ? array[foo.bar] : undefined;',

		// Ignored
		'if (Object.is(foo, undefined)){}',
		't.is(foo, undefined)',
		'assert.equal(foo, undefined, message)',
		'assert.notEqual(foo, undefined, message)',
		'assert.strictEqual(foo, undefined, message)',
		'assert.notStrictEqual(foo, undefined, message)',
		'assert.propertyVal(foo, "bar", undefined, message)',
		'assert.notPropertyVal(foo, "bar", undefined, message)',
		'expect(foo).not(undefined)',
		'expect(foo).to.have.property("bar", undefined)',
		'expect(foo).toBe(undefined)',
		'expect(foo).toContain(undefined)',
		'expect(foo).toContainEqual(undefined)',
		'expect(foo).toEqual(undefined)',
		't.same(foo, undefined)',
		't.notSame(foo, undefined)',
		't.strictSame(foo, undefined)',
		't.strictNotSame(foo, undefined)',
		'expect(someFunction).toHaveBeenCalledWith(1, 2, undefined);',
		'set.add(undefined);',
		'map.set(foo, undefined);',
		'array.push(foo, undefined);',
		'array.push(undefined);',
		'array["push"](undefined);',
		'(array?.push)(undefined);',
		'array.unshift(foo, undefined);',
		'array.unshift(undefined);',
		'array[`unshift`](undefined);',
		'createContext(undefined);',
		'React.createContext(undefined);',
		'useRef(undefined);',
		'React.useRef(undefined);',
		'setState(undefined)',
		'setState?.(undefined)',
		'props.setState(undefined)',
		'props.setState?.(undefined)',
		'array.includes(undefined)',
		'set.has(undefined)',
		'set.delete(undefined)',

		// `Function#bind()`
		'foo.bind(bar, undefined)',
		'foo.bind(...bar, undefined)',
		'foo.bind(...[], undefined)',
		'foo.bind(...[undefined], undefined)',
		'foo.bind(bar, baz, undefined)',
		'foo?.bind(bar, undefined)',
		'foo["bind"](bar, undefined)',
		'foo.bind?.(bar, undefined)',
		'(foo?.bind)(bar, undefined)',

		// `checkArguments: false`
		{
			code: 'foo(undefined, undefined);',
			options: optionsIgnoreArguments,
		},
		{
			code: 'foo.bind(undefined);',
			options: optionsIgnoreArguments,
		},

		// `checkArrowFunctionBody: false`
		{
			code: 'const foo = () => undefined',
			options: optionsIgnoreArrowFunctionBody,
		},

		// Unsupported index tests
		'const foo = condition ? array[index] : undefined;',
		'const foo = index >= object?.minimum ? array[index] : undefined;',
	],
	invalid: [
		{
			code: 'function foo() {return undefined;}',
			output: 'function foo() {return;}',
			errors,
		},
		{
			code: 'const foo = () => undefined;',
			output: 'const foo = () => {};',
			errors,
		},
		{
			code: 'const foo = () => {return undefined;};',
			output: 'const foo = () => {return;};',
			errors,
		},
		{
			code: 'const foo = () => {return undefined;};',
			output: 'const foo = () => {return;};',
			options: optionsIgnoreArrowFunctionBody,
			errors,
		},
		{
			code: 'function foo() {return       undefined;}',
			output: 'function foo() {return;}',
			errors,
		},
		{
			code: 'function foo() {return /* comment */ undefined;}',
			output: 'function foo() {return /* comment */;}',
			errors,
		},
		{
			code: 'function* foo() {yield undefined;}',
			output: 'function* foo() {yield;}',
			errors,
		},
		{
			code: 'function* foo() {yield                 undefined;}',
			output: 'function* foo() {yield;}',
			errors,
		},
		{
			code: 'let a = undefined;',
			output: 'let a;',
			errors,
		},
		{
			code: 'let a = undefined, b = 2;',
			output: 'let a, b = 2;',
			errors,
		},
		{
			code: 'foo(undefined);',
			output: 'foo();',
			errors,
		},
		{
			code: 'foo["bind"](undefined);',
			output: 'foo["bind"]();',
			errors,
		},
		{
			code: 'foo(undefined, undefined);',
			output: 'foo(undefined);',
			errors,
		},
		{
			code: 'foo(undefined,);',
			output: 'foo();',
			errors,
		},
		{
			code: 'foo(undefined, undefined,);',
			output: 'foo(undefined,);',
			errors,
		},
		{
			code: 'foo(bar, undefined);',
			output: 'foo(bar);',
			errors,
		},
		{
			code: 'foo(bar, undefined, undefined);',
			output: 'foo(bar, undefined);',
			errors,
		},
		{
			code: 'foo(undefined, bar, undefined);',
			output: 'foo(undefined, bar);',
			errors,
		},
		{
			code: 'foo(bar, undefined,);',
			output: 'foo(bar,);',
			errors,
		},
		{
			code: 'foo(undefined, bar, undefined,);',
			output: 'foo(undefined, bar,);',
			errors,
		},
		{
			code: 'foo(bar, undefined, undefined,);',
			output: 'foo(bar, undefined,);',
			errors,
		},
		{
			code: 'foo(undefined, bar, undefined, undefined,);',
			output: 'foo(undefined, bar, undefined,);',
			errors,
		},
		{
			code: 'Promise.resolve(undefined);',
			output: 'Promise.resolve();',
			filename: 'file.js',
			errors,
		},
		{
			code: 'const {foo = undefined} = {};',
			output: 'const {foo} = {};',
			errors,
		},
		{
			code: 'const [foo = undefined] = [];',
			output: 'const [foo] = [];',
			errors,
		},
		{
			code: 'function foo({bar = undefined}) {}',
			output: 'function foo({bar}) {}',
			errors,
		},
		{
			code: 'function foo({bar = undefined} = {}) {}',
			output: 'function foo({bar} = {}) {}',
			errors,
		},
		{
			code: 'function foo([bar = undefined]) {}',
			output: 'function foo([bar]) {}',
			errors,
		},
		{
			code: 'function foo([bar = undefined] = []) {}',
			output: 'function foo([bar] = []) {}',
			errors,
		},
		{
			code: 'return undefined;',
			output: 'return;',
			errors,
			languageOptions: {
				parserOptions: {
					sourceType: 'script',
					ecmaFeatures: {
						globalReturn: true,
					},
				},
			},
		},
		{
			code: 'const foo = index >= 0 ? array[index] : undefined;',
			errors: errorsWithSuggestion('const foo = array[index];'),
		},
		{
			code: 'const foo = index > -1 ? array[index] : undefined;',
			errors: errorsWithSuggestion('const foo = array[index];'),
		},
		{
			code: 'const foo = index < 0 ? undefined : array[index];',
			errors: errorsWithSuggestion('const foo = array[index];'),
		},
		// Keep a TypeScript type assertion on the kept branch
		{
			code: 'const foo = index >= 0 ? (array[index] as string) : undefined;',
			errors: errorsWithSuggestion('const foo = array[index] as string;'),
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const foo = index < 0 ? undefined : (array[index] as string);',
			errors: errorsWithSuggestion('const foo = array[index] as string;'),
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const foo = -1 < index ? array[index] : undefined;',
			errors: errorsWithSuggestion('const foo = array[index];'),
		},
		{
			code: 'const foo = 0 > index ? undefined : array[index];',
			errors: errorsWithSuggestion('const foo = array[index];'),
		},
		{
			code: 'const foo = index <= array.length - 1 ? array[index] : undefined;',
			errors: errorsWithSuggestion('const foo = array[index];'),
		},
		{
			code: 'const foo = index > array.length - 1 ? undefined : array[index];',
			errors: errorsWithSuggestion('const foo = array[index];'),
		},
		{
			code: 'const foo = index >= 5 ? array[index - 5] : undefined;',
			errors: errorsWithSuggestion('const foo = array[index - 5];'),
		},
		{
			code: 'const foo = 0 <= index ? array[index] : undefined;',
			errors: errorsWithSuggestion('const foo = array[index];'),
		},
		{
			code: 'const foo = index >= array.length ? undefined : array[index];',
			errors: errorsWithSuggestion('const foo = array[index];'),
		},
		{
			code: 'const foo = array.length <= index ? undefined : array[index];',
			errors: errorsWithSuggestion('const foo = array[index];'),
		},
		{
			code: 'const foo = array.length > index ? array[index] : undefined;',
			errors: errorsWithSuggestion('const foo = array[index];'),
		},
		{
			code: 'const foo = 5 <= index ? array[index - 5] : undefined;',
			errors: errorsWithSuggestion('const foo = array[index - 5];'),
		},
		{
			code: 'const foo = index < 5 ? undefined : array[index - 5];',
			errors: errorsWithSuggestion('const foo = array[index - 5];'),
		},
		{
			code: 'const foo = index >= 0 ? array[index] /* comment */ : undefined;',
			errors: errorsWithoutSuggestion,
		},
		{
			code: 'const foo = index /* comment */ >= 0 ? array[index] : undefined;',
			errors: errorsWithoutSuggestion,
		},
		{
			code: 'const foo = index >= 0 ? array[index] : /* comment */ undefined;',
			errors: errorsWithoutSuggestion,
		},
		{
			code: 'a()\nindex >= 0 ? [array][index] : undefined;',
			errors: errorsWithSuggestion('a()\n;[array][index];'),
		},
	],
});

test.typescript({
	valid: [
		{
			code: 'function noop() {return undefined;} const result: undefined = noop();',
			filename: 'file.ts',
		},
		{
			code: 'const noop = function () {return undefined;};',
			filename: 'file.mts',
		},
		{
			code: 'class Foo { async method() {doSomething(); return undefined;} }',
			filename: 'file.cts',
		},
		{
			code: 'const noop = () => {return undefined;};',
			filename: 'file.tsx',
		},
		{
			code: 'const noop = () => undefined;',
			filename: 'file.ts',
		},
		{
			code: outdent`
				function foo(): undefined {
					function nested() {
						return undefined;
					}

					return nested();
				}
			`,
			filename: 'file.ts',
		},
		// https://github.com/zeit/next.js/blob/3af0fe5cf2542237f34d106872d104c3606b1858/packages/next/build/utils.ts#L620
		'prerenderPaths?.add(entry)',
		// #880
		outdent`
			function getThing(): string | undefined {
				if (someCondition) {
					return "hello world";
				}

				return undefined;
			}
		`,
		outdent`
			function getThing(): string | undefined {
				if (someCondition) {
					return "hello world";
				} else if (anotherCondition) {
					return undefined;
				}

				return undefined;
			}
		`,
		'const foo = (): undefined => undefined;',
		'const foo = (): string => undefined;',
		// Explicit `return undefined` is allowed when the return type is a union with a real value type
		outdent`
			function foo(): number | undefined {
				if (bar) {
					return 2;
				}

				return undefined;
			}
		`,
		outdent`
			function foo(): number | void {
				if (bar) {
					return 2;
				}

				return undefined;
			}
		`,
		'function foo(): any {return undefined;}',
		'function foo(): unknown {return undefined;}',
		// `never` is neither `undefined` nor `void`
		'function foo(): never {return undefined;}',
		// Union order does not matter
		'function foo(): undefined | number {return undefined;}',
		// `Promise<void>` is a type reference, not the `void` keyword
		'async function foo(): Promise<void> {return undefined;}',
		'createContext<T>(undefined);',
		'React.createContext<T>(undefined);',
		{
			code: outdent`
				function test<T extends object | undefined>(argument: T): void {}
				test(undefined);
			`,
			filename: 'file.ts',
		},
		...['file.ts', 'file.tsx', 'file.mts', 'file.cts'].map(filename => ({
			code: 'foo(undefined);',
			filename,
		})),
		{
			code: 'foo(value, undefined);',
			filename: 'file.ts',
		},
		{
			code: 'foo(undefined, value, undefined);',
			filename: 'file.ts',
		},
		{
			code: 'Promise.resolve(undefined);',
			filename: 'file.ts',
		},
		{
			code: 'Promise.resolve<undefined>(undefined);',
			filename: 'file.ts',
		},
		{
			code: 'Promise.resolve(foo, undefined);',
			filename: 'file.ts',
		},
		{
			code: 'Promise.resolve?.(undefined);',
			filename: 'file.ts',
		},
		{
			code: 'Promise?.resolve(undefined);',
			filename: 'file.ts',
		},
		{
			code: 'Promise["resolve"](undefined);',
			filename: 'file.ts',
		},
		{
			code: 'globalThis.Promise.resolve(undefined);',
			filename: 'file.ts',
		},
		{
			code: 'const resolve = Promise.resolve; resolve(undefined);',
			filename: 'file.ts',
		},
		{
			code: 'NotPromise.resolve(undefined);',
			filename: 'file.ts',
		},
	],
	invalid: [
		{
			code: 'function shouldBeFlagged(): undefined {return undefined;}',
			filename: 'file.ts',
			output: 'function shouldBeFlagged(): undefined {return;}',
			errors,
		},
		{
			code: 'const foo = function (): undefined {return undefined};',
			output: 'const foo = function (): undefined {return};',
			errors,
		},
		{
			code: 'function shouldBeFlagged(): void {return undefined;}',
			filename: 'file.ts',
			output: 'function shouldBeFlagged(): void {return;}',
			errors,
		},
		{
			code: 'const foo = function (): void {return undefined};',
			output: 'const foo = function (): void {return};',
			errors,
		},
		{
			code: 'const foo = (): void => {return undefined};',
			output: 'const foo = (): void => {return};',
			errors,
		},
		{
			code: outdent`
				class A {
					method(): void {
						return undefined;
					}
				}
			`,
			output: outdent`
				class A {
					method(): void {
						return;
					}
				}
			`,
			errors,
		},
		// The return type of the innermost function is used, not the outer one
		{
			code: outdent`
				function outer(): string {
					function inner(): void {
						return undefined;
					}

					return 'foo';
				}
			`,
			output: outdent`
				function outer(): string {
					function inner(): void {
						return;
					}

					return 'foo';
				}
			`,
			errors,
		},
		{
			code: outdent`
				class A {
					method(): undefined {
						return undefined;
					}
				}
			`,
			output: outdent`
				class A {
					method(): undefined {
						return;
					}
				}
			`,
			errors,
		},
		{
			code: 'export function foo(): undefined {return undefined}',
			output: 'export function foo(): undefined {return}',
			errors,
		},
		{
			code: outdent`
				const object = {
					method(): undefined {
						return undefined;
					}
				}
			`,
			output: outdent`
				const object = {
					method(): undefined {
						return;
					}
				}
			`,
			errors,
		},
		{
			code: outdent`
				const A = class A {
					method(): undefined {
						return undefined
					}
				};
			`,
			output: outdent`
				const A = class A {
					method(): undefined {
						return
					}
				};
			`,
			errors,
		},
		{
			code: outdent`
				class A {
					static method(): undefined {
						return undefined
					}
				}
			`,
			output: outdent`
				class A {
					static method(): undefined {
						return
					}
				}
			`,
			errors,
		},
		{
			code: outdent`
				class A {
					#method(): undefined {
						return undefined;
					}
				}
			`,
			output: outdent`
				class A {
					#method(): undefined {
						return;
					}
				}
			`,
			errors,
		},
		{
			code: outdent`
				class A {
					private method(): undefined {
						return undefined;
					}
				}
			`,
			output: outdent`
				class A {
					private method(): undefined {
						return;
					}
				}
			`,
			errors,
		},
		{
			code: 'const foo = (index as number) >= 0 ? array[index as number] : undefined;',
			errors: errorsWithSuggestion('const foo = array[index as number];'),
		},
		{
			code: 'const foo = index! >= 0 ? array[index!] : undefined;',
			errors: errorsWithSuggestion('const foo = array[index!];'),
		},
		{
			code: 'const foo = (index satisfies number) >= 0 ? array[index satisfies number] : undefined;',
			errors: errorsWithSuggestion('const foo = array[index satisfies number];'),
		},
		{
			code: 'const foo = <number>index >= 0 ? array[<number>index] : undefined;',
			errors: errorsWithSuggestion('const foo = array[<number>index];'),
		},
		// The numeric boundary and offset are unwrapped through TypeScript wrappers.
		{
			code: 'const foo = index >= (0 as number) ? array[index] : undefined;',
			errors: errorsWithSuggestion('const foo = array[index];'),
		},
		{
			code: 'const foo = index >= 5 ? array[index - (5 as number)] : undefined;',
			errors: errorsWithSuggestion('const foo = array[index - (5 as number)];'),
		},
		{
			code: 'const foo = index <= array.length - (1 as number) ? array[index] : undefined;',
			errors: errorsWithSuggestion('const foo = array[index];'),
		},
	],
});

test.snapshot({
	valid: [
		// https://github.com/webpack/webpack/blob/0f84d1e3bf69915dc060f23ced9dfa468a884a42/lib/wasm-sync/WasmFinalizeExportsPlugin.js#L49
		outdent`
			const referencedExports =
				compilation.getDependencyReferencedExports(
					/** @type {Dependency} */ (connection.dependency),
					undefined
				);
		`,
	],
	invalid: [
		outdent`
			foo(
				undefined,
				bar,
				undefined,
				undefined,
				undefined,
				undefined,
			)
		`,
		'function foo([bar = undefined] = []) {}',
		'foo(bar, undefined, undefined);',
		'let a = undefined, b = 2;',
		outdent`
			function foo() {
				return /* */ (
					/* */
					(
						/* */
						undefined
						/* */
					)
					/* */
				) /* */ ;
			}
		`,
		outdent`
			function * foo() {
				yield /* */ (
					/* */
					(
						/* */
						undefined
						/* */
					)
					/* */
				) /* */ ;
			}
		`,
		outdent`
			const foo = () => /* */ (
				/* */
				(
					/* */
					undefined
					/* */
				)
				/* */
			);
		`,
		'foo.bind(undefined)',
		'bind(foo, undefined)',
		'foo[bind](bar, undefined)',
		'foo.notBind(bar, undefined)',
		'foo( ((a)), ((undefined)), ((undefined)), )',
		'foo( ((undefined)), ((undefined)), )',
	],
});

test.snapshot({
	testerOptions: {
		languageOptions: {parser: parsers.vue},
	},
	valid: [
		outdent`
			<script>
			import {ref} from 'vue';

			export default {
				setup() {
					return {foo: ref(undefined)};
				}
			};
			</script>
		`,
		outdent`
			<script setup>
			import * as vue from 'vue';
			const foo = vue.ref(undefined);
			</script>
		`,
	],
	invalid: [
		outdent`
			<script>
			import {nextTick} from 'vue';
			const foo = nextTick(undefined);
			</script>
		`,
	],
});

test({
	valid: [],
	invalid: [
		// A comment in the removed range would be dropped
		{
			code: 'function f({a /* keep */ = undefined}) {}',
			errors: 1,
		},
		{
			code: 'let x = /* keep */ undefined;',
			errors: 1,
		},
		{
			code: 'const {a /* keep */ = undefined} = object;',
			errors: 1,
		},
		{
			code: 'let x /* keep */ = undefined;',
			errors: 1,
		},
		{
			code: 'function f({/* keep */ a = undefined}) {}',
			output: 'function f({/* keep */ a}) {}',
			errors: 1,
		},
		{
			code: 'let x = undefined;',
			output: 'let x;',
			errors: 1,
		},
	],
});

// `using` and `await using` declarations require an initializer, so removing it is a syntax error
test.typescript({
	valid: [
		'using resource = undefined;',
		'using resource = undefined, other = undefined;',
		'async function f() { await using resource = undefined; }',
		'for (using resource = undefined; ; ) { break; }',
	],
	invalid: [],
});

// A binding pattern requires an initializer, and the parentheses around the value must go too
test({
	valid: [
		'let {foo} = undefined;',
		'let [foo] = undefined;',
		'var {foo: bar} = undefined;',
		'let {foo: {bar}} = undefined;',
	],
	invalid: [
		...[
			['let foo = (undefined);', 'let foo;'],
			['function foo({bar = (undefined)}) {}', 'function foo({bar}) {}'],
			['const {bar = (undefined)} = object;', 'const {bar} = object;'],
		].map(([code, output]) => ({code, output, errors: 1})),
	],
});

// A trailing `undefined` is not the same as no argument for these built-ins
test({
	valid: [
		'array.concat(undefined);',
		'array.concat(other, undefined);',
		'array.splice(start, undefined);',
		'array.splice(start, deleteCount, undefined);',
		'array.toSpliced(start, undefined);',
		'array.lastIndexOf(value, undefined);',
		'array.reduce(fn, undefined);',
		'array.reduceRight(fn, undefined);',
		'String(undefined);',
		'String.fromCharCode(undefined);',
		'String.fromCodePoint(undefined);',
		'Number(undefined);',
		'Math.max(undefined);',
		'Math.min(undefined);',
		'Math.hypot(undefined);',
		'Array(undefined);',
		'Array.of(undefined);',
		'Array.from(undefined);',
		'structuredClone(undefined);',
		// `new Date(undefined)` is an Invalid Date, so the rule does not touch a constructor call
		'new Date(undefined);',
		'new RegExp(undefined);',
		'new Error(undefined);',
	],
	invalid: [
		// The result is the same without the argument
		...[
			'Math.sign(undefined);',
			'Math.trunc(undefined);',
			'Math.round(undefined);',
			'Math.log(undefined);',
			'parseInt(undefined);',
			'Number.isNaN(undefined);',
			'Promise.resolve(undefined);',
			'Promise.reject(undefined);',
			// Both throw a `TypeError`
			'Promise.all(undefined);',
			'Promise.any(undefined);',
			'Promise.race(undefined);',
			'Promise.allSettled(undefined);',
			// Called as a function, `Date()` is the current date either way
			'Date(undefined);',
			'RegExp(undefined);',
			'Boolean(undefined);',
			'Symbol(undefined);',
		].map(code => ({code, output: code.replace('(undefined)', '()'), errors: 1})),
	],
});

// `return undefined` in a getter is kept, since `return;` conflicts with the `getter-return` rule
test({
	valid: [
		outdent`
			class Foo {
				get bar() {
					for (const item of this.items) {
						if (item.isBar) {
							return item;
						}
					}

					return undefined;
				}
			}
		`,
		outdent`
			const foo = {
				get bar() {
					return undefined;
				},
			};
		`,
		'class Foo { static get bar() { return undefined; } }',
		{
			code: 'class Foo { get bar() { return undefined; } }',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		{
			code: 'class Foo { get bar() { return () => { return undefined; }; } }',
			output: 'class Foo { get bar() { return () => { return; }; } }',
			errors,
		},
		{
			code: 'class Foo { bar() { return undefined; } }',
			output: 'class Foo { bar() { return; } }',
			errors,
		},
		{
			code: 'class Foo { set bar(value) { return undefined; } }',
			output: 'class Foo { set bar(value) { return; } }',
			errors,
		},
	],
});

test({
	valid: [
		'console.log(undefined);',
		'console.dirxml(undefined);',
		'console.timeLog("timer", undefined);',
		'globalThis.console.log(undefined);',
		'globalThis["console"]?.["dirxml"](undefined);',
		'console.error("Missing value", undefined);',
		'console[`warn`](undefined);',
		'console.trace("value:", undefined);',
		'console.assert(false, undefined);',
		'console.group(undefined);',
		'console.groupCollapsed(undefined);',
		'import {log, error as printError} from "node:console"; log(undefined); printError(undefined);',
		'import {log} from "console"; log(undefined);',
		'import * as logger from "node:console"; logger.log(undefined);',
		'import logger from "node:console"; logger.log(undefined);',
		'const print = console.log; print(undefined);',
		'const logger = globalThis.console; logger.warn(undefined);',
		'import {log} from "node:console"; const print = log; print(undefined);',
	],
	invalid: [
		{
			code: 'function run(globalThis) { globalThis.console.log(undefined); }',
			output: 'function run(globalThis) { globalThis.console.log(); }',
			errors,
		},
		{
			code: 'let print = console.log; print = other; print(undefined);',
			output: 'let print = console.log; print = other; print();',
			errors,
		},
		{
			code: 'import print = external.print; print(undefined);',
			output: 'import print = external.print; print();',
			languageOptions: {parser: parsers.typescript},
			errors,
		},
	],
});
