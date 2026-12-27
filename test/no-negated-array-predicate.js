import {test as nodeTest} from 'node:test';
import {Linter} from 'eslint';
import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test, rule, ruleId} = getTester(import.meta);

test({
	valid: ['&& ready', '? 1 : 2', 'as boolean', 'satisfies boolean'].map(wrapper => ({
		code: `function* foo(array) { yield !\narray.every(value => value) ${wrapper}; }`,
		languageOptions: {parser: parsers.typescript},
	})),
	invalid: [
		...[
			'return !\narray.every(value => value)',
			'return !\narray.every(value => value) && ready',
			'throw !\narray.every(value => value) && ready',
		].map(expression => ({
			code: `<template><button @click="() => { ${expression}; }"></button></template>`,
			languageOptions: {parser: parsers.vue},
			errors: 1,
		})),
		...['return', 'throw'].map(keyword => ({
			code: `function foo(array, ready) { ${keyword} !\narray.every(value => value) && ready; }`,
			output: `function foo(array, ready) { ${keyword} ( \narray.some(value => !value) && ready); }`,
			errors: 1,
		})),
		...[
			['function* foo(array) { yield (!\narray.every(value => value)) as boolean; }', 'function* foo(array) { yield (\narray.some(value => !value)) as boolean; }'],
			['function* foo(array) { yield <boolean>!\narray.every(value => value); }', 'function* foo(array) { yield <boolean>\narray.some(value => !value); }'],
			['!items.some(item => {return!(item.active);});', 'items.every(item => {return (item.active);});'],
			// TypeScript: the `!` is inside the non-null assertion
			['const a = !foo.every(x => x.b)!;', 'const a = foo.some(x => !x.b)!;'],
			['const a = !foo.some(x => x.b)!;', 'const a = foo.every(x => !x.b)!;'],
			['const a = !(foo.every(x => x.b) as boolean);', 'const a = (foo.some(x => !x.b) as boolean);'],
		].map(([code, output]) => ({
			code,
			filename: 'file.ts',
			languageOptions: {parser: parsers.typescript},
			errors: [{
				messageId: 'no-negated-array-predicate',
				suggestions: [{messageId: 'swap-array-predicate', output}],
			}],
		})),
	],
});

test.vue({
	valid: [],
	invalid: [
		...[
			'<template><button @click="setup()\n![1].every(value => value > 0)"></button></template>',
			'<template><button @click="setup()\n!([1].every(value => value > 0))"></button></template>',
			'<template><div>{{ (() => { setup()\n![1].every(value => value > 0) })() }}</div></template>',
			'<template><button @click="return!array.some(value => value)"></button></template>',
		].map(code => ({code, errors: 1})),
		{
			code: '<template><button @click="() => !array.every(value => value)"></button></template>',
			output: '<template><button @click="() => array.some(value => !value)"></button></template>',
			errors: 1,
		},
	],
});

test.snapshot({
	valid: [
		'array.some(element => test(element));',
		'array.every(element => test(element));',
		'!array.some(Boolean);',
		'!array.every(Boolean);',
		'!array["some"](element => test(element));',
		'!array.some(...predicates);',
		'!array?.some(element => test(element));',
		'!array.some?.(element => test(element));',
		'!"foo".some(element => test(element));',
		'!new Collection().some(element => test(element));',
		'!array.some(element => { return; });',
		'!array.some(element => { if (foo) { return true; } return test(element); });',
		'!array.some(async element => test(element));',
		'!array.some(function * (element) { return test(element); });',
		outdent`
			function * foo() {
				yield!
					array.some(element => test(element));
			}
		`,
		{
			code: '!array.some((element): boolean => test(element));',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: '!array.some((element): element is string => typeof element === "string");',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: '!array.some(function <T>(element) { return test(element); });',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: '!array.some<string>(element => test(element));',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		'!array.some(element => test(element));',
		'!array.every(element => test(element));',
		'!array.some(element => !test(element));',
		'!array.every(element => !test(element));',
		'!array.some(element => !({}));',
		'!array.some(element => !((foo, bar)));',
		'!array.some((element) => (test(element)));',
		'!array.some(element => ({}));',
		'!array.some(element => element.foo && element.bar);',
		'!array.some(element => element.foo ? element.bar : element.baz);',
		'!array.some(element => /* before */ test(element));',
		'!array.some(element => test(element) /* after */);',
		'!array.some(element => { return test(element); });',
		'!array.some(element => { return !({}); });',
		'!array.every(function (element) { return test(element); });',
		'!array.some(function (element) { return !test(element); }, thisArgument);',
		'if (!array.some(element => test(element))) {}',
		'const isMissing = !array.some(element => test(element));',
		'Boolean(!array.every(element => test(element)));',
		'foo(!array.some(element => test(element)));',
		'!((array.some(element => test(element))));',
		outdent`
			foo
			!array.some(element => test(element))
		`,
		outdent`
			foo()
			![].some(element => test(element))
		`,
		outdent`
			function foo() {
				return!array.some(element => test(element));
			}
		`,
		outdent`
			function foo() {
				return!
					array.some(element => test(element));
			}
		`,
		outdent`
			function foo() {
				throw!array.some(element => test(element));
			}
		`,
		outdent`
			function foo() {
				throw!
					array.some(element => test(element));
			}
		`,
		{
			code: '!array.some(element => element!.enabled);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: '!array.some(element => (element as Item).enabled);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: '!array.some(element => (element satisfies Item).enabled);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: '!array.some(element => element as unknown);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: '!array.some(element => element satisfies unknown);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: '<template><div v-if="!array.some(element => test(element))"></div></template>',
			languageOptions: {parser: parsers.vue},
		},
		{
			code: '<template><div v-if="![].some(element => test(element))"></div></template>',
			languageOptions: {parser: parsers.vue},
		},
		{
			code: '<template><div v-if="!(array.some(element => test(element)))"></div></template>',
			languageOptions: {parser: parsers.vue},
		},
		// A typed array shares `Array#some()` and `Array#every()`
		{
			code: 'function f(array: Int8Array) { return !array.some(element => test(element)); }',
			languageOptions: {parser: parsers.typescript},
		},
		'!array.some(element => !{foo: element}.foo);',
		{
			code: '<template><div v-if="!array.some(element => (test(element)))"></div></template>',
			languageOptions: {parser: parsers.vue},
		},
		'!array.some(element => test(/* comment */ element));',
		'! /* comment */ array.some(element => test(element));',
		{
			code: '<template>{{ ! /* comment */ array.some(element => test(element)) }}</template>',
			languageOptions: {parser: parsers.vue},
		},
		{
			code: '<template><div :class="!array.some(element => !/* comment */element)" /></template>',
			languageOptions: {parser: parsers.vue},
		},
		{
			code: '<template>{{ !array.every(element => test(/* comment */ element)) }}</template>',
			languageOptions: {parser: parsers.vue},
		},
		{
			code: '<template>{{ !array.every(element => (/* keep */ element)) }}</template>',
			languageOptions: {parser: parsers.vue},
		},
		{
			code: '<template>{{ !array.some(element => (((element /* keep */)))) }}</template>',
			languageOptions: {parser: parsers.vue},
		},
		'!array.every(element => ((/* before */ element /* after */)));',
		{
			code: '<template>{{ !array.every(element => /* before */ (element) /* after */) }}</template>',
			languageOptions: {parser: parsers.vue},
		},
		{
			code: '<template>{{ !array.some(element => { /* keep */ return test(element); }) }}</template>',
			languageOptions: {parser: parsers.vue},
		},
		{
			code: '<template>{{ !array.some(element => { return test(/* keep */ element); }) }}</template>',
			languageOptions: {parser: parsers.vue},
		},
	],
});

test({
	valid: [],
	invalid: [
		{
			code: 'previous()\n![].some(item => // keep\ncheck(item));',
			output: 'previous()\n;[].every(item => // keep\n!check(item));',
			errors: [{messageId: 'no-negated-array-predicate'}],
		},
		{
			code: '!items.every(item => {return!item.active;});',
			output: 'items.some(item => {return item.active;});',
			errors: 1,
		},
		...[
			['!items.every(item => !(cache[item] = lookup(item)));', 'items.some(item => (cache[item] = lookup(item)));'],
			['!items.some(item => {return !(cache[item] = lookup(item));});', 'items.every(item => {return (cache[item] = lookup(item));});'],
		].map(([code, output]) => ({code, output, errors: 1})),
		{
			code: '<script>const value = ![].some(element => test(element));</script><template>{{ !array.every(element => test(/* keep */ element)) }}</template>',
			output: '<script>const value = [].every(element => !test(element));</script><template>{{ !array.every(element => test(/* keep */ element)) }}</template>',
			filename: 'file.vue',
			languageOptions: {parser: parsers.vue},
			errors: [
				{messageId: 'no-negated-array-predicate'},
				{messageId: 'no-negated-array-predicate'},
			],
		},
	],
});

test.snapshot({
	valid: [],
	invalid: [
		{
			code: '{!array.some(element => test(/* keep */ element))}',
			filename: 'file.svelte',
			languageOptions: {parser: parsers.svelte},
		},
		{
			code: '<!-- keep -->{!array.some(element => test(element))}',
			filename: 'file.svelte',
			languageOptions: {parser: parsers.svelte},
		},
	],
});

test({
	valid: [],
	invalid: [
		...[
			['!{array: [1]}.array.some(value => value);', '({array: [1]}.array.every(value => !value));'],
			['const value = !{array: [1]}.array.some(value => value);', 'const value = {array: [1]}.array.every(value => !value);'],
			['const read = () => !{array: [1]}.array.some(value => value);', 'const read = () => ({array: [1]}.array.every(value => !value));'],
			['(!{array: [1]}.array.some(value => value));', '({array: [1]}.array.every(value => !value));'],
			['!({array: [1]}.array.some(value => value));', '({array: [1]}.array.every(value => !value));'],
			['setup()\n!{array: [1]}.array.some(value => value);', 'setup()\n;({array: [1]}.array.every(value => !value));'],
		].map(([code, output]) => ({code, output, errors: 1})),
		{
			code: '<template><button @click="setup()\n!{array:[1]}.array.some(value => value)"></button></template>',
			languageOptions: {parser: parsers.vue},
			errors: 1,
		},
	],
});

const typeAware = code => ({
	code,
	filename: 'test/fixtures/prefer-regexp-test/index.ts',
	languageOptions: {
		parser: parsers.typescript,
		parserOptions: {project: 'test/fixtures/prefer-regexp-test/tsconfig.json'},
	},
});

const typeAwareJavaScript = code => ({
	code,
	filename: 'file.js',
	languageOptions: {
		parser: parsers.typescript,
		parserOptions: {projectService: {allowDefaultProject: ['*.js']}},
	},
});

const userGuard = outdent`
	interface User {name: string}
	function getNames(users: (User | undefined)[]) {
		if (!users.every(user => !!user)) {
			return [];
		}

		return users.map(user => user.name);
	}
`;

const checkedJavaScript = outdent`
	// @ts-check
	/** @type {(0 | 1)[]} */
	const bits = [0, 1];
	if (!bits.every(bit => !!bit)) { throw new Error(); }
`;

test.snapshot({
	valid: [
		typeAware(userGuard),
		typeAware('declare const items: readonly (string | number)[]; const mixed = !items.every(function (item) { return typeof item === "string"; });'),
		typeAware('declare const items: unknown[]; declare function isString(item: unknown): item is string; if (!items.every(item => isString(item))!) {}'),
		typeAwareJavaScript(checkedJavaScript),
		typeAwareJavaScript('export function words() { const items = ["a", 1]; return !items.every(item => typeof item === "string") ? [] : items; }'),
		typeAwareJavaScript('// @ts-check\n![1, 2].every(/** @returns {boolean} */ value => !value);'),
		typeAwareJavaScript('// @ts-check\n![1, 2].every(/** @type {(value: number) => boolean} */ value => !value);'),
		typeAwareJavaScript('// @ts-check\n![1, 2].every(value => /** @type {boolean} */ (!value));'),
		// Removing the outer negation exposes the type of the assertion.
		typeAware('declare const items: number[]; const missing: boolean = !(items.every(item => item > 0) as boolean | undefined);'),
		typeAware('declare const items: number[]; const missing: boolean = !<unknown>items.some(item => item > 0);'),
		typeAwareJavaScript('const items = [1, 2]; export const missing = !(/** @type {unknown} */ (items.every(item => item > 0)));'),
		// Array methods accept non-boolean callback results, but TypeScript rejects negating `void` and object literals.
		typeAware('declare function validate(item: string): void; !["a"].every(item => validate(item));'),
		typeAware('![1, 2].every(value => ({value}));'),
		typeAwareJavaScript('// @ts-check\n![1, 2].some(value => console.log(value));'),
		// Leave implicit truthiness checks alone even when negating them would be valid.
		typeAware('declare const names: string[]; !names.every(name => name.length);'),
	],
	invalid: [
		typeAware('declare const names: string[]; const hasShortName = !names.every(name => name.length > 3);'),
		// The callback has a type predicate, but the typed array method returns a boolean.
		typeAware('const missing = !new Uint8Array([1]).every(value => value === 1);'),
		// Negating the callback introduces a type predicate and narrows the array to "unicorn"[].
		typeAware('declare const names: string[]; if (!names.some(name => name !== "unicorn")) { names.push("pegasus"); }'),
		typeAware('declare const items: any; !items.every((item: unknown) => typeof item === "string");'),
		{code: userGuard, filename: 'file.ts', languageOptions: {parser: parsers.typescript}},
		checkedJavaScript,
		'// @ts-check\n!items.some(item => item === undefined);',
		{code: '!items.every(item => test(/* keep */ item));', filename: 'file.ts', languageOptions: {parser: parsers.typescript}},
		{
			code: '<script setup lang="ts">const values = ["a", 1];</script><template>{{ !values.every(value => typeof value === "string") }}</template>',
			filename: 'file.vue',
			languageOptions: {parser: parsers.vue, parserOptions: {parser: parsers.typescript.implementation}},
		},
		{
			code: '<script lang="ts">const values = ["a", 1];</script>{!values.some(value => typeof value === "string")}',
			filename: 'file.svelte',
			languageOptions: {parser: parsers.svelte},
		},
		// Both zero and undefined are falsy, so TypeScript cannot infer a type predicate here.
		typeAware('declare const values: (number | undefined)[]; const hasFalsy = !values.every(value => !!value);'),
		typeAwareJavaScript('export function numbers() { const items = ["a", 1]; return !items.some(item => typeof item === "string") ? items : []; }'),
		typeAware('declare const items: number[]; const missing = !(items.every(item => item > 0) as boolean);'),
	],
});

nodeTest('preserves narrowing in a virtual TypeScript file', t => {
	const code = 'const values = ["a", 1]; if (!values.every(value => typeof value === "string")) { throw new Error(); } values.map(value => value.toUpperCase());';
	const {output, messages} = new Linter().verifyAndFix(code, {
		files: ['**/*.ts'],
		plugins: {unicorn: {rules: {[ruleId]: rule}}},
		rules: {[`unicorn/${ruleId}`]: 'error'},
	}, {filename: 'example.md/0_example.ts', physicalFilename: 'example.md'});

	t.assert.strictEqual(output, code);
	t.assert.strictEqual(messages.length, 1);
	t.assert.strictEqual(messages[0].suggestions.length, 1);
});
