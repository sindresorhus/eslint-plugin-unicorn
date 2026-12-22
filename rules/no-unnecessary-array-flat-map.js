import {hasSideEffect} from '@eslint-community/eslint-utils';
import {
	isEmptyArrayExpression,
	isMemberExpression,
	isMethodCall,
	isUndefined,
} from './ast/index.js';
import {isIteratorExpression, isIteratorHelperMethodCall} from './shared/iterator-helpers.js';
import {
	getConciseArrowBodyText,
	getConstVariableInitializer,
	getEnclosingFunction,
	getIndexedCollectionType,
	getJSDocumentReturnType,
	getOutermostChainAndTypeScriptExpression,
	getParenthesizedRange,
	getParenthesizedText,
	getStaticValueForControlFlow,
	hasCustomMethodSignatures,
	hasJavaScriptTypeChecking,
	hasJSDocumentExpressionType,
	hasTypeArguments,
	hasTypeScriptSvelteScript,
	isLiteralPropertyKey,
	isLogicalExpression,
	isParenthesized,
	isSameIdentifier,
	isTemplateLiteralType,
	isTypeScriptFile,
	isUniqueSymbolType,
	unwrapChainAndTypeScriptExpression,
	withTypeInformation,
	wouldRemoveComments,
} from './utils/index.js';
import {comparisonOperators} from './utils/comparison.js';
import {
	createTypeCheckers,
	nonTarget,
	target,
	unknown,
} from './utils/type-helpers.js';

const MESSAGE_ID = 'no-unnecessary-array-flat-map';
const SUGGESTION_ID_FILTER = 'no-unnecessary-array-flat-map/filter-suggestion';
const SUGGESTION_ID_FILTER_MAP = 'no-unnecessary-array-flat-map/filter-map-suggestion';
const MESSAGE_ID_ARRAY_WRAPPER = 'no-unnecessary-array-flat-map/array-wrapper';
const SUGGESTION_ID_ARRAY_WRAPPER = 'no-unnecessary-array-flat-map/array-wrapper-suggestion';

const messages = {
	[MESSAGE_ID]: 'Prefer `.{{method}}(…)` over `.flatMap(…)` for this single-item array callback.',
	[SUGGESTION_ID_FILTER]: 'Replace `.flatMap(…)` with `.filter(…)`.',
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
	return type === unknown ? getIndexedCollectionType(node, context, receiverTypeOptions) : type;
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

function canReplaceConditional(callback, element, context, {isTypeScript, needsTypeReview}) {
	if (!isTypeScript) {
		return !needsTypeReview;
	}

	const [parameter] = callback.params;
	const memberOptions = {object: parameter.name, computed: false, optional: false};
	if (
		parameter.typeAnnotation
		|| hasTypeArguments(callback.parent)
		|| !(isSameIdentifier(element, parameter) || isMemberExpression(element, memberOptions))
	) {
		return false;
	}

	return withTypeInformation(parameter, context, ({type}) => {
		// Testing one property can narrow other properties of a discriminated union.
		if (type.isUnionOrIntersection() || type.isTypeParameter()) {
			return false;
		}

		function isIndependentTest(test) {
			if (isLogicalExpression(test)) {
				return isIndependentTest(test.left) && isIndependentTest(test.right);
			}

			if (test.type === 'UnaryExpression' && test.operator === '!') {
				return isIndependentTest(test.argument);
			}

			if (
				test.type === 'BinaryExpression'
				&& comparisonOperators.has(test.operator)
				&& (isLiteralPropertyKey(test.right) || isUndefined(test.right))
			) {
				return isIndependentTest(test.left);
			}

			return isMemberExpression(test, memberOptions)
				&& test.property.name !== element.property?.name
				&& Boolean(type.getProperty(test.property.name));
		}

		return isIndependentTest(callback.body.test);
	}) ?? false;
}

function getProblemForConditionalFlatMap(callback, element, context, needsTypeReview) {
	const flatMapCallExpression = callback.parent;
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

	if (!needsMap && !needsTypeReview) {
		return {...problem, fix};
	}

	const messageId = needsMap ? SUGGESTION_ID_FILTER_MAP : SUGGESTION_ID_FILTER;
	return {...problem, suggest: [{messageId, fix}]};
}

function hasPossibleIteratorSource(expression, context, visitedNodes = new Set()) {
	const node = unwrapChainAndTypeScriptExpression(expression);
	if (!node || visitedNodes.has(node)) {
		return false;
	}

	const computedCall = isMethodCall(node, {computed: true});
	// A zero-argument computed call could be `[Symbol.iterator]()`, even when its key cannot be resolved.
	if (computedCall && node.arguments.length === 0) {
		return true;
	}

	visitedNodes.add(node);
	if (node.type === 'ConditionalExpression' || node.type === 'LogicalExpression') {
		const branches = node.type === 'ConditionalExpression' ? [node.consequent, node.alternate] : [node.left, node.right];
		return branches.some(branch =>
			isIteratorExpression(branch, context) || hasPossibleIteratorSource(branch, context, visitedNodes),
		);
	}

	const computedName = computedCall ? getStaticValueForControlFlow(node.callee.property, context)?.value : undefined;
	if (isIteratorHelperMethodCall(node, computedName)) {
		const {object} = node.callee;
		return isMethodCall(node, {methods: ['take', 'drop'], computed: false})
			|| getReceiverType(object, context) === nonTarget
			|| (computedCall && isIteratorExpression(object, context))
			|| hasPossibleIteratorSource(object, context, visitedNodes);
	}

	return hasPossibleIteratorSource(getConstVariableInitializer(node, context), context, visitedNodes);
}

function chainUsesIteratorMethod(node) {
	while (true) {
		const expression = getOutermostChainAndTypeScriptExpression(node);
		const member = expression.parent;
		if (member.type !== 'MemberExpression' || member.object !== expression || member.parent.callee !== member) {
			return false;
		}

		node = member.parent;
		if (isMethodCall(node, {methods: ['next', 'take', 'drop', 'toArray'], computed: false})) {
			return true;
		}

		if (!isIteratorHelperMethodCall(node)) {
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

	// Iterator flatMap requires an iterator or an iterable object, so removing its array wrapper can throw.
	return receiverType === target || !(
		isIteratorExpression(receiver, context)
		|| hasPossibleIteratorSource(receiver, context)
		|| chainUsesIteratorMethod(flatMapCallExpression)
	);
}

// A recursive call can use the returned array before `flatMap` flattens it.
const hasSelfReference = (callback, {sourceCode}) =>
	Boolean(callback.id)
	&& sourceCode.getDeclaredVariables(callback).some(variable => variable.identifiers.includes(callback.id) && variable.references.length > 0);

function getProblem(node, context, typeOptions) {
	const {isTypeScript, needsTypeReview} = typeOptions;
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
			callback.body.type === 'ConditionalExpression'
			&& callback.body.consequent === node
			&& isEmptyArrayExpression(callback.body.alternate)
			&& canReplaceConditional(callback, element, context, typeOptions)
		) {
			return getProblemForConditionalFlatMap(callback, element, context, needsTypeReview);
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
