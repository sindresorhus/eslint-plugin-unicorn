import {fixSpaceAroundKeyword} from './fix/index.js';
import {
	getCallArgumentText,
	getConciseArrowBodyText,
	getParenthesizedRange,
	isGlobalNameAvailable,
	shouldAddParenthesesToAwaitExpressionArgument,
	wouldRemoveComments,
} from './utils/index.js';
import {isFunction, isMethodCall} from './ast/index.js';

const MESSAGE_ID_RESOLVE = 'resolve';
const MESSAGE_ID_REJECT = 'reject';
const messages = {
	[MESSAGE_ID_RESOLVE]: 'Prefer `{{type}} value` over `{{type}} Promise.resolve(value)`.',
	[MESSAGE_ID_REJECT]: 'Prefer `throw error` over `{{type}} Promise.reject(error)`.',
};

function getFunctionNode(node) {
	let isInTryStatement = false;
	let functionNode;
	for (; node; node = node.parent) {
		if (isFunction(node)) {
			functionNode = node;
			break;
		}

		if (node.type === 'TryStatement') {
			isInTryStatement = true;
		}
	}

	return {
		functionNode,
		isInTryStatement,
	};
}

function isPromiseCallback(node) {
	if (
		node.parent.type === 'CallExpression'
		&& node.parent.callee.type === 'MemberExpression'
		&& !node.parent.callee.computed
		&& node.parent.callee.property.type === 'Identifier'
	) {
		const {callee: {property}, arguments: arguments_} = node.parent;

		if (
			arguments_.length === 1
			&& [
				'then',
				'catch',
				'finally',
			].includes(property.name)
			&& arguments_[0] === node
		) {
			return true;
		}

		if (
			arguments_.length === 2
			&& property.name === 'then'
			&& (
				arguments_[0] === node
				|| (arguments_[0].type !== 'SpreadElement' && arguments_[1] === node)
			)
		) {
			return true;
		}
	}

	return false;
}

function getCallExpressionInfo(callExpression) {
	if (
		callExpression.parent.type === 'AwaitExpression'
		&& callExpression.parent.argument === callExpression
	) {
		return {
			expression: callExpression.parent,
			parent: callExpression.parent.parent,
			isAwaited: true,
		};
	}

	return {
		expression: callExpression,
		parent: callExpression.parent,
		isAwaited: false,
	};
}

function createProblem(callExpression, fix) {
	const {callee} = callExpression;
	const method = callee.property.name;
	const {parent} = getCallExpressionInfo(callExpression);
	const type = parent.type === 'YieldExpression' ? 'yield' : 'return';

	return {
		node: callee,
		messageId: method,
		data: {type},
		fix,
	};
}

const getUndefinedText = (node, context) => isGlobalNameAvailable('undefined', node, context) ? 'undefined' : 'void 0';

function getAwaitedResolveArgumentText(node, context) {
	const text = getCallArgumentText(node, context);
	if (
		node.type !== 'SequenceExpression'
		&& shouldAddParenthesesToAwaitExpressionArgument(node)
	) {
		return `(${text})`;
	}

	return text;
}

function getFixTarget({
	callExpression,
	parent,
	expression,
	isAwaited,
	isReject,
	context,
}) {
	if (isAwaited && !isReject) {
		return getParenthesizedRange(callExpression, context);
	}

	if (isReject && parent.type === 'YieldExpression') {
		return getParenthesizedRange(parent, context);
	}

	if (parent.type === 'ArrowFunctionExpression') {
		// A block body cannot keep the parentheses around the original expression body.
		return isReject || callExpression.arguments.length === 0 ? getParenthesizedRange(expression, context) : callExpression;
	}

	return parent;
}

function fix(callExpression, isInTryStatement, context) {
	if (callExpression.arguments.length > 1) {
		return;
	}

	const {callee, arguments: callArguments} = callExpression;
	const {expression, parent, isAwaited} = getCallExpressionInfo(callExpression);
	const [errorOrValue] = callArguments;

	if (errorOrValue?.type === 'SpreadElement') {
		return;
	}

	const isReject = callee.property.name === 'reject';
	const isYieldExpression = parent.type === 'YieldExpression';
	if (
		isReject
		&& (
			isInTryStatement
			|| (isYieldExpression && parent.parent.type !== 'ExpressionStatement')
		)
	) {
		return;
	}

	const fixTarget = getFixTarget({
		callExpression,
		parent,
		expression,
		isAwaited,
		isReject,
		context,
	});
	if (wouldRemoveComments(context, fixTarget, errorOrValue ? [errorOrValue] : [])) {
		return;
	}

	return function (fixer) {
		const isArrowFunctionBody = parent.type === 'ArrowFunctionExpression';

		let text = errorOrValue ? getCallArgumentText(errorOrValue, context) : '';

		if (isReject) {
			// `return Promise.reject()` -> `throw undefined`
			text ||= getUndefinedText(callExpression, context);
			text = `throw ${text}`;

			if (isYieldExpression) {
				return fixer.replaceTextRange(
					getParenthesizedRange(parent, context),
					text,
				);
			}

			text += ';';

			// `=> Promise.reject(error)` -> `=> { throw error; }`
			if (isArrowFunctionBody) {
				text = `{ ${text} }`;
				return fixer.replaceTextRange(
					getParenthesizedRange(expression, context),
					text,
				);
			}
		} else {
			if (isAwaited) {
				return [
					fixer.replaceTextRange(
						fixTarget,
						errorOrValue ? getAwaitedResolveArgumentText(errorOrValue, context) : getUndefinedText(callExpression, context),
					),
					fixSpaceAroundKeyword(fixer, callExpression, context),
				];
			}

			if (isYieldExpression) {
				text = `yield${text ? ' ' : ''}${text}`;
			} else if (parent.type === 'ReturnStatement') {
				text = `return${text ? ' ' : ''}${text};`;
			} else {
				// `=> Promise.resolve()` -> `=> {}`
				if (!errorOrValue) {
					return fixer.replaceTextRange(fixTarget, '{}');
				}

				text = getConciseArrowBodyText(errorOrValue, context);
			}
		}

		return fixer.replaceText(
			isArrowFunctionBody ? callExpression : parent,
			text,
		);
	};
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('CallExpression', callExpression => {
		const {expression, parent} = getCallExpressionInfo(callExpression);

		if (!(
			isMethodCall(callExpression, {
				object: 'Promise',
				methods: ['resolve', 'reject'],
				optionalCall: false,
				optionalMember: false,
			})
			&& (
				(
					parent.type === 'ArrowFunctionExpression'
					&& parent.body === expression
				)
				|| (
					parent.type === 'ReturnStatement'
					&& parent.argument === expression
				)
				|| (
					parent.type === 'YieldExpression'
					&& !parent.delegate && parent.argument === expression
				)
			)
		)) {
			return;
		}

		const {functionNode, isInTryStatement} = getFunctionNode(callExpression);
		// A synchronous generator callback returns an iterator, whose yielded and returned values are not adopted by the promise.
		if (!functionNode || !(functionNode.async || (!functionNode.generator && isPromiseCallback(functionNode)))) {
			return;
		}

		return createProblem(
			callExpression,
			fix(callExpression, isInTryStatement, context),
		);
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
			description: 'Disallow returning/yielding `Promise.resolve/reject()` in async functions or promise callbacks',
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
