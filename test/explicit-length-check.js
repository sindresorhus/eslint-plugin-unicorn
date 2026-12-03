import {test as nodeTest} from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

const TYPE_NON_ZERO = 'non-zero';
const TYPE_ZERO = 'zero';

const suggestionCase = ({code, messageId, output, desc, options = []}) => ({
	code,
	options,
	errors: [
		{
			messageId,
			suggestions: [{desc, output}],
		},
	],
});

const nonZeroCases = [
	'foo.length',
	'!!foo.length',
	'foo.length !== 0',
	'foo.length != 0',
	'foo.length > 0',
	'foo.length >= 1',
	'0 !== foo.length',
	'0 != foo.length',
	'0 < foo.length',
	'1 <= foo.length',
];

const zeroCases = [
	'!foo.length',
	'foo.length === 0',
	'foo.length == 0',
	'foo.length < 1',
	'foo.length <= 0',
	'0 === foo.length',
	'0 == foo.length',
	'1 > foo.length',
	'0 >= foo.length',
];

test({
	valid: [
		// Not `.length`
		'if (foo.notLength) {}',
		'if (length) {}',
		'if (foo[length]) {}',
		'if (foo["length"]) {}',

		// Already in wanted style
		'foo.length === 0',
		'foo.length > 0',

		// Not boolean
		'const bar = foo.length',
		'const bar = +foo.length',
		'const x = Boolean(foo.length, foo.length)',
		'const x = new Boolean(foo.length)',
		'const x = NotBoolean(foo.length)',
		'const Boolean = value => value; const isNotEmpty = Boolean(foo.length)',
		'function unicorn(Boolean) { if (Boolean(foo.length)) {} }',
		'const length = foo.length ?? 0',
		'if (foo.length ?? bar) {}',

		// Checking 'non-zero'
		'if (foo.length > 0) {}',
		{
			code: 'if (foo.length > 0) {}',
			options: [{'non-zero': 'greater-than'}],
		},
		{
			code: 'if (foo.length !== 0) {}',
			options: [{'non-zero': 'not-equal'}],
		},
		{
			code: 'const object: {size: number | null} = {size: 123}; if (object.size && object.size > 0) {}',
			languageOptions: {parser: parsers.typescript},
		},
		{
			// A non-null assertion wraps `.length`, so the boolean context isn't recognized (documented limitation)
			code: 'if (foo.length!) {}',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const object: {length: number | undefined} = {length: 123}; if (object.length && object.length > 0) {}',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const object: {size: number | undefined} = {size: 123}; if (object.size && object.size !== 0) {}',
			languageOptions: {parser: parsers.typescript},
			options: [{'non-zero': 'not-equal'}],
		},
		{
			code: 'const object: {size: number | undefined} = {size: 123}; if (object.size && object.size! > 0) {}',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const object: {size: number | undefined} = {size: 123}; if (object.size && (object.size as number) > 0) {}',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const object: {size: number | undefined} = {size: 123}; if (object.size && (<number>object.size) > 0) {}',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const object = {size: 123}; if (object.size && (object.size satisfies number) > 0) {}',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const object: {size: number | undefined} = {size: 123}; if (object.size! >= 1) {}',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const object: {size: number | undefined} = {size: 123}; if ((object.size as number) >= 1) {}',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const object: {size: number | undefined} = {size: 123}; if ((<number>object.size) >= 1) {}',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const object = {size: 123}; if ((object.size satisfies number) >= 1) {}',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const object: {size: number | undefined} = {size: 123}; if (object.size && object.size! >= 1) {}',
			languageOptions: {parser: parsers.typescript},
		},

		// Checking 'non-zero'
		'if (foo.length === 0) {}',

		// `ConditionalExpression`
		'const bar = foo.length === 0 ? 1 : 2',
		// `WhileStatement`
		outdent`
			while (foo.length > 0) {
				foo.pop();
			}
		`,
		// `DoWhileStatement`
		outdent`
			do {
				foo.pop();
			} while (foo.length > 0);
		`,
		// `ForStatement`
		'for (; foo.length > 0; foo.pop());',

		'if (foo.length !== 1) {}',
		'if (foo.length > 1) {}',
		'if (foo.length < 2) {}',

		// With known static length value
		'const foo = { size: "small" }; if (foo.size) {}', // Not a number
		'const foo = { length: -1 }; if (foo.length) {}', // Array lengths cannot be negative
		'const foo = { length: 1.5 }; if (foo.length) {}', // Array lengths must be integers
		'const foo = { length: NaN }; if (foo.length) {}', // Array lengths cannot be NaN
		'const foo = { length: Infinity }; if (foo.length) {}', // Array lengths cannot be Infinity
		// Logical OR with number or string fallback
		'const x = foo.length || 2',
		'const A_NUMBER = 2; const x = foo.length || A_NUMBER',
		'const x = foo.length || "bar"',
		'const x = foo.length || `bar`',
		'const A_STRING = "bar"; const x = foo.length || A_STRING',
		'const size = props.size || "mini"',
		'const x = foo.length || unknown',
		'something(options.length || 500)',
		'const itemCount = result.totalCount || result.length',
		outdent`
			if (
				dimensions.width &&
				dimensions.height &&
				dimensions.length
			) {}
		`,
		'if (packagingData.dimensions.width && packagingData.dimensions.length) {}',
		'if (dimensions.width && dimensions.size) {}',
		'if (dimensions.height && dimensions.length) {}',
		'if (dimensions.depth && dimensions.length) {}',
	],
	invalid: [
		{
			code: 'if (!foo.length > 0) {}',

			output: JSON.parse('null'),
			errors: [{messageId: TYPE_ZERO}],
		},
		{
			code: 'if (!foo.length === 0) {}',

			output: JSON.parse('null'),
			errors: [{messageId: TYPE_ZERO}],
		},
		suggestionCase({
			code: '() => foo.length && bar()',
			messageId: TYPE_NON_ZERO,
			desc: 'Replace `.length` with `.length > 0`.',
			output: '() => foo.length > 0 && bar()',
		}),
		suggestionCase({
			code: 'alert(foo.length && bar())',
			messageId: TYPE_NON_ZERO,
			desc: 'Replace `.length` with `.length > 0`.',
			output: 'alert(foo.length > 0 && bar())',
		}),
		{
			code: 'if (items.length && items.every(Boolean)) {}',
			output: 'if (items.length > 0 && items.every(Boolean)) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (items.map && items.length) {}',
			output: 'if (items.map && items.length > 0) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (text.trim && text.length) {}',
			output: 'if (text.trim && text.length > 0) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (set.has && set.size) {}',
			output: 'if (set.has && set.size > 0) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (bytes.subarray && bytes.length) {}',
			output: 'if (bytes.subarray && bytes.length > 0) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (typedArray.BYTES_PER_ELEMENT && typedArray.length) {}',
			output: 'if (typedArray.BYTES_PER_ELEMENT && typedArray.length > 0) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (container.width && items.length) {}',
			output: 'if (container.width && items.length > 0) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (dimensions.width > 0 && dimensions.length) {}',
			output: 'if (dimensions.width > 0 && dimensions.length > 0) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (object.size && object.size >= 1) {}',
			output: 'if (object.size && object.size > 0) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (0 < object.size && object.size) {}',
			output: 'if (object.size > 0 && object.size) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (object.size && object.size > 0) {}',
			output: 'if (object.size && object.size !== 0) {}',
			options: [{'non-zero': 'not-equal'}],
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (object.size && other.size > 0) {}',
			output: 'if (object.size > 0 && other.size > 0) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (object.size && !(object.size === 0)) {}',
			output: 'if (object.size && object.size > 0) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (object.size && Boolean(object.size !== 0)) {}',
			output: 'if (object.size && object.size > 0) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (object.size && Boolean(object.size > 0)) {}',
			output: 'if (object.size && object.size > 0) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (object.size && !Boolean(object.size === 0)) {}',
			output: 'if (object.size && object.size > 0) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (object.size >= 1 && object.size !== 0) {}',
			output: 'if (object.size > 0 && object.size > 0) {}',
			errors: [
				{messageId: TYPE_NON_ZERO},
				{messageId: TYPE_NON_ZERO},
			],
		},
		{
			code: 'if (!!object.size && object.size > 0) {}',
			output: 'if (object.size > 0 && object.size > 0) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (!object.size && object.size > 0) {}',
			output: 'if (object.size === 0 && object.size > 0) {}',
			errors: [{messageId: TYPE_ZERO}],
		},
		// Reported, but not fixed, a comment before the length member would be lost
		{
			code: 'if (!/* keep */ foo.length) {}',
			errors: [{messageId: TYPE_ZERO}],
		},
		{
			code: 'if (!(/* keep */ foo.length)) {}',
			errors: [{messageId: TYPE_ZERO}],
		},
		{
			code: 'if (!!/* keep */ foo.length) {}',
			errors: [{messageId: TYPE_NON_ZERO}],
		},
		{
			code: 'if (! // keep\n\tfoo.length) {}',
			errors: [{messageId: TYPE_ZERO}],
		},
		{
			code: 'if (/* keep */ !foo.length) {}',
			output: 'if (/* keep */ foo.length === 0) {}',
			errors: [{messageId: TYPE_ZERO}],
		},
	],
});

test.snapshot({
	valid: [
		// Ignored
		outdent`
			class A {
				a() {
					if (this.length);
					while (!this.size || foo);
				}
			}
		`,
		// A hoisted function can mutate the property before the read. The flow is unknown, so this is ignored.
		'const foo = {length: 123}; mutate(); if (foo.length) {} function mutate() { Object.defineProperty(foo, \'length\', {get() { return \'x\'; }}); }',
		'const box = {length: 1}; Object.defineProperty(box, "length", {get() {return "large";}, set(value) {}}); box.length = 1; if (box.length) use();',
		// An uncalled function may still be called indirectly, so this is ignored.
		'const foo = {length: -1}; function mutate() { foo.length = 123; } if (foo.length) {}',
		// A nested function may mutate the property after the read, but flow analysis is intentionally best effort.
		'const foo = {length: 123}; if (foo.length) {} mutate(); function mutate() { Object.defineProperty(foo, \'length\', {get() { return \'x\'; }}); }',
		// The assigned value is not known to be a number, so this is ignored.
		'const foo = {length: -1}; foo.length = \'x\'; if (foo.length) {}',
		'const foo = {length: 123}; foo.length = \'x\'; if (foo.length) {}',
		'const foo = {length: -1}; Object.defineProperty(foo, \'length\', {value: \'x\'}); if (foo.length) {}',
		'const foo = {length: 123}; Object.defineProperty(foo, \'length\', {value: \'x\'}); if (foo.length) {}',
		'const foo = {length: -1}; const descriptor = {value: \'x\'}; Object.defineProperty(foo, \'length\', descriptor); if (foo.length) {}',
		'const foo = {length: -1}; Object.assign(foo, {length: \'x\'}); if (foo.length) {}',
		'const foo = {length: -1}; const values = {length: \'x\'}; Object.assign(foo, values); if (foo.length) {}',
		'const foo = {length: -1}; const values = {length: \'x\'}; Object.assign(foo, {length: 123}, values); if (foo.length) {}',
		'const foo = {length: -1}; Object.assign(foo, {length: 123, length: \'x\'}); if (foo.length) {}',
		'const foo = {length: -1}; Object.defineProperty(foo, \'length\', {value: 123, value: \'x\'}); if (foo.length) {}',
		'const foo = {length: -1}; Object.defineProperty(foo, \'length\', {value: 123, ...descriptor}); if (foo.length) {}',
		'const foo = {length: -1}; Object.defineProperties(foo, {length: {value: 123}, length: {value: \'x\'}}); if (foo.length) {}',
		'const foo = {length: -1}; ({length: foo.length} = {length: 123, length: \'x\'}); if (foo.length) {}',
		'const foo = {length: -1}; ({length: foo.length = 123} = {length: 456}); if (foo.length) {}',
		'const foo = {length: -1}; const {value = (foo.length = 123)} = {value: 0}; if (foo.length) {}',
		'const foo = {length: -1}; try { if (condition) throw new Error(); foo.length = 123; } catch {} if (foo.length) {}',
		'const foo = {length: -1}; if (condition) foo.length = 123; if (foo.length) {}',
		'const foo = {length: -1}; condition && (foo.length = 123); if (foo.length) {}',
		'const foo = {length: -1}; condition ? foo.length = 123 : 0; if (foo.length) {}',
		'const foo = {length: -1}; while (condition) foo.length = 123; if (foo.length) {}',
		'const foo = {length: -1}; for (; condition;) foo.length = 123; if (foo.length) {}',
		'const foo = {length: -1}; switch (value) { case 1: foo.length = 123; } if (foo.length) {}',
		'const foo = {length: -1}; try {} catch { foo.length = 123; } if (foo.length) {}',
		'const foo = {length: -1}; Object.assign?.(foo, {length: 123}); if (foo.length) {}',
		'const foo = {length: -1}; object?.method(foo.length = 123); if (foo.length) {}',
		'const foo = {length: -1}; Object.defineProperties(foo, definitions); if (foo.length) {}',
		'const foo = {length: -1}; Object.defineProperties(foo, {...definitions}); if (foo.length) {}',
		'const foo = {length: -1}; Object.defineProperty(foo, propertyName, {value: 123}); if (foo.length) {}',
		'const foo = {length: -1}; Object.assign(foo, {other: 123}); if (foo.length) {}',
		'const foo = {length: -1}; maybe?.[foo.length = 123]; if (foo.length) {}',
		'const foo = {length: -1}; maybe?.property[foo.length = 123]; if (foo.length) {}',
		'const foo = {length: -1}; maybe?.property.method(foo.length = 123); if (foo.length) {}',
		'const foo = {length: 123}; Object.assign?.(foo, {length: \'x\'}); if (foo.length) {}',
		// A later property write does not affect an earlier read.
		'const foo = {length: -1}; if (foo.length) {} foo.length = 123;',
		'const foo = {length: -1}; if (foo.length) {} Object.assign(foo, {length: 123});',
		'const foo = {length: -1}; if (foo.length) {} Object.defineProperty(foo, \'length\', {value: 123});',
		// Class field initializers run in a separate execution context.
		'const foo = {length: -1}; class A {field = (foo.length = "x");} new A(); if (foo.length) {}',
		'const foo = {length: -1}; class A {[foo.length = "x"]() {}} if (foo.length) {}',
		{
			code: 'const foo = {length: -1}; class A {accessor field = (foo.length = "x");} new A(); if (foo.length) {}',
			languageOptions: {parser: parsers.typescript},
		},
		// Destructuring can assign a nonnumeric value, so this is ignored.
		'const foo = {length: -1}; [...foo.length] = [[123]]; if (foo.length) {}',
		// `for...in` assigns a string property name.
		'const foo = {length: -1}; for (foo.length in {key: true}) {} if (foo.length) {}',
		'const foo = {length: 123}; for (foo.length in {key: true}) {} if (foo.length) {}',
		'const foo = {length: -1}; for (foo.length of [\'x\']) {} if (foo.length) {}',
	],
	invalid: [
		outdent`
			if (
				!!!(
					${zeroCases.filter(code => code !== 'foo.length === 0').join(' &&\n\t\t')}
				) ||
				!(
					${nonZeroCases.filter(code => code !== 'foo.length > 0').join(' ||\n\t\t')}
				)
			) {}
		`,
		{
			code: outdent`
				if (
					${nonZeroCases.filter(code => code !== 'foo.length !== 0').join(' ||\n\t')}
				) {}
			`,
			options: [{'non-zero': 'not-equal'}],
		},
		{
			// Known, number static value
			code: 'const foo = { length: 123 }; if (foo.length) {}',
			options: [{'non-zero': 'not-equal'}],
		},
		// A later property write invalidates the initial static value.
		'const foo = {length: -1}; foo.length = 123; if (foo.length) {}',
		'const foo = {length: -1}; Object.assign(foo, {length: 123}); if (foo.length) {}',
		'const foo = {length: -1}; Object.defineProperty(foo, \'length\', {value: 123}); if (foo.length) {}',
		'const foo = {length: -1}; [foo.length] = [123]; if (foo.length) {}',
		'const foo = {length: -1}; ({length: foo.length} = {length: 123}); if (foo.length) {}',
		'const foo = {length: -1}; for (foo.length of [123]) {} if (foo.length) {}',
		'if (foo.bar && foo.bar.length) {}',
		'if (foo.length || foo.bar()) {}',
		'if (!!(!!foo.length)) {}',
		'if (!(foo.length === 0)) {}',
		'while (foo.length >= 1) {}',
		'do {} while (foo.length);',
		'for (let i = 0; (bar && !foo.length); i ++) {}',
		'const isEmpty = foo.length < 1;',
		// Non-standard zero-check inside a ternary test
		'const isEmpty = foo.length < 1 ? true : false;',
		'const isEmpty = foo.length <= 0;',
		'if (0 >= foo.length) {}',
		'bar(foo.length >= 1)',
		'bar(!foo.length || foo.length)',
		'const bar = void !foo.length;',
		'const isNotEmpty = Boolean(foo.length)',
		'if (!!Boolean(foo.length)) {}',
		'const isNotEmpty = Boolean(foo.length || bar)',
		'const isEmpty = Boolean(!foo.length)',
		'const isEmpty = Boolean(foo.length === 0)',
		'const isNotEmpty = !Boolean(foo.length === 0)',
		'const isEmpty = !Boolean(!Boolean(foo.length === 0))',
		'if (foo.size) {}',
		'if (foo.size && bar.length) {}',
		// Space after keywords
		'function foo() {return!foo.length}',
		'function foo() {throw!foo.length}',
		'async function foo() {await!foo.length}',
		'function * foo() {yield!foo.length}',
		'function * foo() {yield*!foo.length}',
		'delete!foo.length',
		'typeof!foo.length',
		'void!foo.length',
		'a instanceof!foo.length',
		'a in!foo.length',
		'export default!foo.length',
		'if(true){}else!foo.length',
		'do!foo.length;while(true) {}',
		'switch(foo){case!foo.length:{}}',
		'for(const a of!foo.length);',
		'for(const a in!foo.length);',
		'const foo = {length: -1}; if (true) foo.length = 123; if (foo.length) {}',
		'const foo = {length: -1}; if (false) {} else foo.length = 123; if (foo.length) {}',
		'const foo = {length: -1}; true ? foo.length = 123 : 0; if (foo.length) {}',
		'const foo = {length: -1}; false ? 0 : foo.length = 123; if (foo.length) {}',
		'const foo = {length: -1}; Object.assign(foo, {length: \'x\', length: 123}); if (foo.length) {}',
		'const foo = {length: -1}; Object.defineProperty(foo, \'length\', {value: \'x\', value: 123}); if (foo.length) {}',
		'const foo = {length: -1}; Object.defineProperties(foo, {length: {value: \'x\'}, length: {value: 123}}); if (foo.length) {}',
		'const foo = {length: -1}; ({length: foo.length} = {length: \'x\', length: 123}); if (foo.length) {}',
		'const foo = {length: 123}; Object.assign(foo); if (foo.length) {}',
		'const foo = {length: -1}; switch (value) { default: foo.length = 123; } if (foo.length) {}',
		// The other operand compares the length, but not against zero, so it does not guard it.
		'const bar = foo.length === 2 && foo.length;',
		'const bar = (!foo.length).toString();',
	],
});

test.snapshot({
	testerOptions: {
		languageOptions: {
			parser: parsers.vue,
		},
	},
	valid: [
		'<not-template><div v-if="foo.length"></div></not-template>',
		'<template><div v-not-if="foo.length"></div></template>',
		'<template><div v-if="foo.notLength"></div></template>',
		'<template><div v-SHoW="foo.length"></div></template>',
		'<template><div hidden="!foo.length"></div></template>',
		'<template><img :width="foo.length"/></template>',
	],
	invalid: [
		'<template><div v-if="foo.length"></div></template>',
		outdent`
			<template>
				<div>
					<div v-if="foo"></div>
					<div v-else-if="bar.length"></div>
				</div>
			</template>
		`,
		{
			code: '<template><div v-if="foo.length"></div></template>',
			options: [{'non-zero': 'not-equal'}],
		},
		{
			code: '<template><div v-if="foo.length"></div></template>',
			options: [{'non-zero': 'greater-than'}],
		},
		'<template><div v-if="foo.length && bar"></div></template>',
		'<script>if (foo.length) {}</script>',
		'<template><div v-show="foo.length"></div></template>',
		'<template><div :hidden="foo.length >= 1"></div></template>',
		// This doesn't make sense, but valid code
		'<template><div @click="foo.length >= 1"></div></template>',
		'<template><div @click="method($event, foo.length >= 1)"></div></template>',
		'<template><div v-bind:hidden="0 === foo.length"></div></template>',
		'<template><input :disabled="Boolean(foo.length)"></template>',
		'<template><custom-component :custom-property="!foo.length"></custom-component></template>',
	],
});

// The whole comparison is replaced, a comment between the member and the operator would be lost
test({
	valid: [],
	invalid: [
		...[
			'if (foo.length /* keep */ == 0) {}',
			'if (foo.length /* keep */ < 1) {}',
			'if (foo.length /* keep */ != 0) {}',
			'foo.length /* keep */ == 0;',
			'const a = foo.length /* keep */ >= 1;',
		].map(code => ({code, errors: 1})),
	],
});

// The replacement is a comparison, which binds looser than the `!`/`Boolean()` it replaces, so it must be parenthesized wherever the surrounding expression binds tighter.
test({
	valid: [],
	invalid: [
		{
			code: 'if (bar === !foo.length) {}',
			output: 'if (bar === (foo.length === 0)) {}',
			errors: 1,
		},
		{
			code: 'if (bar !== !foo.length) {}',
			output: 'if (bar !== (foo.length === 0)) {}',
			errors: 1,
		},
		{
			code: 'if (bar === Boolean(foo.length)) {}',
			output: 'if (bar === foo.length > 0) {}',
			errors: 1,
		},
		{
			code: 'if (1 + !foo.length) {}',
			output: 'if (1 + (foo.length === 0)) {}',
			errors: 1,
		},
		{
			code: 'foo(Boolean(foo.length).x);',
			output: 'foo((foo.length > 0).x);',
			errors: 1,
		},
		{
			code: 'async function f() { await !foo.length; }',
			output: 'async function f() { await (foo.length === 0); }',
			errors: 1,
		},
		{
			code: 'const a = typeof !foo.length;',
			output: 'const a = typeof (foo.length === 0);',
			errors: 1,
		},
		{
			code: 'const a = Boolean(foo.length)`x`;',
			output: 'const a = (foo.length > 0)`x`;',
			errors: 1,
		},
		{
			code: 'const a = Boolean(foo.length)();',
			output: 'const a = (foo.length > 0)();',
			errors: 1,
		},
		{
			code: 'const a = bar[!foo.length];',
			output: 'const a = bar[foo.length === 0];',
			errors: 1,
		},
		{
			code: 'const a = y ?? !foo.length;',
			output: 'const a = y ?? foo.length === 0;',
			errors: 1,
		},
		{
			code: 'if (bar == !(foo.length)) {}',
			output: 'if (bar == (foo.length === 0)) {}',
			errors: 1,
		},
		{
			code: 'const a = !foo.length as boolean;',
			output: 'const a = (foo.length === 0) as boolean;',
			errors: 1,
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const a = Boolean(foo.length) satisfies boolean;',
			output: 'const a = foo.length > 0 satisfies boolean;',
			errors: 1,
			languageOptions: {parser: parsers.typescript},
		},
	],
});

// `switch` compares its discriminant against the case values with `===`, so `array.length` there is the value being compared, not a boolean. `isControlFlowTest` used to treat it as a test.
test({
	valid: [
		'switch (array.length === 0) { case true: break; }',
		'switch (array.length > 0) { case true: break; }',
		'switch (array.length) { case 0: break; }',
		'switch (array.length === 0 && other) { case true: break; }',
	],
	invalid: [],
});

test({
	valid: [],
	invalid: [
		{
			code: 'foo()\nBoolean(array.length) === expected',
			output: 'foo()\narray.length > 0 === expected',
			errors: 1,
		},
		{
			code: 'if (ready)\nBoolean(array.length) === expected',
			output: 'if (ready)\narray.length > 0 === expected',
			errors: 1,
		},
		...[
			'foo()\nBoolean(array.length) === expected',
			'() => {foo()\nBoolean(array.length) === expected}',
			'function () {foo()\nBoolean(array.length) === expected}',
		].map(expression => ({
			code: `<template><button @click="${expression}"></button></template>`,
			languageOptions: {parser: parsers.vue},
			errors: 1,
		})),
		{
			code: '<template><div v-if="expected === Boolean(array.length)"></div></template>',
			output: '<template><div v-if="expected === array.length > 0"></div></template>',
			languageOptions: {parser: parsers.vue},
			errors: 1,
		},
	],
});

test.vue({
	valid: [],
	invalid: [
		...[
			'<template><button @click="setup()\n![1].length"></button></template>',
			'<template><button @click="setup()\n!([1].length)"></button></template>',
			'<template><div>{{ (() => { setup()\n![1].length })() }}</div></template>',
		].map(code => ({code, errors: [{messageId: TYPE_ZERO, suggestions: 0}]})),
		{
			code: '<template><button @click="() => !array.length"></button></template>',
			output: '<template><button @click="() => array.length === 0"></button></template>',
			errors: 1,
		},
	],
});

// Dropping Boolean() must not expose a block or declaration at statement start.
test({
	valid: [],
	invalid: [
		...[
			['Boolean(function () {return []}().length);', '(function () {return []}().length > 0);'],
			['Boolean((function () {}.length) > 0);', '(function () {}.length > 0);'],
			['Boolean(({length: 1}.length));', '({length: 1}.length > 0);'],
			['Boolean(class {}.length);', '(class {}.length > 0);'],
			['Boolean(async function () {}.length);', '(async function () {}.length > 0);'],
			['use()\nBoolean(function () {}.length > 0);', 'use()\n;(function () {}.length > 0);'],
		].map(([code, output]) => ({code, output, errors: 1})),
	],
});

nodeTest('removing Boolean preserves declaration-like length expressions', t => {
	const linter = new Linter();
	const config = {
		plugins: {unicorn: {rules: {'explicit-length-check': rule}}},
		rules: {'unicorn/explicit-length-check': 'error'},
	};
	for (const code of [
		'Boolean(function () {}.length > 0);',
		'Boolean(({length: 1}.length));',
		'Boolean(class {}.length);',
		'Boolean(async function () {}.length);',
		'const getResult = () => Boolean(({length: 1}.length)); getResult();',
	]) {
		const {output, messages, fixed} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(output), runInNewContext(code));
	}
});

test({
	valid: [],
	invalid: [
		['Boolean(array.length) | mask;', 'array.length > 0 | mask;'],
		['Boolean(array.length) > limit;', 'array.length > 0 > limit;'],
	].map(([code, output]) => ({code, output, errors: 1})),
});

test.vue({
	valid: [],
	invalid: [
		'array.length /* keep */ >= 1',
		'! /* keep */ array.length',
		'Boolean(/* keep */ array.length)',
	].map(expression => ({
		code: `<template><div v-if="${expression}"></div></template>`,
		errors: [{messageId: expression.startsWith('!') ? 'zero' : 'non-zero', suggestions: 0}],
	})),
});
