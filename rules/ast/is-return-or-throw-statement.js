/**
Check whether the node is a `return` or `throw` statement.

@template {{type: string}} Node
@param {Node | null | undefined} node
@returns {node is import('./ast-node.js').NodeOfType<Node, 'ReturnStatement' | 'ThrowStatement'>}
*/
export default function isReturnOrThrowStatement(node) {
	return node?.type === 'ReturnStatement' || node?.type === 'ThrowStatement';
}
