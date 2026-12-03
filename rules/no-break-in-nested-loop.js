import {isFunction, isLoop, loopTypes} from './ast/index.js';

const MESSAGE_ID = 'no-break-in-nested-loop';
const SWITCH_CONTINUE_MESSAGE_ID = 'switch-continue';
const messages = {
	[MESSAGE_ID]: 'Move this nested loop or switch into a function instead of using `{{keyword}}` here.',
	[SWITCH_CONTINUE_MESSAGE_ID]: 'An unlabeled `continue` inside a `switch` continues the surrounding loop, not the next `case`. Use a labeled `continue` if that is intentional.',
};

const controlFlowNodeTypes = new Set([
	...loopTypes,
	'SwitchStatement',
]);

const getKeyword = node => node.type === 'BreakStatement' ? 'break' : 'continue';
const isControlFlowNode = node => controlFlowNodeTypes.has(node.type);

function getNestedControlFlowMessageId(node, sourceCode) {
	if (node.label) {
		return;
	}

	let innermost;
	for (const ancestor of sourceCode.getAncestors(node).toReversed()) {
		if (isFunction(ancestor)) {
			return;
		}

		if (!isControlFlowNode(ancestor)) {
			continue;
		}

		// A loop enclosing the innermost loop or switch makes the `break` or `continue` nested.
		if (innermost && isLoop(ancestor)) {
			// An unlabeled `continue` from a switch targets the enclosing loop.
			return node.type === 'ContinueStatement' && innermost.type === 'SwitchStatement' ? SWITCH_CONTINUE_MESSAGE_ID : MESSAGE_ID;
		}

		innermost ??= ancestor;
	}
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {sourceCode} = context;
	const {checkContinue} = context.options[0];

	context.on([
		'BreakStatement',
		'ContinueStatement',
	], node => {
		if (node.type === 'ContinueStatement' && !checkContinue) {
			return;
		}

		const messageId = getNestedControlFlowMessageId(node, sourceCode);
		if (!messageId) {
			return;
		}

		return {
			node,
			messageId,
			data: messageId === MESSAGE_ID ? {keyword: getKeyword(node)} : undefined,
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
			description: 'Disallow `break` and optionally `continue` in nested loops and switches inside loops.',
			recommended: true,
		},
		schema: [{
			type: 'object',
			additionalProperties: false,
			properties: {
				checkContinue: {
					type: 'boolean',
					description: 'Whether to also check unlabeled `continue` statements in nested loops and switches inside loops.',
				},
			},
		}],
		defaultOptions: [{checkContinue: false}],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
