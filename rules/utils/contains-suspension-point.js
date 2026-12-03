import {isFunction} from '../ast/index.js';
import getVisitorChildNodes from './get-visitor-child-nodes.js';
import {isAwaitUsingDeclaration} from './using-declarations.js';

/**
Check whether a `for…of` loop can suspend as it advances from one iteration to the next.

@param {import('../ast/ast-node.js').AstNode} node
*/
export const isSuspendingIteration = node => node.type === 'ForOfStatement' && (node.await || isAwaitUsingDeclaration(node.left));

/**
Check whether evaluating a node can suspend directly or during disposal on exit.

@param {import('../ast/ast-node.js').AstNode} node
*/
export const isSuspensionPoint = node =>
	node.type === 'AwaitExpression'
	|| node.type === 'YieldExpression'
	|| isSuspendingIteration(node)
	|| (node.type === 'BlockStatement' && node.body.some(statement => isAwaitUsingDeclaration(statement)))
	|| (node.type === 'ForStatement' && isAwaitUsingDeclaration(node.init));

/**
Check whether `node` or any of its descendants, excluding nested functions, can suspend through `await`, async iteration, `yield`, or async resource disposal.

Nested functions are not descended into, since their suspension points belong to a different function.

@param {import('../ast/ast-node.js').AstNode} node
@param {import('eslint').SourceCode['visitorKeys']} visitorKeys
@returns {boolean}
*/
export default function containsSuspensionPoint(node, visitorKeys) {
	if (isSuspensionPoint(node)) {
		return true;
	}

	if (isFunction(node)) {
		return false;
	}

	return getVisitorChildNodes(node, visitorKeys).some(child => containsSuspensionPoint(child, visitorKeys));
}
