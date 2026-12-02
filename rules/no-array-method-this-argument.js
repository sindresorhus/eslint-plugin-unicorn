import {
	getArgumentRemovalRange,
	removeArgument,
} from './fix/index.js';
import {
	getParentheses,
	getParenthesizedText,
	shouldAddParenthesesToMemberExpressionObject,
	shouldSkipKnownNonArrayReceiver,
	isNodeMatches,
	isNodeValueNotFunction,
	unwrapTypeScriptExpression,
	wouldRemoveComments,
} from './utils/index.js';
import {getStaticStringValue, isMethodCall} from './ast/index.js';

const ERROR_PROTOTYPE_METHOD = 'error-prototype-method';
const ERROR_STATIC_METHOD = 'error-static-method';
const SUGGESTION_BIND = 'suggestion-bind';
const SUGGESTION_REMOVE = 'suggestion-remove';
const messages = {
	[ERROR_PROTOTYPE_METHOD]: 'Do not use the `this` argument in `Array#{{method}}()`.',
	[ERROR_STATIC_METHOD]: 'Do not use the `this` argument in `Array.{{method}}()`.',
	[SUGGESTION_REMOVE]: 'Remove this argument.',
	[SUGGESTION_BIND]: 'Use a bound function.',
};

const ignored = [
	'lodash.every',
	'_.every',
	'underscore.every',

	'lodash.filter',
	'_.filter',
	'underscore.filter',
	'Vue.filter',
	'R.filter',

	'lodash.find',
	'_.find',
	'underscore.find',
	'R.find',

	'lodash.findLast',
	'_.findLast',
	'underscore.findLast',
	'R.findLast',

	'lodash.findIndex',
	'_.findIndex',
	'underscore.findIndex',
	'R.findIndex',

	'lodash.findLastIndex',
	'_.findLastIndex',
	'underscore.findLastIndex',
	'R.findLastIndex',

	'lodash.flatMap',
	'_.flatMap',

	'lodash.forEach',
	'_.forEach',
	'React.Children.forEach',
	'Children.forEach',
	'R.forEach',

	'lodash.map',
	'_.map',
	'underscore.map',
	'React.Children.map',
	'Children.map',
	'jQuery.map',
	'$.map',
	'R.map',

	'lodash.some',
	'_.some',
	'underscore.some',
];

function removeThisArgument(thisArgumentNode, context) {
	const removalRange = getArgumentRemovalRange(thisArgumentNode, context);
	if (wouldRemoveComments(context, removalRange)) {
		return;
	}

	return fixer => removeArgument(fixer, thisArgumentNode, context);
}

function useBoundFunction(callbackNode, thisArgumentNode, context, removeThisArgumentFix) {
	return function * (fixer) {
		yield removeThisArgumentFix(fixer);

		const callbackParentheses = getParentheses(callbackNode, context);
		const isParenthesized = callbackParentheses.length > 0;
		const callbackLastToken = isParenthesized
			? callbackParentheses.at(-1)
			: callbackNode;
		if (
			!isParenthesized
			&& shouldAddParenthesesToMemberExpressionObject(callbackNode, context)
		) {
			yield fixer.insertTextBefore(callbackLastToken, '(');
			yield fixer.insertTextAfter(callbackLastToken, ')');
		}

		const thisArgumentText = getParenthesizedText(thisArgumentNode, context);
		// `thisArgument` was an argument, no need to add extra parentheses
		yield fixer.insertTextAfter(callbackLastToken, `.bind(${thisArgumentText})`);
	};
}

// Removing the `thisArg` also removes its evaluation, so it is only autofixed when it is this simple. Anything else, like a call, a getter, a tagged template, or `key in object` nested anywhere in it, is only a suggestion.
const isSimpleThisArgument = node => ['Identifier', 'Literal', 'ThisExpression'].includes(node.type) || getStaticStringValue(node) !== undefined;

function getProblem({
	context,
	callExpression,
	callbackNode,
	thisArgumentNode,
	messageId,
}) {
	const problem = {
		node: thisArgumentNode,
		messageId,
		data: {
			method: callExpression.callee.property.name,
		},
	};

	const removeThisArgumentFix = removeThisArgument(thisArgumentNode, context);
	const isArrowCallback = unwrapTypeScriptExpression(callbackNode).type === 'ArrowFunctionExpression';
	if (isArrowCallback) {
		if (isSimpleThisArgument(thisArgumentNode)) {
			problem.fix = removeThisArgumentFix;
		} else if (removeThisArgumentFix) {
			problem.suggest = [
				{
					messageId: SUGGESTION_REMOVE,
					fix: removeThisArgumentFix,
				},
			];
		}

		return problem;
	}

	const suggestions = [];
	if (removeThisArgumentFix) {
		// A non-arrow callback needs the `thisArg`, so removing it is only a suggestion, like the arrow function case above
		suggestions.push({
			messageId: SUGGESTION_REMOVE,
			fix: removeThisArgumentFix,
		}, {
			messageId: SUGGESTION_BIND,
			fix: useBoundFunction(callbackNode, thisArgumentNode, context, removeThisArgumentFix),
		});
	}

	if (suggestions.length > 0) {
		problem.suggest = suggestions;
	}

	return problem;
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	// Prototype methods
	context.on('CallExpression', callExpression => {
		if (
			!isMethodCall(callExpression, {
				methods: [
					'every',
					'filter',
					'find',
					'findLast',
					'findIndex',
					'findLastIndex',
					'flatMap',
					'forEach',
					'map',
					'some',
				],
				argumentsLength: 2,
				optionalCall: false,
			})
			|| isNodeMatches(callExpression.callee, ignored)
			|| isNodeValueNotFunction(callExpression.arguments[0])
			// Resolving the receiver type is expensive, so it runs last
			|| shouldSkipKnownNonArrayReceiver(callExpression.callee.object, context)
		) {
			return;
		}

		return getProblem({
			context,
			callExpression,
			callbackNode: callExpression.arguments[0],
			thisArgumentNode: callExpression.arguments[1],
			messageId: ERROR_PROTOTYPE_METHOD,
		});
	});

	// `Array.from()` and `Array.fromAsync()`
	context.on('CallExpression', callExpression => {
		if (
			!isMethodCall(callExpression, {
				object: 'Array',
				methods: ['from', 'fromAsync'],
				argumentsLength: 3,
				optionalCall: false,
				optionalMember: false,
			})
			|| isNodeValueNotFunction(callExpression.arguments[1])
		) {
			return;
		}

		return getProblem({
			context,
			callExpression,
			callbackNode: callExpression.arguments[1],
			thisArgumentNode: callExpression.arguments[2],
			messageId: ERROR_STATIC_METHOD,
		});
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
			description: 'Disallow using the `this` argument in array methods.',
			recommended: 'unopinionated',
		},
		fixable: 'code',
		hasSuggestions: true,
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
