import test from 'node:test';
import {Linter} from 'eslint';
import css from '@eslint/css';
import getCssNumbers from '../../rules/shared/css-numbers.js';

const linter = new Linter();

test('reads the numbers of the root node, which has no parent', t => {
	let raws;

	linter.verify('a { width: 1.5px; height: 2px; }', {
		files: ['**/*.css'],
		language: 'css/css',
		plugins: {
			css,
			test: {
				rules: {
					capture: {
						meta: {languages: ['css/css']},
						create: context => ({
							StyleSheet(node) {
								raws = getCssNumbers(node, context).map(({raw}) => raw);
							},
						}),
					},
				},
			},
		},
		rules: {'test/capture': 'error'},
	}, {filename: 'file.css'});

	t.assert.deepStrictEqual(raws, ['1.5', '2']);
});

test('scans a shared CSS value only once for its numeric children', t => {
	const expected = Array.from({length: 100}, () => '1.0');
	const raws = [];
	let scans = 0;
	linter.verify(`a { transform: matrix(${expected.join(', ')}) }`, {
		files: ['**/*.css'],
		language: 'css/css',
		plugins: {
			css,
			test: {
				rules: {
					capture: {
						meta: {languages: ['css/css']},
						create({sourceCode}) {
							const context = {
								sourceCode: {
									getParent: node => sourceCode.getParent(node),
									getRange: node => sourceCode.getRange(node),
									getText(node) {
										scans++;
										return sourceCode.getText(node);
									},
								},
							};
							return {
								Number(node) {
									raws.push(...getCssNumbers(node, context).map(({raw}) => raw));
								},
							};
						},
					},
				},
			},
		},
		rules: {'test/capture': 'error'},
	}, {filename: 'file.css'});

	t.assert.deepStrictEqual(raws, expected);
	t.assert.strictEqual(scans, 1);
});
