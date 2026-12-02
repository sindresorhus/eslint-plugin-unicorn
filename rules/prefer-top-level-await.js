import {findVariable, getFunctionHeadLocation} from '@eslint-community/eslint-utils';
import {isFunction, isMemberExpression, isMethodCall} from './ast/index.js';
import {
	getOutermostChainAndTypeScriptExpression,
	isCallExpressionValueDiscardedWithVoid,
	isKnownNonPromise,
	isLogicalExpression,
	isParenthesized,
	shouldAddParenthesesToAwaitExpressionArgument,
} from './utils/index.js';

const ERROR_PROMISE = 'promise';
const ERROR_IIFE = 'iife';
const ERROR_IDENTIFIER = 'identifier';
const SUGGESTION_ADD_AWAIT = 'add-await';
const messages = {
	[ERROR_PROMISE]: 'Prefer top-level await over using a promise chain.',
	[ERROR_IIFE]: 'Prefer top-level await over an async IIFE.',
	[ERROR_IDENTIFIER]: 'Prefer top-level await over an async function `{{name}}` call.',
	[SUGGESTION_ADD_AWAIT]: 'Insert `await`.',
};

const promisePrototypeMethods = ['then', 'catch', 'finally'];
const isTopLevelCallExpression = node => {
	for (let ancestor = node.parent; ancestor; ancestor = ancestor.parent) {
		if (
			isFunction(ancestor)
			|| ancestor.type === 'ClassDeclaration'
			|| ancestor.type === 'ClassExpression'
		) {
			return false;
		}
	}

	return true;
};

const isPromiseMethodCalleeObject = node => {
	node = getOutermostChainAndTypeScriptExpression(node);
	return node.parent.type === 'MemberExpression'
		&& node.parent.object === node
		&& !node.parent.computed
		&& node.parent.property.type === 'Identifier'
		&& promisePrototypeMethods.includes(node.parent.property.name)
		&& node.parent.parent.type === 'CallExpression'
		&& node.parent.parent.callee === node.parent;
};

const isSchemaIdentifier = node =>
	node.type === 'Identifier'
	&& (
		node.name === 'schema'
		|| node.name.endsWith('Schema')
	);

const allowedSchemaIdentifierMethods = new Set([
	'catch',
	'default',
	'nullable',
	'nullish',
	'optional',
]);

const terminalSchemaMethods = new Set(['parse', 'safeParse', 'spa']);
const promiseLikeSchemaMethods = new Set(['then', 'finally']);
const zodNamespaceProperties = new Set(['coerce']);

const isUnsupportedSchemaProperty = (propertyName, isCalled) =>
	promiseLikeSchemaMethods.has(propertyName)
	|| terminalSchemaMethods.has(propertyName)
	|| propertyName.endsWith('Async')
	|| (isCalled && zodNamespaceProperties.has(propertyName));

const isSchemaCatchObject = node => {
	let expression = node;
	let hasCallExpression = false;
	let hasMemberExpression = false;
	let isCurrentMemberCalled = false;
	let hasUncalledMemberExpression = false;
	let hasCalledMemberExpressionAfterUncalledMemberExpression = false;
	const methodNames = [];
	const uncalledMemberNames = [];

	while (true) {
		if (expression.type === 'ChainExpression') {
			expression = expression.expression;
			continue;
		}

		if (expression.type === 'CallExpression') {
			hasCallExpression = true;
			expression = expression.callee;
			isCurrentMemberCalled = true;
			continue;
		}

		if (expression.type === 'MemberExpression') {
			if (
				expression.computed
				|| expression.property.type !== 'Identifier'
			) {
				return false;
			}

			const propertyName = expression.property.name;
			if (isUnsupportedSchemaProperty(propertyName, isCurrentMemberCalled)) {
				return false;
			}

			hasMemberExpression = true;
			if (!isCurrentMemberCalled) {
				hasUncalledMemberExpression = true;
				uncalledMemberNames.push(propertyName);
			} else if (hasUncalledMemberExpression) {
				hasCalledMemberExpressionAfterUncalledMemberExpression = true;
			}

			methodNames.push(propertyName);
			expression = expression.object;
			isCurrentMemberCalled = false;
			continue;
		}

		break;
	}

	if (
		isSchemaIdentifier(expression)
		&& !hasUncalledMemberExpression
		&& methodNames.every(methodName => allowedSchemaIdentifierMethods.has(methodName))
	) {
		return true;
	}

	return expression.type === 'Identifier'
		&& expression.name === 'z'
		&& hasCallExpression
		&& hasMemberExpression
		&& !hasCalledMemberExpressionAfterUncalledMemberExpression
		&& uncalledMemberNames.every(propertyName => zodNamespaceProperties.has(propertyName));
};

const isNonPromiseCatchObject = node =>
	(node.type === 'Identifier' && node.name === 'Effect')
	|| isSchemaCatchObject(node);

const isAwaitExpressionArgument = node => {
	node = getOutermostChainAndTypeScriptExpression(node);
	return node.parent.type === 'AwaitExpression' && node.parent.argument === node;
};

const isVariableDeclaratorInitializer = node => {
	node = getOutermostChainAndTypeScriptExpression(node);
	return node.parent.type === 'VariableDeclarator' && node.parent.init === node;
};

const isPromiseAssignmentValue = node => {
	node = getOutermostChainAndTypeScriptExpression(node);
	return node.parent.type === 'AssignmentExpression'
		&& node.parent.right === node
		&& ['=', '??=', '||=', '&&='].includes(node.parent.operator);
};

const isArrayElementWrapper = node => (
	(node.parent.type === 'ChainExpression' && node.parent.expression === node)
	|| (
		node.parent.type === 'ConditionalExpression'
		&& (
			node.parent.consequent === node
			|| node.parent.alternate === node
		)
	)
	|| (
		isLogicalExpression(node.parent)
		&& (
			node.parent.right === node
			|| (
				node.parent.left === node
				&& node.parent.operator !== '&&'
			)
		)
	)
);

// `Promise.{all,allSettled,any,race}([foo()])`
const isInPromiseMethods = node => {
	let expression = node;
	while (isArrayElementWrapper(expression)) {
		expression = expression.parent;
	}

	if (
		expression.parent.type !== 'ArrayExpression'
		|| !expression.parent.elements.includes(expression)
	) {
		return false;
	}

	const arrayExpression = expression.parent;
	return isMethodCall(arrayExpression.parent, {
		object: 'Promise',
		methods: ['all', 'allSettled', 'any', 'race'],
		argumentsLength: 1,
	})
	&& arrayExpression.parent.arguments[0] === arrayExpression;
};

const isAsyncIifeCallee = callee =>
	(callee.type === 'FunctionExpression' || callee.type === 'ArrowFunctionExpression')
	&& callee.async
	&& !callee.generator;

// `await` is a unary expression, which the grammar forbids as the left operand of `**`
const isLeftOperandOfExponentiation = (node, context) =>
	node.parent.type === 'BinaryExpression'
	&& node.parent.operator === '**'
	&& node.parent.left === node
	&& !isParenthesized(node, context);

const isChainObject = (node, context) =>
	!isParenthesized(node, context)
	&& (
		(node.parent.type === 'MemberExpression' && node.parent.object === node)
		|| (node.parent.type === 'CallExpression' && node.parent.callee === node)
		|| (node.parent.type === 'TaggedTemplateExpression' && node.parent.tag === node)
	);

const shouldIgnoreCallExpression = node =>
	!isTopLevelCallExpression(node)
	|| isCallExpressionValueDiscardedWithVoid(node)
	|| isPromiseMethodCalleeObject(node)
	|| isAwaitExpressionArgument(node)
	|| isVariableDeclaratorInitializer(node)
	|| isPromiseAssignmentValue(node)
	|| isInPromiseMethods(node);

/**
@param {import('eslint').Rule.RuleContext} context
*/
function create(context) {
	// Use the real file path so processors or code blocks cannot hide file-level opt-outs.
	const filename = context.physicalFilename.toLowerCase();
	if (
		context.languageOptions.sourceType !== 'module'
		|| context.languageOptions.ecmaVersion < 2022
		|| filename.endsWith('.cjs')
		|| filename.endsWith('.cts')
		|| filename.endsWith('.svelte')
	) {
		return;
	}

	context.on('CallExpression', node => {
		if (shouldIgnoreCallExpression(node)) {
			return;
		}

		// Promises
		if (isMemberExpression(node.callee, {
			properties: promisePrototypeMethods,
			computed: false,
		})) {
			if (isKnownNonPromise(node.callee.object, context)) {
				return;
			}

			if (
				node.callee.property.name === 'catch'
				&& isNonPromiseCatchObject(node.callee.object)
			) {
				return;
			}

			return {
				node: node.callee.property,
				messageId: ERROR_PROMISE,
			};
		}

		const {sourceCode} = context;

		// IIFE
		if (isAsyncIifeCallee(node.callee)) {
			return {
				node,
				loc: getFunctionHeadLocation(node.callee, sourceCode),
				messageId: ERROR_IIFE,
			};
		}

		// Identifier
		if (node.callee.type !== 'Identifier') {
			return;
		}

		const variable = findVariable(sourceCode.getScope(node), node.callee);
		if (!variable || variable.defs.length !== 1) {
			return;
		}

		const [definition] = variable.defs;
		// `definition.kind` is populated by espree but is undefined under
		// `@typescript-eslint/parser`, so fall back to `definition.parent.kind`
		// (the enclosing VariableDeclaration) to stay cross-parser. See #2946.
		// All non-`const` kinds (`let`, `var`, `using`, and `await using`) take the else branch and harmlessly bail at the `isFunction` guard below, preserving the rule's intentional const-only behavior.
		const variableKind = definition.type === 'Variable'
			? (definition.kind ?? definition.parent?.kind)
			: undefined;
		const value = variableKind === 'const'
			? definition.node.init
			: definition.node;
		if (
			!value
			|| !(isFunction(value) && !value.generator && value.async)
		) {
			return;
		}

		// `foo()!` and `foo?.()` are still the left operand of `**`
		const expression = getOutermostChainAndTypeScriptExpression(node);
		const problem = {
			node,
			messageId: ERROR_IDENTIFIER,
			data: {name: node.callee.name},
		};

		// `await foo().bar` would await `.bar`, not the promise
		if (isChainObject(expression, context)) {
			return problem;
		}

		return {
			...problem,
			suggest: [
				{
					messageId: SUGGESTION_ADD_AWAIT,
					fix(fixer) {
						const argumentText = sourceCode.getText(expression);
						let text = shouldAddParenthesesToAwaitExpressionArgument(expression)
							? `await (${argumentText})`
							: `await ${argumentText}`;

						if (isLeftOperandOfExponentiation(expression, context)) {
							text = `(${text})`;
						}

						return fixer.replaceText(expression, text);
					},
				},
			],
		};
	});
}

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Prefer top-level await over top-level promises and async function calls.',
			recommended: 'unopinionated',
		},
		hasSuggestions: true,
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
