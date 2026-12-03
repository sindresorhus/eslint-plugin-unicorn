import test from 'node:test';
import {Linter} from 'eslint';
import unicorn from '../../index.js';

test('array and iterator loop rules report once when enabled together', t => {
	const linter = new Linter();
	const config = {
		plugins: {unicorn},
		rules: {
			'unicorn/no-duplicate-loops': 'error',
			'unicorn/no-unreadable-for-of-expression': 'error',
		},
	};

	for (const [code, expectedRules] of [
		['for (const item of [1, 2].map(value => value + 1)) consume(item);', ['unicorn/no-duplicate-loops']],
		['for (const item of Iterator.from(values).map(value => value + 1)) consume(item);', ['unicorn/no-unreadable-for-of-expression']],
		['const view = { *map(callback) { yield callback(1); } }; for (const item of view.map(callback)) consume(item);', []],
		[
			'const view = { *map(callback) { yield callback(1); } }; for (const item of view.map(value => value + 1)) consume(item);',
			['unicorn/no-unreadable-for-of-expression'],
		],
	]) {
		t.assert.deepStrictEqual(linter.verify(code, config).map(message => message.ruleId), expectedRules, code);
	}
});
