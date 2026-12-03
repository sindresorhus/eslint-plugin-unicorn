import {getPropertyName} from '@eslint-community/eslint-utils';
import {getStaticStringValue, isNullLiteral, isMethodCall} from './ast/index.js';
import {fixSpaceAroundKeyword} from './fix/index.js';
import {
	getParenthesizedRange,
	getParenthesizedText,
	getStaticValueForControlFlow,
	hasPossibleSideEffect,
	hasUnparenthesizedOptionalChainElement,
	unwrapTypeScriptExpression,
	wouldRemoveComments,
} from './utils/index.js';

const MESSAGE_ID = 'prefer-reflect-apply';
const messages = {
	[MESSAGE_ID]: 'Prefer `Reflect.apply()` over `Function#apply()`.',
};

const getMethodName = node => {
	if (
		node?.type !== 'MemberExpression'
		|| (node.computed && getStaticStringValue(node.property) === undefined)
	) {
		return;
	}

	return getPropertyName(node);
};

const isApplySignature = (argument1, argument2) => (
	(
		isNullLiteral(argument1)
		|| argument1.type === 'ThisExpression'
	)
	&& (
		argument2.type === 'ArrayExpression'
		|| (argument2.type === 'Identifier' && argument2.name === 'arguments')
	)
);

// A `SequenceExpression` is not a valid call argument without parentheses, and the parentheses are not part of its range
const getTargetText = (node, context) => (
	node.type === 'SequenceExpression'
		? getParenthesizedText(node, context)
		: context.sourceCode.getText(node)
);

// `super` is only valid as `super.method`, never as a standalone expression
const isValidCallArgument = node => node.type !== 'Super';

function mayBeNullish(target, context) {
	if (unwrapTypeScriptExpression(target).type === 'ChainExpression') {
		return true;
	}

	const result = getStaticValueForControlFlow(target, context);
	return Boolean(result && (result.value === null || result.value === undefined));
}

const getReflectApplyCall = (target, receiver, argumentsList, context) => (
	`Reflect.apply(${getTargetText(target, context)}, ${context.sourceCode.getText(receiver)}, ${context.sourceCode.getText(argumentsList)})`
);

const fixDirectApplyCall = (node, context) => {
	const target = node.callee.object;
	const [receiver, argumentsList] = node.arguments;
	if (
		getMethodName(node.callee) === 'apply'
		&& node.arguments.length === 2
		&& isValidCallArgument(target)
		&& isApplySignature(receiver, argumentsList)
		&& !hasUnparenthesizedOptionalChainElement(target, context)
		// Accessing `.apply` on a nullish value throws before evaluating arguments.
		&& !(hasPossibleSideEffect(argumentsList, context) && mayBeNullish(target, context))
	) {
		return fixer => (
			fixer.replaceText(
				node,
				getReflectApplyCall(target, receiver, argumentsList, context),
			)
		);
	}
};

const fixFunctionPrototypeCall = (node, context) => {
	if (
		getMethodName(node.callee) === 'call'
		&& getMethodName(node.callee.object) === 'apply'
		&& getMethodName(node.callee.object.object) === 'prototype'
		&& node.callee.object.object.object?.type === 'Identifier'
		&& node.callee.object.object.object.name === 'Function'
		&& node.arguments.length === 3
		&& isApplySignature(node.arguments[1], node.arguments[2])
	) {
		return fixer => (
			fixer.replaceText(
				node,
				getReflectApplyCall(node.arguments[0], node.arguments[1], node.arguments[2], context),
			)
		);
	}
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('CallExpression', node => {
		if (
			!isMethodCall(node, {
				optionalCall: false,
				optionalMember: false,
			})
			|| node.callee.object.type === 'Literal'
			|| getStaticStringValue(node.callee.object) !== undefined
			|| node.callee.object.type === 'ArrayExpression'
			|| node.callee.object.type === 'ObjectExpression'
		) {
			return;
		}

		const fix = fixDirectApplyCall(node, context) || fixFunctionPrototypeCall(node, context);
		if (fix) {
			const target = node.arguments.length === 2 ? node.callee.object : node.arguments[0];
			const preservedRanges = [
				target.type === 'SequenceExpression' ? getParenthesizedRange(target, context) : target,
				...node.arguments.slice(-2),
			];
			return {
				node,
				messageId: MESSAGE_ID,
				// The call is rebuilt from retained inputs, so comments elsewhere would be dropped
				fix: wouldRemoveComments(context, node, preservedRanges)
					? undefined
					: function * (fixer) {
						yield fix(fixer);
						yield fixSpaceAroundKeyword(fixer, node, context);
					},
			};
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
			description: 'Prefer `Reflect.apply()` over `Function#apply()`.',
			recommended: 'unopinionated',
		},
		fixable: 'code',
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
