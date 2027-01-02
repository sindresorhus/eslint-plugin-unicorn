import {
	getIdentifierReference,
	getOnlyExpression,
	getStaticPropertyName,
	isLeftHandSide,
	unwrapTypeScriptExpression,
} from './utils/index.js';

const MESSAGE_ID = 'no-caught-error-message-rewrite';
const messages = {
	[MESSAGE_ID]: 'Avoid rewriting the message of a caught error before rethrowing it.',
};

const controlTransferStatementTypes = new Set([
	'BreakStatement',
	'ContinueStatement',
	'ReturnStatement',
	'ThrowStatement',
]);

function getMessageAssignmentTarget(expression, variable, context) {
	const assignment = unwrapTypeScriptExpression(expression);
	if (assignment?.type !== 'AssignmentExpression') {
		return;
	}

	const target = unwrapTypeScriptExpression(assignment.left);
	if (target.type !== 'MemberExpression') {
		return;
	}

	const receiver = unwrapTypeScriptExpression(target.object);
	if (receiver.type !== 'Identifier' || getStaticPropertyName(target, context) !== 'message') {
		return;
	}

	const scope = context.sourceCode.getScope(receiver);
	if (getIdentifierReference(receiver, scope)?.resolved === variable) {
		return target;
	}
}

function getPreviousMessageAssignmentTargets(node, variable, context) {
	const {parent} = node;
	const statements = parent.type === 'SwitchCase' ? parent.consequent : parent.body;
	if (!Array.isArray(statements)) {
		return [];
	}

	const throwIndex = statements.indexOf(node);
	let target;
	for (let index = 0; index < throwIndex; index++) {
		const statement = statements[index];
		if (controlTransferStatementTypes.has(statement.type)) {
			return [];
		}

		if (statement.type !== 'ExpressionStatement') {
			continue;
		}

		target = getMessageAssignmentTarget(statement.expression, variable, context) ?? target;
	}

	if (target) {
		return [target];
	}

	const previous = statements[throwIndex - 1];
	if (previous?.type !== 'IfStatement') {
		return [];
	}

	return [previous.consequent, previous.alternate]
		.map(branch => getMessageAssignmentTarget(getOnlyExpression(branch), variable, context))
		.filter(Boolean);
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('ThrowStatement', node => {
		const argument = unwrapTypeScriptExpression(node.argument);
		if (argument.type !== 'Identifier') {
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

		return getPreviousMessageAssignmentTargets(node, variable, context)
			.map(target => ({node: target, messageId: MESSAGE_ID}));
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
			// Opt-in because rewriting `message` can add context while preserving the thrown error's identity, type, and fields such as `code`.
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
