import functionTypes from './function-types.js';

/**
@template {{type: string}} Node
@param {Node} node
@returns {node is import('./ast-node.js').NodeOfType<Node, 'FunctionDeclaration' | 'FunctionExpression' | 'ArrowFunctionExpression'>}
*/
export default function isFunction(node) {
	return functionTypes.includes(node.type);
}

/**
Check for a function declaration or expression with its own `this` and `arguments` bindings.

@template {{type: string}} Node
@param {Node | null | undefined} node
@returns {node is import('./ast-node.js').NodeOfType<Node, 'FunctionDeclaration' | 'FunctionExpression'>}
*/
export function isNonArrowFunction(node) {
	return node?.type === 'FunctionDeclaration' || node?.type === 'FunctionExpression';
}

/**
Check whether a function is the value of a class method definition.

@param {{parent: {type: string, value?: unknown}}} node
@returns {boolean}
*/
export const isClassMethodFunction = node => node.parent.type === 'MethodDefinition' && node.parent.value === node;
