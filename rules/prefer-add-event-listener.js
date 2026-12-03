import {
	containsNode,
	getFunctionBodyReturnStatements,
	getFunctionFromIdentifier,
	getMemberExpressionObjectText,
	getParenthesizedRange,
	getStaticValueForControlFlow,
	isImportOf,
	isParenthesized,
	isNodeValueNotFunction,
	isRequireOf,
	isSameReference,
	unwrapTypeScriptExpression,
	wouldRemoveComments,
} from './utils/index.js';
import eventTypes from './shared/dom-events.js';
import {
	isFunction,
	isUndefinedValue,
	isNullLiteral,
} from './ast/index.js';
import {fixSpaceAroundKeyword} from './fix/index.js';

const MESSAGE_ID = 'prefer-add-event-listener';
const messages = {
	[MESSAGE_ID]: 'Prefer `{{replacement}}` over `{{method}}`.{{extra}}',
};
const extraMessages = {
	beforeunload: 'Use `event.preventDefault(); event.returnValue = \'foo\'` to trigger the prompt.',
	message: 'Note that there is difference between `SharedWorker#onmessage` and `SharedWorker#addEventListener(\'message\')`.',
	error: 'Note that there is difference between `{window,element}.onerror` and `{window,element}.addEventListener(\'error\')`.',
};

const getEventMethodName = memberExpression => memberExpression.property.name;
const getEventTypeName = eventMethodName => eventMethodName.slice('on'.length);

const fixCode = (fixer, context, assignmentNode, memberExpression) => {
	const {sourceCode} = context;
	const eventTypeName = getEventTypeName(getEventMethodName(memberExpression));
	const eventObjectCode = getMemberExpressionObjectText(memberExpression.object, context, assignmentNode);

	let fncCode = sourceCode.getText(assignmentNode.right);
	if (isParenthesized(assignmentNode.right, context)) {
		fncCode = `(${fncCode})`;
	}

	const fixedCodeStatement = `${eventObjectCode}.addEventListener('${eventTypeName}', ${fncCode})`;
	return fixer.replaceText(assignmentNode, fixedCodeStatement);
};

const shouldFixBeforeUnload = (assignedExpression, context) => {
	if (
		assignedExpression.type !== 'ArrowFunctionExpression'
		&& assignedExpression.type !== 'FunctionExpression'
	) {
		return false;
	}

	return assignedExpression.body.type === 'BlockStatement'
		&& getFunctionBodyReturnStatements(assignedExpression.body, context.sourceCode.visitorKeys).every(statement => !statement.argument);
};

function handlerCanReturnFalse(assignedExpression, context) {
	const expression = unwrapTypeScriptExpression(assignedExpression);
	const callback = getFunctionFromIdentifier(expression, context) ?? expression;
	if (!isFunction(callback) || callback.async || callback.generator) {
		return false;
	}

	const couldReturnFalse = node => {
		const result = node && getStaticValueForControlFlow(node, context);
		return Boolean(node) && (!result || result.value === false);
	};

	return callback.body.type === 'BlockStatement'
		? getFunctionBodyReturnStatements(callback.body, context.sourceCode.visitorKeys).some(statement => couldReturnFalse(statement.argument))
		: couldReturnFalse(callback.body);
}

// Assigning an `on*` IDL attribute replaces the previous handler, so the rewrite is only safe when nothing else assigns the same receiver and property. Otherwise a later `on* = null` no longer removes the listener the fix added.
const isAssignedMoreThanOnce = (node, memberExpression, context) =>
	// The whole program is scanned, at any nesting depth, since a nested block or function assigns the attribute just as effectively as a sibling statement does. The handler being assigned is searched too, since it runs on every event and can reassign the attribute.
	containsNode(context.sourceCode.ast, context, descendant =>
		descendant.type === 'AssignmentExpression'
		&& descendant !== node
		&& isSameReference(descendant.left, memberExpression));

// `as`, `satisfies` and `!` are erased at compile time, `null as never` still clears the handler
const isClearing = node => {
	node = unwrapTypeScriptExpression(node);
	return isUndefinedValue(node) || isNullLiteral(node);
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const excludedPackages = new Set(context.options[0].excludedPackages);
	const isExcludedImport = node => isImportOf(node, excludedPackages);
	if (context.sourceCode.ast.body.some(node =>
		isExcludedImport(node) || (node.type === 'SvelteScriptElement' && node.body.some(statement => isExcludedImport(statement))))) {
		return;
	}

	// An excluded `require()` only affects assignments visited after the call.
	let sawExcludedRequire = false;
	context.on('CallExpression', node => {
		sawExcludedRequire ||= isRequireOf(node, excludedPackages);
	});

	context.onExit('AssignmentExpression', node => {
		if (sawExcludedRequire) {
			return;
		}

		const {left: memberExpression, right: assignedExpression, operator} = node;

		if (
			memberExpression.type !== 'MemberExpression'
			|| memberExpression.computed
		) {
			return;
		}

		const eventMethodName = getEventMethodName(memberExpression);

		if (!eventMethodName || !eventMethodName.startsWith('on')) {
			return;
		}

		const eventTypeName = getEventTypeName(eventMethodName);

		if (!eventTypes.has(eventTypeName)) {
			return;
		}

		let replacement = 'addEventListener';
		let extra = '';
		let fix;

		if (isClearing(assignedExpression)) {
			replacement = 'removeEventListener';
		} else if (
			eventTypeName === 'beforeunload'
			&& !shouldFixBeforeUnload(assignedExpression, context)
		) {
			extra = extraMessages.beforeunload;
		} else if (eventTypeName === 'message') {
			// Disable `onmessage` fix, see #537
			extra = extraMessages.message;
		} else if (eventTypeName === 'error') {
			// Disable `onerror` fix, see #1493
			extra = extraMessages.error;
		} else if (
			operator === '='
			&& node.parent.type === 'ExpressionStatement'
			&& node.parent.expression === node
			&& !isNodeValueNotFunction(assignedExpression)
			// An IDL event handler can cancel the event by returning false.
			&& !handlerCanReturnFalse(assignedExpression, context)
			// The assignment is rebuilt from two operands, so comments outside the copied ranges would be lost
			&& !wouldRemoveComments(context, node, [getParenthesizedRange(memberExpression.object, context), assignedExpression])
			&& !isAssignedMoreThanOnce(node, memberExpression, context)
		) {
			fix = function * (fixer) {
				yield fixCode(fixer, context, node, memberExpression);
				yield fixSpaceAroundKeyword(fixer, node, context);
			};
		}

		return {
			node: memberExpression.property,
			messageId: MESSAGE_ID,
			data: {
				replacement,
				method: eventMethodName,
				extra: extra ? ` ${extra}` : '',
			},
			fix,
		};
	});
};

const schema = [
	{
		type: 'object',
		additionalProperties: false,
		properties: {
			excludedPackages: {
				type: 'array',
				items: {
					type: 'string',
				},
				uniqueItems: true,
				description: 'Packages to exclude from checking.',
			},
		},
	},
];

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Prefer `.addEventListener()` and `.removeEventListener()` over `on`-functions.',
			recommended: 'unopinionated',
		},
		fixable: 'code',
		schema,
		defaultOptions: [{excludedPackages: ['koa', 'sax']}],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
