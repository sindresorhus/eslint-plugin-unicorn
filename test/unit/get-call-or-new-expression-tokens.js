import test from 'node:test';
import {Linter} from 'eslint';
import {getCallExpressionTokens, getNewExpressionTokens} from '../../rules/utils/get-call-or-new-expression-tokens.js';
import getCallExpressionArgumentsText, {getCallExpressionArgumentsRange} from '../../rules/utils/get-call-expression-arguments-text.js';
import getListEndTokens from '../../rules/utils/get-list-end-tokens.js';
import {typescriptEslintParser} from '../../scripts/parsers.js';

const linter = new Linter();

/*
Inspect the first matching expression and return the callback result.
*/
const inspectExpression = (code, selector, inspect, languageOptions = {}) => {
	let result;

	const messages = linter.verify(code, {
		languageOptions,
		plugins: {
			test: {
				rules: {
					capture: {
						create: context => ({
							[selector](node) {
								result ??= inspect(node, context);
							},
						}),
					},
				},
			},
		},
		rules: {'test/capture': 'error'},
	});

	if (messages.length > 0) {
		throw new Error(messages[0].message);
	}

	return result;
};

const getNewTokenValues = code => inspectExpression(code, 'NewExpression', (node, context) => (
	Object.fromEntries(Object.entries(getNewExpressionTokens(node, context)).map(([name, token]) => [name, token?.value]))
));

test('a `new` expression without parentheses has no tokens', t => {
	t.assert.deepStrictEqual(getNewTokenValues('new Foo;'), {});
	t.assert.deepStrictEqual(getNewTokenValues('new new Foo();'), {});
});

test('a `new` expression with parentheses', t => {
	t.assert.deepStrictEqual(getNewTokenValues('new Foo(a,);'), {
		openingParenthesisToken: '(',
		closingParenthesisToken: ')',
		trailingCommaToken: ',',
	});
});

test('a generic call leaves comments after the trailing comma outside the copied range', t => {
	const code = '((make))<Type>( /* before */ value, /* after */ );';
	const result = inspectExpression(code, 'CallExpression', (node, context) => {
		const {openingParenthesisToken} = getCallExpressionTokens(node, context);
		const range = getCallExpressionArgumentsRange(context, node, false);
		return {
			openingPosition: openingParenthesisToken.range[0],
			beforeComma: code.slice(...range),
			textWithoutTrailingComma: getCallExpressionArgumentsText(context, node, false),
			fullText: getCallExpressionArgumentsText(context, node),
		};
	}, {parser: typescriptEslintParser});

	t.assert.deepStrictEqual(result, {
		openingPosition: code.indexOf('(', code.indexOf('>')),
		beforeComma: ' /* before */ value',
		textWithoutTrailingComma: ' /* before */ value',
		fullText: ' /* before */ value, /* after */ ',
	});
});

test('list end tokens skip comments before the closing delimiter', t => {
	for (const [code, selector, expected] of [
		['[value, /* keep */]', 'ArrayExpression', [']', ',']],
		['({value: 1 /* keep */})', 'ObjectExpression', ['}', undefined]],
	]) {
		const tokens = inspectExpression(code, selector, (node, context) => {
			const {closingToken, trailingCommaToken} = getListEndTokens(node, context);
			return [closingToken.value, trailingCommaToken?.value];
		});
		t.assert.deepStrictEqual(tokens, expected);
	}
});
