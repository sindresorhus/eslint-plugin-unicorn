import {hasSideEffect} from '@eslint-community/eslint-utils';
import {isEmptyArrayExpression, isFunction, isMethodCall} from './ast/index.js';
import {
	getIteratorPropertyName,
	isIteratorFactory,
	isIteratorFactoryMethod,
	isIteratorHelperMethod,
	isIteratorType,
	unwrapExpression,
} from './shared/iterator-helpers.js';
import {
	getConciseArrowBodyText,
	getConstVariableInitializer,
	getEnclosingFunction,
	getIndexedCollectionType,
	getJSDocumentReturnType,
	getOutermostChainAndTypeScriptExpression,
	getParenthesizedRange,
	getParenthesizedText,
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
	getMemberExpressionObjectText,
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
	&& !node.async
	&& !node.typeParameters
	&& node.params.length === 1
	&& node.params[0].type === 'Identifier'
	&& !node.params[0].optional
	&& node.body.type !== 'BlockStatement';

const hasExplicitCallbackType = (callback, context, isTypeScript) =>
	Boolean(callback.returnType)
	|| (!isTypeScript && (Boolean(getJSDocumentReturnType(callback, context)) || hasJSDocumentExpressionType(callback, context)));

function getReturnedArrayElement(node, context, isTypeScript) {
	if (
		node.type !== 'ArrayExpression'
		|| node.elements.length !== 1
		|| !node.elements[0]
		|| node.elements[0].type === 'SpreadElement'
	) {
		return;
	}

	let returnedExpression = node;
	while (true) {
		if (!isTypeScript && hasJSDocumentExpressionType(returnedExpression, context)) {
			return;
		}

		const {parent} = returnedExpression;
		if (parent.type !== 'ConditionalExpression' || parent.test === returnedExpression) {
			return {element: node.elements[0], parent};
		}

		returnedExpression = parent;
	}
}

function getMethodReplacement(callback, context, {isTypeScript, needsTypeReview}) {
	if (callback.parent.callee.optional || !isSimpleSingleParameterArrowCallback(callback)) {
		return;
	}

	const directElement = getReturnedArrayElement(callback.body, context, isTypeScript)?.element;
	if (directElement) {
		return {
			type: 'map',
			element: directElement,
			arrayExpression: callback.body,
		};
	}

	if (needsTypeReview || callback.body.type !== 'ConditionalExpression') {
		return;
	}

	const {test, consequent, alternate} = callback.body;
	const element = getReturnedArrayElement(consequent, context, isTypeScript)?.element;
	if (!element || !isEmptyArrayExpression(alternate)) {
		return;
	}

	return {
		type: 'conditional',
		test,
		element,
		arrayExpression: consequent,
	};
}

function getArrowParameterText(callback, context) {
	const parameterText = context.sourceCode.getText(callback.params[0]);
	return callback.params[0].typeAnnotation ? `(${parameterText})` : parameterText;
}

function getFilterMapSuggestion(flatMapCallExpression, callback, callbackResult, context) {
	if (
		hasTypeArguments(flatMapCallExpression)
		|| callback.params[0].typeAnnotation
		|| wouldRemoveComments(context, flatMapCallExpression, [
			flatMapCallExpression.callee.object,
			callbackResult.test,
			callbackResult.element,
		])
		|| hasSideEffect(callbackResult.test, context.sourceCode)
		|| hasSideEffect(callbackResult.element, context.sourceCode)
	) {
		return;
	}

	const arrayText = getMemberExpressionObjectText(flatMapCallExpression.callee.object, context, flatMapCallExpression);
	const parameterText = getArrowParameterText(callback, context);
	const testText = getConciseArrowBodyText(callbackResult.test, context);
	const elementText = getConciseArrowBodyText(callbackResult.element, context);

	return {
		messageId: SUGGESTION_ID_FILTER_MAP,
		fix: fixer => fixer.replaceText(
			flatMapCallExpression,
			`${arrayText}.filter(${parameterText} => ${testText}).map(${parameterText} => ${elementText})`,
		),
	};
}

function getProblemForFilterFlatMap(flatMapCallExpression, callbackResult, context) {
	const filterCallExpression = flatMapCallExpression.callee.object;
	if (!isFilterCallExpression(filterCallExpression)) {
		return;
	}

	const problem = {
		node: flatMapCallExpression.callee.property,
		messageId: MESSAGE_ID,
		data: {method: 'map'},
	};

	if (
		hasTypeArguments(filterCallExpression)
		|| hasTypeArguments(flatMapCallExpression)
		|| wouldRemoveComments(context, callbackResult.arrayExpression, [callbackResult.element])
	) {
		return problem;
	}

	return {
		...problem,
		* fix(fixer) {
			yield fixer.replaceText(flatMapCallExpression.callee.property, 'map');
			yield fixer.replaceText(callbackResult.arrayExpression, getConciseArrowBodyText(callbackResult.element, context));
		},
	};
}

function getProblemForConditionalFlatMap(flatMapCallExpression, callback, callbackResult, context) {
	const method = isSameIdentifier(callbackResult.element, callback.params[0]) ? 'filter' : 'filter().map';
	const problem = {
		node: flatMapCallExpression.callee.property,
		messageId: MESSAGE_ID,
		data: {method},
	};

	if (method === 'filter') {
		if (
			hasTypeArguments(flatMapCallExpression)
			|| hasSideEffect(callbackResult.test, context.sourceCode)
			|| wouldRemoveComments(context, flatMapCallExpression, [
				flatMapCallExpression.callee.object,
				callback.params[0],
				callbackResult.test,
			])
		) {
			return problem;
		}

		const arrayText = getMemberExpressionObjectText(flatMapCallExpression.callee.object, context, flatMapCallExpression);
		const parameterText = getArrowParameterText(callback, context);
		const testText = getConciseArrowBodyText(callbackResult.test, context);

		return {
			...problem,
			fix: fixer => fixer.replaceText(
				flatMapCallExpression,
				`${arrayText}.filter(${parameterText} => ${testText})`,
			),
		};
	}

	const suggestion = getFilterMapSuggestion(flatMapCallExpression, callback, callbackResult, context);
	return suggestion
		? {
			...problem,
			suggest: [suggestion],
		}
		: problem;
}

// A spread can supply zero arguments.
const getMinimumArgumentCount = node => node.arguments.filter(argument => argument.type !== 'SpreadElement').length;

function hasPossibleIteratorSource(expression, context, visitedNodes = new Set()) {
	const node = unwrapExpression(expression);
	if (visitedNodes.has(node)) {
		return false;
	}

	visitedNodes.add(node);
	if (isIteratorType(expression, context, {treatMixedUnionAsTarget: true})) {
		return true;
	}

	if (node.type === 'ConditionalExpression' || node.type === 'LogicalExpression') {
		const branches = node.type === 'ConditionalExpression' ? [node.consequent, node.alternate] : [node.left, node.right];
		return branches.some(branch => hasPossibleIteratorSource(branch, context, visitedNodes));
	}

	const initializer = getConstVariableInitializer(node, context);
	if (initializer) {
		return hasPossibleIteratorSource(initializer, context, visitedNodes);
	}

	if (node.type !== 'CallExpression') {
		return false;
	}

	const callee = unwrapExpression(node.callee);
	if (callee.type === 'MemberExpression') {
		const method = getIteratorPropertyName(callee, context);
		if (isIteratorHelperMethod(method, node.arguments.length)) {
			return hasPossibleIteratorSource(callee.object, context, visitedNodes);
		}

		// Computed calls can be iterator factories like `[Symbol.iterator]()` or `["matchAll"](pattern)`, even when the key cannot be resolved.
		if ((callee.computed && typeof method !== 'string') || isIteratorFactoryMethod(method, getMinimumArgumentCount(node))) {
			return true;
		}
	}

	return isIteratorFactory(callee, context);
}

function chainEndsWithIteratorToArray(node, context) {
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
		if (method === 'toArray') {
			return getMinimumArgumentCount(node) === 0;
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

	// Iterator flatMap requires an iterable result, so removing its array wrapper can throw.
	if (
		receiverType !== target
		&& (hasPossibleIteratorSource(receiver, context) || chainEndsWithIteratorToArray(flatMapCallExpression, context))
	) {
		return false;
	}

	return !(isFilterCallExpression(receiver) && getReceiverType(receiver.callee.object, context) === nonTarget);
}

function getProblem(flatMapCallExpression, context, typeOptions) {
	const [callback] = flatMapCallExpression.arguments;
	const callbackResult = getMethodReplacement(callback, context, typeOptions);
	if (!callbackResult || hasExplicitCallbackType(callback, context, typeOptions.isTypeScript)) {
		return;
	}

	if (callbackResult.type === 'map') {
		return getProblemForFilterFlatMap(flatMapCallExpression, callbackResult, context) ?? {
			node: flatMapCallExpression.callee.property,
			messageId: MESSAGE_ID,
			data: {method: 'map'},
		};
	}

	return getProblemForConditionalFlatMap(flatMapCallExpression, callback, callbackResult, context);
}

// A recursive call can use the returned array before `flatMap` flattens it.
const hasSelfReference = (callback, {sourceCode}) =>
	Boolean(callback.id)
	&& sourceCode.getDeclaredVariables(callback).some(variable => variable.identifiers.includes(callback.id) && variable.references.length > 0);

function getArrayWrapperProblem(node, context, typeOptions) {
	const result = getReturnedArrayElement(node, context, typeOptions.isTypeScript);
	if (!result) {
		return;
	}

	const {element, parent} = result;
	const callback = parent.type === 'ReturnStatement' ? getEnclosingFunction(parent) : parent;

	if (
		!callback
		|| !isFunction(callback)
		|| callback.async
		|| callback.generator
		|| callback.parent.type !== 'CallExpression'
		|| callback.parent.arguments[0] !== callback
		|| hasSelfReference(callback, context)
		|| hasExplicitCallbackType(callback, context, typeOptions.isTypeScript)
		|| !isSupportedFlatMapCall(callback.parent, context)
		|| getMethodReplacement(callback, context, typeOptions)
		|| !isNonArrayValue(element, context)
	) {
		return;
	}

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
		...(typeOptions.needsTypeReview ? {suggest: [{messageId: SUGGESTION_ID_ARRAY_WRAPPER, fix}]} : {fix}),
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
	context.on('CallExpression', callExpression =>
		isSupportedFlatMapCall(callExpression, context) ? getProblem(callExpression, context, typeOptions) : undefined,
	);
	context.on('ArrayExpression', node => getArrayWrapperProblem(node, context, typeOptions));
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
