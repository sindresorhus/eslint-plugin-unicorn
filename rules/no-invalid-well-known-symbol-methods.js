import {getPropertyName} from '@eslint-community/eslint-utils';
import {getStaticStringValue, isMemberExpression} from './ast/index.js';
import {escapeString, getStaticValueForControlFlow, isPromiseType} from './utils/index.js';

const MESSAGE_ID_ASYNC_DISPOSE = 'no-invalid-well-known-symbol-methods/async-dispose';
const MESSAGE_ID_DISPOSE_GENERATOR = 'no-invalid-well-known-symbol-methods/dispose-generator';
const MESSAGE_ID_SYNC_ITERATOR = 'no-invalid-well-known-symbol-methods/sync-iterator';
const MESSAGE_ID_ASYNC_ITERATOR = 'no-invalid-well-known-symbol-methods/async-iterator';
const MESSAGE_ID_SUGGESTION = 'no-invalid-well-known-symbol-methods/suggestion';

const messages = {
	[MESSAGE_ID_ASYNC_DISPOSE]: '`Symbol.dispose` must not return a Promise. Use `Symbol.asyncDispose` instead.',
	[MESSAGE_ID_DISPOSE_GENERATOR]: '`Symbol.dispose` must not be a generator. Use a normal method for synchronous disposal or `Symbol.asyncDispose` for asynchronous disposal.',
	[MESSAGE_ID_SYNC_ITERATOR]: '`Symbol.iterator` must return a sync iterator. Use `Symbol.asyncIterator` for async iterators.',
	[MESSAGE_ID_ASYNC_ITERATOR]: '`Symbol.asyncIterator` must return an async iterator directly. Use an async generator or return the iterator synchronously.',
	[MESSAGE_ID_SUGGESTION]: 'Use `Symbol.{{replacement}}` instead.',
};

const promiseTypeNames = new Set(['Promise', 'PromiseLike']);
const checkedSymbolNames = new Set(['dispose', 'iterator', 'asyncIterator']);

function getWellKnownSymbolName({computed, key}) {
	if (computed && isMemberExpression(key, {object: 'Symbol', optional: false})) {
		if (key.computed) {
			return getStaticStringValue(key.property);
		}

		return key.property.type === 'Identifier' ? key.property.name : undefined;
	}
}

// Dot and bracket spelling of the same symbol name resolve to the same key.
function couldMatchSymbolKey(key, names, context) {
	if (isMemberExpression(key, {object: 'Symbol'})) {
		const propertyName = getPropertyName(key, context.sourceCode.getScope(key));
		return typeof propertyName !== 'string' || names.includes(propertyName);
	}

	// An unknown computed key can already hold the same symbol.
	const result = getStaticValueForControlFlow(key, context);
	return !result || names.some(name => result.value === Symbol[name]);
}

function hasPossibleSymbolCollision(member, names, context) {
	const {parent} = member;
	const siblings = parent.type === 'ClassBody' ? parent.body : parent.properties;
	// A spread or computed member can share either key. Renaming could expose a previously overridden member.
	return siblings.some(node =>
		node !== member
		&& (
			node.type === 'SpreadElement'
			|| (node.computed && node.static === member.static && couldMatchSymbolKey(node.key, names, context))
		));
}

function getFunctionNode(member) {
	if (member.kind === 'get' || member.kind === 'set') {
		return;
	}

	return member.value;
}

function isFunctionNode(node) {
	return node?.type === 'FunctionExpression' || node?.type === 'ArrowFunctionExpression';
}

function isPromiseTypeReference(node) {
	return (
		node.type === 'TSTypeReference'
		&& node.typeName.type === 'Identifier'
		&& promiseTypeNames.has(node.typeName.name)
	);
}

function hasPromiseReturnTypeAnnotation(functionNode) {
	const typeNode = functionNode.returnType?.typeAnnotation;
	if (!typeNode) {
		return false;
	}

	return typeNode.type === 'TSUnionType' ? typeNode.types.some(typeNode => isPromiseTypeReference(typeNode)) : isPromiseTypeReference(typeNode);
}

function hasPromiseReturnTypeInformation(functionNode, context) {
	const {parserServices} = context.sourceCode;
	if (!parserServices?.program) {
		return false;
	}

	try {
		const checker = parserServices.program.getTypeChecker();
		const typeScriptNode = parserServices.esTreeNodeToTSNodeMap.get(functionNode);
		const signature = checker.getSignatureFromDeclaration(typeScriptNode);
		return isPromiseType(checker.getReturnTypeOfSignature(signature), checker) === true;
		// Defensive: the type checker throws for a node that the TypeScript program does not map, which the supported parsers do not produce.
		/* node:coverage ignore next 3 */
	} catch {
		return false;
	}
}

const hasPromiseReturnType = (functionNode, context) =>
	hasPromiseReturnTypeAnnotation(functionNode)
	|| hasPromiseReturnTypeInformation(functionNode, context);

const replaceSymbolName = (fixer, {key}, name) => fixer.replaceText(key.property, key.computed ? escapeString(name) : name);

function getReplacementSuggestion(member, replacement) {
	return {
		messageId: MESSAGE_ID_SUGGESTION,
		data: {replacement},
		fix: fixer => replaceSymbolName(fixer, member, replacement),
	};
}

function getProblem(member, context) {
	const symbolName = getWellKnownSymbolName(member);
	if (!checkedSymbolNames.has(symbolName)) {
		return;
	}

	const functionNode = getFunctionNode(member);
	if (!isFunctionNode(functionNode)) {
		return;
	}

	if (
		symbolName === 'dispose'
		&& functionNode.generator
	) {
		return {
			node: member.key,
			messageId: MESSAGE_ID_DISPOSE_GENERATOR,
		};
	}

	const returnsPromise = !functionNode.async && hasPromiseReturnType(functionNode, context);

	if (
		symbolName === 'dispose'
		&& (functionNode.async || returnsPromise)
	) {
		const problem = {
			node: member.key,
			messageId: MESSAGE_ID_ASYNC_DISPOSE,
		};

		if (!hasPossibleSymbolCollision(member, [symbolName, 'asyncDispose'], context)) {
			problem.fix = fixer => replaceSymbolName(fixer, member, 'asyncDispose');
		}

		return problem;
	}

	if (
		symbolName === 'iterator'
		&& (functionNode.async || returnsPromise)
	) {
		const problem = {
			node: member.key,
			messageId: MESSAGE_ID_SYNC_ITERATOR,
		};

		if (functionNode.generator && !hasPossibleSymbolCollision(member, [symbolName, 'asyncIterator'], context)) {
			problem.suggest = [
				getReplacementSuggestion(member, 'asyncIterator'),
			];
		}

		return problem;
	}

	if (
		symbolName === 'asyncIterator'
		&& !functionNode.generator
		&& (functionNode.async || returnsPromise)
	) {
		return {
			node: member.key,
			messageId: MESSAGE_ID_ASYNC_ITERATOR,
		};
	}
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('MethodDefinition', node => getProblem(node, context));
	context.on('Property', node => getProblem(node, context));
	context.on('PropertyDefinition', node => getProblem(node, context));
};

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'problem',
		docs: {
			description: 'Disallow invalid implementations of well-known symbol methods.',
			recommended: 'unopinionated',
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
