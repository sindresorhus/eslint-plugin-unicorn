import {test as nodeTest} from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import outdent from 'outdent';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

test({
	valid: [],
	invalid: [
		'function outer() { [1].forEach(function (value) { if (value) { consume(arguments[0]); } }); }',
		'function outer() { [1].forEach(function (value) { const read = () => this; consume(read(value)); }); }',
		'[1].forEach(function (value) { consume(new.target, value); });',
		'const result = 1; [1].forEach(value => { var result = value; });',
	].map(code => ({code, errors: [{messageId: 'no-for-each/error', suggestions: 0}]})),
});

test({
	testerOptions: {languageOptions: {parser: parsers.typescript}},
	valid: [],
	invalid: [{
		code: '[1].forEach(function (value: number) { consume(this, value); });',
		filename: 'file.ts',
		errors: [{messageId: 'no-for-each/error', suggestions: 0}],
	}],
});

for (const languageOptions of [
	{},
	{parser: parsers.typescript},
	{parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [
			'/** @param {URLSearchParams} values */ function run(values) { values.forEach((value, key) => consume(key, value)); }',
			'/** @param {Headers} values */ function run(values) { values.forEach((value, key) => consume(key, value)); }',
			'/** @param {FormData} values */ function run(values) { values.forEach((value, key) => consume(key, value)); }',
			'/** @param {() => Headers} read */ function run(read) { read().forEach((value, key) => consume(key, value)); }',
			'/** @param {Map<string, number>} values */ function run(values) { values.forEach(value => consume(value)); }',
			'/** @param {() => Set<number>} read */ function run(read) { read().forEach(value => consume(value)); }',
			'/** @param {Map<string, number> | Set<number>} values */ function run(values) { values.forEach(value => consume(value)); }',
			'/** @type {Map<string, number>} */ const values = []; values.forEach(value => consume(value));',
		].map(code => ({code, filename: 'file.ts'})),
		invalid: [
			...[
				[
					'/** @param {Array<number>} values */ function run(values) { values.forEach(value => consume(value)); }',
					'/** @param {Array<number>} values */ function run(values) { for (const value of values) consume(value); }',
				],
				[
					'/** @param {Array<number>} values */ function run(values) { const alias = values; alias.forEach(value => { consume(value); }); }',
					'/** @param {Array<number>} values */ function run(values) { const alias = values; for (const value of alias) { consume(value); } }',
				],
			].map(([code, output]) => ({
				code, output, filename: 'file.ts', errors: [{messageId: 'no-for-each/error', suggestions: 0}],
			})),
			...[
				'/** @param {?Array<number>} values */ function run(values) { values.forEach(value => consume(value)); }',
				'/** @param {Uint8Array} values */ function run(values) { values.forEach(value => consume(value)); }',
				'/** @param {Array<number> | Map<string, number>} values */ function run(values) { values.forEach(value => consume(value)); }',
				'/** @param {Array<number>} values */ function run(values) { values.forEach(/* keep */ value => consume(value)); }',
				'/** @param {() => ReadonlyArray<number>} read */ function run(read) { read().forEach(value => consume(value)); }',
				'/** @param {Array<number>} left\n * @param {Array<number>} right */ function run(left, right) { (left || right).forEach(value => consume(value)); }',
			].map(code => ({code, filename: 'file.ts', errors: [{messageId: 'no-for-each/error', suggestions: 0}]})),
		],
	});
}

for (const languageOptions of [
	{parser: parsers.typescript},
	{parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
]) {
	test({
		testerOptions: {languageOptions},
		valid: [{
			code: '/** @param {Array<number>} values */ function run(values: Set<number>) { values.forEach(value => consume(value)); }',
			filename: 'file.ts',
		}],
		invalid: [{
			code: '/** @param {Set<number>} values */ function run(values: number[]) { values.forEach(value => consume(value)); }',
			output: '/** @param {Set<number>} values */ function run(values: number[]) { for (const value of values) consume(value); }',
			filename: 'file.ts',
			errors: [{messageId: 'no-for-each/error', suggestions: 0}],
		}],
	});
}

const typeAware = code => ({
	code,
	filename: 'file.ts',
	languageOptions: {
		parser: typescriptEslintParser,
		parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
	},
});

test.snapshot({
	valid: [
		'new foo.forEach(element => bar())',
		'forEach(element => bar())',
		'foo.notForEach(element => bar())',
		// #1087
		'React.Children.forEach(children, (child) => {});',
		'Children.forEach(children, (child) => {});',
		// #1508
		outdent`
			await pIteration.forEach(plugins, async pluginName => {
				// My other code...
			});
		`,
		// #1788
		outdent`
			import * as CB from 'strict-callbag-basics';

			CB.pipe(
				CB.interval(1000),
				CB.map(x => x + 1),
				CB.filter(x => x % 2),
				CB.take(5),
				CB.forEach(x => console.log(x))
			);
		`,
		outdent`
			import * as callbagBasics from 'strict-callbag-basics';

			callbagBasics.forEach(value => console.log(value));
		`,
		// #2758
		'Effect.forEach([1,2,3], (n) => Effect.succeed(n))',
		'const map = new Map(); map.forEach(value => console.log(value));',
		'const set = new Set(); set.forEach(value => console.log(value));',
	],
	invalid: [
		'foo.forEach?.(element => bar(element))',
		...[
			'((  foo.forEach(element => bar(element))  ))',

			// Not fixable
			'foo.forEach(element => bar(element), thisArgument)',
			'foo.forEach()',
			'const baz = foo.forEach(element => bar(element))',
			'foo.forEach(bar)',
			'foo.forEach(async function(element) {})',
			'foo.forEach(function * (element) {})',
			'foo.forEach(() => bar())',
			'foo.forEach((element, index, array) => bar())',
			'property.forEach(({property}) => bar(property))',
			'() => foo.forEach()',
			'foo.forEach((element = {}) => call(element))',
			// Rest parameter is not fixable
			'foo.forEach((...args) => bar(...args))',
			// Array literal receiver gets a clean autofix
			'[1, 2, 3].forEach(element => bar(element))',

			// Can't turn `return` to `continue`
			outdent`
				foo.forEach(element => {
					do {
						return
					} while (element)
				});
			`,
			outdent`
				foo.forEach(element => {
					while (element) {
						return;
					}
				});
			`,
			outdent`
				foo.forEach(element => {
					for (let i = 0; i < 2; i++) {
						return;
					}
				});
			`,
			outdent`
				foo.forEach(element => {
					for (let i in element) {
						return;
					}
				});
			`,
			outdent`
				foo.forEach(element => {
					for (let i of element) {
						return;
					}
				});
			`,
			// `ReturnStatement` in `switch` is fixable
			outdent`
				foo.forEach(element => {
					switch (element) {
						case 1:
							break;
						case 2:
							return;
					}
				});
			`,

			// `parameters`
			'foo.forEach(foo => bar());',
			outdent`
				const foo = [];
				foo.forEach(foo => bar());
			`,
			outdent`
				const foo = [];
				function unicorn() {
					foo.forEach(foo => bar());
				}
			`,
			'index.forEach((a, index) => bar());',
			outdent`
				const index = [];
				index.forEach((a, index) => bar());
			`,
			outdent`
				const index = [];
				function unicorn() {
					index.forEach((a, index) => bar());
				}
			`,
			'a[foo].forEach(foo => bar());',
			outdent`
				const foo = 1;
				a[foo].forEach(foo => bar());
			`,
			outdent`
				const foo = 1;
				function unicorn() {
					a[foo].forEach(foo => bar());
				}
			`,
			'a[index].forEach((b, index) => bar());',
			'a((foo) => foo).forEach(foo => bar());',
			'a((foo, index) => foo + index).forEach((foo, index) => bar());',
			outdent`
				const foo = [];
				const index = 1;
				a.forEach((foo, index) => foo[index]);
			`,

			// `FunctionExpression.id`
			outdent`
				foo.forEach(function a(element) {
					bar(a)
				})
			`,
			outdent`
				foo.forEach(function a(element) {
					function b() {
						bar(a)
					}
				})
			`,
			outdent`
				foo.forEach(function a(element) {
					function b(a) {
						bar(a)
					}
				})
			`,

			// This
			outdent`
				foo.forEach(function(element) {
					bar(this)
				})
			`,
			outdent`
				foo.forEach(function(element) {
					function b() {
						bar(this)
					}
				})
			`,
			outdent`
				foo.forEach(function(element) {
					const x = b => {
						bar(this)
					}
				})
			`,
			outdent`
				foo.forEach((element) => {
					bar(this)
				})
			`,

			// `arguments`
			outdent`
				foo.forEach(function(element) {
					bar(arguments)
				})
			`,
			outdent`
				foo.forEach(function(element) {
					function b() {
						bar(arguments)
					}
				})
			`,
			outdent`
				foo.forEach(function(element) {
					const b = () => {
						bar(arguments)
					}
				})
			`,
			outdent`
				foo.forEach((element) => {
					bar(arguments)
				})
			`,
			'a = foo?.bar.forEach((element) => bar(element));',

			// Unknown receivers are reported without fixes.
			outdent`
				foo.forEach(function (element) {
					bar(element);
				});
			`,
			outdent`
				foo.forEach(function withName(element) {
					bar(element);
				});
			`,
			outdent`
				foo.forEach((element) => {
					bar(element);
				});
			`,
			'foo.forEach((element) => bar(element));',
			outdent`
				foo.forEach(function (element, index) {
					bar(element, index);
				});
			`,
			outdent`
				foo.forEach(function withName(element, index) {
					bar(element, index);
				});
			`,
			outdent`
				foo.forEach((element, index) => {
					bar(element, index);
				});
			`,
			'foo.forEach((element, index) => bar(element, index));',
			'foo?.bar.forEach((element) => bar(element));',
			'foo.bar.forEach((element) => log(element))',
			'foo.bar().forEach((element) => log(element))',
			'(a ? b : c).forEach((element) => log(element))',
			'(a ? b : c()).forEach((element) => log(element))',
			'(foo || bar).forEach((element) => log(element))',
			'(foo || bar()).forEach((element) => log(element))',
			// Receiver is parenthesized.
			'(foo).forEach((element, index) => bar(element, index))',
			'(0, foo).forEach((element, index) => bar(element, index))',
			// Trailing comma.
			outdent`
				foo.forEach(function (element) {
					bar(element);
				},);
			`,
			outdent`
				foo.forEach(function withName(element) {
					bar(element);
				},);
			`,
			outdent`
				foo.forEach((element) => {
					bar(element);
				},);
			`,
			'foo.forEach((element) => bar(element),);',
			// Last semi token
			outdent`
				foo.forEach((element) => bar(element))
				;[foo].pop();
			`,
			outdent`
				foo.forEach((element) => {
					bar(element);
				});
				function noneRelatedFunction() {
					while (element) {
						return;
					}
				}
			`,
			// Parenthesized callback body.
			'foo.forEach(element => ({}))',
			// `callback` is parenthesized
			'foo.forEach((((((element => bar(element)))))));',
			outdent`
				foo.forEach((element) => {
					if (1) {
						return;
					}
					if (1) {
						return
					}
					if (1) {
						return!true;
					}
					if (1) {
						return!true
					}
					if (1) {
						return bar();
					}
					if (1) {
						return bar()
						unreachable();
					}
					if (1) {
						return {};
					}
					if (1) {
						return ({});
					}
					if (1) {
						return {a} = a;
					}
					if (1) {
						return [a] = a;
					}
					if (1) {
						foo
						return []
					}
					if (1) {
						foo
						return [foo] = bar;
					}
				});
			`,
			'node.children.index.forEach((children, index) => process(children, index))',
			'(node?.children?.index).forEach((children, index) => process(children, index))',
			'node[children].index.forEach((children, index) => process(children, index))',
			'(node.children?.[index]).forEach((children, index) => process(children, index))',
			'[{children: 1, index: 1}].forEach((children, index) => process(children, index))',
			'[{[children]: 1, index: 1}].forEach((children, index) => process(children, index))',
			'[{[children]: 1, [index]: 1}].forEach((children, index) => process(children, index))',
			'[{children, index: 1}].forEach((children, index) => process(children, index))',
			'[{children: 1, index}].forEach((children, index) => process(children, index))',
			'[function name() {}].forEach((name, index) => process(name, index))',
			outdent`
				[
					function () {
						function index() {}
					}
				].forEach((name, index) => process(name, index))
			`,
			outdent`
				[
					function () {
						class index {}
					}
				].forEach((name, index) => process(name, index))
			`,
			'[class Foo{}].forEach((Foo, index) => process(Foo, index))',
			'[class Foo{}].forEach((X, Foo) => process(X, Foo))',
			outdent`
				[
					class Foo {
						bar() {}
					}
				].forEach((Foo, bar) => process(Foo, bar))
			`,
			'foo.React.Children.forEach(bar)',
			'NotReact.Children.forEach(bar)',
			'React.NotChildren.forEach(bar)',
			'React?.Children.forEach(bar)',
			'NotChildren.forEach(bar)',
			// Parameters are reassigned
			outdent`
				foo.forEach(element => {
					element ++;
				})
			`,
			outdent`
				foo.forEach(element => {
					const a = -- element;
				})
			`,
			outdent`
				foo.forEach((element, index) => {
					index ++;
					element = 2
				});
			`,
			outdent`
				foo.forEach((element, index) => {
					element >>>= 2;
				});
			`,
			outdent`
				foo.forEach((element, index) => {
					const a = element = 1;
				});
			`,
			outdent`
				foo.forEach((element, index) => {
					let a;
					a >>>= element;
				});
			`,

			// Complicated parameters
			'foo.forEach(({property}) => {bar(property)})',
			'foo.forEach(({foo: {foo: [property]}}) => {bar(property, index)})',
			'foo.forEach((element, {bar: {bar: [index]}}) => {bar(element, index)})',
			'foo.forEach((element = elementDefaultValue, index = indexDefaultValue) => {})',
			'foo.forEach(({}) => {})',
			'foo.forEach(function foo({a, b, c, d}) {})',
			'foo.forEach(function foo({a, b, c, d, foo}) {})',
			'foo.forEach(({foo: property}) => {bar(property)})',
			'foo.forEach(({[foo]: property}) => {bar(property)})',
			outdent`
				foo.forEach(({element}, index) => {
					element &&= 2;
				});
			`,

			// Need switch to `BlockStatement`, #1318
			outdent`
				foo.forEach(_ => {
					if (true) return {};
				})
			`,
			outdent`
				foo.forEach(_ => {
					if (true);
					else return {};
				})
			`,

			// Need insert space after keyword
			'if (true) {} else[foo].forEach((element) => {})',

			// Arrow function body
			'const a = () => ((  foo.forEach(element => bar(element))  ))',
			'const a = () => ((  foo.forEach(element => bar(element))  ));',
			'const a = () => foo.forEach(element => bar(element))',
			'const a = () => foo.forEach(element => bar(element));',
			'const a = () => void foo.forEach(element => bar(element));',
		].flatMap(code => [code, code.replace('.forEach', '?.forEach')]),

		// Should not fix to invalid code
		'1?.forEach((a, b) => call(a, b))',

		// Arrow function body
		'array.forEach((arrayInArray) => arrayInArray.forEach(element => bar(element)));',
		'array.forEach((arrayInArray) => arrayInArray?.forEach(element => bar(element)));',

		// Destructuring assign
		...[
			'({element} = bar)',
			'({element: a} = bar)',
			'({a: element} = bar)',
			'({[element]: a} = bar)',
			'({[a]: element} = bar)',
			'({element = a} = bar)',
			'({a = element} = bar)',
			'[element] = bar',
			'[element = a] = bar',
			'[a = element] = bar',
			'({deep: {element}} = bar)',
			'({deep: {element: a}} = bar)',
			'({deep: {a: element}} = bar)',
			'({deep: {[element]: a}} = bar)',
			'({deep: {[a]: element}} = bar)',
			'({deep: {element = a}} = bar)',
			'({deep: {a = element}} = bar)',
			'({deep: [element]} = bar)',
			'({deep: [element = a]} = bar)',
			'({deep: [a = element]} = bar)',
			'[{element}] = bar',
			'[{element: a}] = bar',
			'[{a: element}] = bar',
			'[{[element]: a}] = bar',
			'[{[a]: element}] = bar',
			'[{element = a}] = bar',
			'[{a = element}] = bar',
			'[[element]] = bar',
			'[[element = a]] = bar',
			'[[a = element]] = bar',
		].map(code => outdent`
			foo.forEach(element => {
				${code};
			});
		`),
		outdent`
			foo.forEach(element => {
				[
					bar = ((element) => {
						[element] = array;
					})(element)
				] = baz;
			});
		`,
		outdent`
			foo.forEach(element => {
				[
					bar = ((element = array) => element)(element)
				] = baz;
			});
		`,
		outdent`
			foo.forEach(element => {
				[
					bar = (([element] = array) => element)(element)
				] = baz;
			});
		`,
		outdent`
			foo.forEach(element => {
				for (element in bar);
			});
		`,
		outdent`
			foo.forEach(element => {
				for ([{element}] of bar);
			});
		`,
		outdent`
			foo.forEach(element => {
				for (key in element);
				for (item of element);
			});
		`,
		outdent`
			foo.forEach((element, index) => {
				for (index of bar);
			});
		`,
		'array.forEach((element, index = element) => {})',
		'array.forEach(({foo}, index = foo) => {})',
		'array.forEach((element, {bar = element}) => {})',
		'array.forEach(({foo}, {bar = foo}) => {})',
		// A typed array shares `Array#forEach()`, so `for…of` applies to it too
		'const typedArray = new Uint8Array(); typedArray.forEach(value => console.log(value));',
		// The same receiver spelled as a type annotation must agree with the constructor above
		{
			code: 'function foo(typedArray: Uint8Array) { typedArray.forEach(value => console.log(value)); }',
			languageOptions: {parser: typescriptEslintParser},
		},
		// An outer variable sharing the callback parameter's name is safe when it is not used inside the call, so the fix is not blocked
		outdent`
			const element = 5;
			console.log(element);
			[1, 2, 3].forEach(element => bar(element));
		`,
		// Known array receivers, so these are fixable unless noted
		...[
			// Not fixable, `return` inside a loop
			'array.forEach(element => { for (const item of element) { return; } });',
			'array.forEach(element => { if (element) bar(); else return; });',
			'array.forEach(element => { element = foo(element); bar(element); });',
			'(array).forEach(element => bar(element));',
			'array.forEach(element => {\n\tfoo()\n\treturn [element]\n});',
			'array.forEach((element => bar(element)));',
			// Not fixable, comment in the loop head
			'array.forEach(/* comment */ element => bar(element));',
			'array.forEach(element => bar(element),);',
			'const foo = () => array.forEach(element => bar(element));',
			'array.forEach(function foo(element) { bar(element); });',
			// Not fixable
			'array.forEach?.(element => bar(element));',
			'const result = array.forEach(element => bar(element));',
			'array.forEach(async element => bar(element));',
		].map(code => `const array = [];\n${code}`),
		...[
			'array.forEach(element => { with (element) return foo; });',
			// Not fixable, `element` is declared twice
			'array.forEach(function (element) { var element; bar(element); });',
		].map(code => ({code: `const array = [];\n${code}`, languageOptions: {sourceType: 'script'}})),
		'[foo()]?.forEach(element => bar(element));',
	],
});

test({
	valid: [],
	invalid: [
		{
			code: outdent`
				foo.forEach(function(element) {
					delete element;
					console.log(element)
				});
			`,
			errors: 1,
			languageOptions: {
				sourceType: 'script',
			},
		},
		{
			code: 'foo.forEach(function(element, element) {})',
			errors: 1,
			languageOptions: {
				sourceType: 'script',
			},
		},
		{
			code: 'foo.forEach(function element(element, element) {})',
			errors: 1,
			languageOptions: {
				sourceType: 'script',
			},
		},
		{
			code: outdent`
				const CB = [];
				CB.forEach(element => console.log(element));
			`,
			output: outdent`
				const CB = [];
				for (const element of CB) console.log(element);
			`,
			errors: 1,
		},
	],
});

test.typescript({
	valid: [
		// `WeakMap` and `WeakSet` do not have `.forEach()`, but this still verifies parser-only type fallback.
		'function foo(map: Map<string, string>) { map.forEach(value => console.log(value)); }',
		'function foo(map: ReadonlyMap<string, string>) { map.forEach(value => console.log(value)); }',
		'function foo(map: WeakMap<object, string>) { map.forEach(value => console.log(value)); }',
		'function foo(set: Set<string>) { set.forEach(value => console.log(value)); }',
		'function foo(set: ReadonlySet<string>) { set.forEach(value => console.log(value)); }',
		'function foo(set: WeakSet<object>) { set.forEach(value => console.log(value)); }',
		'function outer(Map) { function foo(map: Map<string, string>) { map.forEach(value => console.log(value)); } }',
		'function outer(Set) { function foo(set: Set<string>) { set.forEach(value => console.log(value)); } }',
		outdent`
			type Array<T> = Map<T, T>;
			function foo(collection: Array<string>) {
				collection.forEach(value => console.log(value));
			}
		`,
		outdent`
			type Array<T> = Map<T, T>;
			function outer(Array) {
				function foo(collection: Array<string>) {
					collection.forEach(value => console.log(value));
				}
			}
		`,
		outdent`
			type ReadonlyArray<T> = ReadonlySet<T>;
			function foo(collection: ReadonlyArray<string>) {
				collection.forEach(value => console.log(value));
			}
		`,
		outdent`
			type Uint8Array = Set<number>;
			function foo(collection: Uint8Array) {
				collection.forEach(value => console.log(value));
			}
		`,
	],
	invalid: [
		// https://github.com/vercel/next.js/blob/699a7aeaaa48a6c3611ede7a35af2d9676421de0/packages/next/build/index.ts#L1358
		{
			code: outdent`
				staticPages.forEach((pg) => allStaticPages.add(pg))
				pageInfos.forEach((info: PageInfo, key: string) => {
					allPageInfos.set(key, info)
				})
			`,
			errors: 2,
		},
		// https://github.com/gatsbyjs/gatsby/blob/3163ca67d44b79c727dd3e331fb56b21707877a5/packages/gatsby/src/bootstrap/remove-stale-jobs.ts#L14
		{
			code: outdent`
				const actions: Array<IRemoveStaleJobAction> = []

				state.jobsV2.complete.forEach(
					(job: IGatsbyCompleteJobV2, contentDigest: string): void => {
						if (isJobStale(job)) {
							actions.push(internalActions.removeStaleJob(contentDigest))
						}
					}
				)
			`,
			errors: 1,
		},
		// https://github.com/microsoft/fluentui/blob/20f3d664a36c93174dc32786a9d465dd343dabe5/apps/todo-app/src/DataProvider.ts#L157
		{
			code: 'this._listeners.forEach((listener: () => void) => listener());',
			errors: 1,
		},
		// https://github.com/angular/angular/blob/4e8198d60f421ce120e3a6b57afe60a9332d2692/packages/animations/browser/src/render/transition_animation_engine.ts#L1636
		{
			code: outdent`
				const cloakVals: string[] = [];
				elements.forEach(element => cloakVals.push(cloakElement(element)));
			`,
			errors: 1,
		},
		{
			code: outdent`
				function foo(collection: string[] | {forEach(callback: (value: string) => void): void}) {
					collection.forEach(value => console.log(value));
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				function foo(array: Array<string>) {
					array.forEach(value => console.log(value));
				}
			`,
			output: outdent`
				function foo(array: Array<string>) {
					for (const value of array) console.log(value);
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				const Array = function () {};
				function foo(array: Array<string>) {
					array.forEach(value => console.log(value));
				}
			`,
			output: outdent`
				const Array = function () {};
				function foo(array: Array<string>) {
					for (const value of array) console.log(value);
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				function outer(Array) {
					function foo(array: Array<string>) {
						array.forEach(value => console.log(value));
					}
				}
			`,
			output: outdent`
				function outer(Array) {
					function foo(array: Array<string>) {
						for (const value of array) console.log(value);
					}
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				function foo(array: ReadonlyArray<string>) {
					array.forEach(value => console.log(value));
				}
			`,
			output: outdent`
				function foo(array: ReadonlyArray<string>) {
					for (const value of array) console.log(value);
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				const ReadonlyArray = {};
				function foo(array: ReadonlyArray<string>) {
					array.forEach(value => console.log(value));
				}
			`,
			output: outdent`
				const ReadonlyArray = {};
				function foo(array: ReadonlyArray<string>) {
					for (const value of array) console.log(value);
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				function foo(array: [string, string]) {
					array.forEach(value => console.log(value));
				}
			`,
			output: outdent`
				function foo(array: [string, string]) {
					for (const value of array) console.log(value);
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				type Strings = string[];
				function foo(array: Strings) {
					array.forEach(value => console.log(value));
				}
			`,
			output: outdent`
				type Strings = string[];
				function foo(array: Strings) {
					for (const value of array) console.log(value);
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				type Map = string[];
				function foo(array: Map) {
					array.forEach(value => console.log(value));
				}
			`,
			output: outdent`
				type Map = string[];
				function foo(array: Map) {
					for (const value of array) console.log(value);
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				type Map = string[];
				function outer(Map) {
					function foo(array: Map) {
						array.forEach(value => console.log(value));
					}
				}
			`,
			output: outdent`
				type Map = string[];
				function outer(Map) {
					function foo(array: Map) {
						for (const value of array) console.log(value);
					}
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				type Set = string[];
				function foo(array: Set) {
					array.forEach(value => console.log(value));
				}
			`,
			output: outdent`
				type Set = string[];
				function foo(array: Set) {
					for (const value of array) console.log(value);
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				type Uint8Array = string[];
				function foo(array: Uint8Array) {
					array.forEach(value => console.log(value));
				}
			`,
			output: outdent`
				type Uint8Array = string[];
				function foo(array: Uint8Array) {
					for (const value of array) console.log(value);
				}
			`,
			errors: 1,
		},
	],
});

test({
	valid: [
		typeAware('export {}; function foo(map: Map<string, string>) { map.forEach(value => console.log(value)); }'),
		typeAware('export {}; function foo(map: ReadonlyMap<string, string>) { map.forEach(value => console.log(value)); }'),
		typeAware('export {}; function foo(set: Set<string>) { set.forEach(value => console.log(value)); }'),
		typeAware('export {}; function foo(set: ReadonlySet<string>) { set.forEach(value => console.log(value)); }'),
	],
	invalid: [
		{
			...typeAware(outdent`
				interface PageInfo {}
				declare const staticPages: string[];
				declare const allStaticPages: Set<string>;
				declare const pageInfos: Map<string, PageInfo>;
				declare const allPageInfos: Map<string, PageInfo>;

				staticPages.forEach((pg) => allStaticPages.add(pg))
				pageInfos.forEach((info: PageInfo, key: string) => {
					allPageInfos.set(key, info)
				})
			`),
			output: outdent`
				interface PageInfo {}
				declare const staticPages: string[];
				declare const allStaticPages: Set<string>;
				declare const pageInfos: Map<string, PageInfo>;
				declare const allPageInfos: Map<string, PageInfo>;

				for (const pg of staticPages) allStaticPages.add(pg)
				pageInfos.forEach((info: PageInfo, key: string) => {
					allPageInfos.set(key, info)
				})
			`,
			errors: 1,
		},
		{
			...typeAware(outdent`
				declare const elements: string[];
				declare function cloakElement(element: string): string;
				const cloakVals: string[] = [];
				elements.forEach(element => cloakVals.push(cloakElement(element)));
			`),
			output: outdent`
				declare const elements: string[];
				declare function cloakElement(element: string): string;
				const cloakVals: string[] = [];
				for (const element of elements) cloakVals.push(cloakElement(element));
			`,
			errors: 1,
		},
		{
			...typeAware(outdent`
				declare function getStrings(): string[];
				getStrings().forEach(value => console.log(value));
			`),
			errors: 1,
		},
		{
			...typeAware(outdent`
				declare function getStrings(): string[];
				const strings = getStrings();
				strings.forEach(value => console.log(value));
			`),
			output: outdent`
				declare function getStrings(): string[];
				const strings = getStrings();
				for (const value of strings) console.log(value);
			`,
			errors: 1,
		},
	],
});

test({
	testerOptions: {
		languageOptions: {
			sourceType: 'script',
			parserOptions: {
				ecmaFeatures: {
					globalReturn: true,
				},
			},
		},
	},
	valid: [
		outdent`
			foo.notForEach(element => bar(element));
			while (true) return;
		`,
	],
	invalid: [
		{
			code: outdent`
				while (true) return;
				foo.forEach(element => bar(element));
			`,
			errors: 1,
		},
		{
			code: outdent`
				foo.forEach(element => {
					bar(element)
					while (true) return;
				});
				while (true) return;
			`,
			errors: 1,
		},
		{
			code: 'return foo.forEach(element => {bar(element)});',
			errors: 1,
		},
		{
			code: outdent`
				foo.forEach(_ => {
					with (a) return {};
				})
			`,
			errors: 1,
		},

		// A comment in the replaced loop head is preserved by not fixing
		{
			code: 'foo.forEach(/* comment */ element => bar(element));',
			errors: 1,
		},
		{
			code: 'foo.forEach(element => /* comment */ bar(element));',
			errors: 1,
		},
		{
			code: 'foo.forEach(\n// comment\nelement => bar(element));',
			errors: 1,
		},
		{
			code: 'const array = []; array.forEach(element => {/* comment */ bar(element);});',
			output: 'const array = []; for (const element of array) {/* comment */ bar(element);}',
			errors: 1,
		},
		// A `class`/`function` expression is a declaration when it starts a statement
		{
			code: 'const array = []; array.forEach(element => {if (foo) return class {}; bar(element);});',
			output: 'const array = []; for (const element of array) {if (foo)  { (class {}); continue; } bar(element);}',
			errors: 1,
		},
		{
			code: 'const array = []; array.forEach(element => {if (foo) return function () {}; bar(element);});',
			output: 'const array = []; for (const element of array) {if (foo)  { (function () {}); continue; } bar(element);}',
			errors: 1,
		},
		{
			code: 'const array = []; array.forEach(element => {if (foo) return async function * () {}; bar(element);});',
			output: 'const array = []; for (const element of array) {if (foo)  { (async function * () {}); continue; } bar(element);}',
			errors: 1,
		},
		{
			code: 'const array = []; array.forEach(element => {if (foo) return class extends Bar {}; bar(element);});',
			output: 'const array = []; for (const element of array) {if (foo)  { (class extends Bar {}); continue; } bar(element);}',
			errors: 1,
		},
	],
});

// A `class`/`function` expression cannot start a statement, the loop body needs parentheses
test({
	valid: [],
	invalid: [
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => function () {});',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) (function () {});',
			errors: 1,
		},
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => class {});',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) (class {});',
			errors: 1,
		},
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => async function * () {});',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) (async function * () {});',
			errors: 1,
		},
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => bar(x));',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) bar(x);',
			errors: 1,
		},
		// Anything built on the left-most `class`/`function` expression still starts a statement
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => class {}.foo);',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) (class {}.foo);',
			errors: 1,
		},
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => function () {}.name);',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) (function () {}.name);',
			errors: 1,
		},
		// A tagged template is built on its tag, so the `class` still starts the statement
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => class {}`t`);',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) (class {}`t`);',
			errors: 1,
		},
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => function () {}`t`);',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) (function () {}`t`);',
			errors: 1,
		},
		// Any expression whose left-most token is `class`/`function`/`{` starts a statement with it
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => function () {} || bar);',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) (function () {} || bar);',
			errors: 1,
		},
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => class {}.foo = 1);',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) (class {}.foo = 1);',
			errors: 1,
		},
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => async function () {}.name);',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) (async function () {}.name);',
			errors: 1,
		},
		// An already parenthesized loop body keeps its parentheses
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => ({bar: x}));',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) ({bar: x});',
			errors: 1,
		},
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => (class {}));',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) (class {});',
			errors: 1,
		},
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => (function () {}).call(x));',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) (function () {}).call(x);',
			errors: 1,
		},
		// A returned value that becomes an expression statement
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => {if (x) return function () {}.call(x); bar(x);});',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) {if (x)  { (function () {}.call(x)); continue; } bar(x);}',
			errors: 1,
		},
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => {if (x) return {x}.x; bar(x);});',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) {if (x)  { ({x}.x); continue; } bar(x);}',
			errors: 1,
		},
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => {bar(x); return class {} ? 1 : 2;});',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) {bar(x);  (class {} ? 1 : 2); continue;}',
			errors: 1,
		},
		{
			code: 'const foo = [1, 2, 3];\nfoo.forEach(x => {bar(x); return (class {}).name;});',
			output: 'const foo = [1, 2, 3];\nfor (const x of foo) {bar(x);  (class {}).name; continue;}',
			errors: 1,
		},
	],
});

test({
	valid: [],
	invalid: [
		{
			code: 'const array = [1]; if (condition) array?.forEach(value => {}); else alternate();',
			output: 'const array = [1]; if (condition) { if (array) for (const value of array) {} } else alternate();',
			errors: 1,
		},
		{
			code: 'const array = [1]; if (condition) while (running) array?.forEach(value => {}); else alternate();',
			output: 'const array = [1]; if (condition) while (running) { if (array) for (const value of array) {} } else alternate();',
			errors: 1,
		},
		{
			code: 'const array = [1]; if (condition) array?.forEach(value => use(value)); else alternate();',
			output: 'const array = [1]; if (condition) { if (array) for (const value of array) use(value); } else alternate();',
			errors: 1,
		},
	],
});

nodeTest('preserves else bindings around optional forEach calls', t => {
	for (const body of ['array?.forEach(value => {})', 'while (false) array?.forEach(value => {})']) {
		const code = `const array = [1]; const calls = []; if (false) ${body}; else calls.push('else'); JSON.stringify(calls)`;
		const linter = new Linter();
		const result = linter.verifyAndFix(code, {
			plugins: {unicorn: {rules: {'no-for-each': rule}}},
			rules: {'unicorn/no-for-each': 'error'},
		});
		t.assert.strictEqual(result.fixed, true);
		t.assert.deepStrictEqual(result.messages, []);
		t.assert.strictEqual(runInNewContext(code), '["else"]');
		t.assert.strictEqual(runInNewContext(result.output), '["else"]');
	}
});

test({
	valid: [],
	invalid: [
		'const values = [42]; values.forEach(function (value) { consume(eval("arguments[0]")); });',
		'const values = [42]; values.forEach(value => { eval("value = 1"); consume(value); });',
		'const values = [1]; values.forEach(value => { if (value === 1) { values.push(2); } });',
		'const values = [1]; values.forEach(value => { values.length = value + 1; });',
		'const values = [1]; values.forEach(value => update(values, value));',
		'const values = [1]; values.sort().forEach(value => { if (value === 1) { values.push(2); } });',
	].map(code => ({code, errors: 1})),
});

test({
	valid: [],
	invalid: [{
		code: 'class Queue { items = [1]; drain() { this.items.forEach(value => { if (value === 1) { this["items"].push(2); } }); } }',
		filename: 'queue.ts',
		languageOptions: {parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
		errors: 1,
	}],
});
