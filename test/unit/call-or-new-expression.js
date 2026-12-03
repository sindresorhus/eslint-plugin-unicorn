import test from 'node:test';
import {Linter} from 'eslint';
import {isCallExpression, isCallOrNewExpression, isNewExpression} from '../../rules/ast/index.js';

const linter = new Linter();

const getResults = (code, getResult) => {
	const results = [];
	linter.verify(code, {
		plugins: {
			test: {
				rules: {
					inspect: {
						create: () => ({
							'CallExpression, NewExpression'(node) {
								results.push(getResult(node));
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

test('`optional: true` matches only optional calls', t => {
	t.assert.deepStrictEqual(getResults('foo?.(); foo();', node => isCallExpression(node, {optional: true})), [true, false]);
});

test('`optional: false` matches calls and constructors with no optional flag', t => {
	const options = {optional: false, name: 'foo'};
	t.assert.deepStrictEqual(getResults('foo?.(); foo(); new foo(); new bar();', node => isCallOrNewExpression(node, options)), [false, true, true, false]);
});

test('argument count filters keep their spread handling', t => {
	const code = 'foo(...items, value); new foo(value, ...items);';
	t.assert.deepStrictEqual(getResults(code, node => isCallOrNewExpression(node, {argumentsLength: 2})), [false, false]);
	t.assert.deepStrictEqual(getResults(code, node => isCallOrNewExpression(node, {maximumArguments: 2})), [false, false]);
	t.assert.deepStrictEqual(getResults(code, node => isCallOrNewExpression(node, {minimumArguments: 2})), [true, true]);
	t.assert.deepStrictEqual(getResults(code, node => isCallOrNewExpression(node, {argumentsLength: 2, allowSpreadElement: true})), [true, true]);
});

test('`isNewExpression` rejects the `optional` option', t => {
	for (const optional of [true, false]) {
		t.assert.throws(() => isNewExpression({type: 'NewExpression'}, {optional}), {
			name: 'TypeError',
			message: 'Cannot check node.optional in `isNewExpression`.',
		});
	}
});
