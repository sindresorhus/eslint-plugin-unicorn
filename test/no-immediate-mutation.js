import test from 'node:test';
import {Linter} from 'eslint';
import outdent from 'outdent';
import plugin from '../index.js';
import {getTester, parsers, normalizeTestCase} from './utils/test.js';

const {test: ruleTest} = getTester(import.meta);

const checkConditionalsOptions = [{checkConditionals: true}];

const conditionalMutationCode = outdent`
	const actions = ['view'];
	if (
		user.isAuthenticated &&
		user.role === 'admin' &&
		!user.isSuspended &&
		permissions.includes('manage_users')
	) {
		actions.push('edit', 'delete');
	}
`;

// Conditional mutations
ruleTest.snapshot({
	valid: [
		'const array = []; if (enabled) { array.push(1); other(); }',
		'const array = []; if (enabled) { if (other) { array.push(1); } }',
		'const array = []; if (enabled) { array.push(1); } else if (other) { array.push(2); }',
		'const array = []; if (enabled) { array.push(1); } else { array.unshift(2); }',
		'const array = []; if (enabled) { array.push(1); } else { other.push(2); }',
		'const array = []; if (array.length) { array.push(1); }',
		'const array = []; if (enabled) { array.push(array.length); }',
		'const array = []; enabled || array.push(1);',
		'const array = []; enabled ?? array.push(1);',
		'const array = []; consume(enabled && array.push(1));',
		'const object = {}; if (enabled) { Object.assign(object, first, second); }',
		'const object = {}; if (enabled) { object.foo = 1; } else { Object.assign(object, source); }',
		'const array = []; if (enabled) {} else { array.push(1); }',
		'const array = []; if (enabled) { array.push(1); } else {}',
		'const array = []; if (enabled) { array.push(1); } else { other(); }',
		'const array = []; enabled && (other && array.push(1));',
		'const array = []; enabled ? array.push(1) : other && array.push(2);',
		'const array = []; array.length ? array.push(1) : array.push(2);',
		'const array = []; enabled ? array.push(1) : array.push(array.length);',
		'const array = []; if (enabled) { array.push(); }',
		'const array = []; enabled && array?.push(1);',
		'const array = []; enabled && array.push?.(1);',
		'const array = []; enabled && array[method](1);',
		'const array = []; other(); if (enabled) { array.push(1); }',
		'const array = [], other = 1; if (enabled) { array.push(1); }',
		'const object = {}; if (enabled) { object[object.key] = 1; }',
		'const object = {}; if (enabled) { object.foo += 1; }',
		'class Foo { #field; method() { const object = {}; if (enabled) { object.#field = value; } } }',
		'const object = {}; enabled && Object.assign(object, object.foo);',
		'const set = new Set(source); enabled && set.add(value);',
		'const set = new Set(); enabled && set.add(set);',
		'const map = new Map(); enabled && map.set(key, map);',
		'const map = new Map(); enabled && map.set(map, value);',
	].map(testCase => ({...normalizeTestCase(testCase), options: checkConditionalsOptions})),
	invalid: [
		'const array = [1, 2]; if (Math.random()) { array.push(3, 4); }',
		'const object = {foo: 1}; if (Math.random()) { object.bar = 2; } else { object.baz = 3; }',
		'const array = [1]; enabled && array.push(2);',
		'const array = [1]; enabled ? array.push(2) : array.push(3);',
		'const array = [1]; if (enabled) { array.unshift(2); } else { array.unshift(3); }',
		'const object = {}; if (enabled) { Object.assign(object, source); } else { Object.assign(object, {foo: 1}); }',
		'const set = new Set(); if (enabled) { set.add(value); }',
		'const set = new WeakSet; enabled && set.add(value);',
		'const map = new Map([]); enabled ? map.set(key, first) : map.set(key, second);',
		'const map = new WeakMap([[first, value]]); if (enabled) { map.set(second, value); }',
		'const array = []; if (enabled) array.push(1);',
		'const array = []; if (enabled) array.push(1); else array.push(2);',
		'let array; array = [1]; if (enabled) { array.push(2); }',
		'const other = 1, array = []; enabled && array.push(2);',
		'const array = [1,]; if (enabled) { array.push(...values, last,); }',
		'const array = []; if (enabled) { array.unshift(...values); }',
		'const array = [initial()]; if (enabled) { array.unshift(value); }',
		'const array = [initial()]; if (enabled) { array.push(value); }',
		'const array = []; if (enabled) { array.push(first()); } else { array.push(second()); }',
		'const array = []; enabled ? array.push(value) : array.push(getValue());',
		'const array = []; ((enabled && ((array).push((first, second)))));',
		'const array = []; if ((first, second)) { array.push(value); }',
		'const array = []; if (first ? second : third) { array.push(value); }',
		'const array = []; if (enabled = getEnabled()) { array.push(value); }',
		'const object = {foo: 1,}; if (enabled) { object[key] = value; }',
		'const object = {}; if (enabled) { object[getKey()] = value; }',
		'const object = {}; enabled ? object.foo = value : object.bar = getValue();',
		'const object = {}; enabled && (object[key] = (first, second));',
		'const object = {}; enabled ? object.foo = value : object.__proto__ = prototype;',
		'const object = {}; if (enabled) { object["__proto__"] = prototype; }',
		'const object = {}; if (enabled) { Object.assign(object, {foo: 1,}); }',
		'const object = {}; if (enabled) { Object.assign(object, {["__proto__"]: prototype}); }',
		'const key = "__proto__", object = {}; if (enabled) { Object.assign(object, {[key]: prototype}); }',
		'const object = {}; enabled && Object.assign(object, getSource());',
		'const object = {}; enabled && Object.assign(object, (first, second));',
		'const set = new Set([initial]); enabled ? set.add(first) : set.add(second);',
		'const set = ((new ((Set)))); enabled && set.add(value);',
		'const set = new Set(); enabled && set.add(getValue());',
		'const map = new Map; enabled && map.set((first, second), value);',
		'const map = new Map(); if (enabled) { map.set(getKey(), value); }',
		'async function run() { const array = []; if (await enabled) { array.push(await value); } }',
		'function * generate() { const array = []; if (enabled) { array.push(yield value); } }',
		'const array = []; if (enabled) { /* Keep this comment. */ array.push(value); }',
		'const array = []; if (/* Keep this comment. */ enabled) { array.push(value); }',
		'const array = []; enabled && array.push(/* Keep this comment. */ value);',
		'const array = []; if (enabled) { array.push(value); } // Keep this comment.',
		'const array = []; /* Keep this comment. */ if (enabled) { array.push(value); }',
		'const array = []; enabled && array.push(value); // Keep this comment.',
		outdent`
			const array = [];
			if (enabled) {
				array.push(value);
			}
			// Keep this comment with the following statement.
			consume(array);
		`,
		outdent`
			const array = []
			if (enabled) { array.push(value); }
			[1].map(callback)
		`,
		outdent`
			let array
			array = []
			if (enabled) { array.push(value); } else { array.push(other); }
			(functionCall)()
		`,
		outdent`
			const array = []
			if (enabled) array.push(value)
			;[1].map(callback)
		`,
		outdent`
			const array = []
			enabled && array.push(value);
			[1].map(callback)
		`,
		outdent`
			const map = new Map
			if (enabled) { map.set(key, value); }
			[1].map(callback)
		`,
		'const array = [[...iterable]]; if (enabled) { array.unshift(value); }',
		'const array = [enabled]; if (true) { array.unshift(...iterable); }',
		{
			code: outdent`
				const array = []
				if (enabled) { array.push(value); }
				<Component />
			`,
			languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
		},
		{
			code: 'const elements = []; if (enabled) { elements.push(<Component value={value} />); }',
			languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
		},
		'const key = "__proto__", object = {}; if (enabled) { object[key] = prototype; }',
		{
			code: 'const map = new Map<string, number>(); enabled && map.set(key, value);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const set = new Set<number>; if (enabled) { set.add(value as number); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const array: number[] = []; if (enabled!) { array.push(value satisfies number); }',
			languageOptions: {parser: parsers.typescript},
		},
		// Conditional spreads lose contextual typing in TypeScript, so only report.
		{
			code: 'const array: ("foo" | "bar")[] = []; if (enabled) { array.push("foo"); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const callbacks: ((value: number) => number)[] = []; enabled && callbacks.push(value => value);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const set = new Set<"foo" | "bar">(); enabled ? set.add("foo") : set.add("bar");',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const object: Record<string, (value: number) => number> = {}; if (enabled) { object.foo = value => value; }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const map = new Map(); enabled && map.set("key", 1);',
			filename: 'example.ts',
		},
		{
			code: 'const array = []; if (getEnabled()) { array.push(value); }',
			languageOptions: {parser: parsers.typescript},
		},
		conditionalMutationCode,
	].map(testCase => ({...normalizeTestCase(testCase), options: checkConditionalsOptions})),
});

// `Array`
ruleTest.snapshot({
	valid: [
		outdent`
			const array = [1, 2];
			array.notPush(3, 4);
		`,
		outdent`
			const array = [1, 2];
			; // Not next to each other
			array.push(3, 4);
		`,
		outdent`
			const array = [1, 2],
				otherVariable = 1;
			array.push(3, 4);
		`,
		outdent`
			const array = [1, 2];
			array.push();
		`,
		outdent`
			const {array} = [1, 2];
			array.push(3, 4);
		`,
		outdent`
			const [array] = [1, 2];
			array.push(3, 4);
		`,
		outdent`
			const foo = [1, 2];
			bar.push(3, 4);
		`,
		outdent`
			const array = [1, 2];
			array.push(array[0]);
		`,
		outdent`
			const array = [1, 2];
			array.push(((foo) => foo(array.length))());
		`,
		outdent`
			let array;
			array.push(3, 4);
		`,
		outdent`
			const array = foo;
			array.push(3, 4);
		`,
		outdent`
			const array = [1, 2];
			array.push?.(3, 4);
		`,
		outdent`
			const array = [1, 2];
			array?.push(3, 4);
		`,
		outdent`
			let array;
			array ??= [1, 2];
			array.push(3, 4);
		`,
		outdent`
			const foo = new Foo();
			foo.bar = [1, 2];
			foo.bar.push(3, 4);
		`,
	],
	invalid: [
		outdent`
			const array = [1, 2];
			array.push(3, 4);
		`,
		outdent`
			let array;
			array = [1, 2];
			array.push(3, 4);
		`,
		outdent`
			const array = [3, 4];
			array.unshift(1, 2);
		`,
		outdent`
			const array = [];
			array.push(3, 4,);
		`,
		outdent`
			const array = [];
			array.unshift(1, 2,);
		`,
		outdent`
			const array = [1, 2,];
			array.push(3, 4);
		`,
		outdent`
			const array = [3, 4,];
			array.unshift(1, 2);
		`,
		outdent`
			const otherVariable = 1,
				array = [1, 2,];
			array.push(3, 4);
		`,
		outdent`
			const array = [1, 2];
			array.push( (( 0, 3 )), (( 0, 4 )) );
		`,
		outdent`
			const array = [1, 2];
			${' \t'.repeat(5)}array.push(3, 4);${' \t'.repeat(5)}
			foo()
		`,
		outdent`
			const array = [1, 2];
			${' \t'.repeat(5)}array.push(3, 4);${' \t'.repeat(5)}
		`,
		outdent`
			const array = [1, 2];
			array.push(3, 4); // comment
		`,
		outdent`
			const array = [1, 2];
			array.push(3, 4);
			array.unshift(1, 2);
		`,
		outdent`
			const array = [1, 2];
			array.push(...bar);
		`,
		outdent`
			const array = [1, 2];
			array.unshift(...bar);
		`,
		outdent`
			const array = [1, 2];
			array.unshift(foo());
		`,
		outdent`
			const array = [1, 2];
			array.unshift(...foo());
		`,
		outdent`
			const array = [1, 2];
			array.unshift([foo()]);
		`,
		outdent`
			const array = [1, 2];
			array.push(
				3,
				4,
			);
		`,
		outdent`
			const array = [1, 2];
			array.push(((array) => foo(array.length))());
		`,
		outdent`
			let array= [1, 2];
			array.push(3, 4);
		`,
		outdent`
			var array = [1, 2];
			array.push(3, 4);
		`,
		// ASI
		outdent`
			const array = [1]
			array.push(2);
			[0].map()
		`,
		outdent`
			const array = [1]
			;(( array.push(2) ))
			;[0].map()
		`,
		outdent`
			const array = [1]
			array.push(2);
			notNeeded.map()
		`,
		outdent`
			const array = [1]
			array.push(2);
			array.push(3);
			[0].map()
		`,
		outdent`
			const array = [1]
			array.push(2);
			array.push(3);
			notNeeded.map()
		`,
		outdent`
			if(1) {
				const array = [1]
				array.push(2);
				[0].map()
			}
		`,
		outdent`
			let array
			array = [1, 2]
			array.push(3, 4)
			;[0].map()
		`,
		outdent`
			let foo;
			foo = [1, 2];
			bar.push(3, 4);
		`,
		// Chained mutations are not supported yet; the initialization is reported.
		outdent`
			let foo, bar;
			foo = bar = [1, 2];
			bar.push(3, 4);
		`,
	],
});

// Collection checks can be disabled independently of conditional checks.
ruleTest.snapshot({
	valid: [
		'const set = new Set(); set.add(value);',
		'const set = new WeakSet([first]); set.add(second);',
		'const map = new Map([]); map.set(key, value);',
		'const map = new WeakMap([[first, value]]); map.set(second, value);',
		'let set = other; set = new Set(); set.add(value);',
		'let set = other; set = new WeakSet(); set.add(value);',
		'let map = other; map = new Map(); map.set(key, value);',
		'let map = other; map = new WeakMap(); map.set(key, value);',
		'const set = new Set(); if (enabled) { set.add(value); }',
		'const set = new WeakSet(); enabled && set.add(value);',
		'const map = new Map(); enabled ? map.set(key, first) : map.set(key, second);',
		'const map = new WeakMap(); if (enabled) { map.set(key, value); }',
		{
			code: 'const map = new Map<string, number>(); map.set("key", 1);',
			languageOptions: {parser: parsers.typescript},
		},
	].map(testCase => ({
		...normalizeTestCase(testCase),
		options: [{checkCollections: false, checkConditionals: true}],
	})),
	invalid: [
		{code: 'const set = new Set();\nset.add(value);', options: [{checkCollections: true}]},
		{code: 'const map = new WeakMap();\nmap.set(key, value);', options: [{checkCollections: true}]},
		{code: 'const array = [];\narray.push(1);', options: [{checkCollections: false}]},
		{code: 'const object = {};\nobject.foo = 1;', options: [{checkCollections: false}]},
		{code: 'const object = {};\nObject.assign(object, source);', options: [{checkCollections: false}]},
		{code: 'const array = [];\nif (enabled) { array.push(1); }', options: [{checkCollections: false, checkConditionals: true}]},
		{code: 'const object = {};\nenabled && (object.foo = 1);', options: [{checkCollections: false, checkConditionals: true}]},
		{code: 'let map;\nmap = new Map();', options: [{checkCollections: false}]},
	],
});

// `Object` + `AssignmentExpression`
ruleTest.snapshot({
	valid: [
		outdent`
			const object = [];
			object.bar = 2;
		`,
		outdent`
			const [object] = {foo: 1};
			object.bar = 2;
		`,
		outdent`
			const {object} = {foo: 1};
			object.bar = 2;
		`,
		outdent`
			const object = {foo: 1};
			object.bar += 2;
		`,
		outdent`
			const object = {foo: 1};
			object.bar = object.baz = 2;
		`,
		outdent`
			const foo = {};
			bar.bar = 2;
		`,
		outdent`
			const object = {foo: 1};
			anotherObject.baz = object.bar = 2;
		`,
		outdent`
			const object = {foo: 1};
			object[object.foo] = 2;
		`,
		outdent`
			var object;
			object.bar = 2;
		`,
		outdent`
			const object = foo;
			object.bar = 2;
		`,
		outdent`
			let object;
			object ??= {foo: 1};
			object.bar = 2;
		`,
		outdent`
			const foo = new Foo();
			foo.bar = {foo: 1};
			foo.bar.bar = 2;
		`,
	],
	invalid: [
		outdent`
			const object = {foo: 1};
			object.bar = 2;
		`,
		outdent`
			let object;
			object = {foo: 1};
			object.bar = 2;
		`,
		outdent`
			const object = {foo: 1};
			object[bar] = 2;
		`,
		outdent`
			const object = {foo: 1};
			object[(( 0, bar ))] = (( baz ));
		`,
		// Computed key with a side effect: suggestion only (no autofix)
		outdent`
			const object = {};
			object[getKey()] = 'value';
		`,
		outdent`
			const object = {};
			object.bar = 2;
		`,
		outdent`
			const object = {foo: 1,};
			object.bar = 2;
		`,
		outdent`
			const otherVariable = 1,
				object = {foo: 1};
			object.bar = 2;
		`,
		outdent`
			const object = {foo: 1};
			${' \t'.repeat(5)}object.bar = 2;${' \t'.repeat(5)}
			foo()
		`,
		outdent`
			const object = {foo: 1};
			${' \t'.repeat(5)}object.bar = 2;${' \t'.repeat(5)}
		`,
		outdent`
			const object = {foo: 1};
			object.bar = 2; // comment
		`,
		outdent`
			const object = {foo: 1};
			object.bar = 2;
			object.baz = 2;
		`,
		outdent`
			const object = {foo: 1};
			object.bar = anotherObject.baz = 2;
		`,
		outdent`
			const object = {foo: 1};
			object.bar = (object) => object.foo;
		`,
		outdent`
			const object = {foo: 1};
			object.object = 2;
		`,
		// ASI
		outdent`
			const object = {foo: 1}
			object.bar = 2
			;[0].map()
		`,
		outdent`
			const object = {foo: 1}
			object.bar = 2
			;notNeeded.map()
		`,
		outdent`
			let object
			object = {foo: 1}
			object.bar = 2
			;[0].map()
		`,
		outdent`
			let foo;
			foo = {foo: 1};
			bar.bar = 2;
		`,
		// Chained mutations are not supported yet; the initialization is reported.
		outdent`
			let foo, bar;
			foo = bar = {foo: 1};
			bar.bar = 2;
		`,
	],
});

// `Object` + `Object.assign()`
ruleTest.snapshot({
	valid: [
		outdent`
			const object = [];
			Object.assign(object, bar);
		`,
		outdent`
			const [object] = {foo: 1};
			Object.assign(object, bar);
		`,
		outdent`
			const {object} = {foo: 1};
			Object.assign(object, bar);
		`,
		outdent`
			const object = {foo: 1};
			Object.assign?.(object, bar);
		`,
		outdent`
			const object = {foo: 1};
			Object?.assign(object, bar);
		`,
		outdent`
			const object = {foo: 1};
			Object.assign();
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object);
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(...object);
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, ...spread);
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, ...spread, bar);
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, ...bar);
		`,
		outdent`
			const object = {foo: 1};
			NotObject.notAssign(object, bar);
		`,
		outdent`
			const foo = {foo: 1};
			Object.assign(bar, bar);
		`,
		outdent`
			let object;
			Object.assign(object, bar);
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, object.foo);
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, {baz(){return object}});
		`,
		outdent`
			let object;
			object ??= {foo: 1};
			Object.assign(object, bar);
		`,
		outdent`
			const foo = new Foo();
			foo.bar = {foo: 1};
			Object.assign(foo.bar, baz);
		`,
	],
	invalid: [
		outdent`
			const object = {foo: 1};
			Object.assign(object, bar);
		`,
		outdent`
			let object;
			object = {foo: 1};
			Object.assign(object, bar);
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, {bar: 2});
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, {bar, baz,});
		`,
		outdent`
			const object = {foo: 1,};
			Object.assign(object, {bar, baz,});
		`,
		outdent`
			const object = {};
			Object.assign(object, {bar, baz,});
		`,
		outdent`
			const object = {};
			Object.assign(object, {});
		`,
		outdent`
			const object = {};
			Object.assign((( object )), (( 0, bar)));
		`,
		outdent`
			const object = {};
			Object.assign((( object )), (( {bar: 2} )));
		`,
		outdent`
			const otherVariable = 1,
				object = {foo: 1};
			Object.assign(object, bar);
		`,
		outdent`
			const object = {foo: 1};
			${' \t'.repeat(5)}Object.assign(object, bar)${' \t'.repeat(5)}
			foo()
		`,
		outdent`
			const object = {foo: 1};
			${' \t'.repeat(5)}Object.assign(object, bar)${' \t'.repeat(5)}
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, bar) // comment
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, bar)
			Object.assign(object, {baz})
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, {baz(object){return object}})
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, bar());
		`,
		outdent`
			let object = {foo: 1};
			Object.assign(object, bar);
		`,
		outdent`
			var object = {foo: 1};
			Object.assign(object, bar);
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, bar, baz);
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, {}, baz);
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, bar, ...baz, {bar: 2});
		`,
		// ASI
		outdent`
			const object = {foo: 1}
			Object.assign(object, bar)
			;[0].map()
		`,
		outdent`
			const object = {foo: 1}
			Object.assign(object, bar)
			;notNeeded.map()
		`,
		outdent`
			let object
			object = {foo: 1}
			Object.assign(object, bar)
			;[0].map()
		`,
		outdent`
			const object = {foo: 1};
			Object.assign(object, {bar: bar()});
		`,
		outdent`
			let foo;
			foo = {foo: 1};
			bar.assign(object, baz);
		`,
		// Chained mutations are not supported yet; the initialization is reported.
		outdent`
			let foo, bar;
			foo = bar = {foo: 1};
			Object.assign(bar, baz);
		`,
	],
});

// `Set` and `WeakSet`
ruleTest.snapshot({
	valid: [
		outdent`
			const set = new Set([1, 2]);
			set.notAdd(3);
		`,
		outdent`
			const set = new NotSet([1, 2]);
			set.notAdd(3);
		`,
		outdent`
			const set = new Set([1, 2]);
			; // Not next to each other
			set.add(3);
		`,
		outdent`
			const set = new Set([1, 2]),
				otherVariable = 1;
			set.add(3);
		`,
		outdent`
			const set = new Set([1, 2]);
			set.add();
		`,
		outdent`
			const set = new Set([1, 2]);
			set.add(3, 4);
		`,
		outdent`
			const set = new Set([1, 2]);
			set.add(...bar);
		`,
		outdent`
			const {set} = new Set([1, 2]);
			set.add(3);
		`,
		outdent`
			const [set] = new Set([1, 2]);
			set.add(3);
		`,
		outdent`
			const foo = new Set([1, 2]);
			bar.add(3);
		`,
		outdent`
			const set = new Set([1, 2]);
			set.add(set.size);
		`,
		outdent`
			const set = new Set([1, 2]);
			set.add(((foo) => foo(set.size))());
		`,
		outdent`
			let set;
			set.add(3);
		`,
		outdent`
			const set = foo;
			set.add(3);
		`,
		outdent`
			const set = new Set([1, 2]);
			set.add?.(3);
		`,
		outdent`
			const set = new Set([1, 2]);
			set?.add(3);
		`,
		outdent`
			let set;
			set ??= new Set([1, 2]);
			set.add(3);
		`,
		outdent`
			let foo;
			foo ??= new Set([1, 2]);
			bar.add(3);
		`,
		outdent`
			const foo = new Foo();
			foo.bar = new Set([1, 2]);
			foo.bar.add(3);
		`,
	],
	invalid: [
		outdent`
			const set = new Set([1, 2]);
			set.add(3);
		`,
		outdent`
			let set;
			set = new Set([1, 2]);
			set.add(3);
		`,
		outdent`
			const weakSet = new WeakSet([a, b]);
			weakSet.add(c);
		`,
		// `WeakSet` without parentheses
		outdent`
			const weakSet = new WeakSet;
			weakSet.add(c);
		`,
		outdent`
			const set = new Set([]);
			set.add(3);
		`,
		outdent`
			const set = new Set();
			set.add(3);
		`,
		outdent`
			const set = new Set;
			set.add(3);
		`,
		outdent`
			const set = (( new Set ));
			set.add(3);
		`,
		outdent`
			const set = new (( Set ));
			set.add(3);
		`,
		outdent`
			const otherVariable = 1,
				set = new Set;
			set.add(3);
		`,
		outdent`
			const set = new Set([1, 2]);
			set.add( ((0, 3)), );
		`,
		outdent`
			const set = new Set([1, 2]);
			${' \t'.repeat(5)}set.add(3);${' \t'.repeat(5)}
			foo()
		`,
		outdent`
			const set = new Set([1, 2]);
			${' \t'.repeat(5)}set.add(3);${' \t'.repeat(5)}
		`,
		outdent`
			const set = new Set([1, 2]);
			set.add(3); // comment
		`,
		outdent`
			const set = new Set([1, 2]);
			set.add(foo());
		`,
		outdent`
			const set = new Set([1, 2]);
			set
				.add(
					3,
			);
		`,
		outdent`
			let set = new Set([1, 2]);
			set.add(3);
		`,
		outdent`
			var set = new Set([1, 2]);
			set.add(3);
		`,
		// ASI
		outdent`
			const set = new Set([1, 2])
			set.add(3);
			[0].map()
		`,
		outdent`
			const set = new Set([1, 2])
			set.add(3);
			notNeeded.map()
		`,
		outdent`
			const set = new Set
			set.add(3);
			[0].map()
		`,
		outdent`
			const set = new Set
			set.add(3);
			notNeeded.map()
		`,
		outdent`
			let set
			set = new Set([1, 2])
			set.add(3)
			;[0].map()
		`,
		// Chained mutations are not supported yet; the initialization is reported.
		outdent`
			let foo, bar;
			foo = bar = new Set([1, 2]);
			bar.add(3);
		`,
	],
});

// `Map` and `WeakMap`
ruleTest.snapshot({
	valid: [
		outdent`
			const map = new Map([["foo", 1]]);
			map.notSet("bar", 2);
		`,
		outdent`
			const map = new NotMap([["foo", 1]]);
			map.set("bar", 2);
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			; // Not next to each other
			map.set("bar", 2);
		`,
		outdent`
			const map = new Map([["foo", 1]]),
				otherVariable = 1;
			map.set("bar", 2);
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			map.set();
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			map.set("bar");
		`,

		outdent`
			const map = new Map([["foo", 1]]);
			map.set("bar", 2, extraArgument);
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			map.set(..."bar", ..."2");
		`,
		outdent`
			const {map} = new Map([["foo", 1]]);
			map.set("bar", 2);
		`,
		outdent`
			const [map] = new Map([["foo", 1]]);
			map.set("bar", 2);
		`,
		outdent`
			const foo = new Map([["foo", 1]]);
			bar.set("bar", 2);
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			map.set(map.size, 2);
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			map.set("bar", map.size);
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			map.set("bar", ((foo) => foo(map.size))());
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			map.set(((foo) => foo(map.size))(), 2);
		`,
		outdent`
			let map;
			map.set("bar", 2);
		`,
		outdent`
			const map = foo;
			map.set("bar", 2);
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			map.set?.("bar", 2);
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			map?.set("bar", 2);
		`,
		outdent`
			let map;
			map ??= new Map([["foo", 1]]);
			map.set("bar", 2);
		`,
		outdent`
			const foo = new Foo();
			foo.bar = new Map([["foo", 1]]);
			foo.bar.set("bar", 2);
		`,
	],
	invalid: [
		outdent`
			const map = new Map([["foo", 1]]);
			map.set("bar", 2);
		`,
		outdent`
			let map;
			map = new Map([["foo", 1]]);
			map.set("bar", 2);
		`,
		outdent`
			const weakMap = new WeakMap([[foo, 1]]);
			weakMap.set(bar, 2);
		`,
		// `WeakMap` without parentheses
		outdent`
			const weakMap = new WeakMap;
			weakMap.set(bar, 2);
		`,
		outdent`
			const map = new Map([]);
			map.set("bar", 2);
		`,
		outdent`
			const map = new Map();
			map.set("bar", 2);
		`,
		outdent`
			const map = new Map;
			map.set("bar", 2);
		`,
		outdent`
			const map = (( new Map ));
			map.set("bar", 2);
		`,
		outdent`
			const map = new (( Map ));
			map.set("bar", 2);
		`,
		outdent`
			const otherVariable = 1,
				map = new Map;
			map.set("bar", 2);
		`,
		outdent`
			const map = new Map([["foo",1]]);
			map.set( ((0, "bar")), ((0, 2)), );
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			${' \t'.repeat(5)}map.set("bar", 2);${' \t'.repeat(5)}
			foo()
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			${' \t'.repeat(5)}map.set("bar", 2);${' \t'.repeat(5)}
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			map.set("bar", 2); // comment
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			map.set("bar", foo());
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			map.set(bar(), 2);
		`,
		outdent`
			const map = new Map([["foo", 1]]);
			map
				.set(
					"bar",
					2,
			);
		`,
		outdent`
			let map = new Map([["foo", 1]]);
			map.set("bar", 2);
		`,
		outdent`
			var map = new Map([["foo", 1]]);
			map.set("bar", 2);
		`,
		// ASI
		outdent`
			const map = new Map([["foo", 1]])
			map.set("bar", 2);
			[0].map()
		`,
		outdent`
			const map = new Map([["foo", 1]])
			map.set("bar", 2);
			notNeeded.map()
		`,
		outdent`
			const map = new Map
			map.set("bar", 2);
			[0].map()
		`,
		outdent`
			const map = new Map
			map.set("bar", 2);
			notNeeded.map()
		`,
		outdent`
			let map
			map = new Map([["foo", 1]])
			map.set("bar", 2)
			;[0].map()
		`,
		outdent`
			let foo;
			foo = new Map([["foo", 1]]);
			bar.set("bar", 2);
		`,
		// Chained mutations are not supported yet; the initialization is reported.
		outdent`
			let foo, bar;
			foo = bar = new Map([["foo", 1]]);
			bar.set("bar", 2);
		`,
	],
});

ruleTest.snapshot({
	testerOptions: {
		languageOptions: {
			parser: parsers.typescript,
		},
	},
	valid: [],
	invalid: [
		// https://github.com/microsoft/vscode/blob/edf4ea5879f5e15302ac4923cebd1d444ee35f7e/extensions/ipynb/src/deserializers.ts#L258C1-L259C67
		outdent`
			const cellOutputMappers = new Map<OutputType, (output: any) => NotebookCellOutput>();
			cellOutputMappers.set('display_data', translateDisplayDataOutput);
		`,
		outdent`
			const cellOutputMappers = new Map<OutputType, (output: any) => NotebookCellOutput>([]);
			cellOutputMappers.set('display_data', translateDisplayDataOutput);
		`,
		outdent`
			const cellOutputMappers = new Map<OutputType, (output: any) => NotebookCellOutput>;
			cellOutputMappers.set('display_data', translateDisplayDataOutput);
		`,
	],
});

// Conditional mutations are opt-in.
ruleTest.snapshot({
	valid: [
		conditionalMutationCode,
		{code: conditionalMutationCode, options: [{}]},
		{code: conditionalMutationCode, options: [{checkConditionals: false}]},
		'const array = []; enabled && array.unshift(1);',
		'const array = []; enabled ? array.push(1) : array.push(2);',
		'const object = {}; if (enabled) { object.foo = 1; } else { object.bar = 2; }',
		'const object = {}; enabled && Object.assign(object, source);',
		'const set = new Set(); if (enabled) { set.add(value); }',
		'const set = new WeakSet(); enabled && set.add(value);',
		'const map = new Map(); enabled ? map.set(key, first) : map.set(key, second);',
		'const map = new WeakMap(); if (enabled) { map.set(key, value); }',
		{
			code: 'const array: number[] = []; if (enabled!) { array.push(value satisfies number); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const array = []; if (enabled) { array.push(value); }',
			filename: 'example.ts',
		},
	],
	invalid: [
		{
			code: 'if (enabled) { const array = []; array.push(1); }',
			options: [{checkConditionals: false}],
		},
		'let array; array = []; if (enabled) { array.push(1); }',
	],
});

test('respects `checkConditionals` across autofix passes', t => {
	const code = 'const array = []; array.push(1); if (enabled) { array.push(2); }';
	const linter = new Linter();
	const getFixResult = options => linter.verifyAndFix(code, {
		plugins: {unicorn: plugin},
		rules: {
			'unicorn/no-immediate-mutation': ['error', ...options],
		},
	});

	const defaultResult = getFixResult([]);
	t.assert.strictEqual(defaultResult.fixed, true);
	t.assert.strictEqual(defaultResult.output.trimEnd(), 'const array = [ 1];  if (enabled) { array.push(2); }');
	t.assert.deepStrictEqual(defaultResult.messages, []);

	const checkConditionalsResult = getFixResult(checkConditionalsOptions);
	t.assert.strictEqual(checkConditionalsResult.fixed, true);
	t.assert.strictEqual(checkConditionalsResult.output.trimEnd(), 'const array = [ 1, ...((enabled) ? [2] : [])];');
	t.assert.deepStrictEqual(checkConditionalsResult.messages, []);
});

test('merges repeated assignments without creating a duplicate key', t => {
	const rules = {'unicorn/no-immediate-mutation': 'error', 'no-dupe-keys': 'error'};
	const linter = new Linter();

	for (const [mutation, value] of [['object.foo = 2;', '2'], ['Object.assign(object, {foo});', 'foo']]) {
		const {output, messages} = linter.verifyAndFix(`const object = {}; object.foo = 1; ${mutation}`, {plugins: {unicorn: plugin}, rules});
		t.assert.strictEqual(output.trimEnd(), `const object = { foo: ${value},};`);
		t.assert.deepStrictEqual(messages, []);
	}
});

ruleTest({
	valid: [],
	invalid: [
		// `Object.assign()` reads a getter, so the accessor cannot be moved as is
		{
			code: 'const a = {}; Object.assign(a, {get b() { return 1; }});\nuse(a);',
			errors: 1,
		},
		{
			code: 'const a = {}; Object.assign(a, {set b(value) {}});\nuse(a);',
			errors: 1,
		},
		{
			code: 'const a = {}; Object.assign(a, {b: 1});\nuse(a);',
			output: 'const a = { b: 1}; \nuse(a);',
			errors: 1,
		},
		// A direct assignment can also invoke an accessor
		{
			code: 'const a = {get b() { return 1; }}; a.b = 2;\nuse(a);',
			errors: 1,
		},
		{
			code: 'const a = {set b(value) {}}; a.b = 2;\nuse(a);',
			errors: 1,
		},
		// Any accessor keeps the object literal in place because a computed key could be its name
		{
			code: 'const a = {b: 1, get c() { return 2; }}; a.b = 2;\nuse(a);',
			errors: 1,
		},
		// A single accessor keeps the whole object literal in place
		{
			code: 'const a = {}; Object.assign(a, {b: 1, get c() { return 2; }});\nuse(a);',
			errors: 1,
		},
		// Overwrites keep the original key and its position
		{code: 'const object = {foo: 1, bar: 2};\nobject.foo = 3;', output: 'const object = {foo: 3, bar: 2};', errors: 1},
		{code: 'const object = {foo: 1, ["bar"]: 2};\nobject[`foo`] = 3;', output: 'const object = {foo: 3, ["bar"]: 2};', errors: 1},
		{code: 'let object = source; object = {...defaults, foo: [1]};\nobject.foo = [];', output: 'let object = source; object = {...defaults, foo: []};', errors: 1},
		{code: 'const object = {"": 1};\nObject.assign(object, {[``]: 2});', output: 'const object = {"": 2};', errors: 1},
		{code: 'const object = {foo: 1};\nObject.assign(object, {foo: 2});', output: 'const object = {foo: 2};', errors: 1},
		{code: 'const object = {foo: 1};\nobject.foo = (/* keep */ value);', output: 'const object = {foo: (/* keep */ value)};', errors: 1},
		{
			code: 'const object = {1: 10};\nobject["1"] = 20;',
			output: 'const object = {1: 20};',
			languageOptions: {parser: parsers.typescript},
			errors: 1,
		},
		{code: 'const object = {...a, [x]: 1};\nObject.assign(object, {...b, [y]: 2});', output: 'const object = {...a, [x]: 1, ...b, [y]: 2};', errors: 1},
		// Replacing an initializer can change the inferred property type or remove assignment narrowing
		{code: 'const object = {foo: 1}; Object.assign(object, {foo: "new"});', filename: 'example.ts', errors: [{messageId: 'error', suggestions: []}]},
		...[
			'const object = {foo: 1}; object["foo" as const] = 2;',
			'const object = {items: [1]}; object.items = []; object.items.push(2);',
			'const next: 2 = 2; const object = {foo: 1}; object.foo = next; object.foo = 3;',
			'const object = {foo: 1}; object.foo = 2 as const;',
			'const options: {timeout?: number} = {timeout: 0}; options.timeout = 100; options.timeout.toFixed();',
			'function setMode(options: {mode?: string}) { options = {mode: "light"}; options.mode = "dark"; return options.mode.trim(); }',
			'const object = {ready: false}; object.ready = true; const ready: true = object.ready;',
			// TypeScript can see a duplicate from a literal type even when the key is unknown to ESLint
			'enum Key { Foo = "foo" } const object = {foo: 1}; object[Key.Foo] = 2;',
			'function update(key: "foo") { const object = {[key]: 1}; Object.assign(object, {foo: 2}); }',
		].map(code => ({code, languageOptions: {parser: parsers.typescript}, errors: [{messageId: 'error', suggestions: []}]})),
		...[
			'const object = {foo: initialize()}; object.foo = 2;',
			'const object = {foo: 1}; object.foo = getValue();',
			'const object = {foo: [/* keep */ 1]}; object.foo = 2;',
			'const object = {foo: 1}; object[(/* keep */ "foo")] = 2;',
			'const object = {foo: 1, ...defaults}; object.foo = 2;',
			'const object = {foo: 1, [key]: 2}; Object.assign(object, {foo: 3});',
			'const object = {foo: 1, bar: value++}; object.foo = value;',
			'const object = {foo: 1}; object[(run(), "foo")] = 2;',
			'const object = {"Symbol(Symbol.iterator)": 1}; object[Symbol.iterator] = 2;',
			'const object = {[Symbol.iterator]: 1}; Object.assign(object, {"Symbol(Symbol.iterator)": 2});',
			'const object = {foo: 1}; Object.assign(object, {/* keep */ foo: 2});',
			'const object = {foo: 1}; Object.assign(object, {foo() {}});',
			'const object = {foo}; object[`foo`] = getValue();',
			'const object = {foo: 1}; Object.assign(object, {bar: 2, foo: 3});',
			'const object = {foo: 1}; Object.assign(object, {foo: 2}, source);',
			'const key = "foo", object = {[key]: 1}; Object.assign(object, {foo: getValue()});',
			// A second `__proto__` would be a syntax error. The same edit is unsafe as a suggestion.
			'const object = {__proto__: prototype}; object.__proto__ = other;',
			'const object = {__proto__: prototype}; object["__proto__"] = other;',
			'const key = "__proto__", object = {__proto__: prototype}; object[key] = other;',
			// A `__proto__` key is never merged, even without an existing one
			'const object = {}; object.__proto__ = prototype;',
			// The same conflict through `Object.assign()`
			'const object = {__proto__: prototype}; Object.assign(object, {__proto__: other});',
			// `Object.assign()` does not copy the prototype that `__proto__` sets on the source
			'const object = {}; Object.assign(object, {__proto__: other});',
		].map(code => ({code, errors: [{messageId: 'error', suggestions: []}]})),
	],
});

// The mutation call is merged into the literal, a comment inside it would be lost
ruleTest({
	valid: [],
	invalid: [
		{
			code: 'const array = [];\narray.push(3, 4, /* keep */);',
			errors: 1,
		},
		// A comment inside the copied arguments is moved along with them
		{
			code: 'const array = [];\narray.push(/* keep */ 3, 4);',
			output: 'const array = [ /* keep */ 3, 4];',
			errors: 1,
		},
		{
			code: 'const object = {foo: 1};\nObject.assign(/* keep */ object, bar);',
			errors: 1,
		},
		{
			code: 'const object = {foo: 1};\nObject.assign(object, /* keep */ bar);',
			errors: 1,
		},
		{
			code: 'const array = [];\narray.push(3, 4);',
			output: 'const array = [ 3, 4];',
			errors: 1,
		},
		// A comment after the mutation call is inside the removed statement but outside the copied arguments
		{
			code: 'const array = [];\narray.push(3, 4) /* keep */;',
			errors: 1,
		},
		{
			code: 'const set = new Set();\nset.add(3) /* keep */;',
			errors: 1,
		},
		{
			code: 'const map = new Map();\nmap.set("bar", 2) /* keep */;',
			errors: 1,
		},
		// A comment inside the removed `Object.assign()` statement but outside the moved properties
		{
			code: 'const object = {foo: 1};\nObject.assign(object, {bar: 2}) /* keep */;',
			errors: 1,
		},
		{
			code: 'const object = {foo: 1};\nObject.assign(object, {bar: 2, /* keep */});',
			errors: 1,
		},
		{
			code: 'const object = {foo: 1};\nObject.assign(object, /* keep */ {bar: 2});',
			errors: 1,
		},
		{
			code: 'const object = {foo: 1};\nObject.assign(/* keep */ object, {bar: 2});',
			errors: 1,
		},
		{
			code: 'const object = {foo: 1};\nObject.assign(object, bar /* keep */);',
			errors: 1,
		},
		// A comment inside the removed assignment but outside the moved property and value
		{
			code: 'const object = {foo: 1};\nobject.bar = /* keep */ 2;',
			errors: 1,
		},
		{
			code: 'const object = {foo: 1};\nobject.bar = 2 /* keep */;',
			errors: 1,
		},
		{
			code: 'const object = {foo: 1};\nobject.bar /* keep */ = 2;',
			errors: 1,
		},
		{
			code: 'const object = {foo: 1};\nobject["bar"] = /* keep */ 2;',
			errors: 1,
		},
		{
			code: 'const object = {foo: 1};\nobject[/* keep */ "bar"] = 2;',
			errors: 1,
		},
		// A comment inside the parenthesized value is moved along with it
		{
			code: 'const object = {foo: 1};\nobject.bar = (/* keep */ 2);',
			output: 'const object = {foo: 1, bar: (/* keep */ 2),};',
			errors: 1,
		},
	],
});

// A prepend moves the elements the array already has after the unshifted argument, so anything they evaluate has to run before it rather than after.
test('A prepend with side effects in the existing elements is only suggested', t => {
	const linter = new Linter();
	const config = {
		plugins: {unicorn: plugin},
		rules: {'unicorn/no-immediate-mutation': 'error'},
	};

	for (const [code, hasEdit] of [
		// The suggestion would be the same unsafe edit, so nothing is offered at all
		['const array = [bump()]; array.unshift(value);\nuse(array);', false],
		['const array = [1, 2]; array.unshift(value);\nuse(array);', true],
		// A push leaves the existing elements where they are
		['const array = [bump()]; array.push(value);\nuse(array);', true],
	]) {
		const problem = linter.verify(code, config).find(problem => !problem.fatal);

		t.assert.ok(problem, `should report \`${code}\``);
		t.assert.strictEqual(Boolean(problem.fix) || Boolean(problem.suggestions?.length), hasEdit, `edit availability for \`${code}\``);
	}
});

ruleTest.snapshot({
	valid: [],
	invalid: [
		// A hole in the existing elements
		'const array = [, 1];\narray.unshift(2);',
		// A comment outside the copied arguments is kept out of the suggestion too
		'const array = [1];\narray /* keep */ .push(foo());',
		'const set = new Set();\nset /* keep */ .add(1);',
		'const set = new Set();\nset.add(/* keep */ 1);',
		'const map = new Map();\nmap /* keep */ .set(1, 2);',
		'const map = new Map();\nmap.set(1, /* keep */ 2);',
		// `object["__proto__"] = value` sets the prototype, but `{["__proto__"]: value}` defines an own property
		'const object = {};\nobject["__proto__"] = prototype;',
		// `Object.assign()` sets the prototype for a computed `__proto__` key of the source
		'const object = {};\nObject.assign(object, {["__proto__"]: prototype});',
		// `Object.assign()` runs a setter of the target, a property merged into the literal replaces it
		'const object = {set a(value) {}};\nObject.assign(object, {a: 1});',
		'const object = {set a(value) {}};\nObject.assign(object, source);',
		// A computed key can be the name of an accessor
		'const object = {get a() { return 1; }};\nobject[key] = 2;',
		// The conditional spread defines the property, it does not run the setter
		{code: 'const object = {set a(value) {}};\nif (enabled) { object.a = 1; }', options: checkConditionalsOptions},
		{code: 'const object = {set a(value) {}};\nif (enabled) { Object.assign(object, source); }', options: checkConditionalsOptions},
		// A comment in an empty source object is moved along with it
		'const object = {foo: 1};\nObject.assign(object, {/* keep */});',
		'const object = {foo: 1};\nObject.assign(object, {/* keep */}, bar);',
		// A comment moved into the literal is not kept in the call too
		'const object = {foo: 1};\nObject.assign(object, {bar: 2 /* keep */}, baz);',
		'const object = {foo: 1};\nObject.assign(object, (/* keep */ bar), baz);',
	],
});
