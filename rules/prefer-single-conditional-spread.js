import {getStaticStringValue, isFunction, isNullLiteral} from './ast/index.js';
import {getConditionalSpreadParts} from './shared/conditional-object-spread.js';
import {
	getCommentSafeProblem,
	getConditionalExpressionChildText,
	getParenthesizedRange,
	getParenthesizedText,
	hasJavaScriptTypeChecking,
	hasPossibleSideEffect,
	isGlobalBooleanCall,
	isSameExpression,
	isTypeScriptSource,
	isUndefinedSentinel,
} from './utils/index.js';
import {getBinaryExpressionWithReplacedOperatorText} from './utils/comparison.js';

const MESSAGE_ID = 'prefer-single-conditional-spread';
const MESSAGE_ID_SUGGESTION = 'suggestion';
const messages = {
	[MESSAGE_ID]: 'Prefer a single object spread with a ternary over two spreads with opposite conditions.',
	[MESSAGE_ID_SUGGESTION]: 'Combine the spreads and evaluate the condition once.',
};

function getPositiveEqualityOperator(test, context) {
	if (test.type !== 'BinaryExpression') {
		return;
	}

	if (test.operator === '===' || test.operator === '!==') {
		return '===';
	}

	// Comparing with `null` or `undefined` cannot invoke a user-defined conversion.
	if (
		(test.operator === '==' || test.operator === '!=')
		&& [test.left, test.right].some(node => isNullLiteral(node) || isUndefinedSentinel(node, context))
	) {
		return '==';
	}
}

function normalizeSpread(spread, context, guards = []) {
	let {test, negated} = spread;
	while (isGlobalBooleanCall(test, context) || (test.type === 'UnaryExpression' && test.operator === '!')) {
		if (test.type === 'CallExpression') {
			test = test.arguments[0];
		} else {
			test = test.argument;
			negated = !negated;
		}
	}

	if (test.type === 'AssignmentExpression' || test.type === 'UpdateExpression' || isFunction(test)) {
		return;
	}

	const equalityOperator = getPositiveEqualityOperator(test, context);
	if (equalityOperator && test.operator !== equalityOperator) {
		negated = !negated;
	}

	return {
		...spread, test, negated, guards, equalityOperator,
	};
}

function isSameTest(first, second, context) {
	const {test: left, equalityOperator} = first;
	const {test: right} = second;
	if (!equalityOperator || equalityOperator !== second.equalityOperator) {
		return isSameExpression(left, right, context);
	}

	// Swapping a literal or `undefined` with the other operand preserves evaluation order.
	return (isSameExpression(left.left, right.left, context) && isSameExpression(left.right, right.right, context))
		|| (
			[left.left, left.right].some(node => node.type === 'Literal' || getStaticStringValue(node) !== undefined || isUndefinedSentinel(node, context))
			&& isSameExpression(left.left, right.right, context)
			&& isSameExpression(left.right, right.left, context)
		);
}

function getConditionalSpread(property, context) {
	if (property.type !== 'SpreadElement') {
		return;
	}

	const parts = getConditionalSpreadParts(property.argument, context);
	if (parts) {
		return normalizeSpread({property, ...parts}, context);
	}
}

function hasGuards(spread) {
	// Negating the whole condition in `!(a && b)` is different from negating just `a`.
	return !spread.negated && spread.test.type === 'LogicalExpression' && spread.test.operator === '&&';
}

function * getLeadingSpreads(spread, context) {
	// Compare whole conditions before treating subsequent operands as branch-specific guards.
	// For `a && b && c`, the opposite test can be either `!(a && b)` or `!a`.
	while (spread) {
		yield spread;
		if (!hasGuards(spread)) {
			return;
		}

		const {left, right} = spread.test;
		spread = normalizeSpread({...spread, test: left}, context, [right, ...spread.guards]);
	}
}

function getRelatedPair(first, second, context) {
	if (!first || !second) {
		return;
	}

	// In `ready && flag` and `ready && !flag`, keep `ready` outside the choice.
	if (hasGuards(first) && hasGuards(second) && isSameExpression(first.test.left, second.test.left, context)) {
		const left = normalizeSpread({...first, test: first.test.right}, context);
		const right = normalizeSpread({...second, test: second.test.right}, context);
		if (left && right && isSameTest(left, right, context)) {
			return {first: left, second: right, sharedGuard: first.test.left};
		}
	}

	const candidates = [...getLeadingSpreads(second, context)];
	for (const left of getLeadingSpreads(first, context)) {
		const right = candidates.find(candidate => isSameTest(left, candidate, context));
		if (right) {
			return {first: left, second: right};
		}
	}
}

function wouldNestTooDeep({test, value, guards, fallback}, sharedGuard) {
	// Avoid conflicts with `no-nested-ternary`. A shared guard can become an outer ternary with the ternary spread style.
	return [test, value, ...guards].some(node => node.type === 'ConditionalExpression' && (
		sharedGuard
		|| (fallback && guards.length > 0)
		|| [node.test, node.consequent, node.alternate].some(child => child.type === 'ConditionalExpression')
	));
}

function getGuardedText(condition, text, fallback, context) {
	// Keep the original fallback. TypeScript can allow a ternary where spreading the result of `&&` is invalid.
	if (fallback) {
		return `${condition} ? ${text} : ${getParenthesizedText(fallback, context)}`;
	}

	return `${condition} && ${text}`;
}

function getBranchText({fallback, guards, value}, context) {
	const text = getConditionalExpressionChildText(value, context);
	if (guards.length === 0) {
		return text;
	}

	const condition = guards.map(guard => getParenthesizedText(guard, context)).join(' && ');
	const branch = getGuardedText(condition, text, fallback, context);
	return fallback ? `(${branch})` : branch;
}

function getProblem({first, second, sharedGuard}, context) {
	if (wouldNestTooDeep(first, sharedGuard) || wouldNestTooDeep(second, sharedGuard)) {
		return;
	}

	const {sourceCode} = context;
	const [consequent, alternate] = first.negated ? [second, first] : [first, second];
	const {test, equalityOperator} = consequent;
	const replaceOperator = equalityOperator && test.operator !== equalityOperator;
	const range = [sourceCode.getRange(first.property)[0], sourceCode.getRange(second.property)[1]];
	const fix = fixer => {
		const condition = replaceOperator
			? getBinaryExpressionWithReplacedOperatorText(test, context, equalityOperator)
			: getConditionalExpressionChildText(test, context);
		const choice = `${condition} ? ${getBranchText(consequent, context)} : ${getBranchText(alternate, context)}`;
		const expression = sharedGuard
			? getGuardedText(getParenthesizedText(sharedGuard, context), `(${choice})`, first.fallback ?? second.fallback, context)
			: choice;
		return fixer.replaceTextRange(range, `...(${expression})`);
	};

	const problem = {node: second.property, messageId: MESSAGE_ID};

	// Only the first spread runs before the repeated test. Merging can also make optional properties required.
	if (
		[sharedGuard, first.test, ...first.guards, first.value].some(node => node && hasPossibleSideEffect(node, context))
		|| isTypeScriptSource(first.property, context)
		|| hasJavaScriptTypeChecking(context)
	) {
		problem.suggest = [{messageId: MESSAGE_ID_SUGGESTION, fix}];
	} else {
		problem.fix = fix;
	}

	const preserved = [sharedGuard, first.value, second.value, ...first.guards, ...second.guards]
		.filter(Boolean)
		.map(node => getParenthesizedRange(node, context));
	// Replacing the operator uses the comparison text without surrounding parentheses.
	preserved.push(replaceOperator ? test : getParenthesizedRange(test, context));
	return getCommentSafeProblem(context, problem, range, preserved);
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('ObjectExpression', function * ({properties}) {
		const spreads = properties.map(property => getConditionalSpread(property, context));
		const pairs = spreads.map((spread, index) => getRelatedPair(spread, spreads[index + 1], context));
		for (const [index, pair] of pairs.entries()) {
			// Leave groups of three or more related spreads together.
			if (!pair || pairs[index - 1] !== undefined || pairs[index + 1] !== undefined) {
				continue;
			}

			if (pair.first.negated !== pair.second.negated) {
				yield getProblem(pair, context);
			}
		}
	});
};

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Prefer a single object spread for opposite conditions.',
			recommended: true,
		},
		fixable: 'code',
		hasSuggestions: true,
		schema: [],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
