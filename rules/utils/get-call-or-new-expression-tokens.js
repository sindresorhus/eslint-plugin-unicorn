import {isOpeningParenToken} from '@eslint-community/eslint-utils';
import isNewExpressionWithParentheses from './is-new-expression-with-parentheses.js';
import getListEndTokens from './get-list-end-tokens.js';

/**
@import {Node} from 'estree';
@import {CallExpression, NewExpression} from '../ast/ast-node.js';
@import * as ESLint from 'eslint';
*/

/**
@typedef {{
	openingParenthesisToken: ESLint.AST.Token,
	closingParenthesisToken: ESLint.AST.Token,
	trailingCommaToken: ESLint.AST.Token | undefined,
}} Tokens
*/

/**
Get the `openingParenthesisToken`, `closingParenthesisToken`, and `trailingCommaToken` of a call or constructor with an explicit argument list.

@param {CallExpression | NewExpression} callOrNewExpression - The `CallExpression` or `NewExpression` node.
@param {ESLint.Rule.RuleContext} context - The ESLint rule context object.
@returns {Tokens}
*/
function getCallOrNewExpressionTokens(callOrNewExpression, context) {
	const {sourceCode} = context;
	const {callee, typeArguments} = callOrNewExpression;
	const startNode = /** @type {Node} */ (typeArguments ?? callee);
	const openingParenthesisToken = /** @type {ESLint.AST.Token} */ (sourceCode.getTokenAfter(startNode, isOpeningParenToken));
	const {closingToken: closingParenthesisToken, trailingCommaToken} = getListEndTokens(callOrNewExpression, context);

	return {
		openingParenthesisToken,
		closingParenthesisToken,
		trailingCommaToken,
	};
}

/**
Get the `openingParenthesisToken`, `closingParenthesisToken`, and `trailingCommaToken` of `NewExpression`.

@param {NewExpression} newExpression - The `NewExpression` node.
@param {ESLint.Rule.RuleContext} context - The ESLint rule context object.
@returns {Tokens | {openingParenthesisToken?: undefined, closingParenthesisToken?: undefined, trailingCommaToken?: undefined}}
*/
function getNewExpressionTokens(newExpression, context) {
	if (!isNewExpressionWithParentheses(newExpression, context)) {
		return {};
	}

	return getCallOrNewExpressionTokens(newExpression, context);
}

/**
Get the `openingParenthesisToken`, `closingParenthesisToken`, and `trailingCommaToken` of `CallExpression`.

@param {CallExpression} callExpression - The `CallExpression` node.
@param {ESLint.Rule.RuleContext} context - The ESLint rule context object.
@returns {Tokens}
*/
function getCallExpressionTokens(callExpression, context) {
	return getCallOrNewExpressionTokens(callExpression, context);
}

export {getCallExpressionTokens, getNewExpressionTokens};
