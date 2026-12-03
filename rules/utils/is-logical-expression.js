/**
@import {AstNode} from '../ast/ast-node.js';
@import * as ESTree from 'estree';
@import {TSESTree} from '@typescript-eslint/types';
*/

/**
@typedef {Extract<AstNode, {type: 'LogicalExpression'}>} LogicalExpression
@typedef {LogicalExpression['operator']} LogicalOperator
@typedef {Extract<AstNode, {type: 'Program'}>} Program
@typedef {Exclude<AstNode, Program> & {parent: AttachedNode | Program}} AttachedNode
@typedef {'==' | '===' | '!=' | '!=='} EqualityOperator
*/

/**
@template {AstNode} Node
@template {EqualityOperator} Operator
@typedef {(Node extends TSESTree.Node ? TSESTree.SymmetricBinaryExpression : ESTree.BinaryExpression & {left: ESTree.Expression}) & {operator: Operator}} EqualityComparison
*/

/**
Check if the given node is a true logical expression or not.

The three binary expressions logical-or (`||`), logical-and (`&&`), and coalesce (`??`) are known as `ShortCircuitExpression`, but ESTree represents these by the `LogicalExpression` node type. This function rejects coalesce expressions of `LogicalExpression` node type.

@param {AstNode | null | undefined} node - The node to check.
@returns {node is LogicalExpression & {operator: '&&' | '||'}} `true` if the node is `&&` or `||`.
@see https://tc39.es/ecma262/#prod-ShortCircuitExpression
*/
const isLogicalExpression = node =>
	node?.type === 'LogicalExpression'
	&& (node.operator === '&&' || node.operator === '||');

export default isLogicalExpression;

/**
Get the operands of a chain of logical expressions with the same operator, flattened from left to right. For example, `a && (b && c)` with `&&` returns `[a, b, c]`.

Returns `[node]` if `node` is not a `LogicalExpression` with the given operator. TypeScript expression wrappers are not unwrapped.

@param {AstNode} node
@param {LogicalOperator} operator
@returns {AstNode[]}
*/
export function getLogicalExpressionOperands(node, operator) {
	if (
		node?.type !== 'LogicalExpression'
		|| node.operator !== operator
	) {
		return [node];
	}

	return [
		...getLogicalExpressionOperands(node.left, operator),
		...getLogicalExpressionOperands(node.right, operator),
	];
}

/**
Get every equality comparison in a logical chain in source order. Return an empty array if an operand is not a comparison with one of the specified equality operators.

@template {AstNode} Node
@template {EqualityOperator} Operator
@param {Node} node
@param {LogicalOperator} logicalOperator
@param {readonly Operator[]} comparisonOperators
@returns {EqualityComparison<Node, Operator>[]}
*/
export function getLogicalEqualityComparisons(node, logicalOperator, comparisonOperators) {
	/**
	@type {readonly string[]}
	*/
	const allowedOperators = comparisonOperators;
	const comparisons = [];
	for (const operand of getLogicalExpressionOperands(node, logicalOperator)) {
		if (operand.type !== 'BinaryExpression' || !allowedOperators.includes(operand.operator)) {
			return [];
		}

		comparisons.push(/** @type {EqualityComparison<Node, Operator>} */ (operand));
	}

	return comparisons;
}

/**
Get the outermost logical expression with the given operator that contains `node` as an operand, or `node` itself if its parent is not such a logical expression.

@param {AttachedNode} node
@param {LogicalOperator} operator
@returns {AttachedNode}
*/
export function getLogicalExpressionRoot(node, operator) {
	while (
		node.parent.type === 'LogicalExpression'
		&& node.parent.operator === operator
	) {
		node = node.parent;
	}

	return node;
}

/**
Check if a `LogicalExpression` is not an operand of a parent logical expression with the same operator.

@param {LogicalExpression & {parent: AstNode}} node - A `LogicalExpression` node.
@returns {boolean}
*/
export const isOutermostLogicalExpression = node =>
	node.parent.type !== 'LogicalExpression'
	|| node.parent.operator !== node.operator;
