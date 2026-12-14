import typedArray from './shared/typed-array.js';
import {isToArrayCall} from './shared/iterator-helpers.js';
import {
	getParenthesizedRange,
	getParenthesizedText,
	hasPossibleSideEffect,
	hasStringType,
	isBuiltinSet,
	isGlobalIdentifier,
	isIndexedCollection,
	wouldRemoveComments,
} from './utils/index.js';
import {
	isMethodCall,
	isNewExpression,
} from './ast/index.js';
import {fixSpaceAroundKeyword} from './fix/index.js';

const MESSAGE_ID = 'prefer-iterator-concat';
const MESSAGE_ID_SUGGESTION = 'prefer-iterator-concat/suggestion';

const promiseMethods = [
	'all',
	'allSettled',
	'any',
	'race',
];

const messages = {
	[MESSAGE_ID]: 'Use `Iterator.concat(…)` instead of creating a temporary array from spreads.',
	[MESSAGE_ID_SUGGESTION]: 'Use `Iterator.concat(…)`.',
};

const isSpreadArray = node =>
	node.type === 'ArrayExpression'
	&& node.elements.length >= 2
	&& node.elements.every(element => element?.type === 'SpreadElement');

const isPromiseMethodCall = node => isMethodCall(node, {
	object: 'Promise',
	methods: promiseMethods,
	argumentsLength: 1,
	optionalCall: false,
	optionalMember: false,
});

const isIterableAcceptingCall = node =>
	isMethodCall(node, {
		objects: ['Array', ...typedArray],
		method: 'from',
		minimumArguments: 1,
		optionalCall: false,
		optionalMember: false,
	})
	|| isMethodCall(node, {
		object: 'Object',
		method: 'fromEntries',
		argumentsLength: 1,
		optionalCall: false,
		optionalMember: false,
	})
	|| isPromiseMethodCall(node);

const isIterableAcceptingNewExpression = node =>
	isNewExpression(node, {names: ['Map', 'WeakMap', 'Set', 'WeakSet'], argumentsLength: 1})
	|| isNewExpression(node, {names: typedArray, argumentsLength: 1});

const isInIterableAcceptingParent = node => {
	const {parent} = node;

	return (
		(parent.type === 'ForOfStatement' && parent.right === node)
		|| (parent.type === 'YieldExpression' && parent.delegate && parent.argument === node)
		|| (
			(parent.type === 'CallExpression' || parent.type === 'NewExpression')
			&& parent.arguments[0] === node
			&& (
				isIterableAcceptingCall(parent)
				|| isIterableAcceptingNewExpression(parent)
			)
		)
	);
};

const hasToArraySpreadElement = arrayExpression =>
	arrayExpression.elements.some(element => isToArrayCall(element.argument));

const isKnownSetUnionCase = (arrayExpression, context) => {
	const {parent} = arrayExpression;

	return (
		isNewExpression(parent, {
			name: 'Set',
			argumentsLength: 1,
		})
		&& parent.arguments[0] === arrayExpression
		&& isGlobalIdentifier(parent.callee, context)
		&& arrayExpression.elements.every(element => isBuiltinSet(element.argument, context))
	);
};

// These only store the values, so they cannot observe that `Iterator.concat()` consumes the iterables lazily.
const isValueStoringParent = parent =>
	isNewExpression(parent, {names: ['Set', ...typedArray], argumentsLength: 1})
	|| isMethodCall(parent, {
		objects: ['Array', ...typedArray],
		method: 'from',
		argumentsLength: 1,
		optionalCall: false,
		optionalMember: false,
	});

const isBuiltInIterable = (node, context) => isIndexedCollection(node, context) || isBuiltinSet(node, context);

// `Iterator.concat()` evaluates every argument before consuming any iterable, so a later argument with a side effect can change an earlier iterable before it is read.
function canAutofix(arrayExpression, context) {
	const iterables = arrayExpression.elements.map(element => element.argument);
	return isValueStoringParent(arrayExpression.parent)
		// These are iterable objects, and their built-in iterators do not change the values that later arguments read.
		&& iterables.every(iterable => isBuiltInIterable(iterable, context))
		&& iterables.slice(1).every(iterable => !hasPossibleSideEffect(iterable, context));
}

const getReplacementText = (arrayExpression, context) => {
	const argumentsText = arrayExpression.elements
		.map(element => getParenthesizedText(element.argument, context))
		.join(', ');

	return `Iterator.concat(${argumentsText})`;
};

const getFix = (arrayExpression, context) => {
	const preservedRanges = arrayExpression.elements.map(element => getParenthesizedRange(element.argument, context));
	if (wouldRemoveComments(context, arrayExpression, preservedRanges)) {
		return;
	}

	return function * (fixer) {
		yield fixer.replaceText(arrayExpression, getReplacementText(arrayExpression, context));
		yield fixSpaceAroundKeyword(fixer, arrayExpression, context);
	};
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('ArrayExpression', node => {
		if (
			!isSpreadArray(node)
			|| !isInIterableAcceptingParent(node)
			|| hasToArraySpreadElement(node)
			// `Iterator.concat()` requires every argument to be an object, so spreading a string primitive works while passing the string itself throws `TypeError: Iterator.concat called on non-object`. A number or a boolean cannot be spread at all, so a string is the only value where the two differ.
			|| node.elements.some(element => hasStringType(element.argument, context))
			|| isKnownSetUnionCase(node, context)
		) {
			return;
		}

		const problem = {
			node,
			messageId: MESSAGE_ID,
		};
		const fix = getFix(node, context);

		if (!fix) {
			return problem;
		}

		if (canAutofix(node, context)) {
			return {...problem, fix};
		}

		return {
			...problem,
			suggest: [{messageId: MESSAGE_ID_SUGGESTION, fix}],
		};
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
			description: 'Prefer `Iterator.concat(…)` over temporary spread arrays.',
			// TODO: Recommend once `Iterator.concat()` is available in the targeted Node.js version.
			recommended: false,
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
