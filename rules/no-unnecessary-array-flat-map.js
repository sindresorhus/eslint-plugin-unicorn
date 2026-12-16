import {hasSideEffect} from '@eslint-community/eslint-utils';
import {isEmptyArrayExpression, isMethodCall} from './ast/index.js';
import {
	getIteratorPropertyName,
	isGlobalIteratorReference,
	isIteratorFactory,
	isIteratorFactoryMethod,
	isIteratorHelperMethod,
	isIteratorOnlyHelper,
	isIteratorStaticMethod,
	isIteratorType,
	unwrapExpression,
} from './shared/iterator-helpers.js';
import {
	getConciseArrowBodyText,
	getEnclosingFunction,
	getIndexedCollectionType,
	getJSDocumentReturnType,
	getOutermostChainAndTypeScriptExpression,
	getParenthesizedRange,
	getParenthesizedText,
	getUnmodifiedLetInitializer,
	getVariableInitializer,
	hasCustomMethodSignatures,
	hasJavaScriptTypeChecking,
	hasJSDocumentExpressionType,
	hasTypeArguments,
	hasTypeScriptSvelteScript,
	isParenthesized,
	isSameIdentifier,
	isTemplateLiteralType,
	isTypeScriptFile,
	isUniqueSymbolType,
	wouldRemoveComments,
} from './utils/index.js';
import {
	createTypeCheckers,
	nonTarget,
	target,
	unknown,
} from './utils/type-helpers.js';

const MESSAGE_ID = 'no-unnecessary-array-flat-map';
const SUGGESTION_ID_FILTER_MAP = 'no-unnecessary-array-flat-map/filter-map-suggestion';
const MESSAGE_ID_ARRAY_WRAPPER = 'no-unnecessary-array-flat-map/array-wrapper';
const SUGGESTION_ID_ARRAY_WRAPPER = 'no-unnecessary-array-flat-map/array-wrapper-suggestion';

const messages = {
	[MESSAGE_ID]: 'Prefer `.{{method}}(…)` over `.flatMap(…)` for this single-item array callback.',
	[SUGGESTION_ID_FILTER_MAP]: 'Replace `.flatMap(…)` with `.filter(…).map(…)`.',
	[MESSAGE_ID_ARRAY_WRAPPER]: 'Wrapping this value in an array is unnecessary.',
	[SUGGESTION_ID_ARRAY_WRAPPER]: 'Remove the array wrapper.',
};

const nonArrayExpressionTypes = new Set([
	'Literal',
	'ObjectExpression',
	'FunctionExpression',
	'ArrowFunctionExpression',
	'ClassExpression',
	'TemplateLiteral',
	'UnaryExpression',
	'BinaryExpression',
	'UpdateExpression',
]);

const primitiveTypeAnnotations = new Set([
	'TSBigIntKeyword',
	'TSBooleanKeyword',
	'TSNullKeyword',
	'TSNumberKeyword',
	'TSStringKeyword',
	'TSSymbolKeyword',
	'TSUndefinedKeyword',
	'TSLiteralType',
]);

const primitiveTypeNames = new Set(['bigint', 'boolean', 'false', 'number', 'string', 'symbol', 'true']);

const {isTarget: isNonArrayValue} = createTypeCheckers({
	checkClassHeritage: false,
	allowNullishInMixedUnion: true,
	targetTypeNames: new Set(),
	// A built-in constructor creates a collection, but its structural type alone does not rule out an array.
	targetConstructorNames: ['Map', 'Set', 'WeakMap', 'WeakSet'],
	isTargetNode: node => nonArrayExpressionTypes.has(node.type),
	isTargetTypeAnnotation: node => primitiveTypeAnnotations.has(node?.type),
	isTargetType: type => type.isLiteral()
		|| primitiveTypeNames.has(type.intrinsicName)
		|| isTemplateLiteralType(type)
		|| isUniqueSymbolType(type),
	getStaticType: value => value === null || typeof value !== 'object' ? target : unknown,
});

const isFilterCallExpression = node => isMethodCall(node, {
	method: 'filter',
	argumentsLength: 1,
	optionalCall: false,
	optionalMember: false,
	computed: false,
});

const receiverTypeOptions = {
	allowNullishInMixedUnion: true,
	treatMixedUnionAsNonTarget: true,
};

const typeCheckedReceiverOptions = {
	...receiverTypeOptions,
	useTypeInformationOnly: true,
};

const getReceiverType = (node, context) => {
	// Use the type at this call site, after narrowing and declaration merging.
	const type = getIndexedCollectionType(node, context, typeCheckedReceiverOptions);
	if (type !== unknown) {
		return type;
	}

	const inferredType = getIndexedCollectionType(node, context, receiverTypeOptions);
	return inferredType === unknown ? getIndexedCollectionType(getUnmodifiedLetInitializer(node, context), context, receiverTypeOptions) : inferredType;
};

const isTypeScriptVueSfc = sourceCode => {
	const documentFragment = sourceCode.parserServices.getDocumentFragment?.();
	return documentFragment?.children.some(node =>
		node.type === 'VElement'
		&& node.name === 'script'
		&& node.startTag.attributes.some(attribute =>
			!attribute.directive
			&& attribute.key.name === 'lang'
			&& (attribute.value?.value === 'ts' || attribute.value?.value === 'tsx'),
		),
	) ?? false;
};

const isSimpleSingleParameterArrowCallback = node =>
	node.type === 'ArrowFunctionExpression'
	&& !node.typeParameters
	&& node.params.length === 1
	&& node.params[0].type === 'Identifier'
	&& !node.params[0].optional;

const hasExplicitCallbackType = (callback, context, isTypeScript) =>
	Boolean(callback.returnType)
	|| (!isTypeScript && (Boolean(getJSDocumentReturnType(callback, context)) || hasJSDocumentExpressionType(callback, context)));

function getReturningFunction(node, context, isTypeScript) {
	while (true) {
		if (!isTypeScript && hasJSDocumentExpressionType(node, context)) {
			return;
		}

		const {parent} = node;
		if (parent.type === 'ReturnStatement') {
			return getEnclosingFunction(parent);
		}

		if (parent.type === 'ArrowFunctionExpression' && parent.body === node) {
			return parent;
		}

		if (parent.type !== 'ConditionalExpression' || parent.test === node) {
			return;
		}

		node = parent;
	}
}

function getProblemForSingleItemFlatMap(flatMapCallExpression, arrayExpression, context) {
	const filterCallExpression = flatMapCallExpression.callee.object;
	const [element] = arrayExpression.elements;
	const problem = {
		node: flatMapCallExpression.callee.property,
		messageId: MESSAGE_ID,
		data: {method: 'map'},
	};

	if (
		!isFilterCallExpression(filterCallExpression)
		|| hasTypeArguments(filterCallExpression)
		|| hasTypeArguments(flatMapCallExpression)
		|| wouldRemoveComments(context, arrayExpression, [getParenthesizedRange(element, context)])
	) {
		return problem;
	}

	return {
		...problem,
		* fix(fixer) {
			yield fixer.replaceText(flatMapCallExpression.callee.property, 'map');
			yield fixer.replaceText(arrayExpression, getConciseArrowBodyText(element, context));
		},
	};
}

function getProblemForConditionalFlatMap(flatMapCallExpression, callback, element, context) {
	const [parameter] = callback.params;
	const {test} = callback.body;
	const needsMap = !isSameIdentifier(element, parameter);
	const problem = {
		node: flatMapCallExpression.callee.property,
		messageId: MESSAGE_ID,
		data: {method: needsMap ? 'filter().map' : 'filter'},
	};

	if (
		hasTypeArguments(flatMapCallExpression)
		|| hasSideEffect(test, context.sourceCode)
		|| (needsMap && (parameter.typeAnnotation || hasSideEffect(element, context.sourceCode)))
		|| wouldRemoveComments(context, callback.body, [
			getParenthesizedRange(test, context),
			needsMap ? getParenthesizedRange(element, context) : element,
		])
	) {
		return problem;
	}

	const fix = function * (fixer) {
		yield fixer.replaceText(flatMapCallExpression.callee.property, 'filter');
		yield fixer.replaceText(callback.body, getConciseArrowBodyText(test, context));
		if (needsMap) {
			const parameterText = context.sourceCode.getText(parameter);
			const elementText = getConciseArrowBodyText(element, context);
			yield fixer.insertTextAfter(flatMapCallExpression, `.map(${parameterText} => ${elementText})`);
		}
	};

	return needsMap
		? {...problem, suggest: [{messageId: SUGGESTION_ID_FILTER_MAP, fix}]}
		: {...problem, fix};
}

// A spread can supply zero arguments.
const getMinimumArgumentCount = node => node.arguments.filter(argument => argument.type !== 'SpreadElement').length;

function getResultExpression(node, context) {
	if (node.type === 'SequenceExpression') {
		return node.expressions.at(-1);
	}

	if (node.type === 'AssignmentExpression' && node.operator === '=') {
		return node.right;
	}

	// An initializer is a possible source even when the binding can be reassigned.
	return getVariableInitializer(node, context);
}

// Follow possible results of the receiver, factory, and constructor expressions without tracking writes.
function * getPossibleValues(root, context, visitedNodes = new Set()) {
	const pending = [root];
	while (pending.length > 0) {
		const expression = pending.pop();
		const node = unwrapExpression(expression);
		if (visitedNodes.has(node)) {
			continue;
		}

		visitedNodes.add(node);
		const resolvedValue = getResultExpression(node, context);
		yield {expression, node, resolvedValue};

		if (resolvedValue) {
			pending.push(resolvedValue);
		} else if (node.type === 'ConditionalExpression') {
			pending.push(node.alternate, node.consequent);
		} else if (node.type === 'LogicalExpression' || node.type === 'AssignmentExpression') {
			pending.push(node.right, node.left);
		}
	}
}

function hasIncompatibleCallee(call, context, visitedNodes) {
	return getPossibleValues(call.callee, context).some(({node: callee, resolvedValue}) => {
		// Check the factory at the end of each alias chain instead of resolving the chain again at every step.
		if (resolvedValue) {
			return false;
		}

		if (callee.type !== 'MemberExpression') {
			return isIteratorFactory(callee, context);
		}

		const method = getIteratorPropertyName(callee, context);
		if (isIteratorHelperMethod(method, call.arguments.length)) {
			return isIteratorOnlyHelper(method)
				|| getReceiverType(callee.object, context) === nonTarget
				|| hasIncompatibleSource(callee.object, context, visitedNodes);
		}

		// Computed calls can be iterator factories like `[Symbol.iterator]()` or `["matchAll"](pattern)`, even when the key cannot be resolved.
		return (callee.computed && typeof method !== 'string')
			|| isIteratorFactoryMethod(method, getMinimumArgumentCount(call))
			|| (isIteratorStaticMethod(method) && getPossibleValues(callee.object, context).some(({node}) => isGlobalIteratorReference(node, context)));
	});
}

function hasIncompatibleSource(receiver, context, visitedNodes = new Set()) {
	return getPossibleValues(receiver, context, visitedNodes).some(({expression, node}) =>
		isIteratorType(expression, context, {treatMixedUnionAsTarget: true})
		|| (node.type === 'CallExpression' && hasIncompatibleCallee(node, context, visitedNodes)),
	);
}

function chainUsesIteratorMethod(node, context) {
	while (true) {
		const expression = getOutermostChainAndTypeScriptExpression(node);
		const member = expression.parent;
		if (member.type !== 'MemberExpression' || member.object !== expression) {
			return false;
		}

		const callee = getOutermostChainAndTypeScriptExpression(member);
		node = callee.parent;
		if (node.type !== 'CallExpression' || node.callee !== callee) {
			return false;
		}

		const method = getIteratorPropertyName(member, context);
		if (method === 'next' || method === 'toArray' || isIteratorOnlyHelper(method)) {
			return true;
		}

		if (member.computed && method === undefined) {
			continue;
		}

		if (!isIteratorHelperMethod(method, node.arguments.length)) {
			return false;
		}
	}
}

function isSupportedFlatMapCall(flatMapCallExpression, context) {
	if (!isMethodCall(flatMapCallExpression, {
		method: 'flatMap',
		argumentsLength: 1,
		optionalCall: false,
		computed: false,
	})) {
		return false;
	}

	const receiver = flatMapCallExpression.callee.object;
	const receiverType = getReceiverType(receiver, context);
	if (receiverType === nonTarget || hasCustomMethodSignatures(flatMapCallExpression, context)) {
		return false;
	}

	// Iterator flatMap requires an iterator or an iterable object, so removing the array wrapper can throw.
	return receiverType === target
		|| (!hasIncompatibleSource(receiver, context) && !chainUsesIteratorMethod(flatMapCallExpression, context));
}

// A recursive call can use the returned array before `flatMap` flattens it.
const hasSelfReference = (callback, {sourceCode}) =>
	Boolean(callback.id)
	&& sourceCode.getDeclaredVariables(callback).some(variable => variable.identifiers.includes(callback.id) && variable.references.length > 0);

function getProblem(node, context, {isTypeScript, needsTypeReview}) {
	const [element] = node.elements;
	if (node.elements.length !== 1 || !element || element.type === 'SpreadElement') {
		return;
	}

	const callback = getReturningFunction(node, context, isTypeScript);
	if (
		!callback
		|| callback.async
		|| callback.generator
		|| callback.parent.type !== 'CallExpression'
		|| callback.parent.arguments[0] !== callback
		|| hasSelfReference(callback, context)
		|| hasExplicitCallbackType(callback, context, isTypeScript)
		|| !isSupportedFlatMapCall(callback.parent, context)
	) {
		return;
	}

	const flatMapCallExpression = callback.parent;
	if (!flatMapCallExpression.callee.optional && isSimpleSingleParameterArrowCallback(callback)) {
		if (callback.body === node) {
			return getProblemForSingleItemFlatMap(flatMapCallExpression, node, context);
		}

		if (
			!needsTypeReview
			&& callback.body.type === 'ConditionalExpression'
			&& callback.body.consequent === node
			&& isEmptyArrayExpression(callback.body.alternate)
		) {
			return getProblemForConditionalFlatMap(flatMapCallExpression, callback, element, context);
		}
	}

	if (!isNonArrayValue(element, context)) {
		return;
	}

	return getArrayWrapperProblem(node, context, needsTypeReview);
}

function getArrayWrapperProblem(node, context, needsTypeReview) {
	const [element] = node.elements;
	const fix = function * (fixer, {abort}) {
		const {sourceCode} = context;
		if (wouldRemoveComments(context, node, [getParenthesizedRange(element, context)])) {
			return abort();
		}

		let replacement = node.parent.type === 'ArrowFunctionExpression' && !isParenthesized(node, context)
			? getConciseArrowBodyText(element, context)
			: getParenthesizedText(element, context);
		const previousToken = sourceCode.getTokenBefore(node);
		if (previousToken?.value === 'return' && sourceCode.getRange(previousToken)[1] === sourceCode.getRange(node)[0]) {
			replacement = ` ${replacement}`;
		}

		yield fixer.replaceText(node, replacement);
	};

	// Removing a wrapper can narrow TypeScript's inferred element type.
	return {
		node,
		messageId: MESSAGE_ID_ARRAY_WRAPPER,
		...(needsTypeReview ? {suggest: [{messageId: SUGGESTION_ID_ARRAY_WRAPPER, fix}]} : {fix}),
	};
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const isTypeScript = isTypeScriptFile(context.filename)
		|| isTypeScriptFile(context.physicalFilename)
		|| isTypeScriptVueSfc(context.sourceCode)
		|| hasTypeScriptSvelteScript(context);
	const typeOptions = {isTypeScript, needsTypeReview: isTypeScript || hasJavaScriptTypeChecking(context)};
	context.on('ArrayExpression', node => getProblem(node, context, typeOptions));
};

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Disallow unnecessary use of `Array#flatMap()`.',
			recommended: true,
		},
		fixable: 'code',
		hasSuggestions: true,
		schema: [],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
