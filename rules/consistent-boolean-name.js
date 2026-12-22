import {isRegExp} from 'node:util/types';
import {findVariable, getPropertyName} from '@eslint-community/eslint-utils';
import {renameVariable} from './fix/index.js';
import {combineBooleanStates, getTypeBooleanState} from './utils/get-type-boolean-state.js';
import {getBooleanWrapperVariableState} from './utils/get-boolean-wrapper-variable-state.js';
import {
	getJSDocumentType,
	getJSDocumentCallableReturnType,
	hasJSDocumentTypeReference,
	getTypeName,
	target,
} from './utils/type-helpers.js';
import {
	hasWriteAfterInitialization,
	containsNode,
	getAvailableVariableName,
	getPromisedType,
	getScopes,
	matchesAnyRegExp,
	getVariableIdentifiers,
	getStaticValueIfNoSideEffects,
	getVisitorChildNodes,
	getFunctionReturnExpression,
	getJSDocumentTypeAnnotation,
	getJSDocumentReturnType,
	getJSDocumentParameterNameRange,
	getJSDocumentBooleanState,
	isReactHookName,
	lowerFirst,
	upperFirst,
	withTypeInformation,
	memoizeByOptions,
} from './utils/index.js';
import {
	isBooleanExpression,
	isBooleanFunction,
	isBooleanFunctionReference,
	isBooleanFunctionTypeAnnotation,
	isBooleanTypeAnnotation,
	isFunctionTypeAnnotation,
} from './utils/is-boolean.js';

const MESSAGE_ID = 'consistent-boolean-name';
const MESSAGE_ID_NON_BOOLEAN_PREFIX = 'non-boolean-prefix';
const MESSAGE_ID_SUGGESTION = 'rename';
const REMOVED_CHECK_PROPERTIES_MESSAGE = '`checkProperties` was removed. Use `checkMethods` and `checkFields` instead.';
const [ALWAYS, PROHIBIT, NEVER] = ['always', 'prohibit', 'never'];
const messages = {
	[MESSAGE_ID]: 'Boolean name `{{name}}` should start with {{prefixes}}.',
	[MESSAGE_ID_NON_BOOLEAN_PREFIX]: '`{{name}}` starts with `{{prefix}}`, so it should be boolean.',
	[MESSAGE_ID_SUGGESTION]: 'Rename to `{{replacement}}`.',
};

const defaultPrefixes = {
	is: true,
	are: true,
	has: true,
	have: true,
	can: true,
	should: true,
	was: true,
	were: true,
	does: true,
	did: true,
	will: true,
	// `requireLogin()` reads like an action or assertion, not a boolean.
	requires: true,
};

const getEnabledPrefixes = ({prefixes = {}} = {}) =>
	Object.entries({
		...defaultPrefixes,
		...prefixes,
	})
		.filter(([, enabled]) => enabled)
		.map(([prefix]) => prefix);

const formatPrefixes = prefixes =>
	prefixes.map(prefix => `\`${prefix}\``).join(', ');

const boolean = 'boolean';
const nonBoolean = 'non-boolean';
const unknown = 'unknown';
const nullishTypeAnnotationTypes = new Set([
	'TSNullKeyword',
	'TSUndefinedKeyword',
]);
const unknownTypeAnnotationTypes = new Set([
	'TSAnyKeyword',
	'TSNeverKeyword',
	'TSUnknownKeyword',
	'TSConditionalType',
]);
const promiseValueTypeNames = new Set(['Promise', 'PromiseLike']);
// Boolean unary and binary operators are already handled by `isBooleanExpression()`, so the remaining ones are not boolean.
const nonBooleanExpressionTypes = new Set([
	'ArrayExpression',
	'BinaryExpression',
	'ObjectExpression',
	'ClassExpression',
	'NewExpression',
	'TemplateLiteral',
	'UnaryExpression',
	'UpdateExpression',
]);
const expressionWrapperTypes = new Set([
	'AwaitExpression',
	'TSNonNullExpression',
	'ParenthesizedExpression',
]);
const typeScriptExpressionWrapperTypes = new Set([
	'TSAsExpression',
	'TSTypeAssertion',
	'TSSatisfiesExpression',
]);
const logicalAssignmentOperators = new Set(['&&=', '||=', '??=']);
const isUpperCase = string => string === string.toUpperCase();
const stripLeadingUnderscores = name => name.replace(/^_+/, '');
const isScreamingCase = name => /^[A-Z][\dA-Z_]*$/.test(stripLeadingUnderscores(name));
const hasReactReferenceSuffix = name => /(?:Ref|Reference)$/.test(stripLeadingUnderscores(name));

const isFunction = node => [
	'ArrowFunctionExpression',
	'FunctionDeclaration',
	'FunctionExpression',
	'TSDeclareFunction',
].includes(node?.type);

/**
Get a function value through transparent TypeScript wrappers while keeping type assertions authoritative.
*/
function getFunctionValue(node) {
	while (node?.type === 'TSNonNullExpression' || node?.type === 'TSSatisfiesExpression') {
		node = node.expression;
	}

	return isFunction(node) ? node : undefined;
}

const propertyDefinitionTypes = new Set([
	'PropertyDefinition',
	'AccessorProperty',
	'TSAbstractPropertyDefinition',
	'TSAbstractAccessorProperty',
]);
const methodDefinitionTypes = new Set(['MethodDefinition', 'TSAbstractMethodDefinition']);
const typeScriptMemberTypes = new Set(['TSMethodSignature', 'TSPropertySignature']);
const isSetter = node => node?.kind === 'set' || node?.parent?.kind === 'set';

const unwrapParameter = node => node.type === 'TSParameterProperty'
	? node.parameter
	: node;

const isSameNode = (a, b) =>
	a?.range[0] === b?.range[0]
	&& a?.range[1] === b?.range[1];

function findParameter(parameters, identifier) {
	for (const parameter of parameters) {
		const unwrappedParameter = unwrapParameter(parameter);
		const parameterName = unwrappedParameter.type === 'AssignmentPattern'
			? unwrappedParameter.left
			: unwrappedParameter;

		if (isSameNode(parameterName, identifier)) {
			return unwrappedParameter;
		}
	}
}

function getIgnorePatterns(options, optionName) {
	return options[optionName].map(pattern => {
		if (typeof pattern === 'string') {
			return new RegExp(pattern, 'u');
		}

		if (!isRegExp(pattern)) {
			throw new TypeError(`The \`${optionName}\` option only accepts strings and regular expressions.`);
		}

		return pattern;
	});
}

const prepareOptions = options => {
	if (Object.hasOwn(options, 'checkProperties')) {
		throw new Error(REMOVED_CHECK_PROPERTIES_MESSAGE);
	}

	return {
		...options,
		prefixes: getEnabledPrefixes(options),
		ignore: getIgnorePatterns(options, 'ignore'),
		ignoreExports: getIgnorePatterns(options, 'ignoreExports'),
		wrappers: new Map(Object.entries(options.wrappers)),
	};
};

// Preparing the options builds a map and compiles regexes, and `create` runs once per linted file.
const getPreparedOptions = memoizeByOptions(prepareOptions);

function getBooleanPrefix(name, prefixes) {
	name = stripLeadingUnderscores(name);

	for (const prefix of prefixes) {
		if (name.startsWith(`${prefix.toUpperCase()}_`)) {
			return prefix;
		}

		if (
			name.startsWith(prefix)
			&& name.length > prefix.length
			&& /[\dA-Z_]/.test(name[prefix.length])
		) {
			return prefix;
		}
	}
}

function getReplacementName(name, prefix) {
	const leadingUnderscores = name.match(/^_*/)[0];
	const nameWithoutLeadingUnderscores = stripLeadingUnderscores(name);

	return isUpperCase(nameWithoutLeadingUnderscores)
		? `${leadingUnderscores}${prefix.toUpperCase()}_${nameWithoutLeadingUnderscores}`
		: `${leadingUnderscores}${prefix}${upperFirst(nameWithoutLeadingUnderscores)}`;
}

function getReactHookReplacementName({name, nameForPrefixCheck}, prefix) {
	if (name === nameForPrefixCheck) {
		return getReplacementName(name, prefix);
	}

	const hookName = isScreamingCase(nameForPrefixCheck)
		? getReplacementName(nameForPrefixCheck, prefix)
		: `${prefix}${upperFirst(nameForPrefixCheck)}`;

	return `use${upperFirst(hookName)}`;
}

const isExportedIdentifier = identifier => {
	if (
		identifier.parent.type === 'VariableDeclarator'
		&& identifier.parent.id === identifier
	) {
		return (
			identifier.parent.parent.type === 'VariableDeclaration'
			&& identifier.parent.parent.parent.type === 'ExportNamedDeclaration'
		);
	}

	if (
		identifier.parent.type === 'ExportSpecifier'
		&& identifier.parent.local === identifier
		&& identifier.parent.local === identifier.parent.exported
	) {
		return true;
	}

	if (
		(identifier.parent.type === 'FunctionDeclaration' || identifier.parent.type === 'TSDeclareFunction')
		&& identifier.parent.id === identifier
	) {
		return identifier.parent.parent.type === 'ExportNamedDeclaration';
	}

	return false;
};

const isExportSpecifierLocal = identifier =>
	identifier.parent.type === 'ExportSpecifier'
	&& identifier.parent.local === identifier;

const isExportDefaultIdentifier = identifier =>
	identifier.parent.type === 'ExportDefaultDeclaration'
	&& identifier.parent.declaration === identifier;

const shouldSuggestRename = variable => getVariableIdentifiers(variable)
	.every(identifier =>
		!isExportedIdentifier(identifier)
		&& identifier.type !== 'JSXIdentifier',
	);

function isDestructuredDefinition(definition) {
	for (let node = definition.name; node && node !== definition.node; node = node.parent) {
		if (
			node.type === 'ObjectPattern'
			|| node.type === 'ArrayPattern'
		) {
			return true;
		}
	}

	return false;
}

const isDestructuredVariable = variable =>
	variable.defs.length > 0
	&& variable.defs.every(definition => isDestructuredDefinition(definition));

function isParameterPropertyDefinition(definition) {
	return definition.type === 'Parameter'
		&& definition.node.params.some(parameter =>
			parameter.type === 'TSParameterProperty'
			&& isSameNode(getParameterPropertyNameNode(parameter), definition.name),
		);
}

const hasBooleanReturnType = (node, context) =>
	getPromisedReturnTypeBooleanState(node.returnType, context, context.sourceCode.getScope(node)) === boolean
	|| getFunctionReturnTypeInformationBooleanState(node, context, false) === boolean;

function getJSDocumentFunctionReturnType(node, context) {
	const annotation = getJSDocumentReturnType(node, context);
	return getJSDocumentType(annotation, {targetTypeNames: promiseValueTypeNames, treatMixedUnionAsTarget: true}) === target ? undefined : annotation;
}

/**
Keep native return annotations and generator syntax authoritative over directly initialized documented callables, while preserving scalar and parameter contracts.
*/
function getJSDocumentValueTypeAnnotation(node, context) {
	const annotation = getJSDocumentTypeAnnotation(node, context);
	if (!annotation) {
		return;
	}

	const functionNode = getFunctionValue(node.parent?.type === 'VariableDeclarator' && node.parent.id === node ? node.parent.init : node.value);
	return functionNode && (functionNode.generator || functionNode.returnType) && getJSDocumentCallableReturnType(annotation.type)
		? undefined
		: annotation;
}

function getFunctionTypeAnnotationBooleanState(node, context, scope, typeState) {
	const normalizedTypeState = getTypeState(typeState);
	if (!normalizedTypeState.functionTypesAreBoolean || !isCallableTypeAnnotation(node, context, scope)) {
		return unknown;
	}

	const state = getPromisedTypeAnnotationBooleanState(node, context, scope, {
		...normalizedTypeState,
		allowNullish: false,
	});
	if (
		state !== unknown
		|| !context.sourceCode.parserServices?.program
		|| hasNullableType(node, context)
		|| hasUnresolvedTypeParameterReference(node, context, normalizedTypeState, scope, false)
	) {
		return state;
	}

	return getFunctionReturnTypeInformationBooleanState(node, context, false);
}

const isBooleanReturningFunctionTypeAnnotation = (node, context, scope) =>
	getFunctionTypeAnnotationBooleanState(node, context, scope) === boolean;

const isBooleanFunctionLikeTypeAnnotation = (node, context, scope) =>
	isBooleanFunctionTypeAnnotation(node, context, scope)
	|| isBooleanReturningFunctionTypeAnnotation(node, context, scope)
	|| (
		isCallableTypeAnnotation(node, context, scope)
		&& getDirectTypeAnnotationBooleanState(node, context, scope, {allowNullish: false}) === boolean
	);

const isBooleanFunctionValue = (node, context) => {
	if (node.generator) {
		return false;
	}

	const annotation = getJSDocumentFunctionReturnType(node, context);
	if (annotation) {
		const state = getJSDocumentBooleanState(annotation);
		return (!node.async && state === boolean)
			|| (state === unknown && getFunctionReturnTypeInformationBooleanState(node, context, false) === boolean);
	}

	if (hasBooleanReturnType(node, context)) {
		return true;
	}

	if (node.async) {
		return false;
	}

	const scope = context.sourceCode.getScope(node);
	if (
		node.returnType
		&& getTypeAnnotationBooleanState(node.returnType, context, scope, {functionTypesAreBoolean: false}) !== boolean
		&& getTypeInformationBooleanState(node, context) !== boolean
	) {
		return false;
	}

	return getDirectTypeAnnotationBooleanState(node.returnType, context, scope, {functionTypesAreBoolean: false, allowNullish: false}) === boolean
		|| isBooleanFunction(node, context);
};

const isBooleanFunctionDefinition = (definition, context) =>
	definition.type === 'FunctionName'
	&& isFunction(definition.node)
	&& isBooleanFunctionValue(definition.node, context);

const isBooleanReturningFunctionReference = (node, context) => {
	if (node?.type !== 'Identifier') {
		return false;
	}

	const variable = findVariable(context.sourceCode.getScope(node), node);
	if (
		!variable
		|| hasWriteAfterInitialization(variable)
	) {
		return false;
	}

	const functionDefinitions = getFunctionDefinitions(variable);
	if (functionDefinitions) {
		return !hasGeneratorFunctionImplementation(variable.defs)
			&& functionDefinitions.every(definition => hasBooleanReturnType(definition.node, context));
	}

	if (variable.defs.length !== 1) {
		return false;
	}

	const [definition] = variable.defs;
	const scope = context.sourceCode.getScope(definition.name);
	if (definition.name?.typeAnnotation) {
		return isBooleanReturningFunctionTypeAnnotation(definition.name.typeAnnotation, context, scope);
	}

	if (definition.type === 'FunctionName') {
		return !definition.node.generator
			&& hasBooleanReturnType(definition.node, context);
	}

	return definition.type === 'Variable'
		&& definition.parent.kind === 'const'
		&& isFunction(definition.node.init)
		&& !definition.node.init.generator
		&& hasBooleanReturnType(definition.node.init, context);
};

const isBooleanValue = (node, context, visitedVariables) => {
	const functionNode = getFunctionValue(node);
	return functionNode
		? isBooleanFunctionValue(functionNode, context)
		: (
			(
				isBooleanFunctionReference(node, context)
				|| isBooleanReturningFunctionReference(node, context)
				|| getFunctionReturnTypeInformationBooleanState(node, context, false) === boolean
			)
			&& getExpressionBooleanState(node, context, visitedVariables) === boolean
		)
		|| isBooleanExpression(node, context);
};

function getSupportedVariableDefinition(variable) {
	if (variable.defs.length !== 1) {
		return;
	}

	const [definition] = variable.defs;
	const {name} = definition;

	if (
		name?.type !== 'Identifier'
		|| !['Variable', 'Parameter', 'FunctionName'].includes(definition.type)
		|| isDestructuredDefinition(definition)
		|| (definition.type === 'Parameter' && isSetter(definition.node))
	) {
		return;
	}

	return definition;
}

function getVariableOption(variable) {
	if (getFunctionDefinitions(variable)) {
		return 'checkFunctions';
	}

	const definition = getSupportedVariableDefinition(variable);
	if (!definition) {
		return;
	}

	return {
		Variable: 'checkVariables',
		Parameter: 'checkArguments',
		FunctionName: 'checkFunctions',
	}[definition.type];
}

function getFunctionDefinitions(variable) {
	if (
		variable.defs.length <= 1
		|| variable.defs.some(definition => definition.type !== 'FunctionName')
	) {
		return;
	}

	const overloadDefinitions = variable.defs.filter(definition => definition.node.type === 'TSDeclareFunction');
	return overloadDefinitions.length > 0 ? overloadDefinitions : variable.defs;
}

function hasGeneratorFunctionImplementation(definitions) {
	return definitions.some(definition => isFunction(definition.node) && definition.node.generator);
}

function isReactHookFunctionBinding(variable, context) {
	if (
		variable.name === 'use'
		|| !isReactHookName(variable.name)
	) {
		return false;
	}

	if (getFunctionDefinitions(variable)) {
		return true;
	}

	const definition = getSupportedVariableDefinition(variable);

	if (definition?.type === 'FunctionName') {
		return isFunction(definition.node);
	}

	return definition?.type === 'Variable'
		&& (
			Boolean(getFunctionValue(definition.node.init))
			|| isBooleanFunctionReference(definition.node.init, context)
			|| isBooleanReturningFunctionReference(definition.node.init, context)
			|| isCallableTypeAnnotation(definition.name.typeAnnotation, context, context.sourceCode.getScope(definition.name))
			|| getJSDocumentType(getJSDocumentTypeAnnotation(definition.name, context), {
				targetTypeNames: new Set(),
				allowNullishInMixedUnion: true,
				isTargetJSDocumentType: type => type?.kind === 'function',
			}) === target
			|| (withTypeInformation(definition.name, context, ({type}) => type.getCallSignatures().length > 0) ?? false)
		);
}

function getNameForPrefixCheck(variable, context) {
	if (!isReactHookFunctionBinding(variable, context)) {
		return variable.name;
	}

	const hookName = variable.name.slice(3);

	return isScreamingCase(hookName) ? hookName : lowerFirst(hookName);
}

function isReactUseReferenceCall(node) {
	if (node?.type !== 'CallExpression') {
		return false;
	}

	const {callee} = node;
	if (callee.type === 'Identifier') {
		return callee.name === 'useRef';
	}

	return callee.type === 'MemberExpression'
		&& !callee.computed
		&& !callee.optional
		&& callee.object.type === 'Identifier'
		&& callee.object.name === 'React'
		&& callee.property.type === 'Identifier'
		&& callee.property.name === 'useRef';
}

function isDirectVueFunctionReference(node, context) {
	const variable = findVariable(context.sourceCode.getScope(node), node);

	return !variable
		|| variable.defs.every(definition =>
			(
				definition.type === 'ImportBinding'
				&& definition.node.type === 'ImportSpecifier'
				&& definition.parent.type === 'ImportDeclaration'
				&& definition.parent.source.value === 'vue'
				&& definition.node.imported.type === 'Identifier'
				&& definition.node.imported.name === node.name
			)
			|| isInDeclareContext(definition.node),
		);
}

function isBooleanReactReferenceVariable(variable, context) {
	const definition = getSupportedVariableDefinition(variable);

	return definition?.type === 'Variable'
		&& !hasWriteAfterInitialization(variable)
		&& hasReactReferenceSuffix(variable.name)
		&& isReactUseReferenceCall(definition.node.init)
		&& getExpressionBooleanState(definition.node.init.arguments[0], context, new Set(), false) === boolean;
}

function unwrapVueComputedGetter(node) {
	while (
		node?.type === 'ParenthesizedExpression'
		|| node?.type === 'TSNonNullExpression'
		|| typeScriptExpressionWrapperTypes.has(node?.type)
	) {
		node = node.expression;
	}

	return node;
}

function isBooleanVueReferenceVariable(variable, context) {
	const definition = getSupportedVariableDefinition(variable);
	const callExpression = definition?.type === 'Variable' ? definition.node.init : undefined;
	if (
		callExpression?.type !== 'CallExpression'
		|| callExpression.callee.type !== 'Identifier'
		|| !isDirectVueFunctionReference(callExpression.callee, context)
		|| hasWriteAfterInitialization(variable)
	) {
		return false;
	}

	const [argument] = callExpression.arguments;
	if (callExpression.callee.name === 'ref') {
		return getExpressionBooleanState(argument, context, new Set(), false) === boolean;
	}

	const getter = unwrapVueComputedGetter(argument);
	return callExpression.callee.name === 'computed'
		&& (
			(isFunction(getter) && !getter.async && !getter.generator)
			|| isBooleanFunctionReference(getter, context)
		)
		&& getGetterBooleanState(getter, context) === boolean
		&& getExpressionBooleanState(argument, context) === boolean;
}

function combineVariableBooleanStates(states) {
	if (states.includes(nonBoolean)) {
		return nonBoolean;
	}

	return combineBooleanStates(states);
}

function getTypeInformationBooleanState(node, context, functionTypesAreBoolean = true, allowNullish = true) {
	return withTypeInformation(node, context, ({type, checker}) => {
		const nonNullableType = checker.getNonNullableType(type);
		if (!allowNullish && nonNullableType !== type) {
			return unknown;
		}

		if (!allowNullish && hasNullableType(node, context)) {
			return unknown;
		}

		return getTypeBooleanState(type, checker, {functionTypesAreBoolean});
	}) ?? unknown;
}

function hasNullableType(node, context) {
	if (
		node.type === 'TSTypeAnnotation'
		|| node.type === 'TSParenthesizedType'
	) {
		return hasNullableType(node.typeAnnotation, context);
	}

	if (node.type === 'TSUnionType' && node.types.some(type => nullishTypeAnnotationTypes.has(type.type))) {
		return true;
	}

	return withTypeInformation(node, context, ({type, checker}) => {
		const hasNullishType = (type, visitedTypes = new Set()) => {
			if (!type || visitedTypes.has(type)) {
				return false;
			}

			visitedTypes.add(type);
			if (checker.getNonNullableType(type) !== type) {
				return true;
			}

			if (type.isUnion() && type.types.some(type => hasNullishType(type, visitedTypes))) {
				return true;
			}

			const promisedType = getPromisedType(type, checker);
			if (promisedType && hasNullishType(promisedType, visitedTypes)) {
				return true;
			}

			return type.getCallSignatures().some(signature => hasNullishType(signature.getReturnType(), visitedTypes));
		};

		return hasNullishType(type);
	}) ?? false;
}

function getPromisedTypeInformationBooleanState(node, context, allowNullish = true) {
	return withTypeInformation(node, context, ({type, checker}) => {
		const nonNullableType = checker.getNonNullableType(type);
		if (!allowNullish && nonNullableType !== type) {
			return unknown;
		}

		if (!allowNullish && hasNullableType(node, context)) {
			return unknown;
		}

		return getPossiblyPromisedTypeBooleanState(nonNullableType, checker, allowNullish);
	}) ?? unknown;
}

function getPossiblyPromisedTypeBooleanState(type, checker, allowNullish) {
	const awaitedType = type.isUnion()
		? checker.getAwaitedType(type)
		: getPromisedType(type, checker);
	if (!awaitedType) {
		return unknown;
	}

	const nonNullableType = checker.getNonNullableType(awaitedType);
	return allowNullish || nonNullableType === awaitedType
		? getTypeBooleanState(nonNullableType, checker, {functionTypesAreBoolean: false})
		: unknown;
}

const getTypeDefinitions = (name, scope) =>
	(findVariable(scope, name)?.defs ?? []).filter(definition => definition.type === 'Type');
const getInterfaceDefinitions = (name, scope) =>
	getTypeDefinitions(name, scope).filter(definition => definition.node.type === 'TSInterfaceDeclaration');

function getPromisedInterfaceState(interfaceNode, context, scope, {visitedTypeReferenceRanges, typeState}) {
	let hasCallSignature = false;
	for (const member of interfaceNode.body.body) {
		if (member.type !== 'TSCallSignatureDeclaration') {
			continue;
		}

		hasCallSignature = true;
		if (!isPromisedTypeAnnotation(member.returnType, context, scope, {visitedTypeReferenceRanges, typeState})) {
			return false;
		}
	}

	for (const heritage of interfaceNode.extends) {
		const name = getTypeName(heritage.expression);
		if (!name) {
			continue;
		}

		const range = context.sourceCode.getRange(heritage);
		if (visitedTypeReferenceRanges.has(range)) {
			continue;
		}

		const nextVisitedTypeReferenceRanges = new Set(visitedTypeReferenceRanges);
		nextVisitedTypeReferenceRanges.add(range);
		for (const definition of getTypeDefinitions(name, scope)) {
			const definitionScope = context.sourceCode.getScope(definition.node);
			const definitionTypeState = {
				...typeState,
				typeParameterTypes: getTypeParameterTypes(definition.node, context, getTypeArguments(heritage), typeState),
			};
			if (definition.node.type === 'TSInterfaceDeclaration') {
				const state = getPromisedInterfaceState(definition.node, context, definitionScope, {
					visitedTypeReferenceRanges: nextVisitedTypeReferenceRanges,
					typeState: definitionTypeState,
				});
				if (state === false) {
					return false;
				}

				if (state === true) {
					hasCallSignature = true;
				}
			} else if (definition.node.type === 'TSTypeAliasDeclaration') {
				const returnTypes = getCallSignatureReturnTypes(definition.node.typeAnnotation, context, definitionScope, {typeState: definitionTypeState});
				if (returnTypes.length > 0) {
					hasCallSignature = true;
					const hasNonPromisedReturnType = returnTypes.some(returnType => !isPromisedTypeAnnotation(returnType, context, definitionScope, {
						visitedTypeReferenceRanges: nextVisitedTypeReferenceRanges,
						typeState: definitionTypeState,
					}));
					if (hasNonPromisedReturnType) {
						return false;
					}
				}
			}
		}
	}

	return hasCallSignature ? true : undefined;
}

function getTypeArguments(node) {
	// Older TypeScript parsers use `typeParameters`.
	/* node:coverage ignore next */
	return node.typeArguments?.params ?? node.typeParameters?.params;
}

function hasMissingRequiredTypeArguments(node, scope) {
	while (
		node?.type === 'TSTypeAnnotation'
		|| node?.type === 'TSParenthesizedType'
	) {
		node = node.typeAnnotation;
	}

	if (node?.type !== 'TSTypeReference') {
		return false;
	}

	const name = getTypeName(node.typeName);
	const typeArguments = getTypeArguments(node) ?? [];
	return getTypeDefinitions(name, scope).some(definition =>
		(definition.node.typeParameters?.params ?? []).some((parameter, index) => index >= typeArguments.length && !parameter.default),
	);
}

function getCallSignatureReturnTypesFromDefinition(definition, context, {typeArguments, typeState, visitedTypeReferenceRanges = new Set()} = {}) {
	const definitionScope = context.sourceCode.getScope(definition.node);
	const definitionTypeState = {
		...typeState,
		typeParameterTypes: getTypeParameterTypes(definition.node, context, typeArguments, typeState),
	};
	if (definition.node.type === 'TSInterfaceDeclaration') {
		return getCallSignatureReturnTypes(definition.node, context, definitionScope, {
			typeState: definitionTypeState,
			visitedTypeReferenceRanges,
		});
	}

	return definition.node.type === 'TSTypeAliasDeclaration'
		? getCallSignatureReturnTypes(definition.node.typeAnnotation, context, definitionScope, {
			typeState: definitionTypeState,
			visitedTypeReferenceRanges,
		})
		: [];
}

function getCallSignatureReturnTypes(node, context, scope, {typeState = getTypeState(), visitedTypeReferenceRanges = new Set()} = {}) {
	if (hasMissingRequiredTypeArguments(node, scope)) {
		return [];
	}

	if (node?.type === 'TSFunctionType') {
		return [resolveTypeParameterType(node.returnType, context, typeState)];
	}

	if (node?.type === 'TSTypeLiteral') {
		return node.members
			.filter(member => member.type === 'TSCallSignatureDeclaration')
			.map(member => resolveTypeParameterType(member.returnType, context, typeState));
	}

	if (node?.type === 'TSIntersectionType') {
		return node.types.flatMap(type => getCallSignatureReturnTypes(type, context, scope, {typeState, visitedTypeReferenceRanges}));
	}

	if (node?.type === 'TSInterfaceDeclaration') {
		const returnTypes = node.body.body
			.filter(member => member.type === 'TSCallSignatureDeclaration')
			.map(member => resolveTypeParameterType(member.returnType, context, typeState));

		for (const heritage of node.extends) {
			const name = getTypeName(heritage.expression);
			if (!name) {
				continue;
			}

			const range = context.sourceCode.getRange(heritage);
			if (visitedTypeReferenceRanges.has(range)) {
				continue;
			}

			const nextVisitedTypeReferenceRanges = new Set(visitedTypeReferenceRanges);
			nextVisitedTypeReferenceRanges.add(range);
			for (const definition of getTypeDefinitions(name, scope)) {
				returnTypes.push(...getCallSignatureReturnTypesFromDefinition(definition, context, {
					typeArguments: getTypeArguments(heritage),
					typeState,
					visitedTypeReferenceRanges: nextVisitedTypeReferenceRanges,
				}));
			}
		}

		return returnTypes;
	}

	if (node?.type === 'TSTypeReference') {
		const range = context.sourceCode.getRange(node);
		if (visitedTypeReferenceRanges.has(range)) {
			return [];
		}

		const nextVisitedTypeReferenceRanges = new Set(visitedTypeReferenceRanges);
		nextVisitedTypeReferenceRanges.add(range);
		const name = getTypeName(node.typeName);
		return getTypeDefinitions(name, scope).flatMap(definition => getCallSignatureReturnTypesFromDefinition(definition, context, {
			typeArguments: getTypeArguments(node),
			typeState,
			visitedTypeReferenceRanges: nextVisitedTypeReferenceRanges,
		}));
	}

	return [];
}

function isPromisedTypeReference(node, context, scope, {visitedTypeReferenceRanges, typeState}) {
	const name = getTypeName(node.typeName);

	if (isGlobalPromiseTypeReference(node, scope)) {
		return true;
	}

	const definitions = getTypeDefinitions(name, scope);
	if (definitions.length === 0) {
		return false;
	}

	const range = context.sourceCode.getRange(node);
	if (visitedTypeReferenceRanges.has(range)) {
		return false;
	}

	const nextVisitedTypeReferenceRanges = new Set(visitedTypeReferenceRanges);
	nextVisitedTypeReferenceRanges.add(range);
	const states = new Set(definitions.map(definition => {
		const definitionScope = context.sourceCode.getScope(definition.node);
		const definitionTypeState = {
			...typeState,
			typeParameterTypes: getTypeParameterTypes(definition.node, context, getTypeArguments(node), typeState),
		};

		if (definition.node.type === 'TSTypeAliasDeclaration') {
			return isPromisedTypeAnnotation(definition.node.typeAnnotation, context, definitionScope, {
				visitedTypeReferenceRanges: nextVisitedTypeReferenceRanges,
				typeState: definitionTypeState,
			});
		}

		return definition.node.type === 'TSInterfaceDeclaration'
			? getPromisedInterfaceState(definition.node, context, definitionScope, {
				visitedTypeReferenceRanges: nextVisitedTypeReferenceRanges,
				typeState: definitionTypeState,
			})
			: false;
	}));

	return states.has(true) && !states.has(false);
}

function isPromisedTypeAnnotation(node, context, scope, {visitedTypeReferenceRanges = new Set(), typeState = getTypeState()} = {}) {
	if (hasMissingRequiredTypeArguments(node, scope)) {
		return false;
	}

	const typeParameter = getTypeParameterResolution(node, context, typeState);
	if (typeParameter) {
		return isPromisedTypeAnnotation(typeParameter.type, context, scope, {
			visitedTypeReferenceRanges,
			typeState: typeParameter.typeState,
		});
	}

	if (
		node?.type === 'TSTypeAnnotation'
		|| node?.type === 'TSParenthesizedType'
	) {
		return isPromisedTypeAnnotation(node.typeAnnotation, context, scope, {visitedTypeReferenceRanges, typeState});
	}

	if (node?.type === 'TSFunctionType') {
		if (isCallableTypeAnnotation(node.returnType, context, scope, {typeState})) {
			return false;
		}

		return isPromisedTypeAnnotation(node.returnType, context, scope, {visitedTypeReferenceRanges, typeState});
	}

	if (node?.type === 'TSIntersectionType') {
		const callableTypes = node.types.filter(type => isCallableTypeAnnotation(type, context, scope, {typeState}));
		if (callableTypes.length > 0) {
			return callableTypes.every(type => isPromisedTypeAnnotation(type, context, scope, {visitedTypeReferenceRanges, typeState}));
		}

		return node.types.some(type => isPromisedTypeAnnotation(type, context, scope, {visitedTypeReferenceRanges, typeState}));
	}

	if (node?.type === 'TSTypeLiteral') {
		const callSignatures = node.members.filter(member => member.type === 'TSCallSignatureDeclaration');
		return callSignatures.length > 0
			&& callSignatures.every(member => isPromisedTypeAnnotation(member.returnType, context, scope, {visitedTypeReferenceRanges, typeState}));
	}

	if (node?.type === 'TSUnionType') {
		const types = node.types.filter(type => !nullishTypeAnnotationTypes.has(type.type));
		return types.length > 0 && types.every(type => isPromisedTypeAnnotation(type, context, scope, {visitedTypeReferenceRanges, typeState}));
	}

	return node?.type === 'TSTypeReference'
		&& isPromisedTypeReference(node, context, scope, {visitedTypeReferenceRanges, typeState});
}

function isCallableTypeAnnotation(node, context, scope, {visitedTypeReferenceNodes = new Set(), typeState = getTypeState()} = {}) {
	if (hasMissingRequiredTypeArguments(node, scope)) {
		return false;
	}

	const typeParameter = getTypeParameterResolution(node, context, typeState);
	if (typeParameter) {
		return isCallableTypeAnnotation(typeParameter.type, context, scope, {visitedTypeReferenceNodes, typeState: typeParameter.typeState});
	}

	if (isFunctionTypeAnnotation(node, context, scope)) {
		return true;
	}

	if (node?.type === 'TSTypeAnnotation' || node?.type === 'TSParenthesizedType') {
		return isCallableTypeAnnotation(node.typeAnnotation, context, scope, {visitedTypeReferenceNodes, typeState});
	}

	if (node?.type === 'TSUnionType') {
		const types = node.types.filter(type => !nullishTypeAnnotationTypes.has(type.type));
		return types.length > 0 && types.every(type => isCallableTypeAnnotation(type, context, scope, {visitedTypeReferenceNodes, typeState}));
	}

	if (node?.type === 'TSIntersectionType') {
		return node.types.some(type => isCallableTypeAnnotation(type, context, scope, {visitedTypeReferenceNodes, typeState}));
	}

	if (node?.type !== 'TSTypeReference') {
		return false;
	}

	if (node.typeName.type === 'TSQualifiedName') {
		return withTypeInformation(node, context, ({type}) => type.getCallSignatures().length > 0) ?? false;
	}

	const name = getTypeName(node.typeName);
	if (!name || visitedTypeReferenceNodes.has(node)) {
		return false;
	}

	const definitions = getTypeDefinitions(name, scope);
	if (definitions.length === 0) {
		return false;
	}

	const nextVisitedTypeReferenceNodes = new Set(visitedTypeReferenceNodes);
	nextVisitedTypeReferenceNodes.add(node);
	return definitions.some(definition => {
		const definitionScope = context.sourceCode.getScope(definition.node);
		const definitionTypeState = {
			...typeState,
			typeParameterTypes: getTypeParameterTypes(definition.node, context, getTypeArguments(node), typeState),
		};
		if (definition.node.type === 'TSInterfaceDeclaration') {
			return getInterfaceCallSignatureBooleanStates(definition.node, context, definitionScope, {
				typeState: definitionTypeState,
				getReturnTypeBooleanState: () => unknown,
			}).length > 0;
		}

		return definition.node.type === 'TSTypeAliasDeclaration'
			&& isCallableTypeAnnotation(definition.node.typeAnnotation, context, definitionScope, {
				visitedTypeReferenceNodes: nextVisitedTypeReferenceNodes,
				typeState: definitionTypeState,
			});
	});
}

function isBooleanTypeAnnotatedValue(node, context) {
	const {typeAnnotation} = node;
	if (!typeAnnotation) {
		const annotation = getJSDocumentValueTypeAnnotation(node, context);
		if (!annotation) {
			return false;
		}

		const state = getJSDocumentBooleanState({...annotation, optional: false}, {functionTypesAreBoolean: true});
		return state === boolean
			|| (state === unknown && getTypeInformationBooleanState(node, context, true, false) === boolean);
	}

	const scope = context.sourceCode.getScope(node);
	if (hasMissingRequiredTypeArguments(typeAnnotation, scope)) {
		return false;
	}

	return isBooleanTypeAnnotation(typeAnnotation, context, scope)
		|| isBooleanFunctionLikeTypeAnnotation(typeAnnotation, context, scope)
		|| (
			!isFunctionTypeAnnotation(typeAnnotation, context, scope)
			&& getDirectTypeAnnotationBooleanState(typeAnnotation, context, scope, {allowNullish: false}) === boolean
		);
}

const getTypeState = typeState => ({
	visitedTypeReferenceNodes: new Set(),
	visitedTypeParameterRanges: new Set(),
	functionTypesAreBoolean: true,
	allowNullish: true,
	typeParameterTypes: new Map(),
	...typeState,
});

function getTypeParameterResolution(node, context, typeState) {
	let currentNode = node;
	let currentTypeState = typeState;
	for (;;) {
		const name = getTypeName(currentNode?.typeName);
		const typeParameterType = currentTypeState.typeParameterTypes.get(name);
		if (!typeParameterType || currentTypeState.visitedTypeParameterRanges.has(context.sourceCode.getRange(typeParameterType))) {
			return;
		}

		const visitedTypeParameterRanges = new Set(currentTypeState.visitedTypeParameterRanges);
		visitedTypeParameterRanges.add(context.sourceCode.getRange(typeParameterType));
		const nextTypeState = {
			...currentTypeState,
			visitedTypeParameterRanges,
		};
		const nextTypeParameterType = nextTypeState.typeParameterTypes.get(getTypeName(typeParameterType.typeName));
		// Stored type arguments can still reference outer type parameters. Track their range arrays, which are shared by cloned nodes, so rebinding the same parameter name does not look cyclic.
		/* node:coverage disable */
		if (
			!nextTypeParameterType
			|| visitedTypeParameterRanges.has(context.sourceCode.getRange(nextTypeParameterType))
		) {
			return {
				type: typeParameterType,
				typeState: nextTypeState,
			};
		}

		currentNode = typeParameterType;
		currentTypeState = nextTypeState;
	}
	/* node:coverage enable */
}

const hasTypeParameterReference = (node, name, context) =>
	containsNode(node, context, descendant => descendant.type === 'TSTypeReference' && getTypeName(descendant.typeName) === name);

function resolveTypeParameterType(node, context, typeState) {
	const createResolveTask = (node, state) => ({kind: 'resolve', node, ...state});
	const initialState = {
		typeState,
		resolvedTypeParameterTypes: new Set(),
		resolvedTypeParameterNames: new Set(),
		visitedNodes: new Set(),
	};
	const stack = [createResolveTask(node, initialState)];
	const results = [];
	const addTasks = tasks => {
		stack.push(...tasks);
	};

	const processTask = task => {
		switch (task.kind) {
			case 'combineAnnotation': {
				const typeAnnotation = results.pop();
				if (typeAnnotation === task.node.typeAnnotation) {
					results.push(task.node);
				} else {
					results.push({
						...task.node,
						typeAnnotation,
					});
				}

				return;
			}

			case 'combineTypes': {
				const types = results.splice(results.length - task.types.length);
				if (types.some((type, index) => type !== task.types[index])) {
					results.push({...task.node, types});
				} else {
					results.push(task.node);
				}

				return;
			}

			case 'combineTypeArguments': {
				const resolvedTypeArguments = results.splice(results.length - task.typeArguments.length);
				if (resolvedTypeArguments.some((type, index) => type !== task.typeArguments[index])) {
					results.push({
						...task.node,
						[task.typeArgumentsProperty]: {
							...task.node[task.typeArgumentsProperty],
							params: resolvedTypeArguments,
						},
					});
				} else {
					results.push(task.node);
				}

				return;
			}

			default: {
				const {
					node,
					typeState,
					resolvedTypeParameterTypes,
					resolvedTypeParameterNames,
					visitedNodes,
				} = task;

				if (!node || typeof node !== 'object' || visitedNodes.has(node)) {
					results.push(node);
					return;
				}

				const nextVisitedNodes = new Set(visitedNodes);
				nextVisitedNodes.add(node);
				const typeParameter = getTypeParameterResolution(node, context, typeState);
				if (typeParameter) {
					const name = getTypeName(node.typeName);
					// Guard against cyclic type parameters. No known input reaches it.
					/* node:coverage ignore next 4 */
					if (resolvedTypeParameterTypes.has(typeParameter.type) || resolvedTypeParameterNames.has(name)) {
						results.push(node);
						return;
					}

					const nextResolvedTypeParameterTypes = new Set(resolvedTypeParameterTypes);
					nextResolvedTypeParameterTypes.add(typeParameter.type);
					const nextResolvedTypeParameterNames = new Set(resolvedTypeParameterNames);
					nextResolvedTypeParameterNames.add(name);
					addTasks([createResolveTask(typeParameter.type, {
						typeState: typeParameter.typeState,
						resolvedTypeParameterTypes: nextResolvedTypeParameterTypes,
						resolvedTypeParameterNames: nextResolvedTypeParameterNames,
						visitedNodes: nextVisitedNodes,
					})]);
					return;
				}

				if (
					node.type === 'TSTypeAnnotation'
					|| node.type === 'TSParenthesizedType'
				) {
					addTasks([
						{kind: 'combineAnnotation', node},
						createResolveTask(node.typeAnnotation, {
							typeState,
							resolvedTypeParameterTypes,
							resolvedTypeParameterNames,
							visitedNodes: nextVisitedNodes,
						}),
					]);
					return;
				}

				if (
					node.type === 'TSUnionType'
					|| node.type === 'TSIntersectionType'
				) {
					addTasks([
						{kind: 'combineTypes', node, types: node.types},
						...node.types.toReversed().map(type => createResolveTask(type, {
							typeState,
							resolvedTypeParameterTypes,
							resolvedTypeParameterNames,
							visitedNodes: nextVisitedNodes,
						})),
					]);
					return;
				}

				const typeArguments = node.type === 'TSTypeReference' ? getTypeArguments(node) : undefined;
				if (!typeArguments) {
					results.push(node);
					return;
				}

				// Older TypeScript parsers use `typeParameters`.
				/* node:coverage ignore next */
				const typeArgumentsProperty = node.typeArguments ? 'typeArguments' : 'typeParameters';
				addTasks([
					{
						kind: 'combineTypeArguments', node, typeArguments, typeArgumentsProperty,
					},
					...typeArguments.toReversed().map(type => createResolveTask(type, {
						typeState,
						resolvedTypeParameterTypes,
						resolvedTypeParameterNames,
						visitedNodes: nextVisitedNodes,
					})),
				]);
			}
		}
	};

	while (stack.length > 0) {
		processTask(stack.pop());
	}

	return results[0];
}

function getTypeParameterTypes(definitionNode, context, typeArguments, typeState) {
	const typeParameterTypes = new Map(typeState.typeParameterTypes);
	for (const [index, parameter] of (definitionNode.typeParameters?.params ?? []).entries()) {
		const typeArgument = typeArguments?.[index];
		if (typeArgument) {
			typeParameterTypes.set(parameter.name.name, resolveTypeParameterType(typeArgument, context, typeState));
		} else if (parameter.default) {
			typeParameterTypes.set(parameter.name.name, resolveTypeParameterType(parameter.default, context, {
				...typeState,
				typeParameterTypes,
			}));
		} else {
			typeParameterTypes.delete(parameter.name.name);
		}
	}

	return typeParameterTypes;
}

const hasTypeParameterReferenceInType = (node, typeState, context) =>
	typeState.typeParameterTypes.keys().some(name => hasTypeParameterReference(node, name, context));

function hasUnresolvedTypeParameterReference(node, context, typeState, scope, checkNode = true) {
	const nodes = [{node, checkNode}];
	const visitedNodes = new Set();
	while (nodes.length > 0) {
		const current = nodes.pop();
		if (!current.node || typeof current.node !== 'object' || visitedNodes.has(current.node)) {
			continue;
		}

		visitedNodes.add(current.node);
		const name = current.node.type === 'TSTypeReference' ? getTypeName(current.node.typeName) : undefined;
		if (
			current.checkNode
			&& name
			&& !getTypeParameterResolution(current.node, context, typeState)
			&& getTypeDefinitions(name, scope)
				.some(definition => definition.node.type === 'TSTypeParameter')
		) {
			return true;
		}

		for (const child of getVisitorChildNodes(current.node, context.sourceCode.visitorKeys)) {
			nodes.push({node: child, checkNode: true});
		}
	}

	return false;
}

const hasUnresolvedTypeParameters = (typeState, context) =>
	typeState.typeParameterTypes.entries().some(([name, type]) => hasTypeParameterReference(type, name, context));

function canUseTypeInformationFallback(node, context, typeState, scope, definitions) {
	return !hasTypeParameterReferenceInType(node, typeState, context)
		&& !hasUnresolvedTypeParameters(typeState, context)
		&& !hasUnresolvedTypeParameterReference(node, context, typeState, scope)
		&& (
			definitions.some(definition =>
				['TSInterfaceDeclaration', 'TSTypeAliasDeclaration'].includes(definition.node.type),
			)
			|| node?.typeName?.type === 'TSQualifiedName'
		);
}

function getTypeMembersBooleanState(members, context, scope, typeState) {
	const normalizedTypeState = getTypeState(typeState);
	const callSignatures = members.filter(member => member.type === 'TSCallSignatureDeclaration');

	if (callSignatures.length > 0) {
		return normalizedTypeState.functionTypesAreBoolean
			? combineBooleanStates(callSignatures.map(member => getTypeAnnotationBooleanState(member.returnType, context, scope, {...normalizedTypeState, functionTypesAreBoolean: false})))
			: nonBoolean;
	}

	return members.length > 0 ? nonBoolean : unknown;
}

function getInterfaceCallSignatureBooleanStates(interfaceNode, context, scope, {typeState, getReturnTypeBooleanState, visitedInterfaces = new Set()}) {
	if (visitedInterfaces.has(interfaceNode)) {
		return [];
	}

	visitedInterfaces = new Set(visitedInterfaces);
	visitedInterfaces.add(interfaceNode);
	const normalizedTypeState = getTypeState(typeState);
	let callSignatureStates = [];
	if (normalizedTypeState.functionTypesAreBoolean) {
		callSignatureStates = interfaceNode.body.body
			.filter(member => member.type === 'TSCallSignatureDeclaration')
			.map(member => getReturnTypeBooleanState(member.returnType, context, scope, normalizedTypeState));
	} else if (interfaceNode.body.body.some(member => member.type === 'TSCallSignatureDeclaration')) {
		callSignatureStates = [nonBoolean];
	}

	for (const heritage of interfaceNode.extends) {
		const name = getTypeName(heritage.expression);
		if (!name) {
			continue;
		}

		for (const definition of getTypeDefinitions(name, scope)) {
			const definitionScope = context.sourceCode.getScope(definition.node);
			const definitionTypeState = {
				...normalizedTypeState,
				typeParameterTypes: getTypeParameterTypes(definition.node, context, getTypeArguments(heritage), normalizedTypeState),
			};
			if (definition.node.type === 'TSInterfaceDeclaration') {
				callSignatureStates.push(...getInterfaceCallSignatureBooleanStates(definition.node, context, definitionScope, {
					typeState: definitionTypeState,
					getReturnTypeBooleanState,
					visitedInterfaces,
				}));
			} else if (definition.node.type === 'TSTypeAliasDeclaration') {
				callSignatureStates.push(...getCallSignatureReturnTypes(definition.node.typeAnnotation, context, definitionScope, {typeState: definitionTypeState}).map(returnType =>
					getReturnTypeBooleanState(returnType, context, definitionScope, definitionTypeState),
				));
			}
		}
	}

	return callSignatureStates;
}

function getTypeReferenceBooleanState(node, context, scope, typeState) {
	if (isGlobalPromiseTypeReference(node, scope)) {
		return nonBoolean;
	}

	const normalizedTypeState = getTypeState(typeState);
	const {visitedTypeReferenceNodes} = normalizedTypeState;
	const name = getTypeName(node.typeName);
	if (visitedTypeReferenceNodes.has(node)) {
		return unknown;
	}

	visitedTypeReferenceNodes.add(node);

	const definitions = getTypeDefinitions(name, scope);
	let result = unknown;

	const interfaceDefinitions = getInterfaceDefinitions(name, scope);
	if (interfaceDefinitions.length > 0) {
		const callSignatureStates = interfaceDefinitions.flatMap(definition => {
			const definitionScope = context.sourceCode.getScope(definition.node);
			const definitionTypeState = {
				...normalizedTypeState,
				typeParameterTypes: getTypeParameterTypes(definition.node, context, getTypeArguments(node), normalizedTypeState),
			};
			return getInterfaceCallSignatureBooleanStates(definition.node, context, definitionScope, {
				typeState: definitionTypeState,
				getReturnTypeBooleanState: (returnType, context, scope, typeState) =>
					getTypeAnnotationBooleanState(returnType, context, scope, {...typeState, functionTypesAreBoolean: false}),
			});
		});
		result = callSignatureStates.length > 0
			? combineBooleanStates(callSignatureStates)
			: getTypeMembersBooleanState(
				interfaceDefinitions.flatMap(definition => definition.node.body.body),
				context,
				context.sourceCode.getScope(interfaceDefinitions[0].node),
				normalizedTypeState,
			);
	} else {
		const [definition] = definitions;
		if (definition?.node.type === 'TSTypeAliasDeclaration') {
			const definitionScope = context.sourceCode.getScope(definition.node);
			const definitionTypeState = {
				...normalizedTypeState,
				typeParameterTypes: getTypeParameterTypes(definition.node, context, getTypeArguments(node), normalizedTypeState),
			};
			result = getDirectTypeAnnotationBooleanState(definition.node.typeAnnotation, context, definitionScope, definitionTypeState);
		}
	}

	visitedTypeReferenceNodes.delete(node);
	if (
		result === unknown
		&& context.sourceCode.parserServices?.program
		&& canUseTypeInformationFallback(node, context, normalizedTypeState, scope, definitions)
	) {
		result = getTypeInformationBooleanState(node, context, normalizedTypeState.functionTypesAreBoolean, normalizedTypeState.allowNullish);
	}

	return result;
}

function getUnionTypeAnnotationBooleanState(node, context, scope, typeState) {
	const normalizedTypeState = getTypeState(typeState);
	const states = node.types.map(type => getTypeAnnotationBooleanState(type, context, scope, normalizedTypeState));
	const nonNullishStates = states.filter((_, index) => !nullishTypeAnnotationTypes.has(node.types[index].type));
	const nonNullishState = combineBooleanStates(nonNullishStates);

	if (!normalizedTypeState.allowNullish && nonNullishState === nonBoolean) {
		return nonBoolean;
	}

	return combineBooleanStates(normalizedTypeState.allowNullish ? nonNullishStates : states);
}

function getSimpleTypeAnnotationBooleanState(node) {
	if (!node) {
		return unknown;
	}

	if (
		nullishTypeAnnotationTypes.has(node.type)
		|| unknownTypeAnnotationTypes.has(node.type)
	) {
		return unknown;
	}

	if (node.type === 'TSBooleanKeyword') {
		return boolean;
	}

	if (node.type === 'TSLiteralType') {
		return typeof node.literal.value === 'boolean' ? boolean : nonBoolean;
	}

	if (node.type === 'TSTypePredicate') {
		return node.asserts ? nonBoolean : boolean;
	}

	// Flow type annotations. The tests do not use a Flow parser.
	/* node:coverage ignore next 3 */
	if (node.type === 'TypeAnnotation') {
		return node.typeAnnotation?.type === 'BooleanTypeAnnotation' ? boolean : nonBoolean;
	}

	return nonBoolean;
}

function getTypeAnnotationBooleanState(node, context, scope, typeState) {
	if (hasMissingRequiredTypeArguments(node, scope)) {
		return unknown;
	}

	const normalizedTypeState = getTypeState(typeState);

	if (
		node?.type === 'TSTypeAnnotation'
		|| node?.type === 'TSParenthesizedType'
	) {
		return getTypeAnnotationBooleanState(node.typeAnnotation, context, scope, normalizedTypeState);
	}

	if (node?.type === 'TSTypeReference') {
		const typeParameter = getTypeParameterResolution(node, context, normalizedTypeState);
		if (typeParameter) {
			return getTypeAnnotationBooleanState(typeParameter.type, context, scope, typeParameter.typeState);
		}
	}

	if (node?.type === 'TSFunctionType') {
		return normalizedTypeState.functionTypesAreBoolean
			? getTypeAnnotationBooleanState(node.returnType, context, scope, {...normalizedTypeState, functionTypesAreBoolean: false})
			: nonBoolean;
	}

	if (node?.type === 'TSUnionType') {
		return getUnionTypeAnnotationBooleanState(node, context, scope, normalizedTypeState);
	}

	if (node?.type === 'TSIntersectionType') {
		const callableTypes = node.types.filter(type => isCallableTypeAnnotation(type, context, scope, {typeState: normalizedTypeState}));
		if (callableTypes.length === 0 || !normalizedTypeState.functionTypesAreBoolean) {
			return nonBoolean;
		}

		return combineBooleanStates(callableTypes.map(type => getTypeAnnotationBooleanState(type, context, scope, normalizedTypeState)));
	}

	if (node?.type === 'TSTypeReference') {
		return getTypeReferenceBooleanState(node, context, scope, normalizedTypeState);
	}

	if (node?.type === 'TSTypeLiteral') {
		return getTypeMembersBooleanState(node.members, context, scope, normalizedTypeState);
	}

	return getSimpleTypeAnnotationBooleanState(node);
}

function getPromisedTypeReferenceBooleanState(node, context, scope, typeState) {
	const normalizedTypeState = getTypeState(typeState);
	const name = getTypeName(node.typeName);
	const typeParameter = getTypeParameterResolution(node, context, normalizedTypeState);
	if (typeParameter) {
		return getPromisedTypeAnnotationBooleanState(typeParameter.type, context, scope, typeParameter.typeState);
	}

	const typeArguments = getTypeArguments(node);
	if (isGlobalPromiseTypeReference(node, scope)) {
		return getTypeAnnotationBooleanState(typeArguments[0], context, scope, {
			...normalizedTypeState,
			functionTypesAreBoolean: false,
		});
	}

	const {visitedTypeReferenceNodes} = normalizedTypeState;
	if (!name || visitedTypeReferenceNodes.has(node)) {
		return unknown;
	}

	visitedTypeReferenceNodes.add(node);
	const definitions = getTypeDefinitions(name, scope);
	let result = unknown;
	const interfaceDefinitions = getInterfaceDefinitions(name, scope);
	if (interfaceDefinitions.length > 0) {
		const callSignatureStates = interfaceDefinitions.flatMap(definition => {
			const definitionScope = context.sourceCode.getScope(definition.node);
			const definitionTypeState = {
				...normalizedTypeState,
				typeParameterTypes: getTypeParameterTypes(definition.node, context, typeArguments, normalizedTypeState),
			};
			return getInterfaceCallSignatureBooleanStates(definition.node, context, definitionScope, {
				typeState: definitionTypeState,
				getReturnTypeBooleanState: (returnType, context, scope, typeState) =>
					getPromisedTypeAnnotationBooleanState(returnType, context, scope, {...typeState, functionTypesAreBoolean: false}),
			});
		});
		result = combineBooleanStates(callSignatureStates);
	} else {
		const [definition] = definitions;
		if (definition?.node.type === 'TSTypeAliasDeclaration') {
			const definitionScope = context.sourceCode.getScope(definition.node);
			const definitionTypeState = {
				...normalizedTypeState,
				typeParameterTypes: getTypeParameterTypes(definition.node, context, typeArguments, normalizedTypeState),
			};
			result = getPromisedTypeAnnotationBooleanState(definition.node.typeAnnotation, context, definitionScope, definitionTypeState);
		}
	}

	visitedTypeReferenceNodes.delete(node);
	if (
		result === unknown
		&& context.sourceCode.parserServices?.program
		&& canUseTypeInformationFallback(node, context, normalizedTypeState, scope, definitions)
	) {
		result = isCallableTypeAnnotation(node, context, scope, {typeState: normalizedTypeState})
			? getFunctionReturnTypeInformationBooleanState(node, context, normalizedTypeState.allowNullish)
			: getPromisedTypeInformationBooleanState(node, context, normalizedTypeState.allowNullish);
	}

	return result;
}

function getPromisedTypeAnnotationBooleanState(node, context, scope, typeState) {
	if (hasMissingRequiredTypeArguments(node, scope)) {
		return unknown;
	}

	const normalizedTypeState = getTypeState(typeState);

	if (
		node?.type === 'TSTypeAnnotation'
		|| node?.type === 'TSParenthesizedType'
	) {
		return getPromisedTypeAnnotationBooleanState(node.typeAnnotation, context, scope, normalizedTypeState);
	}

	if (node?.type === 'TSFunctionType') {
		if (!normalizedTypeState.functionTypesAreBoolean) {
			return nonBoolean;
		}

		if (isCallableTypeAnnotation(node.returnType, context, scope, {typeState: normalizedTypeState})) {
			return unknown;
		}

		return getPromisedTypeAnnotationBooleanState(node.returnType, context, scope, {...normalizedTypeState, functionTypesAreBoolean: false});
	}

	if (node?.type === 'TSUnionType') {
		return combineBooleanStates(
			node.types
				.filter(type => !nullishTypeAnnotationTypes.has(type.type) || !normalizedTypeState.allowNullish)
				.map(type => getPromisedTypeAnnotationBooleanState(type, context, scope, normalizedTypeState)),
		);
	}

	if (node?.type === 'TSIntersectionType') {
		const callableTypes = node.types.filter(type => isCallableTypeAnnotation(type, context, scope, {typeState: normalizedTypeState}));
		if (callableTypes.length > 0) {
			if (!normalizedTypeState.functionTypesAreBoolean) {
				return nonBoolean;
			}

			return combineBooleanStates(callableTypes.map(type => getPromisedTypeAnnotationBooleanState(type, context, scope, normalizedTypeState)));
		}

		const promisedTypes = node.types.filter(type => isPromisedTypeAnnotation(type, context, scope, {typeState: normalizedTypeState}));
		return promisedTypes.length > 0
			? combineBooleanStates(promisedTypes.map(type => getPromisedTypeAnnotationBooleanState(type, context, scope, normalizedTypeState)))
			: unknown;
	}

	if (node?.type === 'TSTypeLiteral') {
		return getPromisedTypeMembersBooleanState(node.members, context, scope, normalizedTypeState);
	}

	return node?.type === 'TSTypeReference'
		? getPromisedTypeReferenceBooleanState(node, context, scope, normalizedTypeState)
		: getTypeAnnotationBooleanState(node, context, scope, {...normalizedTypeState, functionTypesAreBoolean: false});
}

function getPromisedTypeMembersBooleanState(members, context, scope, typeState) {
	const normalizedTypeState = getTypeState(typeState);
	const callSignatures = members.filter(member => member.type === 'TSCallSignatureDeclaration');

	if (callSignatures.length > 0) {
		return normalizedTypeState.functionTypesAreBoolean
			? combineBooleanStates(callSignatures.map(member => getPromisedTypeAnnotationBooleanState(member.returnType, context, scope, {...normalizedTypeState, functionTypesAreBoolean: false})))
			: nonBoolean;
	}

	return members.length > 0 ? nonBoolean : unknown;
}

function isGlobalTypeReferenceName(name, scope) {
	return getTypeDefinitions(name, scope).length === 0;
}

function isGlobalPromiseTypeReference(node, scope) {
	if (node?.type !== 'TSTypeReference') {
		return false;
	}

	const typeName = getTypeName(node.typeName);
	return promiseValueTypeNames.has(typeName)
		&& getTypeArguments(node)?.length === 1
		&& isGlobalTypeReferenceName(typeName, scope);
}

function isGlobalPromiseTypeAnnotation(node, scope) {
	if (
		node?.type === 'TSTypeAnnotation'
		|| node?.type === 'TSParenthesizedType'
	) {
		return isGlobalPromiseTypeAnnotation(node.typeAnnotation, scope);
	}

	if (node?.type === 'TSUnionType') {
		const types = node.types.filter(type => !nullishTypeAnnotationTypes.has(type.type));
		return types.length > 0 && types.every(type => isGlobalPromiseTypeAnnotation(type, scope));
	}

	return isGlobalPromiseTypeReference(node, scope);
}

function getFunctionReturnTypeInformationBooleanState(node, context, allowNullish = true) {
	const {parserServices} = context.sourceCode;
	if (!parserServices?.program) {
		return unknown;
	}

	while (
		node?.type === 'TSTypeAnnotation'
		|| node?.type === 'TSParenthesizedType'
	) {
		node = node.typeAnnotation;
	}

	try {
		const checker = parserServices.program.getTypeChecker();
		const typeScriptNode = parserServices.esTreeNodeToTSNodeMap.get(node);
		const signature = isFunction(node) ? checker.getSignatureFromDeclaration(typeScriptNode) : undefined;
		const signatures = signature ? [signature] : parserServices.getTypeAtLocation(node).getCallSignatures();

		return combineBooleanStates(signatures.map(signature => {
			const returnType = checker.getReturnTypeOfSignature(signature);
			const nonNullableReturnType = checker.getNonNullableType(returnType);
			if (!allowNullish && nonNullableReturnType !== returnType) {
				return unknown;
			}

			if (checker.getAwaitedType(nonNullableReturnType) === nonNullableReturnType) {
				return getTypeBooleanState(nonNullableReturnType, checker, {functionTypesAreBoolean: false});
			}

			return hasUnresolvedTypeParameterReference(node.returnType, context, getTypeState(), context.sourceCode.getScope(node), false)
				? unknown
				: getPossiblyPromisedTypeBooleanState(nonNullableReturnType, checker, allowNullish);
		}));
		// The type checker is not expected to throw, but a crash here would break linting.
		/* node:coverage ignore next 3 */
	} catch {
		return unknown;
	}
}

function getFunctionBooleanState(node, context, visitedVariables = new Set()) {
	if (node.generator) {
		return nonBoolean;
	}

	const annotation = getJSDocumentFunctionReturnType(node, context);
	if (annotation) {
		const state = node.async ? unknown : getJSDocumentBooleanState(annotation, {allowNullish: true});
		return state === unknown ? getFunctionReturnTypeInformationBooleanState(node, context, false) : state;
	}

	const scope = context.sourceCode.getScope(node);
	// Functions can return promises without being async. Promise-valued variables are not predicates; only function return contracts get `Promise<T>` unwrapped here.
	const stateFromReturnType = getPromisedReturnTypeBooleanState(node.returnType, context, scope);
	if (stateFromReturnType !== unknown) {
		return stateFromReturnType;
	}

	if (hasUnresolvedTypeParameterReference(node.returnType, context, getTypeState(), scope, false)) {
		return getFunctionReturnTypeInformationBooleanState(node, context);
	}

	const stateFromDirectReturnType = node.async ? unknown : getTypeAnnotationBooleanState(node.returnType, context, scope, {functionTypesAreBoolean: false});
	if (stateFromDirectReturnType === boolean) {
		return boolean;
	}

	if (getPromisedTypeAnnotationBooleanState(node.returnType, context, scope, {functionTypesAreBoolean: false}) === boolean) {
		return unknown;
	}

	const stateFromTypeInformation = node.async ? unknown : getTypeInformationBooleanState(node, context);
	if (stateFromTypeInformation === boolean) {
		return boolean;
	}

	const stateFromReturnTypeInformation = getFunctionReturnTypeInformationBooleanState(node, context, false);
	if (stateFromReturnTypeInformation !== unknown) {
		return stateFromReturnTypeInformation;
	}

	const stateFromNullableReturnTypeInformation = getFunctionReturnTypeInformationBooleanState(node, context);
	if (stateFromNullableReturnTypeInformation !== unknown) {
		return stateFromNullableReturnTypeInformation === nonBoolean ? nonBoolean : unknown;
	}

	if (stateFromDirectReturnType !== unknown) {
		return stateFromDirectReturnType;
	}

	if (node.async && hasNullableType(node, context)) {
		return unknown;
	}

	if (stateFromTypeInformation !== unknown) {
		return stateFromTypeInformation;
	}

	return getFunctionBodyBooleanState(node, context, visitedVariables);
}

function getFunctionBodyBooleanState(node, context, visitedVariables = new Set()) {
	if (!node.body) {
		return unknown;
	}

	const returnExpression = getFunctionReturnExpression(node);
	if (returnExpression) {
		return getExpressionBooleanState(returnExpression, context, visitedVariables, false);
	}

	// The body is a block here. An empty body or a bare `return;` returns `undefined`.
	const statements = node.body.body;
	return statements.length === 0 || (statements.length === 1 && statements[0].type === 'ReturnStatement')
		? nonBoolean
		: unknown;
}

function getKnownIdentifierBooleanState(node, context, visitedVariables, functionValuesAreBoolean) {
	const variable = findVariable(context.sourceCode.getScope(node), node);
	if (!variable || (!getSupportedVariableDefinition(variable) && !getFunctionDefinitions(variable))) {
		return;
	}

	return getVariableBooleanState(variable, context, visitedVariables, functionValuesAreBoolean);
}

function getStaticExpressionBooleanState(node, context) {
	if (node.type === 'Identifier') {
		return unknown;
	}

	const staticValue = getStaticValueIfNoSideEffects(node, context)?.value;

	// `null` is a common placeholder before a boolean is assigned, like `undefined`.
	if (staticValue === undefined || staticValue === null || hasJSDocumentTypeReference(node, context)) {
		return unknown;
	}

	// Boolean static values are already handled by `isBooleanExpression()`, unless the expression is potentially mutable, and then `getStaticValueIfNoSideEffects()` has no value either.
	/* node:coverage ignore next */
	return typeof staticValue === 'boolean' ? boolean : nonBoolean;
}

const hasPotentiallyMutableExpression = (node, context) => {
	if (!node) {
		return false;
	}

	if (node.type === 'Identifier') {
		const variable = findVariable(context.sourceCode.getScope(node), node);
		const definition = variable?.defs.length === 1 ? variable.defs[0] : undefined;
		return Boolean(
			definition?.type === 'Variable'
			&& definition.node.init?.type === 'MemberExpression'
			&& hasPotentiallyMutableExpression(definition.node.init, context),
		);
	}

	if (node.type !== 'MemberExpression' || node.object.type !== 'Identifier') {
		return false;
	}

	const variable = findVariable(context.sourceCode.getScope(node.object), node.object);
	const definition = variable?.defs.length === 1 ? variable.defs[0] : undefined;
	return definition?.type === 'Variable' && definition.node.init?.type === 'ObjectExpression';
};

function getSimpleExpressionBooleanState(node) {
	return nonBooleanExpressionTypes.has(node.type) ? nonBoolean : unknown;
}

function getWrappedExpression(node) {
	if (expressionWrapperTypes.has(node.type)) {
		return node.argument ?? node.expression;
	}

	if (typeScriptExpressionWrapperTypes.has(node.type)) {
		return node.expression;
	}
}

function getDerivedExpressionBooleanState(node, context, visitedVariables, functionValuesAreBoolean) {
	if (node.type === 'Identifier') {
		return getKnownIdentifierBooleanState(node, context, visitedVariables, functionValuesAreBoolean) ?? unknown;
	}

	const wrappedExpression = getWrappedExpression(node);
	if (wrappedExpression) {
		return getExpressionBooleanState(wrappedExpression, context, visitedVariables, functionValuesAreBoolean);
	}

	if (node.type === 'AssignmentExpression') {
		return node.operator === '=' ? getExpressionBooleanState(node.right, context, visitedVariables, functionValuesAreBoolean) : unknown;
	}

	if (node.type === 'SequenceExpression') {
		return getExpressionBooleanState(node.expressions.at(-1), context, visitedVariables, functionValuesAreBoolean);
	}

	if (node.type === 'ConditionalExpression') {
		return combineBooleanStates([
			getExpressionBooleanState(node.consequent, context, visitedVariables, functionValuesAreBoolean),
			getExpressionBooleanState(node.alternate, context, visitedVariables, functionValuesAreBoolean),
		]);
	}

	return unknown;
}

function getExpressionBooleanState(node, context, visitedVariables = new Set(), functionValuesAreBoolean = true) {
	if (!node) {
		return unknown;
	}

	if (isFunction(node)) {
		return functionValuesAreBoolean
			? getFunctionBooleanState(node, context, visitedVariables)
			: nonBoolean;
	}

	if (
		node.type === 'Identifier'
		&& (
			hasJSDocumentTypeReference(node, context)
			|| withTypeInformation(node, context, ({type}) => type.getCallSignatures().length > 0)
		)
	) {
		const state = getKnownIdentifierBooleanState(node, context, visitedVariables, functionValuesAreBoolean);
		if (state !== undefined) {
			return state;
		}
	}

	const scope = context.sourceCode.getScope(node);
	const typeState = getTypeState();
	if (!hasUnresolvedTypeParameterReference(node.typeAnnotation, context, typeState, scope, false)) {
		// Documented bindings and supported callable identifiers use their declaration analysis above, since TypeScript may narrow references to a more specific type.
		if (functionValuesAreBoolean) {
			const stateFromReturnType = getFunctionReturnTypeInformationBooleanState(node, context, false);
			if (stateFromReturnType !== unknown) {
				return stateFromReturnType;
			}

			if (getFunctionReturnTypeInformationBooleanState(node, context) === boolean) {
				return unknown;
			}
		}

		const stateFromTypeInformation = getTypeInformationBooleanState(node, context, functionValuesAreBoolean);
		if (stateFromTypeInformation !== unknown) {
			return stateFromTypeInformation;
		}
	}

	const stateFromTypeAnnotation = getDirectTypeAnnotationBooleanState(node.typeAnnotation, context, scope, {functionTypesAreBoolean: functionValuesAreBoolean});
	if (stateFromTypeAnnotation !== unknown) {
		return stateFromTypeAnnotation;
	}

	if (
		!hasPotentiallyMutableExpression(node, context)
		&& isBooleanExpression(node, context, visitedVariables)
	) {
		return boolean;
	}

	const stateFromStaticValue = getStaticExpressionBooleanState(node, context);
	if (stateFromStaticValue !== unknown) {
		return stateFromStaticValue;
	}

	const stateFromSimpleExpression = getSimpleExpressionBooleanState(node);
	if (stateFromSimpleExpression !== unknown) {
		return stateFromSimpleExpression;
	}

	return getDerivedExpressionBooleanState(node, context, visitedVariables, functionValuesAreBoolean);
}

const isBooleanVariable = (variable, context, visitedVariables) => {
	const {sourceCode} = context;

	const functionDefinitions = getFunctionDefinitions(variable);
	if (functionDefinitions) {
		return !hasGeneratorFunctionImplementation(variable.defs)
			&& functionDefinitions.every(definition => isBooleanFunctionDefinition(definition, context));
	}

	const definition = getSupportedVariableDefinition(variable);
	if (!definition) {
		return false;
	}

	const {name} = definition;

	if (name.typeAnnotation || getJSDocumentValueTypeAnnotation(name, context)) {
		return isBooleanTypeAnnotatedValue(name, context);
	}

	if (definition.type === 'Parameter') {
		// Some parsers (such as Svelte's `{#each}` bindings) create `Parameter` definitions whose owner is not a function and has no `params` list.
		if (!isFunction(definition.node)) {
			return false;
		}

		const parameter = findParameter(definition.node.params, name);

		return parameter?.type === 'AssignmentPattern'
			&& isBooleanExpression(parameter.right, context);
	}

	if (!hasPotentiallyMutableExpression(name, context) && isBooleanExpression(name, context)) {
		return true;
	}

	if (definition.type === 'Variable') {
		if (hasPotentiallyMutableExpression(definition.node.init, context)) {
			return false;
		}

		return isBooleanValue(definition.node.init, context, visitedVariables);
	}

	return definition.type === 'FunctionName' && isBooleanFunctionDefinition(definition, context);
};

function getParameterBooleanState(definition, context, visitedVariables, functionValuesAreBoolean) {
	if (!isFunction(definition.node)) {
		return unknown;
	}

	const parameter = findParameter(definition.node.params, definition.name);

	return parameter?.type === 'AssignmentPattern'
		? getExpressionBooleanState(parameter.right, context, visitedVariables, functionValuesAreBoolean)
		: unknown;
}

function getDirectTypeAnnotationBooleanState(node, context, scope, typeState) {
	if (hasMissingRequiredTypeArguments(node, scope)) {
		return unknown;
	}

	if (isGlobalPromiseTypeAnnotation(node, scope)) {
		return nonBoolean;
	}

	const normalizedTypeState = getTypeState(typeState);
	const stateFromFunctionTypeAnnotation = getFunctionTypeAnnotationBooleanState(node, context, scope, normalizedTypeState);
	if (stateFromFunctionTypeAnnotation !== unknown) {
		return stateFromFunctionTypeAnnotation;
	}

	const isCallable = isCallableTypeAnnotation(node, context, scope);
	if (
		isCallable
		&& getPromisedTypeAnnotationBooleanState(node, context, scope, {...normalizedTypeState, allowNullish: true}) === boolean
	) {
		return unknown;
	}

	if (
		isCallable
		&& isPromisedTypeAnnotation(node, context, scope)
	) {
		return unknown;
	}

	return getTypeAnnotationBooleanState(node, context, scope, normalizedTypeState);
}

function getDefinitionBooleanState(definition, context, visitedVariables, functionValuesAreBoolean) {
	const scope = context.sourceCode.getScope(definition.name);
	const annotation = getJSDocumentValueTypeAnnotation(definition.name, context);
	if (annotation) {
		const state = getJSDocumentBooleanState(annotation, {allowNullish: true, functionTypesAreBoolean: functionValuesAreBoolean});
		return state === unknown ? getTypeInformationBooleanState(definition.name, context, functionValuesAreBoolean) : state;
	}

	const stateFromTypeAnnotation = getDirectTypeAnnotationBooleanState(definition.name.typeAnnotation, context, scope, {functionTypesAreBoolean: functionValuesAreBoolean});
	if (stateFromTypeAnnotation !== unknown) {
		return stateFromTypeAnnotation;
	}

	if (definition.type === 'Parameter') {
		return getParameterBooleanState(definition, context, visitedVariables, functionValuesAreBoolean);
	}

	if (definition.type === 'Variable') {
		if (definition.node.parent.parent?.type === 'ForInStatement') {
			return nonBoolean;
		}

		return getExpressionBooleanState(definition.node.init, context, visitedVariables, functionValuesAreBoolean);
	}

	// `getSupportedVariableDefinition()` only returns `Variable`, `Parameter`, and `FunctionName` definitions.
	return functionValuesAreBoolean
		? getFunctionBooleanState(definition.node, context, visitedVariables)
		: nonBoolean;
}

function getReferenceWriteBooleanState(reference, context, visitedVariables, functionValuesAreBoolean) {
	const {parent} = reference.identifier;
	if (
		parent.type === 'ForInStatement'
		|| parent.type === 'UpdateExpression'
		|| (
			parent.type === 'AssignmentExpression'
			&& parent.operator !== '='
			&& !logicalAssignmentOperators.has(parent.operator)
		)
	) {
		return nonBoolean;
	}

	if (parent.type !== 'AssignmentExpression') {
		return unknown;
	}

	return getExpressionBooleanState(reference.writeExpr, context, visitedVariables, functionValuesAreBoolean);
}

function getVariableBooleanState(variable, context, visitedVariables = new Set(), functionValuesAreBoolean = true) {
	if (!variable || visitedVariables.has(variable)) {
		return unknown;
	}

	visitedVariables.add(variable);

	const functionDefinitions = getFunctionDefinitions(variable);
	const definition = getSupportedVariableDefinition(variable);
	if (
		!functionDefinitions
		&& !definition
	) {
		visitedVariables.delete(variable);
		return unknown;
	}

	let result;
	if (functionDefinitions && !functionValuesAreBoolean) {
		result = nonBoolean;
	} else if (functionDefinitions) {
		if (hasGeneratorFunctionImplementation(variable.defs)) {
			result = nonBoolean;
		} else {
			result = combineBooleanStates(functionDefinitions.map(definition =>
				getFunctionBooleanState(definition.node, context, visitedVariables),
			));
		}
	} else {
		result = getDefinitionBooleanState(definition, context, visitedVariables, functionValuesAreBoolean);
	}

	const writeStates = variable.references
		.filter(reference => reference.writeExpr || ['ForInStatement', 'UpdateExpression'].includes(reference.identifier.parent.type))
		.map(reference => getReferenceWriteBooleanState(reference, context, visitedVariables, functionValuesAreBoolean));
	if (writeStates.length > 0) {
		result = combineVariableBooleanStates([
			result,
			...writeStates,
		]);
	}

	if (
		result === unknown
		&& functionValuesAreBoolean
		&& isBooleanVariable(variable, context, visitedVariables)
	) {
		result = boolean;
	}

	visitedVariables.delete(variable);
	return result;
}

function getBooleanPropertyName(node, sourceCode) {
	const propertyNameNode = node.type === 'TSParameterProperty' ? getParameterPropertyNameNode(node) : node.key;

	if (
		!node.computed
		&& [
			'Identifier',
			'PrivateIdentifier',
		].includes(propertyNameNode?.type)
	) {
		return propertyNameNode.name;
	}

	if (
		propertyNameNode?.type === 'Literal'
		&& typeof propertyNameNode.value === 'string'
	) {
		return propertyNameNode.value;
	}

	const name = getPropertyName(node, sourceCode.getScope(node));

	return typeof name === 'string' ? name : undefined;
}

function getTypeScriptNameParts(node) {
	if (node?.type === 'Identifier') {
		return [node.name];
	}

	if (node?.type === 'Literal' && typeof node.value === 'string') {
		return [node.value];
	}

	// The remaining node type is `TSQualifiedName`.
	return [...getTypeScriptNameParts(node.left), ...getTypeScriptNameParts(node.right)];
}

function getTypeScriptModuleKind(node) {
	if (node.global) {
		return 'global';
	}

	if (node.id.type === 'Literal') {
		return 'module';
	}

	return 'namespace';
}

function getTypeScriptModulePath(node) {
	const path = [];
	for (let current = node; current; current = current.parent) {
		if (current.type !== 'TSModuleDeclaration') {
			continue;
		}

		const kind = getTypeScriptModuleKind(current);
		const {declare: isDeclared} = current;
		path.unshift(...getTypeScriptNameParts(current.id).map(name => ({name, kind, isDeclared})));
	}

	return path;
}

function getMemberReportIdentity(node, sourceCode) {
	if (typeScriptMemberTypes.has(node.type)) {
		const interfaceNode = node.parent?.parent;
		const interfaceName = interfaceNode?.type === 'TSInterfaceDeclaration' ? interfaceNode.id.name : undefined;
		if (interfaceName) {
			const path = getTypeScriptModulePath(interfaceNode.parent);

			const isExportedInterface = interfaceNode.parent?.type === 'ExportNamedDeclaration';
			if (path.length > 0 && !isExportedInterface && path.every(({kind, isDeclared}) => kind === 'namespace' && !isDeclared)) {
				return {owner: interfaceNode.parent, name: interfaceName};
			}

			const ownerName = path[0]?.name ?? interfaceName;
			const lexicalOwner = path.some(({kind}) => kind !== 'namespace') ? undefined : findVariable(sourceCode.getScope(node), ownerName);
			const owner = lexicalOwner ?? (path.length > 0 ? path.map(({kind, name}) => `${kind}:${name}`).join('/') : undefined);

			if (owner) {
				return {owner, name: [...path.map(({name}) => name), interfaceName].join('.')};
			}
		}
	}

	return {owner: node.parent};
}

const getMemberReportKey = node => [
	node.static ? 'static' : 'instance',
	node.key?.type === 'PrivateIdentifier' ? 'private' : 'public',
].join(':');

function getPromisedReturnTypeBooleanState(node, context, scope) {
	if (hasUnresolvedTypeParameterReference(node, context, getTypeState(), scope, false)) {
		return unknown;
	}

	if (isCallableTypeAnnotation(node, context, scope)) {
		return nonBoolean;
	}

	const state = getPromisedTypeAnnotationBooleanState(node, context, scope, {functionTypesAreBoolean: false, allowNullish: false});
	if (state !== unknown) {
		return state;
	}

	return getPromisedTypeAnnotationBooleanState(node, context, scope, {functionTypesAreBoolean: false}) === nonBoolean
		? nonBoolean
		: unknown;
}

function getParameterPropertyNameNode(node) {
	const parameter = unwrapParameter(node.parameter);
	return parameter.type === 'AssignmentPattern' ? parameter.left : parameter;
}

function getGetterBooleanState(node, context) {
	const scope = context.sourceCode.getScope(node);
	if (node.type === 'Identifier') {
		return getVariableBooleanState(findVariable(scope, node), context);
	}

	if (node.type === 'TSMethodSignature') {
		return getDirectTypeAnnotationBooleanState(node.returnType, context, scope, {functionTypesAreBoolean: false, allowNullish: false});
	}

	const annotation = getJSDocumentReturnType(node, context);
	const stateFromReturnType = annotation
		? getJSDocumentBooleanState(annotation, {allowNullish: true})
		: getTypeAnnotationBooleanState(node.returnType, context, scope, {functionTypesAreBoolean: false});
	if (stateFromReturnType !== unknown) {
		return stateFromReturnType;
	}

	const stateFromTypeInformation = withTypeInformation(node, context, ({checker}) => {
		const typeScriptNode = context.sourceCode.parserServices.esTreeNodeToTSNodeMap.get(node);
		const signature = checker.getSignatureFromDeclaration(typeScriptNode);
		return signature ? getTypeBooleanState(checker.getReturnTypeOfSignature(signature), checker, {functionTypesAreBoolean: false}) : unknown;
	}) ?? unknown;
	if (stateFromTypeInformation !== unknown) {
		return stateFromTypeInformation;
	}

	return annotation ? unknown : getFunctionBodyBooleanState(node, context);
}

function isBooleanProperty(node, context) {
	const {sourceCode} = context;

	if (node.type === 'TSParameterProperty') {
		return isBooleanVariable(findVariable(sourceCode.getScope(node), getParameterPropertyNameNode(node)), context);
	}

	if (node.kind === 'get') {
		return getGetterBooleanState(node.value ?? node, context) === boolean;
	}

	// Setters are skipped by `checkProperty()`.
	if (node.type === 'Property') {
		if (node.parent.type !== 'ObjectExpression') {
			return false;
		}

		return getJSDocumentValueTypeAnnotation(node, context)
			? isBooleanTypeAnnotatedValue(node, context)
			: isBooleanValue(node.value, context);
	}

	if (methodDefinitionTypes.has(node.type)) {
		return !['constructor', 'set'].includes(node.kind) && isBooleanFunctionValue(node.value, context);
	}

	if (propertyDefinitionTypes.has(node.type)) {
		return node.typeAnnotation || getJSDocumentValueTypeAnnotation(node, context)
			? isBooleanTypeAnnotatedValue(node, context)
			: isBooleanValue(node.value, context);
	}

	if (node.type === 'TSPropertySignature') {
		return isBooleanTypeAnnotatedValue(node, context);
	}

	// The remaining node type is `TSMethodSignature`.
	const scope = sourceCode.getScope(node);

	return getDirectTypeAnnotationBooleanState(node.returnType, context, scope, {functionTypesAreBoolean: false, allowNullish: false}) === boolean
		|| getPromisedReturnTypeBooleanState(node.returnType, context, scope) === boolean;
}

function getExplicitPropertyBooleanState(node, context) {
	const {sourceCode} = context;

	if (node.type === 'TSParameterProperty') {
		return getVariableBooleanState(findVariable(sourceCode.getScope(node), getParameterPropertyNameNode(node)), context);
	}

	if (node.kind === 'get') {
		return getGetterBooleanState(node.value ?? node, context);
	}

	// Setters are skipped by `checkProperty()`.
	if (node.type === 'Property' && node.parent.type !== 'ObjectExpression') {
		return unknown;
	}

	if (node.type === 'Property' || propertyDefinitionTypes.has(node.type)) {
		const annotation = getJSDocumentValueTypeAnnotation(node, context);
		if (annotation) {
			const state = getJSDocumentBooleanState(annotation, {allowNullish: true, functionTypesAreBoolean: true});
			return state === unknown ? getTypeInformationBooleanState(node, context) : state;
		}

		if (node.shorthand) {
			return getVariableBooleanState(findVariable(sourceCode.getScope(node), node.key), context);
		}

		return node.typeAnnotation
			? getDirectTypeAnnotationBooleanState(node.typeAnnotation, context, sourceCode.getScope(node))
			: getExpressionBooleanState(node.value, context);
	}

	if (methodDefinitionTypes.has(node.type)) {
		return ['constructor', 'set'].includes(node.kind) ? unknown : getFunctionBooleanState(node.value, context);
	}

	if (node.type === 'TSPropertySignature') {
		return getDirectTypeAnnotationBooleanState(node.typeAnnotation, context, sourceCode.getScope(node), {allowNullish: false});
	}

	// The remaining node type is `TSMethodSignature`.
	const scope = sourceCode.getScope(node);
	const hasUnresolvedReturnType = hasUnresolvedTypeParameterReference(node.returnType, context, getTypeState(), scope, false);
	const stateFromPromisedReturnType = getPromisedReturnTypeBooleanState(node.returnType, context, scope);

	return stateFromPromisedReturnType === unknown
		&& !hasUnresolvedReturnType
		&& getPromisedTypeAnnotationBooleanState(node.returnType, context, scope, {functionTypesAreBoolean: false}) !== boolean
		&& !isPromisedTypeAnnotation(node.returnType, context, scope)
		? getTypeAnnotationBooleanState(node.returnType, context, scope, {functionTypesAreBoolean: false, allowNullish: false})
		: stateFromPromisedReturnType;
}

function getPropertyBooleanState(node, context) {
	const state = getExplicitPropertyBooleanState(node, context);
	// A fallback for members the explicit analysis cannot decide. No known input reaches it, as the explicit analysis covers what `isBooleanProperty()` detects.
	/* node:coverage ignore next */
	return state === unknown && isBooleanProperty(node, context) ? boolean : state;
}

function getSuggestions(variable, prefixes, context, nameForPrefixCheck) {
	const [definition] = variable.defs;
	if (
		!shouldSuggestRename(variable)
		|| variable.references.some(reference => reference.vueUsedInTemplate)
		|| (definition && isParameterPropertyDefinition(definition))
	) {
		return;
	}

	const scopes = [
		...variable.references.map(reference => reference.from),
		variable.scope,
	];
	const nameRange = definition?.type === 'Parameter'
		? getJSDocumentParameterNameRange(definition.name, context)
		: undefined;
	// Each prefix gives a different valid identifier, so every prefix gets its own suggestion.
	return prefixes.map(prefix => {
		const replacement = getAvailableVariableName(getReactHookReplacementName({name: variable.name, nameForPrefixCheck}, prefix), scopes);

		return {
			messageId: MESSAGE_ID_SUGGESTION,
			data: {replacement},
			fix(fixer) {
				const fixes = renameVariable(variable, replacement, context, fixer);
				if (nameRange) {
					fixes.push(fixer.replaceTextRange(nameRange, replacement));
				}

				return fixes;
			},
		};
	});
}

function isAutofixableVariable(variable, context) {
	const [definition] = variable.defs;
	if (
		variable.scope.type === 'global'
		|| definition?.type !== 'Variable'
		|| isInDeclareContext(definition.node)
		|| getFunctionValue(definition.node.init)
		|| getVariableIdentifiers(variable).some(identifier =>
			isExportedIdentifier(identifier)
			|| isExportDefaultIdentifier(identifier)
			|| isExportSpecifierLocal(identifier),
		)
	) {
		return false;
	}

	const {sourceCode} = context;
	const scope = sourceCode.getScope(definition.name);
	const annotation = getJSDocumentTypeAnnotation(definition.name, context);
	if (
		annotation
		&& getJSDocumentBooleanState(annotation, {functionTypesAreBoolean: true}) === boolean
		&& getJSDocumentBooleanState(annotation) !== boolean
	) {
		return false;
	}

	return !isBooleanFunctionLikeTypeAnnotation(definition.name.typeAnnotation, context, scope)
		&& !isBooleanFunctionReference(definition.node.init, context)
		&& !isBooleanReturningFunctionReference(definition.node.init, context)
		&& getFunctionReturnTypeInformationBooleanState(definition.node.init, context, false) !== boolean;
}

function isInDeclareContext(node) {
	for (let currentNode = node; currentNode; currentNode = currentNode.parent) {
		if (currentNode.declare) {
			return true;
		}
	}

	return false;
}

function getAutofix({
	variable,
	prefixes,
	context,
	suggestions,
	nameForPrefixCheck,
}) {
	if (
		!suggestions
		|| !isAutofixableVariable(variable, context)
	) {
		return;
	}

	const [prefix] = prefixes;
	const replacement = getReactHookReplacementName({name: variable.name, nameForPrefixCheck}, prefix);
	const suggestion = suggestions.find(suggestion => suggestion.data.replacement === replacement);

	return suggestion?.fix;
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {
		checkVariables,
		checkArguments,
		checkFunctions,
		checkMethods,
		checkFields,
		prefixes,
		ignore,
		ignoreExports,
		wrappers,
	} = getPreparedOptions(context.options[0]);

	if (prefixes.length === 0) {
		return;
	}

	const checkVariable = variable => {
		// Variables without definitions (globals, `arguments`) are never checked, and the global scope can hold more than a thousand of them.
		if (
			variable.defs.length === 0
			|| (variable.scope.type === 'functionType' && !stripLeadingUnderscores(variable.name))
			|| matchesAnyRegExp(variable.name, ignore)
			|| (matchesAnyRegExp(variable.name, ignoreExports) && variable.identifiers.some(identifier => isExportedIdentifier(identifier)))
			|| isDestructuredVariable(variable)
		) {
			return;
		}

		const option = getVariableOption(variable);
		const mode = variableModes[option];
		if (!option || mode === NEVER) {
			return;
		}

		const nameForPrefixCheck = getNameForPrefixCheck(variable, context);
		const booleanPrefix = getBooleanPrefix(nameForPrefixCheck, prefixes);
		if (booleanPrefix) {
			const booleanState = getVariableBooleanState(variable, context);
			const booleanWrapperState = wrappers.size === 0 || booleanState === boolean
				? unknown
				: getBooleanWrapperVariableState({
					variable,
					definition: getSupportedVariableDefinition(variable),
					context,
					wrappers,
				});
			const effectiveBooleanState = booleanWrapperState === unknown ? booleanState : booleanWrapperState;
			if (
				effectiveBooleanState === nonBoolean
				&& !isBooleanReactReferenceVariable(variable, context)
				&& !isBooleanVueReferenceVariable(variable, context)
			) {
				const [definition] = variable.defs;

				context.report({
					node: definition.name,
					messageId: MESSAGE_ID_NON_BOOLEAN_PREFIX,
					data: {
						name: nameForPrefixCheck,
						prefix: booleanPrefix,
					},
				});
			}

			return;
		}

		// For names without a boolean prefix, only structurally-boolean values are flagged.
		// `isBooleanVariable` is a cheaper check than the full `getVariableBooleanState` analysis,
		// so bail out on the common non-boolean case before running the expensive check.
		if (mode !== ALWAYS) {
			return;
		}

		if (
			!isBooleanVariable(variable, context)
			|| getVariableBooleanState(variable, context) === nonBoolean
		) {
			return;
		}

		const [definition] = variable.defs;
		const suggest = getSuggestions(variable, prefixes, context, nameForPrefixCheck);

		context.report({
			node: definition.name,
			messageId: MESSAGE_ID,
			data: {
				name: nameForPrefixCheck,
				prefixes: formatPrefixes(prefixes),
			},
			fix: getAutofix({
				variable,
				prefixes,
				context,
				suggestions: suggest,
				nameForPrefixCheck,
			}),
			suggest,
		});
	};

	const variableModes = {checkVariables, checkArguments, checkFunctions};
	const memberReports = new Map();
	const getMemberReport = (node, name) => {
		const {owner, name: qualifiedName} = getMemberReportIdentity(node, context.sourceCode);
		let reports = memberReports.get(owner);
		if (!reports) {
			reports = new Map();
			memberReports.set(owner, reports);
		}

		const key = `${qualifiedName ?? ''}:${name}:${getMemberReportKey(node)}`;
		let memberReport = reports.get(key);
		if (!memberReport) {
			memberReport = {
				reported: false,
				states: [],
			};
			reports.set(key, memberReport);
		}

		return memberReport;
	};

	context.on('Program', node => {
		for (const scope of getScopes(context.sourceCode.getScope(node))) {
			for (const variable of scope.variables) {
				checkVariable(variable);
			}
		}
	});

	const checkProperty = (node, mode) => {
		if (mode === NEVER) {
			return;
		}

		const name = getBooleanPropertyName(node, context.sourceCode);

		if (
			!name
			|| matchesAnyRegExp(name, ignore)
		) {
			return;
		}

		if (isSetter(node)) {
			return;
		}

		const booleanPrefix = getBooleanPrefix(name, prefixes);
		const reportNode = node.key ?? getParameterPropertyNameNode(node);
		const shouldDeduplicate = methodDefinitionTypes.has(node.type)
			|| typeScriptMemberTypes.has(node.type)
			|| (node.type === 'Property' && (node.method || node.kind === 'get'));
		const report = problem => {
			if (!shouldDeduplicate) {
				context.report(problem);
				return;
			}

			const memberReport = getMemberReport(node, name);
			if (memberReport.reported) {
				return;
			}

			memberReport.reported = true;
			context.report(problem);
		};

		if (booleanPrefix) {
			const booleanState = getPropertyBooleanState(node, context);

			if (booleanState === nonBoolean) {
				report({
					node: reportNode,
					messageId: MESSAGE_ID_NON_BOOLEAN_PREFIX,
					data: {
						name,
						prefix: booleanPrefix,
					},
				});
			}

			return;
		}

		if (mode !== ALWAYS) {
			return;
		}

		if (shouldDeduplicate) {
			const memberReport = getMemberReport(node, name);
			memberReport.states.push({
				node,
				state: getPropertyBooleanState(node, context),
			});
			memberReport.problem ??= {
				node: reportNode,
				messageId: MESSAGE_ID,
				data: {
					name,
					prefixes: formatPrefixes(prefixes),
				},
			};
			return;
		}

		// For names without a boolean prefix, only structurally-boolean values are flagged.
		// `isBooleanProperty` is a cheaper check than the full `getPropertyBooleanState` analysis,
		// so bail out on the common non-boolean case before running the expensive check.
		if (
			!isBooleanProperty(node, context)
		) {
			return;
		}

		if (getExplicitPropertyBooleanState(node, context) === nonBoolean) {
			return;
		}

		report({
			node: reportNode,
			messageId: MESSAGE_ID,
			data: {
				name,
				prefixes: formatPrefixes(prefixes),
			},
		});
	};

	context.onExit('Program', () => {
		for (const reports of memberReports.values()) {
			for (const {problem, states} of reports.values()) {
				const hasOverloadSignature = states.some(({node}) =>
					methodDefinitionTypes.has(node.type)
					&& !node.value?.body,
				);
				const statesToCombine = states
					.filter(({node}) =>
						!hasOverloadSignature
						|| !methodDefinitionTypes.has(node.type)
						|| !node.value?.body,
					)
					.map(({state}) => state);

				if (problem && combineBooleanStates(statesToCombine) === boolean) {
					context.report(problem);
				}
			}
		}
	});

	const checkClassBody = node => {
		for (const element of node.body) {
			const mode = methodDefinitionTypes.has(element.type) ? checkMethods : checkFields;
			checkProperty(element, mode);
		}
	};

	if (checkMethods !== NEVER || checkFields !== NEVER) {
		context.on('Property', node => {
			const mode = node.method || ['get', 'set'].includes(node.kind) ? checkMethods : checkFields;
			checkProperty(node, mode);
		});
		context.on('ClassBody', checkClassBody);
	}

	if (checkFields !== NEVER) {
		context.on('TSParameterProperty', node => checkProperty(node, checkFields));
		context.on('TSPropertySignature', node => checkProperty(node, checkFields));
	}

	if (checkMethods !== NEVER) {
		context.on('TSMethodSignature', node => checkProperty(node, checkMethods));
	}
};

const patternListSchema = {
	type: 'array',
	items: {
		type: ['string', 'object'],
		additionalProperties: true,
	},
	uniqueItems: true,
};

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Enforce consistent naming for boolean names.',
			recommended: true,
		},
		fixable: 'code',
		hasSuggestions: true,
		schema: [
			{
				type: 'object',
				description: 'Rule options.',
				additionalProperties: false,
				patternProperties: {
					'^checkProperties$': {},
				},
				properties: {
					checkVariables: {
						enum: [ALWAYS, PROHIBIT, NEVER],
						description: 'How to check variable names.',
					},
					checkArguments: {
						enum: [ALWAYS, PROHIBIT, NEVER],
						description: 'How to check parameter names.',
					},
					checkFunctions: {
						enum: [ALWAYS, PROHIBIT, NEVER],
						description: 'How to check function names.',
					},
					checkMethods: {
						enum: [ALWAYS, PROHIBIT, NEVER],
						description: 'How to check object and class methods, getters, and TypeScript method signatures. Setter names are ignored because setters do not return values.',
					},
					checkFields: {
						enum: [ALWAYS, PROHIBIT, NEVER],
						description: 'How to check object properties, class fields, TypeScript property signatures, and constructor parameter properties.',
					},
					prefixes: {
						type: 'object',
						description: 'Boolean name prefixes to allow or disallow.',
						additionalProperties: {
							type: 'boolean',
							description: 'Whether the prefix is allowed.',
						},
						propertyNames: {
							description: 'Prefix name.',
							pattern: '^[a-z][a-zA-Z0-9]*$',
						},
					},
					wrappers: {
						type: 'object',
						description: 'Wrapper type names and their boolean-like value members.',
						additionalProperties: {
							type: 'string',
							description: 'The property or method that provides the wrapped value.',
							minLength: 1,
						},
					},
					ignore: {
						...patternListSchema,
						description: 'Patterns to ignore.',
					},
					ignoreExports: {
						...patternListSchema,
						description: 'Patterns to ignore for directly exported variable and function names.',
					},
				},
			},
		],
		defaultOptions: [{
			checkVariables: ALWAYS,
			checkArguments: ALWAYS,
			checkFunctions: ALWAYS,
			checkMethods: NEVER,
			checkFields: NEVER,
			ignore: [],
			ignoreExports: [],
			wrappers: {},
		}],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
