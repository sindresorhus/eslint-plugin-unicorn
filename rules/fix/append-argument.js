import {getListEndTokens} from '../utils/index.js';

/**
@import {AstNode, CallExpression} from '../ast/ast-node.js';
@import * as ESLint from 'eslint';
*/

/**
@param {ESLint.Rule.RuleFixer} fixer
@param {CallExpression} node
@param {string} text
@param {ESLint.Rule.RuleContext} context - The ESLint rule context object.
@returns {ESLint.Rule.Fix}
*/
export default function appendArgument(fixer, node, text, context) {
	// This function should also work for `NewExpression`
	// But parentheses of `NewExpression` could be omitted, add this check to prevent accidental use on it
	/* node:coverage ignore next 3 */
	if (node.type !== 'CallExpression') {
		throw new Error(`Unexpected node "${/** @type {AstNode} */ (node).type}".`);
	}

	const {closingToken, trailingCommaToken} = getListEndTokens(node, context);
	if (node.arguments.length > 0) {
		text = trailingCommaToken ? ` ${text},` : `, ${text}`;
	}

	return fixer.insertTextBefore(closingToken, text);
}
