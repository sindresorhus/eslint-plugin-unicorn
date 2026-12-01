import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import removeStatement from '../../rules/fix/remove-statement.js';
import {DEFAULT_LANGUAGE_OPTIONS} from '../utils/language-options.js';

const removeStatementsRule = {
	meta: {
		fixable: 'code',
	},
	create: context => ({
		ExpressionStatement(node) {
			if (node.expression?.type !== 'CallExpression' || node.expression.callee.name !== 'foo') {
				return;
			}

			context.report({
				node,
				message: 'Remove statement.',
				fix: fixer => removeStatement(node, context, fixer),
			});
		},
	}),
};

const fix = code => {
	const linter = new Linter();
	return linter.verifyAndFix(code, {
		files: ['**'],
		languageOptions: DEFAULT_LANGUAGE_OPTIONS,
		plugins: {
			test: {
				rules: {
					'remove-statements': removeStatementsRule,
				},
			},
		},
		rules: {
			'test/remove-statements': 'error',
		},
	}).output;
};

test('removes a statement and its line', t => {
	t.assert.strictEqual(fix('foo();\nbar();\nbaz();'), 'bar();\nbaz();');
	t.assert.strictEqual(fix('foo();\n\tbar();\n\tbaz();'), '\tbar();\n\tbaz();');
	t.assert.strictEqual(fix('if (a) {\n\tfoo();\n\tbar();\n}'), 'if (a) {\n\tbar();\n}');
});

test('removes the whole line break, whatever it is', t => {
	t.assert.strictEqual(fix('foo();\r\nbar();'), 'bar();');
	t.assert.strictEqual(fix('foo();\rbar();'), 'bar();');
	t.assert.strictEqual(fix('foo();\u2028bar();'), 'bar();');
	t.assert.strictEqual(fix('foo();\nbar();'), 'bar();');
});

test('removes the whole preceding line break, whatever it is', t => {
	t.assert.strictEqual(fix('bar();\r\nfoo();\r\nbaz();'), 'bar();\r\nbaz();');
	t.assert.strictEqual(fix('bar();\rfoo();'), 'bar();');
	t.assert.strictEqual(fix('bar();\u2028foo();'), 'bar();');
	t.assert.strictEqual(fix('bar();\u2029\tfoo();'), 'bar();');
});

test('removes the only statement', t => {
	t.assert.strictEqual(fix('foo();'), '');
});

test('removes an indented statement on the first line', t => {
	t.assert.strictEqual(fix('\tfoo();\nbar();'), 'bar();');
	t.assert.strictEqual(fix('  foo();\r\nbar();'), 'bar();');
});

const removeStatementGroupRule = {
	meta: {
		fixable: 'code',
	},
	create: context => ({
		'Program, BlockStatement'(node) {
			const statements = node.body.filter(statement => statement.expression?.callee?.name === 'foo');
			if (statements.length === 0) {
				return;
			}

			context.report({
				node,
				message: 'Remove statements.',
				fix: fixer => removeStatement(statements, context, fixer),
			});
		},
	}),
};

const fixGroup = code => {
	const linter = new Linter();
	return linter.verifyAndFix(code, {
		files: ['**'],
		languageOptions: DEFAULT_LANGUAGE_OPTIONS,
		plugins: {
			test: {
				rules: {
					'remove-statement-group': removeStatementGroupRule,
				},
			},
		},
		rules: {
			'test/remove-statement-group': 'error',
		},
	}).output;
};

test('removes consecutive statements and their lines', t => {
	t.assert.strictEqual(fixGroup('bar();\nfoo(1);\nfoo(2);\nbaz();'), 'bar();\nbaz();');
	t.assert.strictEqual(fixGroup('if (a) {\n\tbar();\n\tfoo(1);\n\tfoo(2);\n}'), 'if (a) {\n\tbar();\n}');
	t.assert.strictEqual(fixGroup('bar();\r\n\tfoo(1);\r\n\tfoo(2);\r\nbaz();'), 'bar();\r\nbaz();');
	t.assert.strictEqual(fixGroup('foo(1);\nfoo(2);\nbar();'), 'bar();');
	t.assert.strictEqual(fixGroup('foo(1);\nfoo(2);'), '');
});

test('removes consecutive statements that share a line with other code', t => {
	t.assert.strictEqual(fixGroup('bar(); foo(1);\nfoo(2);\nbaz();'), 'bar(); \nbaz();');
	t.assert.strictEqual(fixGroup('bar();\nfoo(1); foo(2); baz();'), 'bar();\n baz();');
});

test('removes a single statement in an array like the statement itself', t => {
	for (const code of [
		'foo();\nbar();',
		'bar();\r\n\tfoo();\r\nbaz();',
		'\tfoo();\nbar();',
		'bar(); foo();',
		'foo();',
	]) {
		t.assert.strictEqual(fixGroup(code), fix(code), code);
	}
});

test('preserves the boundary between surrounding expressions', t => {
	for (const expression of ['[1].map(bar)', '(bar)()', '`template`', '/pattern/.test(bar)', '+bar', '-bar']) {
		t.assert.strictEqual(fix(`bar()\nfoo();\n${expression}`), `bar()\n;\n${expression}`);
		t.assert.strictEqual(fix(`bar()\r\n\tfoo();\r\n${expression}`), `bar()\r\n\t;\r\n${expression}`);
		t.assert.strictEqual(fixGroup(`bar()\nfoo(1);\nfoo(2);\n${expression}`), `bar()\n;\n${expression}`);
	}
});

test('preserves boundaries independently of the following statement', t => {
	t.assert.strictEqual(fix('bar()\nfoo();\nbaz()'), 'bar()\n;\nbaz()');
	t.assert.strictEqual(fix('bar();\nfoo();\n[1].map(bar)'), 'bar();\n[1].map(bar)');
	t.assert.strictEqual(fix('foo();\n[1].map(bar)'), '[1].map(bar)');
	t.assert.strictEqual(fix('function bar() {}\nfoo();\n[1].map(bar)'), 'function bar() {}\n[1].map(bar)');
	t.assert.strictEqual(fix('class Bar {}\nfoo();\n[1].map(bar)'), 'class Bar {}\n[1].map(bar)');
});

test('keeps surrounding expressions separate at runtime', t => {
	const code = 'const result = []\nresult.push(1)\nfoo();\n[2].forEach(value => result.push(value));\nreturn result;';
	const output = fix(`function run() {\n${code}\n}`);
	t.assert.deepStrictEqual([...runInNewContext(`${output}\nrun();`)], [1, 2]);
});

test('preserves the boundary when adjacent statements are removed together', t => {
	t.assert.strictEqual(fix('bar()\nfoo(1); foo(2);\n[1].map(bar)'), 'bar()\n; \n[1].map(bar)');
});

test('keeps a separator outside a preceding line comment', t => {
	t.assert.strictEqual(fix('bar() // keep\nfoo();\n[1].map(bar)'), 'bar() // keep\n;\n[1].map(bar)');
});

test('does not turn a following string into a directive', t => {
	t.assert.strictEqual(fix('foo();\n"use client";\nbar();'), ';\n"use client";\nbar();');
	t.assert.strictEqual(fixGroup('"use client";\r\nfoo(1);\r\nfoo(2);\r\n"use strict";'), '"use client";\r\n;\r\n"use strict";');
	t.assert.strictEqual(
		fix('function run(value = 1) {\n\tfoo();\n\t"use strict";\n\treturn value;\n}'),
		'function run(value = 1) {\n\t;\n\t"use strict";\n\treturn value;\n}',
	);
});

test('keeps a following string out of the directive prologue after ASI', t => {
	const code = 'function run(value = 42) {\n"other"\nfoo();\n"use strict";\nreturn value;\n}\nrun();';
	t.assert.strictEqual(runInNewContext(fix(code)), 42);
});

test('preserves the directive boundary when earlier statements are also removed', t => {
	t.assert.strictEqual(
		fix('function run(value = 0) {\n  foo();\n  // Keep this.\n  foo();\n  "use strict";\n  return value;\n}'),
		'function run(value = 0) {\n  // Keep this.\n  ;\n  "use strict";\n  return value;\n}',
	);
});

test('does not make a script function strict after deleting its first statement', t => {
	const code = 'function run() {\n\tfoo();\n\t"use strict";\n\treturn this === undefined;\n}\nrun();';
	const output = fix(code);
	t.assert.strictEqual(runInNewContext(code, {foo() {}}), false);
	t.assert.strictEqual(runInNewContext(output), false);
});

test('removes statements before strings that cannot become directives', t => {
	t.assert.strictEqual(fix('foo();\n("use strict");'), '("use strict");');
	t.assert.strictEqual(fix('foo();\n"use strict" + suffix;'), '"use strict" + suffix;');
	t.assert.strictEqual(fix('bar();\nfoo();\n"use strict";'), 'bar();\n;\n"use strict";');
	t.assert.strictEqual(fix('if (ready) {\n\tfoo();\n\t"use strict";\n}'), 'if (ready) {\n\t"use strict";\n}');
});
