import {isParenthesized} from '../utils/parentheses/parentheses.js';
import unwrapTypeScriptExpression from '../utils/unwrap-typescript-expression.js';
import {isStringLiteral} from './literal.js';

const isDirective = node => node.type === 'ExpressionStatement'
	&& typeof node.directive === 'string';

/**
Check whether a statement could start a directive prologue after TypeScript erases expression wrappers.

@param {import('estree').Node} node
@param {import('eslint').Rule.RuleContext} context
@returns {boolean}
*/
export function canBeDirective(node, context) {
	if (node.type !== 'ExpressionStatement') {
		return false;
	}

	const expression = unwrapTypeScriptExpression(node.expression);
	// TypeScript can erase the wrapper and its parentheses while keeping parentheses around the literal itself.
	return isStringLiteral(expression) && !isParenthesized(expression, context);
}

export default isDirective;
