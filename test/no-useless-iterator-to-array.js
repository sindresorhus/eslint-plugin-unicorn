import {test as nodeTest} from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

test({
	valid: [
		'new Set((source?.iterator).toArray());',
		'new Uint8Array((source?.getIterator?.()).toArray());',
		{
			code: 'new Set((source?.iterator as IteratorObject<string>).toArray());',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [{
		code: 'new Set((source?.iterator ?? fallback).toArray());',
		output: 'new Set((source?.iterator ?? fallback));',
		errors: [{messageId: 'iterable-accepting'}],
	}],
});

test({
	valid: [],
	invalid: [
		['new Set(values.map(/* keep */ value => value).toArray())', 'new Set(values.map(/* keep */ value => value))'],
		['[...((/* keep */ iterator)).toArray()]', '[...((/* keep */ iterator))]'],
		['Array.from(values.map(// keep\nvalue => value).toArray())', 'Array.from(values.map(// keep\nvalue => value))'],
		['Array.from(values.map(// keep\r\nvalue => value).toArray())', 'Array.from(values.map(// keep\r\nvalue => value))'],
	].map(([code, output]) => ({code, output, errors: 1})),
});

test({
	valid: [],
	invalid: [
		...[
			'new Set(iterator /* keep */ .toArray())',
			'new Set(iterator.toArray /* keep */ ())',
			'Promise.all(iterator /* keep */ .toArray())',
		].map(code => ({code, errors: [{messageId: 'iterable-accepting', suggestions: []}]})),
		{
			code: 'new Set((iterator as /* keep */ IteratorObject<number>).toArray())',
			languageOptions: {parser: parsers.typescript},
			output: 'new Set((iterator as /* keep */ IteratorObject<number>))',
			errors: 1,
		},
	],
});

nodeTest('removing toArray preserves receiver comments and iteration order', t => {
	const linter = new Linter();
	const code = 'const seen = []; const result = Array.from([1, 2, 3].values().map(/* keep */ value => { seen.push(value); return value * 2; }).toArray()); JSON.stringify({seen, result});';
	const result = linter.verifyAndFix(code, {
		plugins: {unicorn: {rules: {'no-useless-iterator-to-array': rule}}},
		rules: {'unicorn/no-useless-iterator-to-array': 'error'},
	});

	t.assert.strictEqual(result.fixed, true);
	t.assert.deepStrictEqual(result.messages, []);
	t.assert.ok(result.output.includes('/* keep */'));
	t.assert.strictEqual(runInNewContext(result.output), runInNewContext(code));
});

nodeTest('entry consumers can observe mutations during iteration', t => {
	const linter = new Linter();
	const config = {
		plugins: {unicorn: {rules: {'no-useless-iterator-to-array': rule}}},
		rules: {'unicorn/no-useless-iterator-to-array': 'error'},
	};
	for (const [collection, result] of [
		['Object.fromEntries(pairs(/* keep */).toArray())', '[entry.a, entry.b]'],
		['new Map(pairs(/* keep */).toArray())', '[entry.get(first), entry.get(second)]'],
		['new WeakMap(pairs(/* keep */).toArray())', '[entry.get(first), entry.get(second)]'],
	]) {
		const isObject = collection.startsWith('Object.');
		const code = outdent`
			const first = ${isObject ? '"a"' : '{}'};
			const second = ${isObject ? '"b"' : '{}'};
			function * pairs() {
				const pair = [first, 1];
				yield pair;
				pair[0] = second;
				pair[1] = 2;
				yield pair;
			}
			const entry = ${collection};
			JSON.stringify(${result});
		`;
		const {fixed, messages, output} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(fixed, false, collection);
		t.assert.strictEqual(output, code);
		t.assert.strictEqual(messages.length, 1);
		const {fix} = messages[0].suggestions[0];
		const suggestion = code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1]);
		t.assert.ok(suggestion.includes('pairs(/* keep */)'));
		t.assert.strictEqual(runInNewContext(code), '[null,2]');
		t.assert.strictEqual(runInNewContext(suggestion), '[1,2]');
	}
});

nodeTest('WeakSet can reject a value before the iterator finishes', t => {
	const linter = new Linter();
	const code = outdent`
		const events = [];
		function * items() {
			yield 1;
			events.push("after yield");
		}
		try { new WeakSet(items().toArray()); } catch { events.push("rejected"); }
		JSON.stringify(events);
	`;
	const {fixed, messages, output} = linter.verifyAndFix(code, {
		plugins: {unicorn: {rules: {'no-useless-iterator-to-array': rule}}},
		rules: {'unicorn/no-useless-iterator-to-array': 'error'},
	});
	t.assert.strictEqual(fixed, false);
	t.assert.strictEqual(output, code);
	t.assert.strictEqual(messages.length, 1);
	const {fix} = messages[0].suggestions[0];
	const suggestion = code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1]);
	t.assert.strictEqual(runInNewContext(code), '["after yield","rejected"]');
	t.assert.strictEqual(runInNewContext(suggestion), '["rejected"]');
});

nodeTest('commented for-of rewrites stay manual because iterator consumption changes', t => {
	const linter = new Linter();
	const code = outdent`
		const seen = [];
		function * values() {
			try {
				for (const value of [1, 2, 3]) {
					seen.push(value);
					yield value;
				}
			} finally {
				seen.push("close");
			}
		}
		for (const value of values(/* keep */).toArray()) {
			seen.push("loop:" + value);
			break;
		}
		JSON.stringify(seen);
	`;
	const {output, fixed, messages} = linter.verifyAndFix(code, {
		plugins: {unicorn: {rules: {'no-useless-iterator-to-array': rule}}},
		rules: {'unicorn/no-useless-iterator-to-array': 'error'},
	});
	t.assert.strictEqual(fixed, false);
	t.assert.strictEqual(output, code);
	t.assert.strictEqual(messages.length, 1);
	t.assert.strictEqual(messages[0].fix, undefined);
	t.assert.strictEqual(messages[0].suggestions?.length, 1);
	const {range, text} = messages[0].suggestions[0].fix;
	const suggested = code.slice(0, range[0]) + text + code.slice(range[1]);
	t.assert.ok(suggested.includes('values(/* keep */)'));
	t.assert.strictEqual(runInNewContext(code), '[1,2,3,"close","loop:1"]');
	t.assert.strictEqual(runInNewContext(suggested), '[1,"loop:1","close"]');
});

test({
	valid: [],
	invalid: [{
		code: 'Promise.all(values.map(/* keep */ value => value).toArray())',
		errors: [{
			messageId: 'iterable-accepting',
			suggestions: [{messageId: 'iterable-accepting/suggestion', output: 'Promise.all(values.map(/* keep */ value => value))'}],
		}],
	}],
});

test.snapshot({
	valid: [],
	invalid: [
		'new WeakMap((iterator.toArray()))',
		'new WeakSet(iterator.toArray(/* keep */))',
		'Object.fromEntries(iterator.toArray(/* keep */))',
		{
			code: 'new Map((iterator as IteratorObject<[string, number]>).toArray())',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'Object.fromEntries(iterator!.toArray())',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'new WeakSet((iterator satisfies IteratorObject<object>).toArray())',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'Uint8Array.from((iterator as IteratorObject<number>).toArray())',
			languageOptions: {parser: parsers.typescript},
		},
	],
});

test.snapshot({
	valid: [
		// Not `.toArray()`
		'new Set(iterator)',
		'for (const x of iterator);',
		'iterator.every(fn)',

		// `.toArray()` with arguments (not Iterator.prototype.toArray)
		'new Set(iterator.toArray(true))',
		'for (const x of iterator.toArray(true));',

		// Optional chaining — constructors
		'new Set(iterator?.toArray())',
		'new Set(iterator.toArray?.())',

		// Optional chaining — for-of
		'for (const x of iterator?.toArray());',
		'for (const x of iterator.toArray?.());',

		// Optional chaining — static methods
		'Promise.all?.(iterator.toArray())',
		'Promise?.all(iterator.toArray())',
		'Array.from?.(iterator.toArray())',
		'Object.fromEntries?.(iterator.toArray())',

		// `.toArray()` result used with Array-only methods
		'iterator.toArray().filter(fn)',
		'iterator.toArray().map(fn)',
		'iterator.toArray().flatMap(fn)',
		'iterator.toArray().slice(1)',
		'iterator.toArray().sort()',
		'iterator.toArray()[0]',
		'iterator.toArray().length',
		'iterator.toArray().at(0)',
		'iterator.toArray().flat()',
		'iterator.toArray().includes(1)',
		'iterator.toArray().indexOf(1)',
		'iterator.toArray().join(",")',

		// `.toArray()` result used standalone
		'const arr = iterator.toArray()',
		'function foo() { return iterator.toArray() }',
		'foo(iterator.toArray())',

		// Spread — not `.toArray()`
		'[...iterator]',
		'call(...iterator)',

		// Spread — optional chaining
		'[...iterator?.toArray()]',
		'[...iterator.toArray?.()]',
		'call(...iterator?.toArray())',
		'call(...iterator.toArray?.())',

		// Object spread should not be flagged
		'({...iterator.toArray()})',

		// Not a direct `.toArray()` — computed property
		'new Set(iterator["toArray"]())',

		// Multiple arguments to constructor
		'new Map(iterator.toArray(), extraArg)',

		// Zero or extra arguments to static methods
		'Promise.all()',
		'Promise.all(iterator.toArray(), extraArg)',

		// Namespaced constructor
		'new foo.Set(iterator.toArray())',

		// Yield without delegate (not yield*)
		outdent`
			function * foo() {
				yield iterator.toArray();
			}
		`,

		// Non-matching static method or object
		'NotPromise.all(iterator.toArray())',
		'Promise.notAMethod(iterator.toArray())',

		// Iterator method with optional chaining
		'iterator.toArray()?.every(fn)',
		'iterator.toArray().every?.(fn)',

		// Iterator methods with `thisArg` — Array accepts it, Iterator does not
		'iterator.toArray().every(fn, thisArg)',
		'iterator.toArray().find(fn, thisArg)',
		'iterator.toArray().forEach(fn, thisArg)',
		'iterator.toArray().some(fn, thisArg)',

		// Array callbacks can expose the `array` argument, Iterator callbacks cannot
		'iterator.toArray().every((value, index, array) => array.length === 1)',
		'iterator.toArray().find((...args) => args[2])',
		'iterator.toArray().reduce((accumulator, value, index, array) => array.length)',
		'iterator.toArray().reduce((accumulator, value, index, array) => array.length, init)',
		'iterator.toArray().reduce((...args) => args[3], init)',
		'iterator.toArray().find(function () { return arguments[2]?.length > 0; })',
		'iterator.toArray().reduce(function () { return arguments[3]?.length; }, init)',

		// `reduce` with extra arguments
		'iterator.toArray().reduce(fn, init, extra)',

	],
	invalid: [
		// Case 1: Constructors that accept iterables
		'new Set(iterator.toArray())',
		'new Map(iterator.toArray())',
		'new WeakSet(iterator.toArray())',
		'new WeakMap(iterator.toArray())',
		'new Int8Array(iterator.toArray())',
		'new Uint8Array(iterator.toArray())',
		'new Float64Array(iterator.toArray())',
		'new Uint8Array(iterator.toArray(), extra)',

		// Case 2: Static methods that accept iterables
		'Promise.all(iterator.toArray())',
		'Promise.allSettled(iterator.toArray())',
		'Promise.any(iterator.toArray())',
		'Promise.race(iterator.toArray())',
		'Array.from(iterator.toArray())',
		'Object.fromEntries(iterator.toArray())',

		// Case 2a: TypedArray.from
		'Uint8Array.from(iterator.toArray())',

		// Case 2a: Extra arguments — .toArray() is still unnecessary
		'Array.from(iterator.toArray(), mapFn)',
		'Uint8Array.from(iterator.toArray(), mapFn)',
		'Object.fromEntries(iterator.toArray(), extra)',

		// Case 3: for-of
		'for (const x of iterator.toArray());',
		'for (const x of foo.bar().toArray());',
		'for (const x of iterator.toArray()) { break; }',

		// Case 3b: for-await-of
		'async () => { for await (const x of iterator.toArray()); }',

		// Case 4: yield*
		outdent`
			function * foo() {
				yield * iterator.toArray();
			}
		`,

		// Complex chains
		outdent`
			const result = iterator
				.take(10)
				.toArray()
				.every(x => x > 0);
		`,

		// Case 5: Spread in array literal
		'[...iterator.toArray()]',
		'[a, ...iterator.toArray()]',
		'[...iterator.toArray(), b]',

		// Case 5: Spread in function call / new expression
		'call(...iterator.toArray())',
		'call(a, ...iterator.toArray())',
		'new Foo(...iterator.toArray())',

		// Parenthesized
		'new Set((iterator.toArray()))',
		'new Set(iterator.toArray(/* comment */))',
		'Promise.all((iterator.toArray()))',
		'Array.from((iterator.toArray()))',
		'Object.fromEntries((iterator.toArray()))',
		'for (const x of (iterator.toArray()));',
		'[...(iterator.toArray())]',
		'call(...(iterator.toArray()))',
		'new Foo(...(iterator.toArray()))',
		// An iterator helper result is still an `Iterator`
		'const iterator = set.values().map(fn); new Set(iterator.toArray());',
		// A comment inside the removed `.toArray()` argument list disables the suggestion
		'Promise.all(iterator.toArray(/* comment */))',
		// No callback
		'iterator.toArray().forEach()',
	],
});

test.snapshot({
	testerOptions: {
		languageOptions: {
			parser: parsers.typescript,
		},
	},
	valid: [
		'iterator.toArray().find(((value, index, array) => array.length > 0) as Predicate)',
		'iterator.toArray().reduce(((accumulator, value, index, array) => array.length) satisfies Reducer)',
	],
	invalid: [
		'iterator.toArray().find(((value, index) => value === index) as Predicate)',
		'iterator.toArray().reduce(((accumulator, value, index) => accumulator + value + index) satisfies Reducer)',
	],
});

// `Iterator` callbacks take fewer arguments, so a named callback may read the array
test({
	valid: [
		'iterator.toArray().forEach(object.fn);',
		'function check(value, index, array) {\n\treturn array.length > 0; }\niterator.toArray().every(check);',
	],
	invalid: [],
});

const vecDeclaration = 'class Vec { toArray() { return [1, 2, 3]; } }\nconst vec = new Vec();';

// `toArray()` is a very common user-defined method name
test({
	valid: [
		outdent`
			class Vec {
				toArray() {
					return [];
				}
			}
			new Set(new Vec().toArray());
		`,
		outdent`
			class Vec {
				toArray() {
					return [];
				}
			}
			Array.from(new Vec().toArray());
		`,
		outdent`
			const array = [1, 2];
			new Set(array.toArray());
		`,
		outdent`
			const object = {toArray: () => []};
			new Set(object.toArray());
		`,
		// The same class behind a `const` binding
		`${vecDeclaration}\nnew Set(vec.toArray());`,
		`${vecDeclaration}\nconst r = Array.from(vec.toArray());`,
		`${vecDeclaration}\nconst r = [...vec.toArray()];`,
		`${vecDeclaration}\nconst r = new Uint8Array(vec.toArray());`,
	],
	invalid: [
		// A real iterator is still reported
		{
			code: 'const it = [1, 2, 3].values();\nconst r = Array.from(it.toArray());',
			output: 'const it = [1, 2, 3].values();\nconst r = Array.from(it);',
			errors: 1,
		},
		{
			code: 'const s = new Set([1, 2]);\nconst r = [...s.values().toArray()];',
			output: 'const s = new Set([1, 2]);\nconst r = [...s.values()];',
			errors: 1,
		},
	],
});
