import isDirectEvalCall from '../ast/is-direct-eval-call.js';
import containsNode from '../utils/contains-node.js';

const directEvalByNode = new WeakMap();

/**
Check for direct eval within a subtree, including nested functions that can access its bindings.

@param {import('estree').Node} node
@param {import('eslint').Rule.RuleContext} context
@returns {boolean}
*/
export default function hasDirectEval(node, context) {
	let found = directEvalByNode.get(node);
	if (found === undefined) {
		found = containsNode(node, context, isDirectEvalCall);
		directEvalByNode.set(node, found);
	}

	return found;
}
