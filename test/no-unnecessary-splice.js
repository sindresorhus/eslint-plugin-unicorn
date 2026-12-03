import {test as nodeTest} from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

test({
	valid: ['array.splice(-1, 2, value);'],
	invalid: [
		{code: 'array.splice(-1, 1);', output: 'array.pop();', errors: [{messageId: 'pop'}]},
		{code: 'const removed = array.splice(-1, 1);', errors: [{messageId: 'pop'}]},
	],
});

test.typescript({
	valid: [],
	invalid: [
		...[
			'"use strict" as string;',
			'type Text = string; ("use strict" satisfies Text);',
		].map(statement => ({
			code: `function run(...values: unknown[]) { [].splice(0, 0); ${statement} }`,
			output: `function run(...values: unknown[]) { ; ${statement} }`,
			errors: 1,
		})),
		{
			code: 'function run(...values: unknown[]) { [].splice(0, 0); ("use strict") as string; }',
			output: 'function run(...values: unknown[]) {  ("use strict") as string; }',
			errors: 1,
		},
	],
});

test.snapshot({
	valid: [
		// Known non-array receiver (type information)
		{
			code: 'function f(foo: {splice(start?: number, deleteCount?: number): void}) { foo.splice(); }',
			languageOptions: {parser: parsers.typescript},
		},
		'array.splice(index, 1);',
		'array.splice(index, 2);',
		'array.splice(index, 1, element);',
		'array.splice(1, 0, element);',
		'array.splice(0, 2);',
		'array.splice(0, 1, element);',
		'array.splice(array.length - 2, 1);',
		'array.splice(array.length - 1, 0, element);',
		'array.splice(otherArray.length - 1, 1);',
		'array.splice(otherArray.length, 0, element);',
		'array.splice(1, array.length);',
		'array["splice"](0, 1);',
		'array[splice](0, 1);',
		'array?.splice(0, 1);',
		'array.splice?.(0, 1);',
		'object?.array.splice(0, 1);',
		'getObject?.().array.splice(0, 1);',
		'object[foo?.bar].splice(index, 0);',
		'object[foo?.bar]().splice(index, 0);',
		'array.toSpliced(0, 1);',
		// Nested unary index resolves to `1`, which is not a special case.
		'array.splice(- -1, 1);',
		'const result = array.splice(0);',
		'const result = array.splice(0, array.length);',
		'for (const item of array.splice(0)) { item; }',
		'for (const item of array.splice(0, array.length)) { item; }',
	],
	invalid: [
		'array.splice();',
		'array.splice(index, 0);',
		'array.splice(index, -1);',
		'array.splice(index, +0);',
		'array.splice(0, 1);',
		'array.splice(+0, +1);',
		// Nested unary expressions are resolved recursively.
		'array.splice(0, - -1);',
		'array.splice(- -0, 1);',
		'array.splice(index, - -0);',
		'array.splice(0, 0, element);',
		'array.splice(0, 0, element, ...moreElements);',
		'array.splice(0, 0, ...elements);',
		'array.splice(array.length - 1, 1);',
		'array.splice(array.length - +1, +1);',
		'object.array.splice(object.array.length - 1, 1);',
		'array.splice(array.length, 0, element);',
		'array.splice(array.length, 0, element, ...moreElements);',
		'array.splice(array.length, 0, ...elements);',
		'object.array.splice(object.array.length, 0, element);',
		'array.splice(0);',
		'object.array.splice(0);',
		'array.splice(0, array.length);',
		'object.array.splice(0, object.array.length);',
		'const result = array.splice(index, 0);',
		'const result = array.splice(0, 1);',
		'const result = array.splice(0, 0, element);',
		'const result = array.splice(array.length - 1, 1);',
		'const result = array.splice(array.length, 0, element);',
		'array.splice(0, /* comment */ 0, element);',
		'array.splice(/* comment */ 0, 1);',
		'array.splice(index, /* comment */ 0);',
		'array.splice(index, 0) /* comment */;',
		'array.splice(index, 0); // comment',
		'array.splice(index, 0); /* comment */',
		'getArray().splice(index, 0);',
		'array.splice(getIndex(), 0);',
		'if (condition) array.splice(index, 0);',
		// A sequence expression discards the value of every element but the last one
		'array.splice(0), f();',
		'array.splice(0, array.length), f();',
		'f(), array.splice(0);',
		'f(), array.splice(0), g();',
	],
});

test.snapshot({
	testerOptions: {
		languageOptions: {
			parser: parsers.typescript,
		},
	},
	valid: [
		'array.splice(0 as const, 2);',
		'(object?.array as string[]).splice(index, 0);',
		'((object?.array as {items: string[]}).items).splice(index, 0);',
		'(object?.array satisfies string[]).splice(0);',
		'const result: unknown[] = array.splice(0 as const);',
		'const result: unknown[] = array.splice(0 as const, array.length);',
	],
	invalid: [
		'array.splice(0 as const, 1 as const);',
		'array.splice(0 satisfies number, 1 satisfies number);',
		'array.splice(<number>0, <number>0, element);',
		'array.splice(array.length - 1!, 1!);',
		'array.splice(0!, array.length);',
		'(array satisfies string[]).splice((array satisfies string[]).length, 0, element);',
		// A receiver that is known to be an array must still be reported
		'function f(foo: number[]) { foo.splice(); }',
		// A TypeScript wrapper around `.length` itself does not hide the argument
		'array.splice(0, array.length as number);',
		'array.splice((array.length as number) - 1, 1);',
	],
});

// A sequence expression has to keep its parentheses, without them it would change the arity
test({
	valid: [],
	invalid: [
		...[
			['a.splice(0, 0, (b, c))', 'a.unshift((b, c))'],
			['a.splice(a.length, 0, (b, c))', 'a.push((b, c))'],
			['a.splice(0, 0, x, (b, c))', 'a.unshift(x, (b, c))'],
			['a.splice(0, 0, x)', 'a.unshift(x)'],
		].map(([code, output]) => ({code, output, errors: 1})),
	],
});

// `a.splice(a.length, 0, element)` reads the length before the element is evaluated, and the `push` replacement drops that read, so a call that mutates the receiver now runs before the append instead of before the length read.
test({
	valid: [],
	invalid: [
		...[
			'const array = [1, 2, 3]; function f() { array.push(9); return 7; } array.splice(array.length, 0, f());',
			'const array = [1, 2, 3]; function f() { array.unshift(9); return 7; } array.splice(array.length, 0, f());',
			'const array = [1, 2, 3]; array.splice(array.length, 0, foo());',
		].map(code => ({code, errors: 1})),
		...[
			['const array = [1, 2, 3]; array.splice(array.length, 0, 7);', 'const array = [1, 2, 3]; array.push(7);'],
			['const array = [1, 2, 3]; array.splice(0, 0, 7);', 'const array = [1, 2, 3]; array.unshift(7);'],
			// `unshift` replaces a static `0` index, there is no length read to drop
			['const array = [1, 2, 3]; array.splice(0, 0, foo());', 'const array = [1, 2, 3]; array.unshift(foo());'],
		].map(([code, output]) => ({code, output, errors: 1})),
	],
});

// Removing a parenthesized callee must keep its receiver valid at statement start.
test({
	valid: [],
	invalid: [
		['(function () { return [1, 2]; }().splice)(0);', '(function () { return [1, 2]; }()).length = 0;'],
		['({array: [1, 2]}.array.splice)(0, 1);', '({array: [1, 2]}.array).shift();'],
	].map(([code, output]) => ({code, output, errors: 1})),
});

test({
	valid: [],
	invalid: [
		{
			code: '(function () { return [1, 2]; }()!.splice)(0);',
			output: '(function () { return [1, 2]; }()!).length = 0;',
			languageOptions: {parser: parsers.typescript},
			errors: 1,
		},
		{
			code: '(function () { return [1, 2]; }()).splice(0);',
			output: '(function () { return [1, 2]; }()).length = 0;',
			errors: 1,
		},
		{
			code: '(function () { return [1, 2]; }().splice)(/* keep */ 0);',
			errors: 1,
		},
	],
});

nodeTest('rewritten parenthesized splice callees retain array mutations', t => {
	const linter = new Linter();
	const config = {plugins: {unicorn: {rules: {'no-unnecessary-splice': rule}}}, rules: {'unicorn/no-unnecessary-splice': 'error'}};
	for (const expression of [
		'(function () { return array; }().splice)(0);',
		'({array}.array.splice)(0, 1);',
	]) {
		const code = `const array = [1, 2]; ${expression} JSON.stringify(array);`;
		const {output, fixed, messages} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(output), runInNewContext(code));
	}
});

test({
	valid: [],
	invalid: [{
		code: '({array: [1]}.array.splice)(0, 0, 2);',
		output: '({array: [1]}.array).unshift(2);',
		errors: 1,
	}],
});

test({
	valid: [
		'array.splice(1n, 0);',
		'const start = -1n; array.splice(start, 0);',
		{
			code: 'function run(array: number[], start: bigint) { array.splice(start, 0); }',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [{code: 'array.splice(-1, 0);', output: '', errors: [{messageId: 'no-op'}]}],
});

test({
	valid: [],
	invalid: [
		{
			code: 'array.splice(); consume(array); // Explain consumption.',
			output: ' consume(array); // Explain consumption.',
			errors: [{messageId: 'no-op'}],
		},
		{
			code: 'array.splice(); consume(/* Keep this. */ array);',
			output: ' consume(/* Keep this. */ array);',
			errors: [{messageId: 'no-op'}],
		},
	],
});
