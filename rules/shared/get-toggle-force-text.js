import {
	getCallArgumentText,
	getNegatedExpressionText,
	getStaticValueForControlFlow,
	isBoolean,
	isTypeScriptSource,
} from '../utils/index.js';

export default function getToggleForceText(node, context, isNegative) {
	if (isNegative) {
		if (
			node.type !== 'UnaryExpression'
			|| node.operator !== '!'
			|| context.sourceCode.getCommentsInside(node).length !== context.sourceCode.getCommentsInside(node.argument).length
		) {
			return getNegatedExpressionText(node, context);
		}

		node = node.argument;
	}

	const text = getCallArgumentText(node, context);

	// Both DOM toggle methods treat an explicit `undefined` force argument as omitted.
	// TypeScript requires a boolean even when a different value is known to be defined.
	if (
		isBoolean(node, context)
		|| (!isTypeScriptSource(node, context) && getStaticValueForControlFlow(node, context)?.value !== undefined)
	) {
		return text;
	}

	return `Boolean(${text})`;
}
