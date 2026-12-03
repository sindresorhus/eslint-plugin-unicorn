import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test({
	valid: [
		'const collection = {indexOf() { return undefined; }}; const index = collection.indexOf("key"); if (index >= 0) use();',
		{
			code: 'function check(collection: {findIndex(callback: () => boolean): number | undefined}) { const index = collection.findIndex(() => true); return index >= 0; }',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [{
		code: 'const index = "unicorn".indexOf("c"); if (index >= 0) use();',
		output: 'const index = "unicorn".indexOf("c"); if (index !== -1) use();',
		errors: [{messageId: 'consistent-existence-index-check'}],
	}],
});

test.snapshot({
	valid: [
		// Skip checking if indexOf() method is not a method call on an object
		outdent`
			const index = indexOf('bar');

			if (index > -1) {}
		`,
		outdent`
			const index = foo.indexOf('bar');

			if (index === -1) {}
		`,
		outdent`
			const index = foo.indexOf('bar');

			if (-1 === index) {}
		`,
		outdent`
			const index = foo.indexOf('bar');

			if (index !== -1) {}
		`,
		outdent`
			const index = foo.indexOf('bar');

			if (-1 !== index) {}
		`,
		// Variable index is not from indexOf
		outdent`
			const index = 0;

			if (index < 0) {}
		`,
		// If index is not declared via VariableDeclarator, it will not be checked here.
		outdent`
			function foo (index) {
				if (index < 0) {}
			}
		`,
		// Since the variable is references from function parameter, it will not be checked here
		outdent`
			const index = foo.indexOf('bar');

			function foo (index) {
				if (index < 0) {}
			}
		`,
		// To prevent false positives, it will not check if the index is not declared via const
		outdent`
			let index = foo.indexOf("bar");

			index < 0
		`,
		// To prevent false positives, it will not check if the index is not declared via const
		outdent`
			var index = foo.indexOf("bar");

			index < 0
		`,
		// To prevent false positives, it will not check if the index is not declared via const
		outdent`
			let index;

			// do stuff

			index = arr.findLastIndex(element => element > 10);

			index < 0;
		`,
		'const indexOf = "indexOf"; const index = foo[indexOf](foo); index < 0;',
		'const index = foo.indexOf?.(foo); index < 0;',
		'const index = foo?.indexOf(foo); index < 0;',
		// A type with the same name makes the binding ambiguous
		{
			code: 'const index = foo.indexOf(bar); type index = number; if (index < 0) {}',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		...[
			'index < 0',
			'index >= 0',
			'index > -1',
		].map(code => `const index = foo.indexOf(bar); ${code}`),
		...[
			'foo.indexOf(bar)',
			'foo.lastIndexOf(bar)',
			'foo.findIndex(bar)',
			'foo.findLastIndex(bar)',
		].map(code => `const index = ${code}; index < 0`),
		// It will search the scope chain for 'index' and find the 'index' variable declared above.
		outdent`
			const index = foo.indexOf(bar);

			function foo () {
				if (index < 0) {}
			}
		`,
		outdent`
			const index1 = foo.indexOf("1"),
				index2 = foo.indexOf("2");
			index1 < 0;
			index2 >= 0;
		`,
		// A non-fixable earlier reference must not stop later references from being checked
		outdent`
			const index = foo.indexOf(bar);
			if (index === -1) {}
			if (index < 0) {}
		`,
		outdent`
			const index = foo.indexOf('1');
			((
				/* comment 1 */
				((
					/* comment 2 */
					index
					/* comment 3 */
				))
				/* comment 4 */
				<
				/* comment 5 */
				((
					/* comment 6 */
					0
					/* comment 7 */
				))
				/* comment 8 */
			));
		`,
		outdent`
			const index = foo.indexOf('1');
			((
				/* comment 1 */
				((
					/* comment 2 */
					index
					/* comment 3 */
				))
				/* comment 4 */
				>
				((
					/* comment 5 */
					- /* comment 6 */ (( /* comment 7 */ 1 /* comment 8 */ ))
					/* comment 9 */
				))
			));
		`,
		'const index = _.indexOf([1, 2, 1, 2], 2); index < 0;',
	],
});

// Changing relational operators to equality operators must preserve the surrounding expression.
test({
	valid: [],
	invalid: [
		...[
			['index < 0', 'index === -1'],
			['index >= 0', 'index !== -1'],
			['index > -1', 'index !== -1'],
		].flatMap(([comparison, replacement]) => ['===', '!==', '==', '!='].map(operator => ({
			code: `const index = list.indexOf(item); expected ${operator} ${comparison};`,
			output: `const index = list.indexOf(item); expected ${operator} (${replacement});`,
			errors: 1,
		}))),
		...[
			['index < 0 < expected', '(index === -1) < expected'],
			['index >= 0 === expected', 'index !== -1 === expected'],
			['expected === (index < 0)', 'expected === (index === -1)'],
			['expected === ((index < 0))', 'expected === ((index === -1))'],
			['expected === index /* before */ < /* after */ 0', 'expected === (index /* before */ === /* after */ -1)'],
			['index < 0 && expected', 'index === -1 && expected'],
		].map(([comparison, replacement]) => ({
			code: `const index = list.indexOf(item); ${comparison};`,
			output: `const index = list.indexOf(item); ${replacement};`,
			errors: 1,
		})),
		{
			code: 'const index = list.indexOf(item); expected === index < 0; expected !== index >= 0;',
			output: 'const index = list.indexOf(item); expected === (index === -1); expected !== (index !== -1);',
			errors: 2,
		},
		...[
			['foo()\nindex < 0 < 1', 'foo()\n;(index === -1) < 1'],
			['const previous = value\nindex < 0 === expected', 'const previous = value\nindex === -1 === expected'],
			['foo() // keep\nindex < 0 < 1', 'foo() // keep\n;(index === -1) < 1'],
			['foo();\nindex < 0 < 1', 'foo();\n(index === -1) < 1'],
			['if (ready)\nindex < 0 < 1', 'if (ready)\n(index === -1) < 1'],
		].map(([expression, replacement]) => ({
			code: `const index = list.indexOf(item);\n${expression}`,
			output: `const index = list.indexOf(item);\n${replacement}`,
			errors: 1,
		})),
		{
			code: 'const index = list.indexOf(item);\nfoo()\nindex < 0 as boolean',
			output: 'const index = list.indexOf(item);\nfoo()\n;(index === -1) as boolean',
			languageOptions: {parser: parsers.typescript},
			errors: 1,
		},
		...['as boolean', 'satisfies boolean'].map(wrapper => ({
			code: `const index = list.indexOf(item); index < 0 ${wrapper};`,
			output: `const index = list.indexOf(item); (index === -1) ${wrapper};`,
			languageOptions: {parser: parsers.typescript},
			errors: 1,
		})),
	],
});

// Equality binds more tightly than bitwise operators.
test({
	valid: [],
	invalid: [{
		code: 'const index = array.indexOf(value); index < 0 | mask;',
		output: 'const index = array.indexOf(value); index === -1 | mask;',
		errors: 1,
	}],
});
