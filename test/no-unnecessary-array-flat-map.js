import {test as nodeTest} from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import outdent from 'outdent';
import plugin from '../index.js';
import {typescriptEslintParser} from '../scripts/parsers.js';
import checkedJavaScript from './utils/checked-javascript.js';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

const typescript = code => ({
	code,
	filename: 'file.ts',
	languageOptions: {parser: parsers.typescript},
});

const typeAware = code => ({
	code,
	filename: 'file.ts',
	languageOptions: {
		parser: typescriptEslintParser,
		parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
	},
});

const vueWithTypeScriptParser = code => ({
	code,
	filename: 'file.vue',
	languageOptions: {
		parser: parsers.vue,
		parserOptions: {parser: typescriptEslintParser},
	},
});

const conditionalNarrowing = outdent`
	const values = ['a', 1];
	const strings = values.flatMap(value => typeof value === 'string' && value.length < 4 ? [value] : []);
	strings[0].toUpperCase();
`;

test({
	valid: [
		'[...Iterator.from([1, 2])["map"](value => value).flatMap(function (value) { return [value * 2]; })];',
		'const method = Symbol.iterator; const alias = method; { const method = "values"; [1, 2][alias]().flatMap(function (value) { return [value * 2]; }).toArray(); }',
		'const values = condition ? Iterator.from([1]) : [2]; const result = [...values.flatMap((value, index) => [value + index])];',
		'const values = condition ? Iterator.from([1]) : undefined; const result = [...(values ?? []).flatMap((value, index) => [value + index])];',
		'const items = condition ? [1] : {flatMap(callback) { return callback(1, 0).flat(); }}; items.flatMap((value, index) => [value + index]);',
		'[1, 2][Symbol.iterator]().flatMap(function (value) { return [value * 2]; }).toArray();',
		'const method = Symbol.iterator; const iterator = [1, 2][method](); iterator.flatMap(value => [value * 2]);',
		'iterator.flatMap(function (value) { return [value * 2]; }).filter(Boolean).map(value => value).toArray();',
		'iterator?.flatMap(value => [value * 2])["map"](Number).toArray();',
		'function first(items) { return items?.flatMap(value => [value * 2]).next().value; } first([1].values());',
		'const read = items => [...items.take(1)?.flatMap(value => [value * 2])]; read([1].values());',
		'const read = items => [...items?.flatMap(value => [value * 2]).map(Number)["drop"](1)]; read([1, 2].values());',
		'(iterator?.flatMap(value => [value * 2]).map)(Number).toArray();',
		typescript('iterator?.flatMap(value => [value * 2]).toArray!();'),
		'const collect = (iterator, method) => iterator?.flatMap(value => [value * 2])[method](Number).toArray(); collect([1, 2].values(), "map");',
		'const options = []; iterator?.flatMap(value => [value * 2]).toArray(...options);',
		'iterator?.flatMap(value => [value * 2])[`toArray`]();',
		typescript('([1, 2][Symbol.iterator]()!).map(value => value).flatMap(value => [value * 2]);'),
		'const iterator = [1, 2].values(); iterator.flatMap(function (value) { return [value * 2]; }).toArray();',
		'Iterator.from([1, 2]).flatMap(value => value > 1 ? [value] : []).toArray();',
		'Iterator.from([1, 2])?.flatMap(value => [value * 2]);',
		'const from = Iterator.from; [...from([1, 2])?.flatMap(value => [value * 2])];',
		'const from = globalThis.Iterator?.from ?? Array.from; [...from([1, 2])?.flatMap(value => [value * 2])];',
		'function collect(method) { const from = Iterator[method] ?? Array.from; return [...from([1])?.flatMap(value => [value * 2])]; } collect("from");',
		'const Collection = globalThis.Iterator ?? Array; [...Collection.from([1])?.flatMap(value => [value * 2])];',
		'let items; [...(items ??= [1].values())?.flatMap(value => [value * 2])];',
		'let items = [1].values(); [...(items ??= [])?.flatMap(value => [value * 2])];',
		'let from = Iterator.from; [...(from ||= Array.from)([1])?.flatMap(value => [value * 2])];',
		'let items; [...(items = Iterator.from([1]))?.flatMap(value => [value * 2])];',
		'[...(0, Iterator.from)([1])?.flatMap(value => [value * 2])];',
		{
			name: 'long factory alias chains preserve iterator wrappers without overflowing the stack',
			code: [
				'const from0 = globalThis.Iterator?.from ?? Array.from;',
				...Array.from({length: 5000}, (_, index) => `const from${index + 1} = from${index};`),
				'from5000(items)?.flatMap(value => [value * 2]);',
			].join('\n'),
		},
		'/** @type {any} */ const from = globalThis.Iterator?.from ?? Array.from; from(items)?.flatMap(() => [1]);',
		typescript('const from: (items: number[]) => IteratorObject<number> = Iterator.from; from([1])?.flatMap(value => [value * 2]);'),
		'function* generate() { yield 1; } const create = condition ? Array.of : generate; [...create().flatMap(() => [1])];',
		{
			code: '[...Iterator.from([1])?.flatMap(value => [value * 2])];',
			languageOptions: {ecmaVersion: 2024, globals: {Iterator: 'off'}},
		},
		'[...globalThis?.Iterator.from([1])?.flatMap(value => [value * 2])];',
		'const name = "Iterator"; const key = name; { const name = "Array"; [...globalThis[key].from([1])?.flatMap(value => [value * 2])]; }',
		'[...Iterator["from"]([1])?.flatMap(value => [value * 2])];',
		'[...(Iterator?.from)([1, 2])?.flatMap(value => [value * 2])];',
		'[...([1, 2]?.values)()?.flatMap(value => [value * 2])];',
		'[...([1, 2].values()?.map)(Number)?.flatMap(value => [value * 2])];',
		typescript('items.values!()?.flatMap(value => [value * 2]);'),
		'[...[1, 2]["values"]()?.flatMap(value => [value * 2])];',
		'const args = []; [...[1, 2]["entries"](...args)?.flatMap(entry => [entry[0] + 1])];',
		'const args = []; [...[1, 2].values(...args)?.flatMap(value => [value * 2])];',
		'[...source[method]()?.flatMap(value => [value * 2])];',
		'[..."abc"["matchAll"](/a/g)?.flatMap(match => [match.index + 1])];',
		'[.../a/g[Symbol.matchAll]("abc")?.flatMap(match => [match.index + 1])];',
		'const patterns = [/a/g]; [..."abc".matchAll(...patterns)?.flatMap(match => [match.index + 1])];',
		'const result = [...source[method](items)?.flatMap(value => [value * 2])];',
		'new Map([["key", 1]]).values().filter(Boolean).flatMap(value => [value * 2]).toArray();',
		'function* values() { yield 1; } values().flatMap(value => { return [value * 2]; }).toArray();',
		'function* values() { yield 1; } [...values?.()?.flatMap(value => [value * 2])];',
		'const generate = function* () { yield 1; }; [...(generate && generate()).map(Number)?.flatMap(value => [value * 2])];',
		typescript('declare const values: IteratorObject<number>; values.flatMap(value => [value * 2]);'),
		typescript('function* generate() { yield 1; } const values: ReturnType<typeof generate> = generate(); [...values?.flatMap(() => [1])];'),
		typescript('declare const items: number[] | IteratorObject<number> | undefined; if (!Array.isArray(items)) { items?.flatMap(() => [1]); }'),
		typescript('type Items = number[] | ArrayIterator<number>; declare const items: Items; if (!Array.isArray(items)) { items.map(Number)?.flatMap(value => [value * 2]); }'),
		'array?.flatMap(value => value.active ? [value] : []);',
		'let items = {flatMap(callback) { return callback(1).join(); }}; items?.flatMap(value => [value * 2]);',
		'array?.flatMap(() => [new Array(1, 2)]);',
		'array?.flatMap(() => [condition ? new Map() : []]);',
		typeAware('declare const maps: Map<string, number>[]; maps.flatMap(map => map.has("a") ? [map] : []);'),
		'const source = {filter() { return {flatMap(callback) { return callback(1).join(); }}; }}; source?.filter(Boolean)?.flatMap(value => [value + 1]);',
		'const source = {filter() { return this; }, flatMap(callback) { return callback(1).join(); }}; (source.filter?.(Boolean))?.flatMap(() => [1]);',
		'const source = {map() { return this; }, flatMap(callback) { return callback(1).join(); }}; source["map"](Number, thisArgument)?.flatMap(value => [value + 1]);',
		'[1]?.flatMap(function expand(value) { return value ? [...expand(value - 1), value] : [0]; });',
		'array.flatMap(function expand(value) { if (value.children) { return value.children.map(child => expand(child).join()); } return [value.id * 2]; });',
		typescript('declare const numbers: number[] | undefined; numbers?.flatMap(value => [value]);'),
		typeAware('declare const values: number[][] | undefined; values?.flatMap(value => value.length ? [value] : []);'),
		typeAware(outdent`
			interface Item {name: string}
			const items: Item[] = [Object.assign([1, 2], {name: 'item'})];
			items?.flatMap(item => item.name ? [item] : []);
		`),
		'let value = 1; value = [1, 2]; array.flatMap(() => [value]);',
		'const object = {value: 1}; object.value = [1, 2]; array.flatMap(() => [object.value]);',
		'// @ts-check\n[1].flatMap(/** @returns {number[]} */ (value, index) => [value + index]);',
		'// @ts-check\n[1].filter(Boolean).flatMap(/** @returns {number[]} */ value => [value]);',
		'// @ts-check\n[1].flatMap(/** @type {(value: number, index: number) => number[]} */ ((value, index) => [value + index]));',
		'// @ts-check\n[1].flatMap((value, index) => /** @type {number[]} */ ([value + index]));',
		'// @ts-check\n[1].filter(Boolean).flatMap(value => /** @type {number[]} */ ([value]));',
		'// @ts-check\n[1].flatMap((value, index) => /** @type {number[]} */ (index > 0 ? [value + index] : []));',
		`// @ts-check\n${conditionalNarrowing}`,
		typescript('const value: string & any = [1, 2]; const output = [0].flatMap(() => [value]);'),
		typescript('type Unchecked = any; declare const value: number & Unchecked; array.flatMap(() => [value]);'),
		typescript('declare const value: string | (number & any); array.flatMap(() => [value]);'),
		typeAware('const value: string & any = [1, 2]; const output = [0].flatMap(() => [value]);'),
	],
	invalid: [
		{
			code: 'array?.flatMap(value => [value * 2] ? [1] : [2]);',
			output: 'array?.flatMap(value => [value * 2] ? 1 : 2);',
			errors: [
				{messageId: 'no-unnecessary-array-flat-map/array-wrapper'},
				{messageId: 'no-unnecessary-array-flat-map/array-wrapper'},
			],
		},
		...[
			['array?.flatMap(() => [1]);', 'array?.flatMap(() => 1);'],
			['let items = {}; items = [1]; items?.flatMap(() => [1]);', 'let items = {}; items = [1]; items?.flatMap(() => 1);'],
			['array?.flatMap(entries => [new Map(entries)]);', 'array?.flatMap(entries => new Map(entries));'],
			['const set = new Set(items); array.flatMap(() => [set]);', 'const set = new Set(items); array.flatMap(() => set);'],
			['array?.flatMap(function double(value) { return [value * 2]; });', 'array?.flatMap(function double(value) { return value * 2; });'],
			['numbers?.flatMap(value => value > 1 ? [value * 2] : []);', 'numbers?.flatMap(value => value > 1 ? value * 2 : []);'],
			['array.filter(Boolean)?.flatMap(value => [{value}]);', 'array.filter(Boolean)?.flatMap(value => ({value}));'],
			['array?.filter(Boolean)?.flatMap(value => [value * 2]);', 'array?.filter(Boolean)?.flatMap(value => value * 2);'],
			['array?.flatMap(value => [value * 2])["map"](String).join(",");', 'array?.flatMap(value => value * 2)["map"](String).join(",");'],
			['array?.flatMap(() => [1])[method](String).join(",");', 'array?.flatMap(() => 1)[method](String).join(",");'],
			['array?.flatMap(() => [1]).values().toArray();', 'array?.flatMap(() => 1).values().toArray();'],
			['let items = [1].values(); (items = array)?.flatMap(() => [1]);', 'let items = [1].values(); (items = array)?.flatMap(() => 1);'],
			['Array["from"](items).flatMap(() => [1]);', 'Array["from"](items).flatMap(() => 1);'],
			['const from = Array.from; from(items)?.flatMap(() => [1]);', 'const from = Array.from; from(items)?.flatMap(() => 1);'],
			['(Iterator.from, Array.from)(items)?.flatMap(() => [1]);', '(Iterator.from, Array.from)(items)?.flatMap(() => 1);'],
			['const Collection = Array; Collection.from(items)?.flatMap(() => [1]);', 'const Collection = Array; Collection.from(items)?.flatMap(() => 1);'],
			['const create = condition ? Array.from : Array.of; create(items)?.flatMap(() => [1]);', 'const create = condition ? Array.from : Array.of; create(items)?.flatMap(() => 1);'],
			['array["slice"]()?.flatMap(() => [1]);', 'array["slice"]()?.flatMap(() => 1);'],
			['(array?.slice)()?.flatMap(() => [1]);', '(array?.slice)()?.flatMap(() => 1);'],
			['Object["values"](record)?.flatMap(() => [1]);', 'Object["values"](record)?.flatMap(() => 1);'],
			['array[`slice`](1)?.flatMap(value => [value * 2]);', 'array[`slice`](1)?.flatMap(value => value * 2);'],
			[
				'const name = "slice"; const key = name; { const name = "matchAll"; array[key](1).flatMap(() => [1]); }',
				'const name = "slice"; const key = name; { const name = "matchAll"; array[key](1).flatMap(() => 1); }',
			],
		].map(([code, output]) => ({code, output, errors: [{messageId: 'no-unnecessary-array-flat-map/array-wrapper'}]})),
		...[
			[
				typeAware('declare const keys: string[]; keys.flatMap(key => key ? [new Map([[key, 1]])] : []);'),
				'declare const keys: string[]; keys.flatMap(key => key ? new Map([[key, 1]]) : []);',
			],
			[
				typescript('declare const numbers: number[] | undefined; numbers?.flatMap((value: number) => [value]);'),
				'declare const numbers: number[] | undefined; numbers?.flatMap((value: number) => value);',
			],
			[
				typeAware('declare const numbers: number[] | undefined; numbers?.flatMap(value => value > 1 ? [value * 2] : []);'),
				'declare const numbers: number[] | undefined; numbers?.flatMap(value => value > 1 ? value * 2 : []);',
			],
			[
				typeAware('declare const numbers: number[] | undefined; numbers?.flatMap(value => [value]);'),
				'declare const numbers: number[] | undefined; numbers?.flatMap(value => value);',
			],
			[
				typeAware('declare const values: (number | number[])[] | undefined; values?.flatMap<number | number[]>(value => Array.isArray(value) ? [value] : value > 0 ? [value] : []);'),
				'declare const values: (number | number[])[] | undefined; values?.flatMap<number | number[]>(value => Array.isArray(value) ? [value] : value > 0 ? value : []);',
			],
			[
				typeAware('declare const items: number[] | IteratorObject<number>; if (Array.isArray(items)) { items?.flatMap(() => [1]); }'),
				'declare const items: number[] | IteratorObject<number>; if (Array.isArray(items)) { items?.flatMap(() => 1); }',
			],
			[
				typeAware('declare const source: Record<string, (size: number) => number[] | undefined>; declare const method: string; source[method](1)?.flatMap(value => [value]);'),
				'declare const source: Record<string, (size: number) => number[] | undefined>; declare const method: string; source[method](1)?.flatMap(value => value);',
			],
		].map(([testCase, output]) => ({
			...testCase,
			errors: [{
				messageId: 'no-unnecessary-array-flat-map/array-wrapper',
				suggestions: [{messageId: 'no-unnecessary-array-flat-map/array-wrapper-suggestion', output}],
			}],
		})),
		{
			code: 'const items = condition ? [1] : null; if (items) { items.flatMap((value, index) => [value + index]); }',
			output: 'const items = condition ? [1] : null; if (items) { items.flatMap((value, index) => value + index); }',
			errors: [{messageId: 'no-unnecessary-array-flat-map/array-wrapper'}],
		},
		{
			code: '[1, 2].flatMap(function (value) { return [value * 2]; }).toArray();',
			output: '[1, 2].flatMap(function (value) { return value * 2; }).toArray();',
			errors: [{messageId: 'no-unnecessary-array-flat-map/array-wrapper'}],
		},
		{
			code: '[1, 2].values().toArray().flatMap(function (value) { return [value * 2]; });',
			output: '[1, 2].values().toArray().flatMap(function (value) { return value * 2; });',
			errors: [{messageId: 'no-unnecessary-array-flat-map/array-wrapper'}],
		},
		{
			code: '[1, 2]["map"](value => value).flatMap(function (value) { return [value * 2]; });',
			output: '[1, 2]["map"](value => value).flatMap(function (value) { return value * 2; });',
			errors: [{messageId: 'no-unnecessary-array-flat-map/array-wrapper'}],
		},
		{
			...typescript('declare const condition: boolean; const output = [0].flatMap(() => condition ? [1] : []); output.push(2);'),
			errors: [{
				messageId: 'no-unnecessary-array-flat-map/array-wrapper',
				suggestions: [{
					messageId: 'no-unnecessary-array-flat-map/array-wrapper-suggestion',
					output: 'declare const condition: boolean; const output = [0].flatMap(() => condition ? 1 : []); output.push(2);',
				}],
			}],
		},
		{
			code: '// @ts-check\n[1].flatMap((value, index) => [value + index]);',
			errors: [{
				messageId: 'no-unnecessary-array-flat-map/array-wrapper',
				suggestions: [{
					messageId: 'no-unnecessary-array-flat-map/array-wrapper-suggestion',
					output: '// @ts-check\n[1].flatMap((value, index) => value + index);',
				}],
			}],
		},
		{
			...checkedJavaScript('[1].flatMap(value => value > 0 ? [value + 1] : []);'),
			errors: [{
				messageId: 'no-unnecessary-array-flat-map/array-wrapper',
				suggestions: [{
					messageId: 'no-unnecessary-array-flat-map/array-wrapper-suggestion',
					output: '[1].flatMap(value => value > 0 ? value + 1 : []);',
				}],
			}],
		},
		{
			code: '/** @type {number[]} */\nconst values = [1];\nvalues.flatMap(value => value > 0 ? [value + 1] : []);',
			errors: [{
				messageId: 'no-unnecessary-array-flat-map/array-wrapper',
				suggestions: [{
					messageId: 'no-unnecessary-array-flat-map/array-wrapper-suggestion',
					output: '/** @type {number[]} */\nconst values = [1];\nvalues.flatMap(value => value > 0 ? value + 1 : []);',
				}],
			}],
		},
		{
			code: '[].flatMap(() => Math.random() ? [1] : [2, 3]);',
			output: '[].flatMap(() => Math.random() ? 1 : [2, 3]);',
			errors: [{messageId: 'no-unnecessary-array-flat-map/array-wrapper'}],
		},
		{
			...typescript('declare const value: string; [].flatMap(function () { if (Math.random()) { return [value]; } return [2, 3]; });'),
			errors: [{
				messageId: 'no-unnecessary-array-flat-map/array-wrapper',
				suggestions: [{
					messageId: 'no-unnecessary-array-flat-map/array-wrapper-suggestion',
					output: 'declare const value: string; [].flatMap(function () { if (Math.random()) { return value; } return [2, 3]; });',
				}],
			}],
		},
		{
			...typescript('declare const value: string & {brand: true}; array.flatMap(() => [value]);'),
			errors: [{
				messageId: 'no-unnecessary-array-flat-map/array-wrapper',
				suggestions: [{
					messageId: 'no-unnecessary-array-flat-map/array-wrapper-suggestion',
					output: 'declare const value: string & {brand: true}; array.flatMap(() => value);',
				}],
			}],
		},
		...[
			'boolean',
			outdent`\`item:\${string}\``,
			'unique symbol',
		].map(type => {
			const declaration = `declare const data: {readonly value: ${type}};`;
			return {
				...typeAware(`${declaration} [0].flatMap(() => [data.value]);`),
				errors: [{
					messageId: 'no-unnecessary-array-flat-map/array-wrapper',
					suggestions: [{
						messageId: 'no-unnecessary-array-flat-map/array-wrapper-suggestion',
						output: `${declaration} [0].flatMap(() => data.value);`,
					}],
				}],
			};
		}),
	],
});

nodeTest('preserves narrowing in a virtual TypeScript file', t => {
	const linter = new Linter();
	const {output, messages} = linter.verifyAndFix(conditionalNarrowing, {
		files: ['**/*.ts'],
		plugins: {unicorn: plugin},
		rules: {'unicorn/no-unnecessary-array-flat-map': 'error'},
	}, {filename: 'example.md/0_example.ts', physicalFilename: 'example.md'});

	t.assert.strictEqual(output, conditionalNarrowing);
	t.assert.deepStrictEqual(messages, []);
});

test.svelte({
	testerOptions: {languageOptions: {parserOptions: {parser: typescriptEslintParser}}},
	valid: [`<script lang="ts">\n${conditionalNarrowing}\n</script>`],
	invalid: [{
		code: `<script>\n${conditionalNarrowing}\n</script>`,
		output: outdent`
			<script>
			const values = ['a', 1];
			const strings = values.filter(value => typeof value === 'string' && value.length < 4);
			strings[0].toUpperCase();
			</script>
		`,
		errors: [{messageId: 'no-unnecessary-array-flat-map', data: {method: 'filter'}}],
	}],
});

nodeTest('moving flatMap before toArray keeps the array wrappers required by the iterator', t => {
	const linter = new Linter();
	const config = {
		plugins: {unicorn: plugin},
		rules: {
			'unicorn/prefer-iterator-to-array-at-end': 'error',
			'unicorn/no-unnecessary-array-flat-map': 'error',
		},
	};
	for (const code of [
		'[1, 2][Symbol.iterator]().toArray().flatMap(function (value) { return [value * 2]; });',
		'const read = iterator => iterator.toArray().flatMap(function (value) { return [value * 2]; }); read(Iterator.from([1, 2]));',
	]) {
		const message = linter.verify(code, config).find(({ruleId}) => ruleId === 'unicorn/prefer-iterator-to-array-at-end');
		const {range, text} = message.suggestions[0].fix;
		const [start, end] = range;
		const suggested = code.slice(0, start) + text + code.slice(end);
		const {output, messages} = linter.verifyAndFix(suggested, config);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(output, suggested);
		t.assert.deepStrictEqual([...runInNewContext(output)], [2, 4]);
	}
});

test.snapshot({
	valid: [
		'array.map(value => value);',
		'array.filter(value => value.active);',
		'array.filter(value => value.active).map(value => value.id);',
		'array.flatMap(value => [value, value * 2]);',
		'array.flatMap(value => [value, ...value.children]);',
		'array.flatMap(value => value.children);',
		'array.flatMap(value => []);',
		'array.flatMap(value => condition ? [] : [value]);',
		'array.flatMap(value => value.active ? [] : [value]);',
		'array.flatMap?.(value => [value]);',
		'array?.flatMap(value => [value]);',
		'array[flatMap](value => [value]);',
		'array.flatMap(value => [value], thisArgument);',
		'array.flatMap(async value => [value]);',
		'array.flatMap((value, index) => [value]);',
		'array.flatMap(({id}) => [id]);',
		'array.flatMap(value => { return [value]; });',
		'array.flatMap(function (value) { return [value]; });',
		'array.flatMap(...[value => [value]]);',
		'array.flatMap(value => value.active ? [value.id] : [value.name]);',
		'array.flatMap(value => value.active ? [value.id, value.name] : []);',
		'({flatMap(callback) { return callback(1); }}).flatMap(value => [value]);',
		'({filter() { return {flatMap() {}}; }}).filter(value => value.active).flatMap(value => [value.id]);',
		'new Set().flatMap(value => [value]);',
		'new Set().filter(value => value.active).flatMap(value => [value]);',
		typeAware('interface Collection {flatMap(callback: (value: string) => string[]): string[]} declare const collection: Collection; collection.flatMap(value => [value]);'),
		typeAware(outdent`
			interface Items extends ReadonlyArray<number> {
				flatMap<U, This = undefined>(callback: (this: This, value: number, index: number, array: number[]) => readonly U[], thisArg?: This): U[];
			}
			const holder: {items: Items} = {items: [1, 2]};
			holder.items.flatMap((value, index) => index ? [value] : []);
		`),
		typeAware(outdent`
			interface PlainItems extends ReadonlyArray<number> {kind: 'plain'}
			interface StrictItems extends ReadonlyArray<number> {
				kind: 'strict';
				flatMap<U, This = undefined>(callback: (this: This, value: number, index: number, array: number[]) => readonly U[], thisArg?: This): U[];
			}
			declare const holder: {items: PlainItems | StrictItems};
			holder.items.flatMap((value: number, index: number) => index ? [value] : []);
		`),
		typeAware(outdent`
			interface Items extends ReadonlyArray<number> {extra: boolean}
			interface Collection {
				flatMap(callback: (value: number, index: number) => {index: number}[]): {index: number}[];
			}
			declare const holder: {items: Items | Collection};
			holder.items.flatMap((value: number, index: number) => value ? [{index}] : []);
		`),
		typeAware(outdent`
			declare class ArraySubclass<T> extends Array<T> {}
			interface ArraySubclass<T> {extra: boolean}
			declare const holder: {items: ArraySubclass<number>};
			holder.items.flatMap((value, index) => value ? [{index}] : []);
		`),
		typeAware(outdent`
			interface Collection {
				filter(callback: (value: string) => boolean): {flatMap(callback: (value: string) => string[]): string[]};
			}
			declare const collection: Collection;
			collection.filter(value => value.length > 0).flatMap(value => [value]);
		`),
		typescript(outdent`
			type RecordType = 'a' | 'b';
			type Record = {_id: string; type?: RecordType};
			declare const records: Record[];
			declare const newIds: string[];
			const types = new Set(records.flatMap(record => newIds.includes(record._id) && record.type ? [record.type] : []));
		`),
		typescript('declare const array: Array<string | undefined>; array.flatMap(value => value ? [value] : []);'),
		typescript('function foo(array: string[]) { return array.flatMap(value => value.length > 1 ? [value!] : []); }'),
		typescript('function foo(array: string[]) { return array.flatMap(value => value.length > 1 ? [value satisfies string] : []); }'),
		vueWithTypeScriptParser(outdent`
			<script setup lang="ts">
			type RecordType = 'a' | 'b';
			type Record = {_id: string; type?: RecordType};
			declare const records: Record[];
			declare const newIds: string[];
			const types = new Set(records.flatMap(record => newIds.includes(record._id) && record.type ? [record.type] : []));
			</script>
		`),
		vueWithTypeScriptParser(outdent`
			<script lang="ts">
			declare const array: Array<{active: boolean}>;
			array.flatMap(value => value.active ? [value] : []);
			</script>
		`),
		vueWithTypeScriptParser(outdent`
			<script lang="tsx">
			type Item = {active: boolean; id: string};
			declare const array: Item[];
			array.flatMap(value => value.active ? [value.id] : []);
			</script>
		`),
		vueWithTypeScriptParser(outdent`
			<script setup lang="tsx">
			type Item = {active: boolean; id: string};
			declare const array: Item[];
			array.flatMap(value => value.active ? [value.id] : []);
			</script>
		`),
	],
	invalid: [
		'array.flatMap(value => [value]);',
		'array.flatMap(value => [value.id]);',
		'array.flatMap(value => [{id: value.id}]);',
		'array.flatMap(value => [(value.id, value.name)]);',
		'array.flatMap(value => [/* comment */ value]);',
		'array.filter(value => value.active).flatMap(value => [value.id]);',
		'array.filter(value => value.active).flatMap(value => [value]);',
		'array.filter(value => value.active).flatMap(value => [{id: value.id}]);',
		'array.filter(value => value.active).flatMap(value => [(value.id, value.name)]);',
		'array.flatMap(value => value.active ? [value] : []);',
		'array.flatMap(value => value.active ? [value.id] : []);',
		'class ArraySubclass extends Array { method() { return super.flatMap(value => [value.id]); } }',
		'class ArraySubclass extends Array { method() { return super.flatMap(value => value.active ? [value] : []); } }',
		'class ArraySubclass extends Array { method() { return super.flatMap(value => value.active ? [value.id] : []); } }',
		'array.flatMap(value => value.active ? [/* comment */ value.id] : []);',
		'array.flatMap(value => (value.active) ? ([value.id]) : []);',
		'array.flatMap(value => value.active ? [{id: value.id}] : []);',
		'array.flatMap(value => value.active ? [(value.id, value.name)] : []);',
		'array.flatMap(value => (value = value.id) ? [value] : []);',
		'array.flatMap(value => (index++, value.active) ? [index] : []);',
		'array.flatMap(value => value.active ? [sideEffect(value)] : []);',
		outdent`
			const result = array
				.filter(value => value.active)
				.flatMap(value => [value.id]);
		`,
		'array.filter(value => value.active).flatMap(value => [/* comment */ value.id]);',
		{
			code: 'array.filter<string>(value => value.active).flatMap(value => [value.id]);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'array.filter(value => value.active).flatMap<string>(value => [value.id]);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'array.filter((value: string) => value.length > 1).flatMap(value => [value.length]);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'array.filter((value): value is string => typeof value === "string").flatMap(value => [value.length]);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'function foo(array: string[]) { return array.flatMap((value: string) => [value as string]); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'array.flatMap(value => [{id: value.id} as Item]);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'array.flatMap(value => [{id: value.id} satisfies Item]);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'array.flatMap(value => [<Item>{id: value.id}]);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'array.flatMap(value => [{id: value.id}!]);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'array.flatMap<string>(value => [value]);',
			languageOptions: {parser: parsers.typescript},
		},
		typeAware('declare const array: string[]; array.flatMap(value => [value]);'),
		typescript('array.filter(value => value).flatMap(value => [value as string]);'),
		typescript('array.filter(value => value).flatMap(value => [value satisfies string]);'),
		typescript('array.filter(value => value).flatMap(value => [<string>value]);'),
		typescript('array.filter(value => value).flatMap(value => [value!]);'),
		typescript('array.filter(value => value).flatMap(value => [{id: value.id} as Item]);'),
		typescript('array.filter(value => value).flatMap(value => [(value.id, value.name) as Item]);'),
		vueWithTypeScriptParser('<script setup lang="ts">array.flatMap(value => [value.id]);</script>'),
		vueWithTypeScriptParser('<script setup lang="tsx">array.flatMap(value => [value.id]); array.flatMap(value => value.active ? [value.id] : []);</script>'),
		{
			code: '<script>array.flatMap(value => value.active ? [value] : []);</script>',
			filename: 'file.vue',
			languageOptions: {parser: parsers.vue},
		},
		{
			code: '<script setup lang="js">array.flatMap(value => value.active ? [value.id] : []);</script>',
			filename: 'file.vue',
			languageOptions: {parser: parsers.vue},
		},
		vueWithTypeScriptParser('<script lang="js">array.flatMap(value => value.active ? [value.id] : []);</script>'),
		'(array).flatMap(value => value.active ? [value] : []);',
		'(array).flatMap(value => value.active ? [value.id] : []);',
		'tag`array`.flatMap(value => value.active ? [value] : []);',
		{
			code: 'array.flatMap((value: string) => value.length > 1 ? [value] : []);',
			languageOptions: {parser: parsers.typescript},
		},
	],
});

test.snapshot({
	valid: [
		'array.flatMap(() => [unknown]);',
		'array.flatMap(() => condition ? [[1]] : [2, 3]);',
		'array.flatMap(() => condition ? [Array.of(1)] : [2, 3]);',
		'array.flatMap(() => condition ? [...values] : [2, 3]);',
		'array.flatMap(() => condition ? [,] : [2, 3]);',
		'array.flatMap(() => { const values = [1]; return values; });',
		'array.flatMap(() => { function nested() { return [1]; } return [2, 3]; });',
		'array.flatMap(() => { const nested = () => [1]; return [2, 3]; });',
		'array.flatMap(() => { if ([1]) { return [2, 3]; } });',
		'array.flatMap(() => ({values: [1]}));',
		'array.flatMap(async () => [1]);',
		'array.flatMap(function * () { return [1]; });',
		'array.flatMap?.(() => [1]);',
		'array["flatMap"](() => [1]);',
		'array.flatMap(() => [1], thisArgument);',
		'new Set().flatMap(() => [1]);',
		'({flatMap(callback) { return callback(); }}).flatMap(() => [1]);',
		'const value = []; array.flatMap(() => condition ? [value] : [2, 3]);',
		'array.flatMap(callback);',
		typescript('array.flatMap((): number[] => [1]);'),
		typescript('array.flatMap(function (): number[] { return [1]; });'),
		typescript('declare const value: any; array.flatMap(() => [value]);'),
		typescript('declare const value: unknown; array.flatMap(() => [value]);'),
		typescript('declare const value: {}; array.flatMap(() => [value]);'),
		typescript('declare const value: object; array.flatMap(() => [value]);'),
		typescript('declare const value: {length: number}; array.flatMap(() => [value]);'),
		typescript('declare const value: string[]; array.flatMap(() => [value]);'),
		typescript('declare const value: readonly string[]; array.flatMap(() => [value]);'),
		typescript('declare const value: [string]; array.flatMap(() => [value]);'),
		typescript('declare const value: string | string[]; array.flatMap(() => [value]);'),
		typescript('declare const value: string | {}; array.flatMap(() => [value]);'),
		typescript('declare const value: void; array.flatMap(() => [value]);'),
		typescript('array.flatMap(() => [1] as number[]);'),
		typeAware('declare const array: (string | string[])[]; array.flatMap(value => condition ? [value] : ["a", "b"]);'),
		typeAware('declare const array: {}[]; array.flatMap(value => condition ? [value] : [1, 2]);'),
	],
	invalid: [
		'array.flatMap(() => [1]);',
		'array.flatMap(() => condition ? [1] : [2]);',
		'array.flatMap(() => condition ? [] : [1]);',
		'array.flatMap(() => condition ? (otherCondition ? [1] : [2, 3]) : [4]);',
		'array.flatMap(() => { if (condition) { return [1]; } return [2, 3]; });',
		'array.flatMap(function (value, index) { return [index + 1]; });',
		'array.flatMap(({value}, index) => condition ? [index + 1] : [value, index]);',
		'array.flatMap(() => [null]);',
		'array.flatMap(() => [true]);',
		'array.flatMap(() => [1n]);',
		'array.flatMap(() => [/expression/]);',
		outdent`array.flatMap(() => [\`value: \${value}\`]);`,
		'array.flatMap(() => [typeof value]);',
		'array.flatMap(() => [void value]);',
		'array.flatMap(() => [!value]);',
		'array.flatMap(() => [left + right]);',
		'array.flatMap(() => [{value}]);',
		'array.flatMap(() => [function () {}]);',
		'array.flatMap(() => [() => [1]]);',
		'array.flatMap(() => [class {}]);',
		'const value = 1; array.flatMap(() => condition ? [value] : [2, 3]);',
		'array.flatMap(() => [1,]);',
		'array.flatMap(() => [(1)]);',
		'array.flatMap(() => [(sideEffect(), 1)]);',
		'array.flatMap(() => ([{value}]));',
		'array.flatMap(() => [/* keep */ 1]);',
		'array.flatMap(() => [1 /* keep */]);',
		'array.flatMap(() => [{/* keep */ value}]);',
		'array.flatMap(() => [({value: 1} /* keep */)]);',
		'array.flatMap(() => { return [((/* keep */ 1 /* keep */))]; });',
		'array.flatMap(() => {return[1];});',
		'array.flatMap(() => { return [\n  1,\n]; });',
		'array.flatMap(() => {\r\n  return [\r\n    1,\r\n  ];\r\n});',
		'array.flatMap(() => condition ? [array.flatMap(() => [1])] : [2, 3]);',
		typescript('declare const value: string; array.flatMap(() => [value]);'),
		typescript('declare const value: number; array.flatMap(() => [value]);'),
		typescript('declare const value: boolean; array.flatMap(() => [value]);'),
		typescript('declare const value: bigint; array.flatMap(() => [value]);'),
		typescript('declare const value: symbol; array.flatMap(() => [value]);'),
		typescript('declare const value: string | number; array.flatMap(() => [value]);'),
		typescript('declare const value: string | undefined; array.flatMap(() => [value]);'),
		typescript('declare const value: "a" | 1 | true; array.flatMap(() => [value]);'),
		typescript('function foo(array: string[]) { return array.flatMap((value: string) => value.length > 1 ? [value] : []); }'),
		typescript('type Record = {type?: string}; declare const records: Record[]; records.flatMap(record => record.type ? [{type: record.type}] : []);'),
		typescript('array.flatMap(() => [value as string]);'),
		typescript('array.flatMap(() => [<string>value]);'),
		typescript('declare const value: string; array.flatMap(() => [value satisfies string]);'),
		typescript('declare const value: string; array.flatMap(() => [value!]);'),
		typescript('function foo(array: string[]) { return array.flatMap(value => value.length > 1 ? [value as string] : []); }'),
		typescript('array.flatMap<string>(() => condition ? ["a"] : ["b", "c"]);'),
		typeAware('declare const array: string[]; array.flatMap(value => condition ? [value] : ["a", "b"]);'),
		typeAware('declare const array: (string | number)[]; array.flatMap(value => condition ? [value] : [1, 2]);'),
		typeAware('declare const array: {type?: string}[]; array.flatMap(value => value.type ? [value.type] : []);'),
		vueWithTypeScriptParser('<script setup lang="ts">declare const value: string; array.flatMap(() => condition ? [value] : ["a", "b"]);</script>'),
		typescript('const value = "a"; declare const condition: boolean; const output = [0].flatMap(() => { if (condition) { return [value]; } return []; }); output.push("b");'),
		typeAware('declare const condition: boolean; const output = [0].flatMap(() => condition ? [1] : []); output.push(2);'),
		typeAware(outdent`
			interface Items<T> extends ReadonlyArray<T> {extra: boolean}
			declare const holder: {items: Items<number>};
			holder.items.flatMap((value, index) => value ? [{index}] : []);
		`),
		typeAware(outdent`
			import type {ObjectLiteralExpression} from 'typescript';
			declare const node: ObjectLiteralExpression;
			node.properties.flatMap((value, index) => value ? [{index}] : []);
		`),
		typeAware(outdent`
			interface Items<T> extends Array<T> {}
			interface Rows extends Items<number> {extra: boolean}
			declare const holder: {values(): Rows};
			holder.values().flatMap((value, index) => value ? [{index}] : []);
		`),
		typeAware(outdent`
			interface Items extends ReadonlyArray<number> {extra: boolean}
			interface Collection {
				flatMap(callback: (value: number, index: number) => {index: number}[]): {index: number}[];
			}
			declare const items: Items | Collection;
			if (\'every\' in items) {
				items.flatMap((value, index) => value ? [{index}] : []);
			}
		`),
		typeAware(outdent`
			interface Items<T> {extra: boolean}
			interface Items<T> extends ReadonlyArray<T> {}
			declare const items: Items<number>;
			items.flatMap((value, index) => value ? [{index}] : []);
		`),
		typeAware(outdent`
			interface LeftItems extends ReadonlyArray<number> {kind: 'left'}
			interface RightItems extends ReadonlyArray<number> {kind: 'right'}
			declare const holder: {items: LeftItems | RightItems};
			holder.items.flatMap((value, index) => value ? [{index}] : []);
		`),
	],
});

// An element that starts with `{` needs parentheses as a concise arrow function body
test.snapshot({
	valid: [],
	invalid: [
		'foo.flatMap(x => x ? [{a: x}.a] : []);',
		'foo.filter(Boolean).flatMap(x => [{a: x}.a]);',
	],
});

test({
	valid: [],
	invalid: [
		{
			...typeAware('interface Rows extends Array<number[]> {extra: boolean} declare const holder: {rows: Rows}; holder.rows.filter(Boolean).flatMap(row => [row]);'),
			output: 'interface Rows extends Array<number[]> {extra: boolean} declare const holder: {rows: Rows}; holder.rows.filter(Boolean).map(row => row);',
			errors: [{messageId: 'no-unnecessary-array-flat-map', data: {method: 'map'}}],
		},
		{
			code: 'function select(array) { return(array.flatMap)(value => value ? [value] : []); }',
			output: 'function select(array) { return(array.filter)(value => value); }',
			errors: [{messageId: 'no-unnecessary-array-flat-map', data: {method: 'filter'}}],
		},
		{
			code: 'function select(array) { return(array.flatMap)(value => value ? [value.id] : []); }',
			errors: [{
				messageId: 'no-unnecessary-array-flat-map',
				suggestions: [{
					messageId: 'no-unnecessary-array-flat-map/filter-map-suggestion',
					output: 'function select(array) { return(array.filter)(value => value).map(value => value.id); }',
				}],
			}],
		},
		{
			code: 'array.filter(Boolean).flatMap(value => [(/* keep */ value)]);',
			output: 'array.filter(Boolean).map(value => (/* keep */ value));',
			errors: 1,
		},
		{
			code: 'array.flatMap(value => (/* keep */ value.active) ? [value] : []);',
			output: 'array.filter(value => (/* keep */ value.active));',
			errors: 1,
		},
		{
			code: 'array.flatMap(value => value.active ? [(/* keep */ value)] : []);',
			output: null,
			errors: 1,
		},
		{
			code: 'array.flatMap(value => value.active ? [(value.id /* keep */)] : []);',
			errors: [{
				messageId: 'no-unnecessary-array-flat-map',
				suggestions: [{
					messageId: 'no-unnecessary-array-flat-map/filter-map-suggestion',
					output: 'array.filter(value => value.active).map(value => (value.id /* keep */));',
				}],
			}],
		},
		{
			code: 'array /* keep */ .flatMap((value) => /* keep */ value.active ? [value] : []);',
			output: 'array /* keep */ .filter((value) => /* keep */ value.active);',
			errors: [{messageId: 'no-unnecessary-array-flat-map', data: {method: 'filter'}}],
		},
		{
			code: '({array: values}.array.flatMap)(value => value ? [value] : []);',
			output: '({array: values}.array.filter)(value => value);',
			errors: 1,
		},
		{
			code: '({array: values}.array.flatMap)(value => value ? [value + 1] : []);',
			errors: [{
				messageId: 'no-unnecessary-array-flat-map', suggestions: [{
					messageId: 'no-unnecessary-array-flat-map/filter-map-suggestion',
					output: '({array: values}.array.filter)(value => value).map(value => value + 1);',
				}],
			}],
		},
		{
			code: 'const result = ({array: values}.array.flatMap)(value => value ? [value] : []);',
			output: 'const result = ({array: values}.array.filter)(value => value);',
			errors: 1,
		},
	],
});
