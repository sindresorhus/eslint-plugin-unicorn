import {
	getStaticStringValue,
	isEmptyArrayExpression,
	isEmptyObjectExpression,
	isNewExpression,
	isNullLiteral,
	isUndefined,
} from '../ast/index.js';
import {removeParentheses} from '../fix/index.js';
import {
	getParenthesizedRange,
	hasCommentInRange,
	hasJavaScriptTypeChecking,
	isArray,
	isTypeScriptSource,
} from '../utils/index.js';

export const isFallbackExpression = node => node.type === 'LogicalExpression' && (node.operator === '||' || node.operator === '??');

// `{...(foo || {})}`, `{...(foo ?? {})}`
export const isUselessFallbackInSpread = node => isFallbackExpression(node)
	&& isEmptyObjectExpression(node.right)
	&& node.parent.type === 'SpreadElement'
	&& node.parent.parent.type === 'ObjectExpression';

const getDescription = node => {
	if (isEmptyArrayExpression(node)) {
		return 'empty array';
	}

	if (getStaticStringValue(node) === '') {
		return 'empty string';
	}

	if (isNullLiteral(node)) {
		return '`null`';
	}

	if (isUndefined(node)) {
		return '`undefined`';
	}
};

export function getUselessCollectionArgument(node, context) {
	if (!isNewExpression(node, {
		names: ['Set', 'Map', 'WeakSet', 'WeakMap'],
		argumentsLength: 1,
	})) {
		return;
	}

	const [iterable] = node.arguments;
	const value = iterable.type === 'LogicalExpression' && iterable.operator === '??' ? iterable.right : iterable;
	// Only the array overload of TypeScript's `WeakSet` constructor accepts nullish values.
	if (
		value !== iterable
		&& node.callee.name === 'WeakSet'
		&& (isTypeScriptSource(node, context) || hasJavaScriptTypeChecking(context))
		&& !isArray(iterable.left, context, {allowNullishInMixedUnion: true})
	) {
		return;
	}

	const description = getDescription(value);
	if (description) {
		return {iterable, node: value, description};
	}
}

// Shared by no-useless-fallback-in-spread and no-useless-collection-argument.
export const removeFallback = (expression, context) =>
	/**
	@param {import('eslint').Rule.RuleFixer} fixer
	*/
	function * fix(fixer, {abort}) {
		const [, start] = getParenthesizedRange(expression.left, context);
		const [, end] = context.sourceCode.getRange(expression);

		// Don't drop comments around `||`/`??` or inside the fallback.
		if (hasCommentInRange(context, [start, end])) {
			return abort();
		}

		yield fixer.removeRange([start, end]);
		yield removeParentheses(expression, fixer, context);
	};
