import {hasSideEffect} from '@eslint-community/eslint-utils';
import {isEmptyArrayExpression, isMethodCall} from './ast/index.js';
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

function getArrowParameterText(callback, context) {
	const parameterText = context.sourceCode.getText(callback.params[0]);
	return callback.params[0].typeAnnotation ? `(${parameterText})` : parameterText;
}

function getFilterMapSuggestion(flatMapCallExpression, callback, element, context) {
	if (
		hasTypeArguments(flatMapCallExpression)
		|| callback.params[0].typeAnnotation
		|| wouldRemoveComments(context, flatMapCallExpression, [
			flatMapCallExpression.callee.object,
			callback.body.test,
			element,
		])
		|| hasSideEffect(callback.body.test, context.sourceCode)
		|| hasSideEffect(element, context.sourceCode)
	) {
		return;
	}

	const arrayText = getMemberExpressionObjectText(flatMapCallExpression.callee.object, context, flatMapCallExpression);
	const parameterText = getArrowParameterText(callback, context);
	const testText = getConciseArrowBodyText(callback.body.test, context);
	const elementText = getConciseArrowBodyText(element, context);

	return {
		messageId: SUGGESTION_ID_FILTER_MAP,
		fix: fixer => fixer.replaceText(
			flatMapCallExpression,
			`${arrayText}.filter(${parameterText} => ${testText}).map(${parameterText} => ${elementText})`,
		),
	};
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
		|| wouldRemoveComments(context, arrayExpression, [element])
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
	const method = isSameIdentifier(element, callback.params[0]) ? 'filter' : 'filter().map';
	const problem = {
		node: flatMapCallExpression.callee.property,
		messageId: MESSAGE_ID,
		data: {method},
	};

	if (method === 'filter') {
		if (
			hasTypeArguments(flatMapCallExpression)
			|| hasSideEffect(callback.body.test, context.sourceCode)
			|| wouldRemoveComments(context, flatMapCallExpression, [
				flatMapCallExpression.callee.object,
				callback.params[0],
				callback.body.test,
			])
		) {
			return problem;
		}

		const arrayText = getMemberExpressionObjectText(flatMapCallExpression.callee.object, context, flatMapCallExpression);
		const parameterText = getArrowParameterText(callback, context);
		const testText = getConciseArrowBodyText(callback.body.test, context);

		return {
			...problem,
			fix: fixer => fixer.replaceText(
				flatMapCallExpression,
				`${arrayText}.filter(${parameterText} => ${testText})`,
			),
		};
	}

	const suggestion = getFilterMapSuggestion(flatMapCallExpression, callback, element, context);
	return suggestion
		? {
			...problem,
			suggest: [suggestion],
		}
		: problem;
}

// A spread can supply zero arguments.
const getMinimumArgumentCount = node => node.arguments.filter(argument => argument.type !== 'SpreadElement').length;

// Both the receiver and the function that creates it can come from a conditional or a fallback.
function * getPossibleValues(expression, context, visitedNodes = new Set()) {
	const node = unwrapExpression(expression);
	if (visitedNodes.has(node)) {
		return;
	}

	visitedNodes.add(node);
	yield expression;

	if (node.type === 'ConditionalExpression' || node.type === 'LogicalExpression') {
		const branches = node.type === 'ConditionalExpression' ? [node.consequent, node.alternate] : [node.left, node.right];
		for (const branch of branches) {
			yield * getPossibleValues(branch, context, visitedNodes);
		}
	}

	const initializer = getConstVariableInitializer(node, context);
	if (initializer) {
		yield * getPossibleValues(initializer, context, visitedNodes);
	}
}

function hasPossibleIteratorSource(expression, context, visitedNodes = new Set()) {
	return getPossibleValues(expression, context, visitedNodes).some(value => {
		if (isIteratorType(value, context, {treatMixedUnionAsTarget: true})) {
			return true;
		}

		const node = unwrapExpression(value);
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

		return getPossibleValues(callee, context).some(factory => isIteratorFactory(factory, context));
	});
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
