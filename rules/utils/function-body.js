import isFunction from '../ast/is-function.js';
import {getOnlyExpression, getSingleStatement} from './single-statement.js';
import getVisitorChildNodes from './get-visitor-child-nodes.js';

/**
Get the expression a function returns when its body is a single expression: the concise body of an arrow function (`x => value`), or the argument of the only statement when it is a `return` statement (`function () {return value;}`).

Callers check the function itself (for example `async`, `generator`, or the parameters).

@param {import('estree').Function} functionNode
@returns {import('estree').Expression | undefined}
*/
export function getFunctionReturnExpression(functionNode) {
	const {body} = functionNode;
	if (body.type !== 'BlockStatement') {
		return body;
	}

	const statement = getSingleStatement(body);
	if (statement?.type === 'ReturnStatement') {
		return statement.argument ?? undefined;
	}
}

/**
Get the only expression a function evaluates: the concise body of an arrow function (`x => value`), or the expression of the only statement when it is an expression statement (`function () {value;}`).

@param {import('estree').Function} functionNode
@returns {import('estree').Expression | undefined}
*/
export function getFunctionOnlyExpression(functionNode) {
	const {body} = functionNode;
	return body.type === 'BlockStatement' ? getOnlyExpression(body) : body;
}

/**
Yield the `return` statements of a function body, skipping nested functions.

@param {import('@typescript-eslint/types').TSESTree.Node} node - The function body or a subtree within it.
@param {import('eslint').SourceCode['visitorKeys']} visitorKeys
@returns {IterableIterator<import('@typescript-eslint/types').TSESTree.ReturnStatement>}
*/
export function * getFunctionBodyReturnStatements(node, visitorKeys) {
	if (node.type === 'ReturnStatement') {
		yield node;
		return;
	}

	if (isFunction(node)) {
		return;
	}

	for (const child of getVisitorChildNodes(node, visitorKeys)) {
		yield * getFunctionBodyReturnStatements(child, visitorKeys);
	}
}
