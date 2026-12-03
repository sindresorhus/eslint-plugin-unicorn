import test from 'node:test';
import {Linter} from 'eslint';
import {
	getLogicalEqualityComparisons,
	getLogicalExpressionOperands,
	getLogicalExpressionRoot,
	isOutermostLogicalExpression,
} from '../../rules/utils/index.js';
import {typescriptEslintParser} from '../../scripts/parsers.js';

/*
Run `getResult` on each node matching `selector` in `code`.
*/
const getResults = (code, selector, getResult, languageOptions = {}) => {
	const results = [];
	const linter = new Linter();
	linter.verify(code, {
		languageOptions,
		plugins: {
			test: {
				rules: {
					inspect: {
						create: context => ({
							[selector](node) {
								results.push(getResult(node, context));
							},
						}),
					},
				},
			},
		},
		rules: {'test/inspect': 'error'},
	});

	return results;
};

const getTexts = (nodes, context) => nodes.map(node => context.sourceCode.getText(node));

test('`getLogicalExpressionOperands` flattens operands with the same operator', t => {
	const getOperands = (code, operator) => getResults(code, 'Program > ExpressionStatement > .expression', (node, context) => getTexts(getLogicalExpressionOperands(node, operator), context))[0];

	t.assert.deepStrictEqual(getOperands('a && b && c;', '&&'), ['a', 'b', 'c']);
	t.assert.deepStrictEqual(getOperands('a && (b && c);', '&&'), ['a', 'b', 'c']);
	t.assert.deepStrictEqual(getOperands('a && (b || c) && d;', '&&'), ['a', 'b || c', 'd']);
	t.assert.deepStrictEqual(getOperands('a || b && c;', '||'), ['a', 'b && c']);
	t.assert.deepStrictEqual(getOperands('a ?? b ?? c;', '??'), ['a', 'b', 'c']);
	t.assert.deepStrictEqual(getOperands('a || b;', '&&'), ['a || b']);
	t.assert.deepStrictEqual(getOperands('a;', '&&'), ['a']);
});

test('`getLogicalEqualityComparisons` requires every operand to match', t => {
	const getComparisons = (code, operator, comparisonOperators, languageOptions) => getResults(
		code,
		'Program > ExpressionStatement > .expression',
		(node, context) => getTexts(getLogicalEqualityComparisons(node, operator, comparisonOperators), context),
		languageOptions,
	)[0];

	t.assert.deepStrictEqual(getComparisons('item === 1;', '||', ['===']), ['item === 1']);
	t.assert.deepStrictEqual(getComparisons('item === 1 || (2 == item || item === 3);', '||', ['===', '==']), ['item === 1', '2 == item', 'item === 3']);
	t.assert.deepStrictEqual(getComparisons('item !== 1 && item != 2;', '&&', ['!==', '!=']), ['item !== 1', 'item != 2']);
	t.assert.deepStrictEqual(getComparisons('item === 1 || item == 2;', '||', ['===']), []);
	t.assert.deepStrictEqual(getComparisons('item === 1 || (item === 2 && item === 3);', '||', ['===']), []);
	t.assert.deepStrictEqual(getComparisons('item === 1 || isItem(item);', '||', ['===']), []);
	t.assert.deepStrictEqual(getComparisons('(item as number) === 1 || item! === 2;', '||', ['==='], {parser: typescriptEslintParser}), ['(item as number) === 1', 'item! === 2']);
	t.assert.deepStrictEqual(getComparisons('item === 1 || ((item === 2) as boolean);', '||', ['==='], {parser: typescriptEslintParser}), []);
});

test('`getLogicalExpressionRoot` returns the outermost logical expression with the operator', t => {
	const getRoot = (code, operator) => getResults(code, 'Identifier[name="target"]', (node, context) => context.sourceCode.getText(getLogicalExpressionRoot(node, operator)))[0];

	t.assert.strictEqual(getRoot('a && target && b;', '&&'), 'a && target && b');
	t.assert.strictEqual(getRoot('a || (target && b);', '&&'), 'target && b');
	t.assert.strictEqual(getRoot('a || (target && b);', '||'), 'target');
	t.assert.strictEqual(getRoot('foo(target);', '&&'), 'target');
});

test('`isOutermostLogicalExpression` checks the parent operator', t => {
	const getResult = code => getResults(code, 'LogicalExpression', (node, context) => [context.sourceCode.getText(node), isOutermostLogicalExpression(node)]);

	t.assert.deepStrictEqual(getResult('a && b && c;'), [['a && b && c', true], ['a && b', false]]);
	t.assert.deepStrictEqual(getResult('a || (b && c);'), [['a || (b && c)', true], ['b && c', true]]);
});
