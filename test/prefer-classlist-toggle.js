import outdent from 'outdent';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

// `IfStatement`
test.snapshot({
	valid: [
		'element.classList.toggle("className", condition)',
		'element.classList.toggle("className")',
		outdent`
			if (condition) {
				element.classList.notAdd('className');
			} else {
				element.classList.remove('className');
			}
		`,
		outdent`
			if (condition) {
				element.classList.remove('className');
			} else {
				element.classList.remove('className');
			}
		`,
		outdent`
			if (condition) {
				element.classList.add('className');
			} else {
				element.classList.add('className');
			}
		`,
		outdent`
			if (condition) {
				element.classList.add('className1');
			} else {
				element.classList.remove('className2');
			}
		`,
		outdent`
			element.classList.add('className');
			element.classList.remove('className');
		`,
		outdent`
			if (condition) {
				element.classList.add?.('className');
			} else {
				element.classList.remove('className');
			}
		`,
		outdent`
			if (condition) {
				element.classList?.add('className');
			} else {
				element.classList.remove('className');
			}
		`,
		outdent`
			if (condition) {
				a.add('className');
			} else {
				a.remove('className');
			}
		`,
		outdent`
			if (condition) {
				element.notClassList.add('className');
			} else {
				element.notClassList.remove('className');
			}
		`,
		outdent`
			if (condition) {
				element.classList.add('className');
				foo();
			} else {
				element.classList.remove('className');
			}
		`,
		outdent`
			if (condition) {
				{
					element.classList.add('className');
				}
			} else {
				element.classList.remove('className');
			}
		`,
		outdent`
			if (condition) {
				element1.classList.add('className');
			} else {
				element2.classList.remove('className');
			}
		`,
		outdent`
			if (condition) {
				element.classList.add('className', extraArgument);
			} else {
				element.classList.remove('className', extraArgument);
			}
		`,
		outdent`
			if (condition) {
				element.classList.add();
			} else {
				element.classList.remove();
			}
		`,
		outdent`
			if (condition) {
				element.classList.remove('className');
				element.classList.add('className');
			}
		`,
	],
	invalid: [
		outdent`
			if (condition) {
				element.classList.add('className');
			} else {
				element.classList.remove('className');
			}
		`,
		// Not `BlockStatement`
		outdent`
			if (condition)
				element.classList.add('className');
			else
				element.classList.remove('className');
		`,
		outdent`
			if (condition)
				element.classList.add('className');
			else {
				element.classList.remove('className');
			}
		`,
		// Optional element
		outdent`
			if (condition) {
				element?.classList.add('className');
			} else {
				element.classList.remove('className');
			}
		`,
		outdent`
			if (condition)
				element.classList.add('className');
			else
				element?.classList.remove('className');
		`,
		// Negative
		outdent`
			if (condition) {
				element.classList.remove('className');
			} else {
				element.classList.add('className');
			}
		`,
		// Parentheses
		outdent`
			if (condition) {
				(( element )).classList.add('className');
			} else {
				element.classList.remove('className');
			}
		`,
		outdent`
			if (0, condition) {
				element.classList.add('className');
			} else {
				element.classList.remove('className');
			}
		`,
		outdent`
			if (0, condition) {
				element.classList.remove('className');
			} else {
				element.classList.add('className');
			}
		`,
		outdent`
			if (condition) {
				element.classList.remove(((className)));
			} else {
				element.classList.add(((className)));
			}
		`,
		// ASI
		outdent`
			foo

			if (condition) {
				(( element )).classList.add('className')
			} else {
				element.classList.remove('className')
			}
		`,
		outdent`
			if (condition) {
				(( element )).classList.add('className')
			} else {
				element.classList.remove('className')
			}

			[].forEach(foo);
		`,
		// Checking class name existence
		outdent`
			if (element.classList.contains('className')) {
				element.classList.remove('className');
			} else {
				element.classList.add('className');
			}
		`,
		outdent`
			if (element?.classList.contains('className')) {
				element.classList.remove('className');
			} else {
				element.classList.add('className');
			}
		`,
		outdent`
			if (element.classList.contains?.('className')) {
				element.classList.remove('className');
			} else {
				element.classList.add('className');
			}
		`,
		outdent`
			if (element.classList?.contains('className')) {
				element.classList.remove('className');
			} else {
				element.classList.add('className');
			}
		`,
		outdent`
			if (element.classList.notContains('className')) {
				element.classList.remove('className');
			} else {
				element.classList.add('className');
			}
		`,
		outdent`
			if (element.classList.contains('not-same-class-name')) {
				element.classList.remove('className');
			} else {
				element.classList.add('className');
			}
		`,
		outdent`
			if (element.notClassList.contains('className')) {
				element.classList.remove('className');
			} else {
				element.classList.add('className');
			}
		`,
		outdent`
			if (contains('className')) {
				element.classList.remove('className');
			} else {
				element.classList.add('className');
			}
		`,
		outdent`
			if (notSameElement.classList.contains('className')) {
				element.classList.remove('className');
			} else {
				element.classList.add('className');
			}
		`,
		outdent`
			if (element.classList.contains('className')) {
				element.classList.add('className');
			} else {
				element.classList.remove('className');
			}
		`,
		outdent`
			if (!element.classList.contains('className')) {
				element.classList.add('className');
			} else {
				element.classList.remove('className');
			}
		`,
		{
			code: outdent`
				if (condition) {
					(element as Element).classList.add('className');
				} else {
					(element as Element).classList.remove('className');
				}
			`,
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: outdent`
				if (condition) {
					element!.classList.add('className');
				} else {
					element!.classList.remove('className');
				}
			`,
			languageOptions: {parser: parsers.typescript},
		},
	],
});

// `ConditionalExpression` (call)
test.snapshot({
	valid: [
		'condition ? element.classList.add(className1) : element.classList.remove(className2)',
		'condition ? element.classList.add?.(className) : element.classList.remove(className)',
		'condition ? element.classList?.add(className) : element.classList.remove(className)',
		'condition ? element.classList.add(className) : element.classList.add(className)',
		'condition ? element.classList.notAdd(className) : element.classList.remove(className)',
		'condition ? element.notClassList.add(className) : element.notClassList.remove(className)',
	],
	invalid: [
		'condition ? element.classList.add(className) : element.classList.remove(className)',
		'condition ? element?.classList.add(className) : element.classList.remove(className)',
		'condition ? element.classList.add(className) : element?.classList.remove(className)',
		'condition ? element.classList.remove(className) : element.classList.add(className)',
		'if (condition ? element.classList.add(className) : element.classList.remove(className));',
		outdent`
			function foo() {
				return!foo ? element.classList.add(className) : element.classList.remove(className)
			}
		`,
		// ASI
		outdent`
			foo

			condition ? (( element )).classList.add(className) : element.classList.remove(className);
		`,
		// Checking class name existence
		outdent`
			element.classList.contains('className')
				? element.classList.remove('className')
				: element.classList.add('className')
		`,
		outdent`
			element?.classList.contains('className')
				? element.classList.remove('className')
				: element.classList.add('className')
		`,
		outdent`
			element.classList.contains?.('className')
				? element.classList.remove('className')
				: element.classList.add('className')
		`,
		outdent`
			element.classList?.contains('className')
				? element.classList.remove('className')
				: element.classList.add('className')
		`,
		outdent`
			element.classList.notContains('className')
				? element.classList.remove('className')
				: element.classList.add('className')
		`,
		outdent`
			element.classList.contains('not-same-class-name')
				? element.classList.remove('className')
				: element.classList.add('className')
		`,
		outdent`
			element.notClassList.contains('className')
				? element.classList.remove('className')
				: element.classList.add('className')
		`,
		outdent`
			contains('className')
				? element.classList.remove('className')
				: element.classList.add('className')
		`,
		outdent`
			notSameElement.classList.contains('className')
				? element.classList.remove('className')
				: element.classList.add('className')
		`,
		outdent`
			element.classList.contains('className')
				? element.classList.add('className')
				: element.classList.remove('className')
		`,
		outdent`
			!element.classList.contains('className')
				? element.classList.add('className')
				: element.classList.remove('className')
		`,
	],
});

// `ConditionalExpression` (method name)
test.snapshot({
	valid: [
		'element.classList[condition ? "add" : "remove"]',
		'element.classList[condition ? "add" : "remove"](className, extraArgument)',
		'element.classList[condition ? "add" : "remove"]()',
		'element.classList[condition ? "add" : "remove"]?.(className)',
		'element.classList[condition ? add : "remove"](className)',
		'element.classList[condition ? "add" : "add"](className)',
		'element.classList[condition ? "remove" : "remove"](className)',
		'(condition ? "add" : "remove").classList(className)',
		'element.classList.add(condition ? "add" : "remove")',
		'foo(element.classList[condition ? "add" : "remove"])',
	],
	invalid: [
		'element.classList[condition ? "add" : "remove"](className)',
		'element.classList[condition ? "remove": "add"](className)',
		'element?.classList[condition ? "add" : "remove"](className)',
		'const toggle = (element) => element.classList[condition ? "add" : "remove"](className)',
		'element.classList[condition ? "add" : "remove"](((className)))',
		'element.classList[index % 2 ? "remove" : "add"](className)',
		'element.classList[(index % 2) ? "remove" : "add"](className)',
		'element.classList[(0, condition) ? "add" : "remove"](className)',
		// Checking class name existence
		...[
			'element.classList.contains("className") ? "remove" : "add"',
			'element?.classList.contains("className") ? "remove" : "add"',
			'element.classList.contains?.("className") ? "remove" : "add"',
			'element.classList?.contains("className") ? "remove" : "add"',
			'element.classList.notContains("className") ? "remove" : "add"',
			'element.classList.contains("not-same-class-name") ? "remove" : "add"',
			'element.notClassList.contains("className") ? "remove" : "add"',
			'contains("className") ? "remove" : "add"',
			'notSameElement.classList.contains("className") ? "remove" : "add"',
			'element.classList.contains("className") ? "add": "remove"',
			'!element.classList.contains("className") ? "add": "remove"',
		].map(condition => `element.classList[${condition}]("className")`),

		// A comment inside the computed member access is preserved by not fixing
		'element.classList[/* comment */ condition ? "add" : "remove"]("className");',
		'element.classList[condition ? /* comment */ "add" : "remove"]("className");',

		// A comment inside the statement is preserved by not fixing
		outdent`
			if (condition) {
				// Keep this comment
				element.classList.add('className');
			} else {
				element.classList.remove('className');
			}
		`,
		outdent`
			if (condition /* comment */) {
				element.classList.add('className');
			} else {
				element.classList.remove('className');
			}
		`,
		outdent`
			if (condition) {
				element.classList.add('className');
			} else /* comment */ {
				element.classList.remove('className');
			}
		`,
	],
});

// A parenthesized argument stays one argument, the condition must not land inside the parentheses
test.snapshot({
	valid: [],
	invalid: [
		'element.classList[condition ? "add" : "remove"](("className"));',
		'element.classList[condition ? "add" : "remove"](("a", "b"));',
	],
});

test.snapshot({
	valid: [
		'element.classList[condition ? `add` : `add`](className);',
		'element.classList[condition ? `` : `remove`](className);',
		'element.classList[condition ? `add${value}` : `remove`](className);', // eslint-disable-line no-template-curly-in-string
		'element.classList[condition ? tag`add` : `remove`](className);',
	],
	invalid: [
		'element.classList[condition ? `add` : `remove`](`className`);',
		'element.classList[condition ? `remove` : "add"](className);',
		'element.classList[condition ? "add" : `remove`](className);',
		'element.classList[condition ? `\\u{61}dd` : `remove`](className);',
		'element.classList[condition ? /* keep */ `add` : `remove`](className);',
		'const result = element.classList[condition ? `add` : `remove`](className);',
		{code: 'element!.classList[condition ? `add` : `remove`](className);', languageOptions: {parser: parsers.typescript}},
	],
});

test.snapshot({
	valid: [
		'if (condition) { element.classList.add(`first`); } else { element.classList.remove(`second`); }',
		'if (condition) { element.classList.add(tag`name`); } else { element.classList.remove(`name`); }',
		'if (condition) { element.classList.add(`name${value}`); } else { element.classList.remove(`name`); }', // eslint-disable-line no-template-curly-in-string
	],
	invalid: [
		'if (condition) { element.classList.add(`name`); } else { element.classList.remove(`name`); }',
		'if (condition) { element.classList.add("name"); } else { element.classList.remove(`name`); }',
		'condition ? element.classList.add(`na\\u{6d}e`) : element.classList.remove("name");',
		'if (element.classList.contains(`name`)) { element.classList.remove(`name`); } else { element.classList.add(`name`); }',
		'const options = {}; if (options.active) { element.classList.add("active"); } else { element.classList.remove("active"); }',
		'element.classList[options?.active ? "add" : "remove"]("active");',
		'count > 0 ? element.classList.add("active") : element.classList.remove("active");',
	],
});

test({
	valid: [],
	invalid: [
		{
			code: 'element.classList[undefined ? "add" : "remove"]("active");',
			output: 'element.classList.toggle("active", Boolean(undefined));',
			errors: 1,
		},
		{
			code: 'element.classList[null ? "add" : "remove"]("active");',
			output: 'element.classList.toggle("active", null);',
			errors: 1,
		},
		{
			code: 'element.classList[element.classList.contains(`name`) ? `remove` : `add`]("name");',
			output: 'element.classList.toggle("name");',
			errors: 1,
		},
		{
			code: 'element.classList.contains("name") ? element.classList.remove(`name`) : element.classList.add("name");',
			output: 'element.classList.toggle(`name`);',
			errors: 1,
		},
	],
});

test.snapshot({
	valid: [],
	invalid: [
		'const active = count > 0; element.classList[active ? "add" : "remove"]("active");',
		'const count = 1; element.classList[count ? "add" : "remove"]("active");',
		{code: 'function update(active: boolean) { element.classList[active ? "add" : "remove"]("active"); }', languageOptions: {parser: parsers.typescript}},
		{code: 'function update(active?: boolean) { element.classList[active ? "add" : "remove"]("active"); }', languageOptions: {parser: parsers.typescript}},
		{code: 'function update(count: number) { element.classList[count ? "add" : "remove"]("active"); }', languageOptions: {parser: parsers.typescript}},
		...[
			['declare const options: {active: boolean};', 'options.active'],
			['declare const options: {active?: boolean};', 'options.active'],
			['declare const options: Record<string, boolean>;', 'options.active'],
			['const options: Record<string, boolean> = {}; const {active} = options;', 'active'],
		].map(([declaration, condition]) => ({
			code: `${declaration} if (${condition}) { element.classList.add("active"); } else { element.classList.remove("active"); }`,
			filename: 'file.ts',
			languageOptions: {
				parser: typescriptEslintParser,
				parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
			},
		})),
	],
});
