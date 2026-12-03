import {getCallExpressionTokens} from './get-call-or-new-expression-tokens.js';

/**
@import {CallExpression} from '../ast/ast-node.js';
@import * as ESLint from 'eslint';
*/

/**
Get the source range between a call's parentheses, optionally excluding the trailing comma and text after it.

@param {ESLint.Rule.RuleContext} context - The ESLint rule context object.
@param {CallExpression} callExpression - The `CallExpression` node.
@param {boolean} [includeTrailingComma = true] - Whether the trailing comma should be included.
@returns {[number, number]}
*/
export function getCallExpressionArgumentsRange(context, callExpression, includeTrailingComma = true) {
	const {sourceCode} = context;
	const {
		openingParenthesisToken,
		closingParenthesisToken,
		trailingCommaToken = closingParenthesisToken,
	} = getCallExpressionTokens(callExpression, context);

	const [, start] = sourceCode.getRange(openingParenthesisToken);
	const [end] = sourceCode.getRange(includeTrailingComma
		? closingParenthesisToken
		: trailingCommaToken);

	return [start, end];
}

/**
Get the text of the arguments list of `CallExpression`.

@param {ESLint.Rule.RuleContext} context - The ESLint rule context object.
@param {CallExpression} callExpression - The `CallExpression` node.
@param {boolean} [includeTrailingComma = true] - Whether the trailing comma should be included.
@returns {string}
*/
export default function getCallExpressionArgumentsText(context, callExpression, includeTrailingComma = true) {
	return context.sourceCode.text.slice(...getCallExpressionArgumentsRange(context, callExpression, includeTrailingComma));
}
