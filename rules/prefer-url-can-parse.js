import {findVariable, hasSideEffect} from '@eslint-community/eslint-utils';
import {
	isNewExpression,
	isBooleanLiteral,
} from './ast/index.js';
import {
	containsNode,
	getCallArgumentText,
	getCommentSafeProblem,
	getConstVariableDeclarator,
	isGlobalIdentifier,
	isSameIdentifier,
	isTypeOnlyDefinition,
	unwrapChainAndTypeScriptExpression,
} from './utils/index.js';

const MESSAGE_ID = 'prefer-url-can-parse';
const messages = {
	[MESSAGE_ID]: 'Prefer `URL.canParse()` over constructing a `URL` in a try/catch for validation.',
};

const urlImportSources = new Set([
	'node:url',
	'url',
]);

const isAmbientDeclaration = definition =>
	definition.type === 'Variable'
	&& definition.parent?.declare === true;

const isErasedDefinition = definition =>
	isTypeOnlyDefinition(definition)
	|| isAmbientDeclaration(definition);

const isGlobalOrErasedIdentifier = (node, context, name) => {
	if (
		node.type !== 'Identifier'
		|| node.name !== name
	) {
		return false;
	}

	if (isGlobalIdentifier(node, context)) {
		return true;
	}

	const variable = findVariable(context.sourceCode.getScope(node), node);
	return variable?.defs.length > 0
		&& variable.defs.every(definition => isErasedDefinition(definition));
};

const isUrlImport = definition => {
	if (definition.type !== 'ImportBinding') {
		return false;
	}

	const {node, parent} = definition;
	return urlImportSources.has(parent.source.value)
		&& parent.importKind !== 'type'
		&& node.type === 'ImportSpecifier'
		&& node.importKind !== 'type'
		&& node.imported.type === 'Identifier'
		&& node.imported.name === 'URL';
};

const isUrlConstructor = (node, context) => {
	if (node.type !== 'Identifier') {
		return false;
	}

	if (isGlobalOrErasedIdentifier(node, context, 'URL')) {
		return true;
	}

	const variable = findVariable(context.sourceCode.getScope(node), node);
	return variable?.defs.some(definition => isUrlImport(definition)) ?? false;
};

const isGlobalSymbolExpression = (node, context) => {
	node = unwrapChainAndTypeScriptExpression(node);

	if (node.type === 'CallExpression') {
		node = unwrapChainAndTypeScriptExpression(node.callee);
		if (isGlobalOrErasedIdentifier(node, context, 'Symbol')) {
			return true;
		}
	}

	return node.type === 'MemberExpression'
		&& isGlobalOrErasedIdentifier(unwrapChainAndTypeScriptExpression(node.object), context, 'Symbol');
};

// `canParse()` still throws if string coercion fails before URL parsing.
const hasPotentiallyThrowingCoercion = (node, context) => {
	node = unwrapChainAndTypeScriptExpression(node);
	return node.type === 'ObjectExpression'
		|| node.type === 'ClassExpression'
		|| isGlobalSymbolExpression(node, context);
};

function getCoercedValue(node) {
	node = unwrapChainAndTypeScriptExpression(node);
	while (node.type === 'SequenceExpression') {
		node = unwrapChainAndTypeScriptExpression(node.expressions.at(-1));
	}

	return node;
}

function hasUnsafeConstInitializer(node, context) {
	const visited = new Set();
	let declarator = getConstVariableDeclarator(getCoercedValue(node), context);
	while (declarator) {
		// A loop binding or ambient declaration without an initializer does not establish that coercion is safe.
		if (!declarator.init || visited.has(declarator)) {
			return true;
		}

		const value = getCoercedValue(declarator.init);
		// Stringifying an array also coerces its elements. Do not follow arrays through bindings.
		if (value.type === 'ArrayExpression' || hasPotentiallyThrowingCoercion(value, context)) {
			return true;
		}

		visited.add(declarator);
		declarator = getConstVariableDeclarator(value, context);
	}

	return false;
}

const isUnsafeUrlArgumentNode = (node, argument, context) =>
	hasPotentiallyThrowingCoercion(node, context)
	// An argument or array element is coerced. A property receiver need not be.
	|| ((node === argument || node.parent.type === 'ArrayExpression') && hasUnsafeConstInitializer(node, context))
	|| node.type === 'TaggedTemplateExpression'
	|| (node.type === 'TemplateLiteral' && node.expressions.length > 0);

const hasUnsafeUrlArgument = (newUrlExpression, context) =>
	newUrlExpression.arguments.some(argument =>
		containsNode(argument, context, node => isUnsafeUrlArgumentNode(node, argument, context))
		|| hasSideEffect(argument, context.sourceCode, {considerImplicitTypeConversion: true}),
	);

const getNewUrlExpression = statement => {
	if (
		statement?.type !== 'ExpressionStatement'
		|| !isNewExpression(statement.expression, {
			minimumArguments: 1,
			maximumArguments: 2,
		})
	) {
		return;
	}

	return statement.expression;
};

const getBooleanReturnValue = statement => {
	if (
		statement?.type !== 'ReturnStatement'
		|| !isBooleanLiteral(statement.argument)
	) {
		return;
	}

	return statement.argument.value;
};

const getBooleanAssignment = statement => {
	if (
		statement?.type !== 'ExpressionStatement'
		|| statement.expression.type !== 'AssignmentExpression'
		|| statement.expression.operator !== '='
		|| statement.expression.left.type !== 'Identifier'
		|| !isBooleanLiteral(statement.expression.right)
	) {
		return;
	}

	return statement.expression;
};

const isSameAssignmentTarget = (tryAssignment, catchAssignment, context) => {
	if (!isSameIdentifier(tryAssignment.left, catchAssignment.left)) {
		return false;
	}

	const tryVariable = findVariable(context.sourceCode.getScope(tryAssignment.left), tryAssignment.left);
	const catchVariable = findVariable(context.sourceCode.getScope(catchAssignment.left), catchAssignment.left);
	return tryVariable ? tryVariable === catchVariable : !catchVariable;
};

const getUrlCanParseText = (newUrlExpression, negate, context) => {
	const {sourceCode} = context;
	const argumentsText = newUrlExpression.arguments.map(node => getCallArgumentText(node, context)).join(', ');
	const text = `${sourceCode.getText(newUrlExpression.callee)}.canParse(${argumentsText})`;
	return negate ? `!${text}` : text;
};

const createReturnProblem = (tryStatement, newUrlExpression, context) => {
	const [, returnStatement] = tryStatement.block.body;
	const [catchStatement] = tryStatement.handler.body.body;
	const tryValue = getBooleanReturnValue(returnStatement);
	const catchValue = getBooleanReturnValue(catchStatement);

	if (
		typeof tryValue !== 'boolean'
		|| typeof catchValue !== 'boolean'
		|| tryValue === catchValue
	) {
		return;
	}

	const replacement = `return ${getUrlCanParseText(newUrlExpression, !tryValue, context)};`;
	return getCommentSafeProblem(context, {
		node: tryStatement,
		messageId: MESSAGE_ID,
		fix: fixer => fixer.replaceText(tryStatement, replacement),
	});
};

const createAssignmentProblem = (tryStatement, newUrlExpression, context) => {
	const [, tryAssignmentStatement] = tryStatement.block.body;
	const [catchAssignmentStatement] = tryStatement.handler.body.body;
	const tryAssignment = getBooleanAssignment(tryAssignmentStatement);
	const catchAssignment = getBooleanAssignment(catchAssignmentStatement);

	if (
		!tryAssignment
		|| !catchAssignment
		|| !isSameAssignmentTarget(tryAssignment, catchAssignment, context)
		|| tryAssignment.right.value === catchAssignment.right.value
	) {
		return;
	}

	const canParseText = getUrlCanParseText(newUrlExpression, !tryAssignment.right.value, context);
	const replacementRange = context.sourceCode.getRange(tryStatement);

	const replacement = `${tryAssignment.left.name} = ${canParseText};`;

	return getCommentSafeProblem(context, {
		node: tryStatement,
		messageId: MESSAGE_ID,
		fix: fixer => fixer.replaceTextRange(replacementRange, replacement),
	});
};

const createProblem = (tryStatement, context) => {
	if (
		!tryStatement.handler
		|| (tryStatement.handler.param && tryStatement.handler.param.type !== 'Identifier')
		|| tryStatement.finalizer
		|| tryStatement.block.body.length !== 2
		|| tryStatement.handler.body.body.length !== 1
	) {
		return;
	}

	const [newUrlStatement] = tryStatement.block.body;
	const newUrlExpression = getNewUrlExpression(newUrlStatement);
	if (
		!newUrlExpression
		|| !isUrlConstructor(newUrlExpression.callee, context)
		|| hasUnsafeUrlArgument(newUrlExpression, context)
	) {
		return;
	}

	return createReturnProblem(tryStatement, newUrlExpression, context)
		?? createAssignmentProblem(tryStatement, newUrlExpression, context);
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('TryStatement', tryStatement => createProblem(tryStatement, context));
};

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Prefer `URL.canParse()` over constructing a `URL` in a try/catch for validation.',
			recommended: 'unopinionated',
		},
		fixable: 'code',
		schema: [],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
