import {findVariable, getPropertyName} from '@eslint-community/eslint-utils';
import {isMethodCall, isNonArrowFunction} from '../ast/index.js';
import {
	hasWriteAfterInitialization,
	getConstVariableInitializer,
	getStaticValueForControlFlow,
	isArray,
	isGlobalIdentifier,
	isTypeScriptExpressionWrapper,
} from '../utils/index.js';
import {createTypeCheckers} from '../utils/type-helpers.js';

const iteratorMethods = new Set([
	'entries',
	'keys',
	'values',
]);

const sharedArrayAndIteratorMethods = new Set([
	'filter',
	'flatMap',
	'map',
]);

const iteratorStaticMethods = new Set([
	'concat',
	'from',
	'zip',
	'zipKeyed',
]);

const iteratorTypeNames = new Set([
	'ArrayIterator',
	'Generator',
	'IterableIterator',
	'Iterator',
	'IteratorObject',
	'MapIterator',
	'RegExpStringIterator',
	'SetIterator',
	'StringIterator',
]);

export const {
	isTarget: isIteratorType,
} = createTypeCheckers({
	allowNullishInMixedUnion: true,
	preferTypeReferenceDefinitions: true,
	targetTypeNames: iteratorTypeNames,
});

/**
Check for an argumentless `.toArray()` call with no optional access or call.

@param {unknown} node
@returns {boolean}
*/
export const isToArrayCall = node => isMethodCall(node, {
	method: 'toArray',
	argumentsLength: 0,
	optionalCall: false,
	optionalMember: false,
});

export const unwrapExpression = node => {
	while (
		isTypeScriptExpressionWrapper(node)
		|| node.type === 'ChainExpression'
		|| node.type === 'ParenthesizedExpression'
	) {
		node = node.expression;
	}

	return node;
};

export const getIteratorPropertyName = (node, context) => {
	if (!node.computed) {
		return getPropertyName(node) ?? undefined;
	}

	// Evaluate a constant in its declaration scope, where its references cannot be shadowed by the caller.
	const key = getConstVariableInitializer(node.property, context) ?? node.property;
	return getStaticValueForControlFlow(key, context)?.value;
};

export const isGlobalIteratorReference = (node, context) => {
	node = unwrapExpression(node);

	if (node.type === 'Identifier') {
		return node.name === 'Iterator' && isGlobalIdentifier(node, context);
	}

	if (node.type !== 'MemberExpression') {
		return false;
	}

	const object = unwrapExpression(node.object);

	return object.name === 'globalThis'
		&& isGlobalIdentifier(object, context)
		&& getIteratorPropertyName(node, context) === 'Iterator';
};

export const isIteratorStaticMethod = name => iteratorStaticMethods.has(name);

export const isIteratorFactoryMethod = (name, argumentCount) => name === 'matchAll'
	? argumentCount <= 1
	: argumentCount === 0 && iteratorMethods.has(name);

const isIteratorMethodCall = node =>
	isMethodCall(node, {computed: false})
	&& isIteratorFactoryMethod(getPropertyName(node.callee), node.arguments.length);

export const isIteratorOnlyHelper = name => name === 'take' || name === 'drop';

export const isIteratorHelperMethod = (name, argumentCount) =>
	argumentCount > 0 && (isIteratorOnlyHelper(name) || sharedArrayAndIteratorMethods.has(name));

export const isLazyIteratorHelperCall = (node, context, visitedNodes) =>
	isMethodCall(node, {computed: false})
	&& isIteratorHelperMethod(getPropertyName(node.callee), node.arguments.length)
	&& isIteratorExpression(node.callee.object, context, visitedNodes);

const nonIteratorNodeTypes = new Set([
	'ObjectExpression',
	'ArrayExpression',
	'Literal',
	'TemplateLiteral',
	'FunctionExpression',
	'ArrowFunctionExpression',
	'ClassExpression',
]);

// A literal, a function, a class, or an instance of a local class, is not an `Iterator`
const isKnownNonIteratorValue = (node, context) => {
	node = unwrapExpression(node);

	if (nonIteratorNodeTypes.has(node.type)) {
		return true;
	}

	// `new Vec()` where `Vec` is a local class
	return node.type === 'NewExpression'
		&& node.callee.type === 'Identifier'
		&& (findVariable(context.sourceCode.getScope(node.callee), node.callee)?.defs.some(definition => definition.type === 'ClassName') ?? false);
};

/**
Check if a `.toArray()` receiver is known not to be an `Iterator`. `toArray()` is a very common user-defined method name, so such a receiver must not be treated as one.

The receiver is a literal, a function, a class, or an instance of a local class, or a `const` binding initialized with one, or with a call that returns an array or a string.
*/
export const isKnownNonIterator = (node, context) => {
	if (isKnownNonIteratorValue(node, context)) {
		return true;
	}

	node = unwrapExpression(node);
	if (node.type !== 'Identifier') {
		return false;
	}

	const initializer = getConstVariableInitializer(node, context);
	return Boolean(initializer) && (
		// `const vec = new Vec()` where `Vec` is a local class
		isKnownNonIteratorValue(initializer, context)
		|| isMethodCall(initializer, {
			methods: ['toArray', 'slice', 'concat', 'split'],
			optionalCall: false,
			optionalMember: false,
		})
	);
};

// Only follow plain, unannotated const bindings and unchanged function declarations. Properties, destructuring, mutable bindings, and function return values are intentionally not inferred.
const getImmutableValue = (node, context) => {
	if (node.type !== 'Identifier') {
		return;
	}

	const variable = findVariable(context.sourceCode.getScope(node), node);
	if (
		variable?.defs.length !== 1
		|| hasWriteAfterInitialization(variable)
	) {
		return;
	}

	const [definition] = variable.defs;
	if (definition.type === 'FunctionName' && definition.node.type === 'FunctionDeclaration') {
		return definition.node;
	}

	if (
		definition.type === 'Variable'
		&& definition.parent.kind === 'const'
		&& definition.node.id.type === 'Identifier'
		&& !definition.node.id.typeAnnotation
	) {
		return definition.node.init;
	}
};

export const isIteratorFactory = (node, context) => {
	const visitedNodes = new Set();
	while (node) {
		node = unwrapExpression(node);
		if (node.type === 'MemberExpression') {
			return isGlobalIteratorReference(node.object, context) && isIteratorStaticMethod(getIteratorPropertyName(node, context));
		}

		if (isNonArrowFunction(node)) {
			return node.generator && !node.async;
		}

		if (visitedNodes.has(node)) {
			return false;
		}

		visitedNodes.add(node);
		node = getImmutableValue(node, context);
	}

	return false;
};

const isKnownIteratorTypeExpression = (node, context) => {
	if (isArray(node, context)) {
		return false;
	}

	const targetTypeNames = new Set(iteratorTypeNames);
	for (let scope = context.sourceCode.getScope(node); scope; scope = scope.upper) {
		for (const typeName of targetTypeNames) {
			if (scope.set.get(typeName)?.defs.length > 0) {
				targetTypeNames.delete(typeName);
			}
		}
	}

	return isIteratorType(node, context, {targetTypeNames});
};

export function isIteratorExpression(expression, context, visitedNodes = new Set()) {
	const node = unwrapExpression(expression);
	if (visitedNodes.has(node)) {
		return false;
	}

	visitedNodes.add(node);
	const immutableValue = getImmutableValue(node, context);

	return (
		(node.type === 'CallExpression' && isIteratorFactory(node.callee, context))
		|| isIteratorMethodCall(node)
		|| isLazyIteratorHelperCall(node, context, visitedNodes)
		|| (Boolean(immutableValue) && isIteratorExpression(immutableValue, context, visitedNodes))
		|| isKnownIteratorTypeExpression(expression, context)
	);
}
