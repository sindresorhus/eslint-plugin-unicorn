/**
@import {AstNode} from '../ast/ast-node.js';
@import {TSESTree} from '@typescript-eslint/types';
*/

/**
@typedef {Extract<AstNode, {type: 'TSAsExpression' | 'TSSatisfiesExpression' | 'TSNonNullExpression' | 'TSTypeAssertion' | 'TSInstantiationExpression'}>} TypeScriptExpressionWrapper
*/

const typeScriptExpressionWrapperTypes = new Set([
	'TSAsExpression',
	'TSSatisfiesExpression',
	'TSNonNullExpression',
	'TSTypeAssertion',
	'TSInstantiationExpression',
]);

/**
Check if the node is a TypeScript expression wrapper (`as`, `satisfies`, `!`, `<Type>`, or `foo<Type>`) that has no runtime effect.

@param {{type: string} | null | undefined} node
@returns {node is TypeScriptExpressionWrapper}
*/
export const isTypeScriptExpressionWrapper = node => Boolean(node && typeScriptExpressionWrapperTypes.has(node.type));

/**
Check for an explicit `as Type` or `<Type>` assertion node.

@param {{type: string} | null | undefined} node
@returns {node is TSESTree.TSAsExpression | TSESTree.TSTypeAssertion}
*/
export const isTypeScriptTypeAssertion = node => node?.type === 'TSAsExpression' || node?.type === 'TSTypeAssertion';

/**
Check for an expression with an explicit TypeScript assertion or `satisfies` constraint.

@param {{type: string} | null | undefined} node
@returns {node is TSESTree.TSAsExpression | TSESTree.TSTypeAssertion | TSESTree.TSSatisfiesExpression}
*/
export const isTypeScriptAnnotatedExpression = node => isTypeScriptTypeAssertion(node) || node?.type === 'TSSatisfiesExpression';

/**
Check if the expression has an `as const` or `<const>` assertion.

@param {{type: string} | null | undefined} node
*/
export const isTypeScriptConstAssertion = node =>
	isTypeScriptTypeAssertion(node)
	&& node.typeAnnotation.type === 'TSTypeReference'
	&& node.typeAnnotation.typeName.type === 'Identifier'
	&& node.typeAnnotation.typeName.name === 'const';

const literalTypeContainerTypes = new Set(['ArrayExpression', 'ObjectExpression', 'Property']);

/**
Check whether a const assertion or `satisfies` expression can require a literal type, including inside an object or array.

@param {import('estree').Node} node
@returns {boolean}
*/
export function isInTypeScriptLiteralContext(node) {
	for (let expression = node; expression.parent; expression = expression.parent) {
		const {parent} = expression;
		if ((isTypeScriptConstAssertion(parent) || parent.type === 'TSSatisfiesExpression') && parent.expression === expression) {
			return true;
		}

		if (
			!literalTypeContainerTypes.has(parent.type)
			&& !isTypeScriptExpressionWrapper(parent)
			&& !(parent.type === 'SpreadElement' && parent.parent.type === 'ArrayExpression')
		) {
			return false;
		}
	}

	return false;
}

/**
Get the first explicit type assertion from the outside of an expression, looking through TypeScript wrappers and, when requested, optional chain wrappers.

@param {AstNode | null} [node]
@param {{allowOptionalChain?: boolean}} [options]
*/
export function getTypeScriptTypeAssertion(node, {allowOptionalChain = false} = {}) {
	while (node) {
		if (isTypeScriptTypeAssertion(node)) {
			return node;
		}

		if (!isTypeScriptExpressionWrapper(node) && !(allowOptionalChain && node.type === 'ChainExpression')) {
			return;
		}

		node = node.expression;
	}
}

/**
Check for an `as Type` or `<Type>` assertion among the TypeScript wrappers around an expression.

@param {AstNode | null | undefined} node
*/
export const hasTypeScriptTypeAssertion = node => getTypeScriptTypeAssertion(node) !== undefined;

/**
@template {AstNode} Node
@overload
@param {Node} node
@returns {Node extends TSESTree.TSNonNullExpression ? TSESTree.Expression : Node}
*/
/**
Remove leading non-null assertions while preserving all other wrappers.

@param {AstNode} node
@returns {AstNode}
*/
export function unwrapTypeScriptNonNullExpression(node) {
	while (node.type === 'TSNonNullExpression') {
		node = node.expression;
	}

	return node;
}

/**
@template {AstNode | undefined} Node
@overload
@param {Node} node
@returns {Node extends TypeScriptExpressionWrapper ? TSESTree.Expression : Node}
*/
/**
Unwrap TypeScript expression wrappers (`as`, `satisfies`, `!`, `<Type>`, and `foo<Type>`), which have no runtime effect.

@param {AstNode | undefined} node
@returns {AstNode | undefined}
*/
export default function unwrapTypeScriptExpression(node) {
	while (isTypeScriptExpressionWrapper(node)) {
		node = node.expression;
	}

	return node;
}

/**
Unwrap `ChainExpression` (`foo?.bar`) and TypeScript expression wrapper nodes.

Only use this when the short-circuiting of an optional chain does not matter.

@param {import('estree').Node} node
@returns {import('estree').Node}
*/
export function unwrapChainAndTypeScriptExpression(node) {
	while (node?.type === 'ChainExpression' || isTypeScriptExpressionWrapper(node)) {
		node = node.expression;
	}

	return node;
}

/**
Get the outermost TypeScript expression wrapper (`as`, `satisfies`, `!`, `<Type>`, or `foo<Type>`) around `node`. This is the upward counterpart of `unwrapTypeScriptExpression`.

Returns `node` itself when it has no wrapper.

@param {import('estree').Node} node
@returns {import('estree').Node}
*/
export function getOutermostTypeScriptExpression(node) {
	while (
		isTypeScriptExpressionWrapper(node.parent)
		&& node.parent.expression === node
	) {
		node = node.parent;
	}

	return node;
}

/**
Get the outermost `ChainExpression` (`foo?.bar`) or TypeScript expression wrapper around `node`. This is the upward counterpart of `unwrapChainAndTypeScriptExpression`.

Returns `node` itself when it has no wrapper.

@param {import('estree').Node} node
@returns {import('estree').Node}
*/
export function getOutermostChainAndTypeScriptExpression(node) {
	while (
		(node.parent?.type === 'ChainExpression' || isTypeScriptExpressionWrapper(node.parent))
		&& node.parent.expression === node
	) {
		node = node.parent;
	}

	return node;
}
