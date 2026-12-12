import {isParenthesized} from '../utils/parentheses/parentheses.js';
import unwrapTypeScriptExpression from '../utils/unwrap-typescript-expression.js';
import {isStringLiteral} from './literal.js';

const isDirective = node => node.type === 'ExpressionStatement'
	&& typeof node.directive === 'string';

export const isErasedTypeScriptStatement = statement =>
	statement.type === 'TSTypeAliasDeclaration'
	|| statement.type === 'TSInterfaceDeclaration'
	|| statement.type === 'TSDeclareFunction'
	|| statement.declare === true
	|| statement.declaration?.declare === true
	|| statement.importKind === 'type'
	|| statement.exportKind === 'type';

// Whether a const enum disappears depends on the compiler's preserveConstEnums option.
export const canBeErasedTypeScriptStatement = statement => isErasedTypeScriptStatement(statement)
	|| (statement.type === 'TSEnumDeclaration' && statement.const === true);

function getDirectiveValue(node, context) {
	if (node.type !== 'ExpressionStatement') {
		return;
	}

	const expression = unwrapTypeScriptExpression(node.expression);
	// TypeScript can erase the wrapper and its parentheses while keeping parentheses around the literal itself.
	if (isStringLiteral(expression) && !isParenthesized(expression, context)) {
		// TypeScript checks the decoded value when validating default parameters.
		return expression.value;
	}
}

/**
Check whether a statement could start a directive prologue after TypeScript erases expression wrappers.

@param {import('estree').Node} node
@param {import('eslint').Rule.RuleContext} context
@returns {boolean}
*/
export function canBeDirective(node, context) {
	return getDirectiveValue(node, context) !== undefined;
}

// TypeScript can expose a directive by erasing type declarations before it.
export function hasUseStrictDirective(statements, context) {
	for (const statement of statements) {
		if (canBeErasedTypeScriptStatement(statement)) {
			continue;
		}

		const directive = getDirectiveValue(statement, context);
		if (directive === undefined) {
			break;
		}

		if (directive === 'use strict') {
			return true;
		}
	}

	return false;
}

export default isDirective;
