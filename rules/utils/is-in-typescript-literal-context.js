import {hasJSDocumentTypeCast} from './jsdoc-type.js';
import {isTypeScriptConstAssertion, isTypeScriptExpressionWrapper} from './unwrap-typescript-expression.js';

const literalTypeContainerTypes = new Set(['ArrayExpression', 'ObjectExpression', 'Property']);

/**
Check whether a const assertion or `satisfies` expression can require a literal type, including inside an object or array.

@param {import('estree').Node} node
@param {import('eslint').Rule.RuleContext} [context] Pass the rule context to include JSDoc casts.
@returns {boolean}
*/
export default function isInTypeScriptLiteralContext(node, context) {
	for (let expression = node; expression.parent; expression = expression.parent) {
		const {parent} = expression;
		if (
			((isTypeScriptConstAssertion(parent) || parent.type === 'TSSatisfiesExpression') && parent.expression === expression)
			|| (context && hasJSDocumentTypeCast(expression, context))
		) {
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
