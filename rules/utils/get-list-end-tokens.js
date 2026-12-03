import {isCommaToken} from '@eslint-community/eslint-utils';

/**
@typedef {Extract<import('../ast/ast-node.js').AstNode, {type: 'ArrayExpression' | 'ObjectExpression' | 'CallExpression' | 'NewExpression'}>} ListNode
*/

/**
Get the closing token of a delimited list and its final comma, if present. A `NewExpression` must have an explicit argument list.

@param {ListNode} node
@param {import('eslint').Rule.RuleContext} context
*/
export default function getListEndTokens(node, context) {
	const [penultimateToken, closingToken] = context.sourceCode.getLastTokens(/** @type {import('estree').Node} */ (node), 2);
	return {
		closingToken,
		trailingCommaToken: isCommaToken(penultimateToken) ? penultimateToken : undefined,
	};
}
