import {
	getIdentifierReference,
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

function getPreviousMessageAssignmentTarget(node, receiverName, context) {
	const {parent} = node;
	const statements = parent.type === 'SwitchCase' ? parent.consequent : parent.body;
	if (!Array.isArray(statements)) {
		return;
	}

	for (let index = statements.indexOf(node) - 1; index >= 0; index--) {
		const statement = statements[index];
		if (controlTransferStatementTypes.has(statement.type)) {
			break;
		}

		if (statement.type !== 'ExpressionStatement') {
			continue;
		}

		const assignment = unwrapTypeScriptExpression(statement.expression);
		if (assignment.type !== 'AssignmentExpression') {
			continue;
		}

		const target = unwrapTypeScriptExpression(assignment.left);
		if (target.type !== 'MemberExpression') {
			continue;
		}

		const receiver = unwrapTypeScriptExpression(target.object);
		if (
			receiver.type === 'Identifier'
			&& receiver.name === receiverName
			&& getStaticPropertyName(target, context) === 'message'
		) {
			return target;
		}
	}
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

		const target = getPreviousMessageAssignmentTarget(node, argument.name, context);
		if (!target) {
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
