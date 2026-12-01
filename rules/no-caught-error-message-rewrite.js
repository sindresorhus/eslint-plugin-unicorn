import {
	getIdentifierReference,
	getPreviousNode,
	getStaticPropertyName,
	isLeftHandSide,
	unwrapTypeScriptExpression,
} from './utils/index.js';

const MESSAGE_ID = 'no-caught-error-message-rewrite';
const messages = {
	[MESSAGE_ID]: 'Avoid rewriting the message of a caught error before rethrowing it.',
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('ThrowStatement', node => {
		const argument = unwrapTypeScriptExpression(node.argument);
		if (argument.type !== 'Identifier') {
			return;
		}

		const previous = getPreviousNode(node, context);
		if (previous?.type !== 'ExpressionStatement') {
			return;
		}

		const assignment = unwrapTypeScriptExpression(previous.expression);
		if (assignment.type !== 'AssignmentExpression') {
			return;
		}

		const target = unwrapTypeScriptExpression(assignment.left);
		if (target.type !== 'MemberExpression') {
			return;
		}

		const receiver = unwrapTypeScriptExpression(target.object);
		if (
			receiver.type !== 'Identifier'
			|| receiver.name !== argument.name
			|| getStaticPropertyName(target, context) !== 'message'
		) {
			return;
		}

		const scope = context.sourceCode.getScope(argument);
		const variable = getIdentifierReference(argument, scope)?.resolved;
		const definition = variable?.defs[0];
		if (
			definition?.type !== 'CatchClause'
			|| definition.node.param.type !== 'Identifier'
			|| variable.scope.variableScope !== scope.variableScope
			// The TypeScript scope manager can record wrapped assignment targets as reads.
			|| variable.references.some(reference => reference.isWrite() || isLeftHandSide(reference.identifier))
		) {
			return;
		}

		return {
			node: target,
			messageId: MESSAGE_ID,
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
			description: 'Disallow rewriting the message of a caught error before rethrowing it.',
			recommended: false,
		},
		schema: [],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
