import {getStaticStringValue, isFunction} from '../ast/index.js';
import containsNode from './contains-node.js';
import getTokenStore from './get-token-store.js';
import isSameTokens from './is-same-tokens.js';

function getExpressionTokens(node, context) {
	// JSX text entities and literal whitespace can produce different rendered text even when their decoded token values match.
	const tokens = getTokenStore(context, node).getTokens(node).map(token => token.type === 'JSXText'
		? {...token, value: context.sourceCode.getText(token)}
		: token);
	if (node.type === 'ObjectExpression' && tokens.at(-2)?.value === ',') {
		return [...tokens.slice(0, -2), tokens.at(-1)];
	}

	return tokens;
}

/**
Compare expressions by syntax, allowing equivalent static strings and differences in formatting. This does not check for side effects.

@param {import('estree').Node} left
@param {import('estree').Node} right
@param {import('eslint').Rule.RuleContext} context
@returns {boolean}
*/
export default function isSameExpression(left, right, context) {
	const leftStringValue = getStaticStringValue(left);
	if (leftStringValue !== undefined) {
		return leftStringValue === getStaticStringValue(right);
	}

	const {sourceCode} = context;
	if (sourceCode.getText(left) === sourceCode.getText(right)) {
		return true;
	}

	if (
		left.type === 'MemberExpression'
		&& right.type === 'MemberExpression'
		&& left.computed === right.computed
		&& left.optional === right.optional
		&& isSameExpression(left.property, right.property, context)
	) {
		return isSameExpression(left.object, right.object, context);
	}

	const isFunctionOrClass = node => isFunction(node) || node.type === 'ClassExpression';
	// Line breaks can change behavior inside statement bodies through automatic semicolon insertion.
	return isSameTokens(getExpressionTokens(left, context), getExpressionTokens(right, context))
		&& !containsNode(left, context, isFunctionOrClass)
		&& !containsNode(right, context, isFunctionOrClass);
}
