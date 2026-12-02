import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

const nestedCall = `${'wrap('.repeat(40)}map.get(second)${')'.repeat(40)}`;
test({
	valid: [
		`if (map.has(first)) { call(${nestedCall}, (map = next)); }`,
		`if (map.has(first)) { if (map.has(second)) { call(${nestedCall}, (map = next)); } }`,
	],
	invalid: [
		`if (map.has(first)) { consume(${nestedCall}); }`,
		'if (map.has(first)) { consume(map.get(second), map.has(third) ? (map = next) : fallback); }',
	].map(code => ({code, errors: [{messageId: 'no-mismatched-map-key'}]})),
});

test.snapshot({
	valid: [
		// The access has to come second, otherwise nothing is checked before it
		'const value = map.get(otherKey) && map.has(key);',
		'const value = map.get(otherKey) || map.has(key);',
		// A `has` that is not the last operand of the test guards nothing
		'if (map.has(key) && condition) { map.get(anotherKey); }',
		// A `do…while` body runs before the first test, `||` admits the body on its own
		'do { map.get(anotherKey); } while (map.has(key));',
		'if (condition || map.has(key)) { map.get(anotherKey); }',
		// A branch that reassigns the checked receiver is ignored, `this.x` has no root identifier
		'class A { f() { if (this.map.has(key)) { (this.map = other, this.map.get(anotherKey)); } } }',
		'class A { f() { if (this.map.has(key)) { for (this.map of maps) { this.map.get(anotherKey); } } } }',
		'const value = map.has(key) && map.get(key);',
		'if (map.has(key)) { (map++, map.get(anotherKey)); }',
		// Known non-Map receiver (type information)
		{
			code: 'function f(cache: {has(key: string): boolean; get(key: string): number}) { if (cache.has("a")) { return cache.get("b"); } }',
			languageOptions: {parser: parsers.typescript},
		},
		'map.has(key) ? map.get(key) : value;',
		'!map.has(key) ? map.set(key, value) : value;',
		'if (map.has(key)) { const value = map.get(key); }',
		'if (!map.has(key)) { map.set(key, value); }',
		'if (map.has(key)) { otherMap.get(anotherKey); }',
		'if (map.has(key)) { map.get(getKey()); }',
		'if (map.has(getKey())) { map.get(anotherKey); }',
		'if (map.has(...key)) { map.get(anotherKey); }',
		'if (map.has(key)) { map.set(anotherKey, ...values); }',
		'if (map?.has(key)) { map.get(anotherKey); }',
		'if (map.has?.(key)) { map.get(anotherKey); }',
		'if (map[has](key)) { map.get(anotherKey); }',
		'if (map.has(key)) { map[get](anotherKey); }',
		'if (map.has(key) && other) { map.get(anotherKey); }',
		'if (map.has(1 + 1)) { map.get(2); }',
		'if (map.has(NaN)) { map.get(NaN); }',
		'if (map.has(-0)) { map.get(0); }',
		'if (map.has(String("key"))) { map.get("anotherKey"); }',
		'if (map.has(key)) { const map = otherMap, value = map.get(anotherKey); }',
		'if (cache.map.has(key)) { const cache = otherCache, value = cache.map.get(anotherKey); }',
		'if (map.has(key)) { const {map} = cache, value = map.get(anotherKey); }',
		'if (map.has(key)) { try {} catch (map) { map.get(anotherKey); } }',
		'if (map.has(key)) { for (map of maps) { map.get(anotherKey); } }',
		'if (map.has(key)) { map = otherMap; map.get(anotherKey); }',
		'if (map.has(key)) { var map = otherMap; map.get(anotherKey); }',
		'if (map.has(key)) { (map.get(anotherKey), map = otherMap); }',
		'if (cache.map.has(key)) { (cache.map = otherMap, cache.map.get(anotherKey)); }',
		'if (cache.map.has(key)) { for (cache.map of maps) { cache.map.get(anotherKey); } }',
		'if (map.has(key)) { ({map} = other); map.get(anotherKey); }',
		'if (map.has(key)) { var {map} = other; map.get(anotherKey); }',
		'if (map.has(key)) { for ({map} of maps) { map.get(anotherKey); } }',
		'if (map.has(key)) { if (map.has(anotherKey)) { map.get(anotherKey); } }',
		'if (map.has(key)) { map.has(anotherKey) ? map.get(anotherKey) : value; }',
		'if (map.has(key)) { if (!map.has(anotherKey)) { map.set(anotherKey, value); } }',
		'if (map.has(key)) { if (condition && map.has(anotherKey)) { map.get(anotherKey); } }',
		'if (map.has(key)) { condition && map.has(anotherKey) ? map.get(anotherKey) : value; }',
		'if (map.has(true ? String("key") : "x")) { map.get("anotherKey"); }',
		'if (map.has(key)) { map.property = value; map.get(anotherKey); }',
		outdent`
			if (map.has(key)) {
				map.set(key, value);
				map.set(anotherKey, value);
			}
		`,
		outdent`
			if (map.has(key)) {
				for (const map of maps) {
					map.get(anotherKey);
				}
			}
		`,
		outdent`
			if (map.has(key)) {
				for (const item of items) {
					const map = otherMap;
					map.get(anotherKey);
				}
			}
		`,
		outdent`
			if (map.has(key)) {
				for (const item of items) {
					class map {}
					map.get(anotherKey);
				}
			}
		`,
		outdent`
			if (map.has(key)) {
				for (const item of items) {
					function map() {}
					map.get(anotherKey);
				}
			}
		`,
		outdent`
			if (map.has(key)) {
				function getValue() {
					return map.get(anotherKey);
				}
			}
		`,
		outdent`
			if (map.has(key)) {
				class Value {
					static value = map.get(anotherKey);
				}
			}
		`,
		{
			code: 'if (map.has(key as string)) { map.get(key); }',
			languageOptions: {parser: parsers.typescript},
		},
		outdent`
			const modes = new Set();
			modes.add('foo');
			if (map.has(modes.size)) {
				map.get(1);
			}
		`,
		'const modes = new Set(["foo"]); modes.clear(); if (map.has((modes.size && 1) || key)) { map.get(1); }',
		'const object = {value: true}; Object.defineProperty(object, "value", {get() { return false; }}); if (map.has(object.value ? 2 : key)) { map.get(1); }',
		{
			code: 'const modes = new Set(["foo"]); modes.clear(); if (map.has((modes.size ? 1 : key) as number)) { map.get(1); }',
			languageOptions: {parser: parsers.typescript},
		},
		// Destructuring that rewrites the receiver
		'if (map.has(key)) { use([, map] = values, map.get(anotherKey)); }',
		'if (map.has(key)) { use({...map} = values, map.get(anotherKey)); }',
		'if (map.has(key)) { use([map = fallback] = values, map.get(anotherKey)); }',
		'if (map.has(key)) { use([...map] = values, map.get(anotherKey)); }',
		// An array key is not a comparable value
		'if (map.has(key)) { map.get([anotherKey]); }',
		// An `else if` branch is not guarded by the first test
		'if (map.has(key)) { map.get(key); } else if (condition) { map.get(anotherKey); }',
		// A `while` body with more than one statement is not checked
		'while (map.has(key)) { map.get(anotherKey); next(); }',
	],
	invalid: [
		// Known Map receiver is still flagged (type information)
		{
			code: 'function f(map: Map<string, number>) { if (map.has("a")) { return map.get("b"); } }',
			languageOptions: {parser: parsers.typescript},
		},
		'map.has(key) ? map.get(anotherKey) : value;',
		'map.has(key) ? map.set(anotherKey, value) : value;',
		// `WeakMap` has the same has/get/set shape and is flagged too
		'if (weakMap.has(key)) { weakMap.get(anotherKey); }',
		'weakMap.has(key) ? weakMap.get(anotherKey) : value;',
		'if (map.has(key)) { const value = map.get(anotherKey); }',
		'if (map.has(key)) { map.set(anotherKey, value); }',
		'if (!map.has(key)) { const value = map.get(anotherKey); }',
		'if (!map.has(key)) { map.set(anotherKey, value); }',
		'map.has(key) ? value : map.get(anotherKey);',
		'!map.has(key) ? value : map.get(anotherKey);',
		'if (map.has(key)) {} else { map.get(anotherKey); }',
		'if (!map.has(key)) {} else { map.get(anotherKey); }',
		'if (map.has(key)) { for (const item of items) { map.get(anotherKey); } }',
		'map.has(key) ? (map.has(key) ? map.get(anotherKey) : value) : value;',
		'if (map.has(key)) { if (condition) { map.get(anotherKey); } }',
		'if (map.has(key)) { condition ? map.get(anotherKey) : value; }',
		'if (map.has(key)) { const key = anotherKey, value = map.get(key); }',
		'if (map.has(object.key)) { const object = other, value = map.get(object.key); }',
		'if (map.has("key")) { map.get("anotherKey"); }',
		'if (map.has(1)) { map.get(2); }',
		'if (map.has(object.key)) { map.get(object.anotherKey); }',
		'if (this.map.has(this.key)) { this.map.get(this.anotherKey); }',
		{
			code: 'if (map.has(key as string)) { map.get(anotherKey as string); }',
			languageOptions: {parser: parsers.typescript},
		},
		// A `&&` guard whose last operand is the check, and loop tests
		'if (condition && map.has(key)) { map.get(anotherKey); }',
		'while (map.has(key)) { map.get(anotherKey); }',
		'while (!map.has(key)) { map.set(anotherKey, value); }',
		'while (map.has(key)) { const x = map.get(anotherKey); }',
		// `map.has(a) && map.get(b)` is the same mistake in a different shape
		'const value = map.has(key) && map.get(otherKey);',
		'if (!map.has(key) && map.get(otherKey)) {}',
		'const value = map.has(key) || map.get(otherKey);',
		'if (map.has(key)) map.get(anotherKey);',
		// Writes that do not rewrite the receiver
		'if (map.has(key)) { use([object.value] = values, map.get(anotherKey)); }',
		'if (map.has(key)) { (count = 1, map.get(anotherKey)); }',
		'if (map.has(key)) { (count++, map.get(anotherKey)); }',
		// A `has` inside a function in a nested test does not guard the nested branch
		'if (map.has(key)) { if (check(() => map.has(anotherKey))) { map.get(anotherKey); } }',
	],
});
