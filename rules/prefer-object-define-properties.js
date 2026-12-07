import {
	isFunction,
	isMemberExpression,
	isMethodCall,
	isReferenceIdentifier,
} from './ast/index.js';
import {
	getFunctionFromIdentifier,
	getIndentString,
	getIndentUnit,
	getLinebreak,
	getNextNode,
	getParenthesizedText,
	getPreviousNode,
	getStaticValueForControlFlow,
	getVisitorChildNodes,
	hasCommentInRange,
	hasMultilineToken,
	isSameReference,
	isIdentifierName,
	isUnresolvedVariable,
	reindentText,
	unwrapTypeScriptExpression,
} from './utils/index.js';
import {
	getEffectiveProperties,
	getObjectExpression,
	hasIncompatibleDescriptorFields,
} from './shared/property-descriptor.js';

const MESSAGE_ID = 'prefer-object-define-properties';
const messages = {
	[MESSAGE_ID]: 'Prefer `Object.defineProperties()` over multiple `Object.defineProperty()` calls.',
};

// `Object.defineProperties()` converts every descriptor before it defines any property, so a call or a read of the target in a later key or descriptor can see it too early. The first call's key and descriptor run before any property is defined either way. `await` and `yield` let other code run in between, like a call. Function bodies run later, so they are skipped.
const mayObserveTarget = (node, target, sourceCode) => {
	if (isFunction(node)) {
		return false;
	}

	if (
		['CallExpression', 'NewExpression', 'TaggedTemplateExpression', 'AwaitExpression', 'YieldExpression'].includes(node.type)
		|| ((node.type !== 'Identifier' || isReferenceIdentifier(node)) && isSameReference(node, target))
	) {
		return true;
	}

	return getVisitorChildNodes(node, sourceCode.visitorKeys).some(child => mayObserveTarget(child, target, sourceCode));
};

// Evaluating a later descriptor before earlier writes can also change what happens if it throws.
function canEvaluateBeforeWrites(node, context) {
	node = unwrapTypeScriptExpression(node);
	switch (node.type) {
		case 'Identifier': {
			return !isUnresolvedVariable(node, context);
		}

		case 'ObjectExpression': {
			return node.properties.every(property => property.type === 'Property'
				&& !property.computed
				&& property.kind === 'init'
				&& canEvaluateBeforeWrites(property.value, context));
		}

		case 'SequenceExpression': {
			return node.expressions.every(expression => canEvaluateBeforeWrites(expression, context));
		}

		default: {
			return isFunction(node) || getStaticValueForControlFlow(node, context) !== undefined;
		}
	}
}

const isDefinePropertyCall = node =>
	isMethodCall(node, {
		object: 'Object',
		method: 'defineProperty',
		argumentsLength: 3,
		optionalCall: false,
		optionalMember: false,
		computed: false,
	});

function getDefinePropertyCall(expressionStatement) {
	if (expressionStatement?.type !== 'ExpressionStatement') {
		return;
	}

	const {expression} = expressionStatement;
	if (!isDefinePropertyCall(expression)) {
		return;
	}

	return expression;
}

function hasStableTarget(call) {
	const target = unwrapTypeScriptExpression(call.arguments[0]);
	// A class's `prototype` property cannot be reassigned, including from inside its static block.
	return target.type === 'Identifier' || target.type === 'ThisExpression'
		|| (call.parent.parent.type === 'StaticBlock'
			&& isMemberExpression(target, {property: 'prototype', computed: false})
			&& target.object.type === 'ThisExpression');
}

function getStaticPropertyKey(node, context) {
	const result = getStaticValueForControlFlow(node, context);
	if (!result) {
		return;
	}

	const {value} = result;
	// An object key can execute code or throw when converted to a primitive.
	if (value !== null && ['object', 'function'].includes(typeof value)) {
		return;
	}

	return typeof value === 'symbol' ? value : String(value);
}

function getPropertyKeyText(node, context) {
	const nodeText = context.sourceCode.getText(node);

	if (node.type === 'Literal') {
		if (typeof node.value === 'string') {
			if (node.value === '__proto__') {
				return `[${nodeText}]`;
			}

			return isIdentifierName(node.value) ? node.value : nodeText;
		}

		if (typeof node.value === 'number') {
			return nodeText;
		}
	}

	return `[${getParenthesizedText(node, context)}]`;
}

const isArrayIndex = key => /^(?:0|[1-9]\d*)$/.test(key) && Number(key) < (2 ** 32) - 1;

// An object literal iterates array-index keys first in ascending order, then the other strings in insertion order, then the symbols in insertion order. `Object.defineProperty()` calls run in source order, so merging them into one object literal reorders the calls whenever that differs.
const hasReorderedKeys = keys => {
	let previousGroup = 0;
	let previousIndex = -1;

	for (const key of keys) {
		if (typeof key === 'symbol') {
			previousGroup = 2;
			continue;
		}

		if (!isArrayIndex(key)) {
			if (previousGroup > 1) {
				return true;
			}

			previousGroup = 1;
			continue;
		}

		if (previousGroup > 0 || Number(key) < previousIndex) {
			return true;
		}

		previousIndex = Number(key);
	}

	return false;
};

function getDefinePropertiesFix(expressionStatements, calls, context) {
	const {sourceCode} = context;
	const firstExpressionStatement = expressionStatements[0];
	const lastExpressionStatement = expressionStatements.at(-1);
	const indent = getIndentString(firstExpressionStatement, context);
	const indentUnit = getIndentUnit(context);
	const linebreak = getLinebreak(context);
	const propertyIndent = `${indent}${indentUnit}`;
	const targetText = sourceCode.getText(calls[0].arguments[0]);
	const propertiesText = calls.map(call => {
		const propertyKeyText = getPropertyKeyText(call.arguments[1], context);
		const descriptorText = reindentText(getParenthesizedText(call.arguments[2], context), '', indentUnit);

		return `${propertyIndent}${propertyKeyText}: ${descriptorText},`;
	}).join(linebreak);

	return fixer => fixer.replaceTextRange(
		[
			sourceCode.getRange(firstExpressionStatement)[0],
			sourceCode.getRange(lastExpressionStatement)[1],
		],
		`Object.defineProperties(${targetText}, {${linebreak}${propertiesText}${linebreak}${indent}});`,
	);
}

function hasValidDescriptor(call, context) {
	const argument = unwrapTypeScriptExpression(call.arguments[2]);
	const value = argument.type === 'SequenceExpression' ? argument.expressions.at(-1) : argument;
	const descriptor = getObjectExpression(value, false, context);
	const properties = descriptor && getEffectiveProperties(descriptor, false, context);
	if (!properties || hasIncompatibleDescriptorFields(properties)) {
		return false;
	}

	return ['get', 'set'].every(name => {
		const property = properties.get(name);
		if (!property) {
			return true;
		}

		if (property.kind !== 'init') {
			return false;
		}

		const accessor = unwrapTypeScriptExpression(property.value);
		if (isFunction(accessor) || getFunctionFromIdentifier(accessor, context)) {
			return true;
		}

		const result = getStaticValueForControlFlow(accessor, context);
		return result !== undefined && result.value === undefined;
	});
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {sourceCode} = context;

	context.on('ExpressionStatement', expressionStatement => {
		const firstCall = getDefinePropertyCall(expressionStatement);
		if (!firstCall) {
			return;
		}

		const previousCall = getDefinePropertyCall(getPreviousNode(expressionStatement, context));
		if (
			previousCall
			&& isSameReference(previousCall.arguments[0], firstCall.arguments[0])
		) {
			return;
		}

		const expressionStatements = [expressionStatement];
		const calls = [firstCall];

		let nextExpressionStatement = getNextNode(expressionStatement, context);
		while (true) {
			const nextCall = getDefinePropertyCall(nextExpressionStatement);

			if (
				!nextCall
				|| !isSameReference(firstCall.arguments[0], nextCall.arguments[0])
			) {
				break;
			}

			expressionStatements.push(nextExpressionStatement);
			calls.push(nextCall);
			nextExpressionStatement = getNextNode(nextExpressionStatement, context);
		}

		if (calls.length < 2) {
			return;
		}

		const problem = {
			node: firstCall.callee.property,
			messageId: MESSAGE_ID,
		};

		const range = [
			sourceCode.getRange(expressionStatements[0])[0],
			sourceCode.getRange(expressionStatements.at(-1))[1],
		];
		const keys = calls.map(call => getStaticPropertyKey(call.arguments[1], context));
		const {size: uniqueKeyCount} = new Set(keys);

		if (
			// An earlier write can redirect a later member-expression target.
			calls.every(call => hasStableTarget(call))
			// Static keys let us check for collisions and safely evaluate later keys before the first write.
			&& keys.every(key => key !== undefined)
			&& uniqueKeyCount === keys.length
			&& !hasCommentInRange(context, range)
			// Reindenting a line inside a template literal, line-continued string or JSX attribute would change its value. Comments already block the fix.
			&& calls.every(call => !hasMultilineToken(call.arguments[2], context))
			// A later invalid descriptor would prevent earlier properties from being defined.
			&& calls.every(call => hasValidDescriptor(call, context))
			&& !hasReorderedKeys(keys)
			// The first descriptor must also be safe: it could change the target of a later call.
			&& calls.every(call => canEvaluateBeforeWrites(call.arguments[2], context))
			&& calls.slice(1).every(call => !mayObserveTarget(call.arguments[2], firstCall.arguments[0], sourceCode))
		) {
			problem.fix = getDefinePropertiesFix(expressionStatements, calls, context);
		}

		return problem;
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
			description: 'Prefer `Object.defineProperties()` over multiple `Object.defineProperty()` calls.',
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
