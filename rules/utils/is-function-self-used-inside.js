import {findVariable} from '@eslint-community/eslint-utils';
import isNodeContainsLexicalThis from './is-node-contains-lexical-this.js';

/**
Check if a function uses its own `this`, `arguments`, `new.target`, or name.

@param {import('@typescript-eslint/types').TSESTree.FunctionLike} functionNode - The function node.
@param {import('eslint').Scope.Scope & {thisFound?: boolean}} functionScope - The scope of the function node.
@param {import('eslint').Rule.RuleContext} context
@returns {boolean}
*/
export default function isFunctionSelfUsedInside(functionNode, functionScope, context) {
	/* node:coverage ignore next 3 */
	if (functionScope.block !== functionNode) {
		throw new Error('"functionScope" should be the scope of "functionNode".');
	}

	const {type, id} = functionNode;
	if (type === 'ArrowFunctionExpression') {
		return false;
	}

	const {visitorKeys} = context.sourceCode;
	if (
		functionScope.thisFound
		|| (functionNode.body && isNodeContainsLexicalThis(functionNode.body, visitorKeys))
		|| functionNode.params.some(parameter => isNodeContainsLexicalThis(parameter, visitorKeys))
	) {
		return true;
	}

	if (functionScope.set.get('arguments')?.references.length) {
		return true;
	}

	return Boolean(id && findVariable(functionScope, id)?.references.length);
}
