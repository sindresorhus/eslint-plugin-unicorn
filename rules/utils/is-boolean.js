import {findVariable, getPropertyName} from '@eslint-community/eslint-utils';
import typedArray from '../shared/typed-array.js';
import getConstVariableInitializer, {getVariableInitializerFromDefinition} from './get-const-variable-initializer.js';
import getFunctionFromIdentifier from './get-function-from-identifier.js';
import {getStaticValueForControlFlow} from './get-static-value.js';
import {getFunctionReturnExpression} from './function-body.js';
import {hasStrictNullChecks, isOptionalSymbol, withTypeInformation} from './types.js';
import {hasWriteAfterInitialization, isUnassignedParameter} from './scope.js';
import {getJSDocumentTypeAnnotation, getJSDocumentReturnType} from './jsdoc-type.js';
import {getJSDocumentBooleanState} from './get-jsdoc-boolean-state.js';
import {
	createTypeCheckers,
	getDefinitionInitializer,
	getJSDocumentCallableReturnType,
	hasJSDocumentTypeReference,
} from './type-helpers.js';
import unwrapTypeScriptExpression, {hasTypeScriptTypeAssertion, unwrapChainAndTypeScriptExpression} from './unwrap-typescript-expression.js';
import {isIndexedCollection} from './is-array.js';
import isString from './is-string.js';
import isTypeScriptFile from './is-typescript-file.js';

const booleanBinaryOperators = new Set([
	'>',
	'>=',
	'<',
	'<=',
	'==',
	'===',
	'!=',
	'!==',
	'in',
	'instanceof',
]);

const isBooleanOperatorExpression = node =>
	(node.type === 'BinaryExpression' && booleanBinaryOperators.has(node.operator))
	|| (node.type === 'UnaryExpression' && ['!', 'delete'].includes(node.operator));

const booleanIntrinsicNames = new Set(['boolean', 'true', 'false']);
const booleanGlobalFunctions = new Set(['Boolean', 'isFinite', 'isNaN']);
const nullishTypeAnnotationTypes = new Set([
	'TSNullKeyword',
	'TSUndefinedKeyword',
]);

const booleanStaticMethods = new Map([
	['Array', new Set(['isArray'])],
	['ArrayBuffer', new Set(['isView'])],
	['Atomics', new Set(['isLockFree'])],
	['Error', new Set(['isError'])],
	['Number', new Set(['isFinite', 'isInteger', 'isNaN', 'isSafeInteger'])],
	['Object', new Set(['hasOwn', 'is', 'isExtensible', 'isFrozen', 'isSealed'])],
	['Reflect', new Set(['defineProperty', 'deleteProperty', 'has', 'isExtensible', 'preventExtensions', 'set', 'setPrototypeOf'])],
	['URL', new Set(['canParse'])],
]);

const booleanMethodsByExpressionKind = new Map([
	['array', new Set(['every', 'includes', 'some'])],
	['keyedCollection', new Set(['has'])],
	['regexp', new Set(['test'])],
	['set', new Set(['has', 'isDisjointFrom', 'isSubsetOf', 'isSupersetOf'])],
	['string', new Set(['endsWith', 'includes', 'isWellFormed', 'startsWith'])],
	['weakSet', new Set(['has'])],
]);

const booleanPropertiesByExpressionKind = new Map([
	['regexp', new Set(['dotAll', 'global', 'hasIndices', 'ignoreCase', 'multiline', 'sticky', 'unicode', 'unicodeSets'])],
]);

const createNamedTypeChecker = names => createTypeCheckers({
	targetTypeNames: new Set(names),
	checkClassHeritage: false,
}).isTarget;

const mutableKeyedCollectionNames = ['Map', 'Set', 'WeakMap', 'WeakSet'];
const {isTarget: isMutableKeyedCollection} = createTypeCheckers({
	targetTypeNames: new Set(mutableKeyedCollectionNames),
	nonTargetTypeNames: new Set(['ReadonlyMap', 'ReadonlySet']),
	targetConstructorNames: mutableKeyedCollectionNames,
	checkClassHeritage: false,
});

const expressionKindCheckers = new Map([
	['array', isIndexedCollection],
	['keyedCollection', createNamedTypeChecker(['Map', 'ReadonlyMap', 'WeakMap', 'URLSearchParams', 'Headers', 'FormData'])],
	['regexp', createNamedTypeChecker(['RegExp'])],
	['set', createNamedTypeChecker(['Set', 'ReadonlySet'])],
	['string', isString],
	['weakSet', createNamedTypeChecker(['WeakSet'])],
]);

// Identifiers use their binding types. The other nodes cannot produce primitive booleans, so they skip static evaluation.
const excludedStaticBooleanNodeTypes = new Set([
	'ArrayExpression',
	'ArrowFunctionExpression',
	'ClassExpression',
	'FunctionExpression',
	'Identifier',
	'NewExpression',
	'ObjectExpression',
	'TaggedTemplateExpression',
	'TemplateLiteral',
]);

const isBooleanStaticValue = (node, context) => {
	if (node.type === 'Literal') {
		return typeof node.value === 'boolean';
	}

	const {parserServices} = context.sourceCode;
	const hasTypeScriptSyntax = parserServices?.esTreeNodeToTSNodeMap || isTypeScriptFile(context.physicalFilename);
	// A folded boolean can still have a wider TypeScript type.
	return !excludedStaticBooleanNodeTypes.has(node.type)
		&& (!hasTypeScriptSyntax || Boolean(parserServices?.program))
		&& typeof getStaticValueForControlFlow(node, context)?.value === 'boolean'
		&& !hasJSDocumentTypeReference(node, context)
		&& (!parserServices?.program || hasBooleanType(node, context));
};

function isBooleanTypeScriptType(type, checker) {
	if (type.isUnion?.()) {
		return type.types.every(type => isBooleanTypeScriptType(type, checker));
	}

	const constraint = checker.getBaseConstraintOfType(type);
	if (constraint && constraint !== type) {
		return isBooleanTypeScriptType(constraint, checker);
	}

	return booleanIntrinsicNames.has(type.intrinsicName);
}

const {isKnownNonTarget: isKnownNonBoolean} = createTypeCheckers({
	targetTypeNames: new Set(['boolean']),
	nonTargetTypeNames: new Set(['Array', 'ReadonlyArray', 'Promise', 'PromiseLike']),
	isTargetTypeAnnotation: node => node?.type === 'TSBooleanKeyword'
		|| (node?.type === 'TSLiteralType' && typeof node.literal.value === 'boolean'),
	isTargetType: isBooleanTypeScriptType,
});

function getStablePropertyName(node, context) {
	if (!node.computed) {
		return getPropertyName(node) ?? undefined;
	}

	const value = getStaticValueForControlFlow(node.property, context)?.value;
	if (typeof value === 'string' || typeof value === 'number') {
		return String(value);
	}
}

function getTypeScriptPropertyNames(node, context, checker, strictNullChecks) {
	const {sourceCode} = context;
	const name = getStablePropertyName(node, context);
	if (name !== undefined) {
		return [name];
	}

	if (!strictNullChecks || node.property.type !== 'Identifier') {
		return;
	}

	// Use the type only for keys supplied by the caller. An unchecked read can infer a literal key type.
	const variable = findVariable(sourceCode.getScope(node.property), node.property);
	if (!isUnassignedParameter(variable)) {
		return;
	}

	const key = checker.getSymbolAtLocation(sourceCode.parserServices.esTreeNodeToTSNodeMap.get(node.property));
	if (!key) {
		return;
	}

	const keyType = checker.getTypeOfSymbol(key);
	const keyTypes = keyType.isUnion() ? keyType.types : [keyType];
	if (keyTypes.every(type => type.isStringLiteral() || type.isNumberLiteral())) {
		return keyTypes.map(type => String(type.value));
	}
}

function hasBooleanPropertyType(expression, operand, context, {checker, program}) {
	const {sourceCode} = context;
	const strictNullChecks = hasStrictNullChecks(program);
	const hasFallback = expression.type === 'LogicalExpression';
	const isKnownProperty = property => {
		if (!property || (!hasFallback && isOptionalSymbol(property))) {
			return false;
		}

		if (strictNullChecks) {
			// A call can change a property without invalidating TypeScript's narrowing at the read.
			let type = checker.getTypeOfSymbol(property);
			if (expression.type === 'AwaitExpression') {
				type = checker.getAwaitedType(type);
			} else if (hasFallback) {
				type = checker.getNonNullableType(type);
			}

			return type !== undefined && isBooleanTypeScriptType(type, checker);
		}

		// Without strict null checks, only the source annotation distinguishes `boolean` from `boolean | undefined`.
		const annotation = sourceCode.parserServices.tsNodeToESTreeNodeMap.get(property.valueDeclaration?.type);
		return Boolean(annotation)
			&& isBooleanTypeAnnotation(annotation, context, sourceCode.getScope(annotation));
	};

	// Destructuring can read a missing key from an index signature just like direct property access.
	if (operand.type === 'Property') {
		const key = getPropertyName(operand);
		const type = sourceCode.parserServices.getTypeAtLocation(operand.parent);
		return typeof key === 'string' && isKnownProperty(checker.getPropertyOfType(type, key));
	}

	if (operand.property.type === 'PrivateIdentifier') {
		const property = sourceCode.parserServices.esTreeNodeToTSNodeMap.get(operand.property);
		return isKnownProperty(checker.getSymbolAtLocation(property));
	}

	const names = getTypeScriptPropertyNames(operand, context, checker, strictNullChecks);
	if (!names) {
		return false;
	}

	// An unchecked index signature can describe a property that is missing at runtime.
	const {getTypeAtLocation, esTreeNodeToTSNodeMap} = sourceCode.parserServices;
	const receiver = unwrapTypeScriptExpression(operand.object);
	// TypeScript can keep a nested receiver narrowed after a call changes it.
	if (receiver.type === 'MemberExpression' || receiver.type === 'ChainExpression') {
		return false;
	}

	const symbol = receiver.type === 'Identifier' ? checker.getSymbolAtLocation(esTreeNodeToTSNodeMap.get(receiver)) : undefined;
	let receiverType = symbol ? checker.getTypeOfSymbol(symbol) : getTypeAtLocation(receiver);
	if (hasFallback) {
		receiverType = checker.getNonNullableType(receiverType);
	}

	receiverType = checker.getApparentType(receiverType);
	const receiverTypes = receiverType.isUnion() ? receiverType.types : [receiverType];
	// Array methods can remove or shift tuple elements without updating their declared types.
	const readsIndex = operand.computed && names.some(name => /^\d+$/v.test(name));
	return receiverTypes.every(type =>
		(!readsIndex || !checker.isArrayLikeType(type))
		&& names.every(name => isKnownProperty(checker.getPropertyOfType(type, name))));
}

// The checker can assign a boolean type even when an unchecked read may return `undefined`.
function hasBooleanType(node, context) {
	return (withTypeInformation(node, context, ({type, checker}) => isBooleanTypeScriptType(type, checker)) ?? false)
		&& !isKnownNonBoolean(node, context);
}

function canTrustBooleanBindingType(node, operand, binding, context) {
	const {sourceCode} = context;
	const variable = findVariable(sourceCode.getScope(binding), binding);
	// TypeScript can retain a narrowed type across a call that writes to the binding.
	if (variable?.references.some(reference => reference.isWrite() && reference.from.variableScope !== variable.scope.variableScope)) {
		return false;
	}

	const parent = variable?.defs[0]?.name.parent;
	if (parent?.type === 'ArrayPattern') {
		return false;
	}

	if (parent?.type === 'Property' && parent.parent.type === 'ObjectPattern') {
		return withTypeInformation(binding, context, typeInformation => hasBooleanPropertyType(node, parent, context, typeInformation)) ?? false;
	}

	if (binding === operand && !hasStrictNullChecks(sourceCode.parserServices?.program)) {
		const annotation = getJSDocumentTypeAnnotation(binding, context);
		// Loose checker types can erase nullability from explicit annotations.
		return !variable?.defs.some(({name}) => name.optional || hasNullishTypeAnnotation(name.typeAnnotation, context))
			&& !(annotation && getJSDocumentBooleanState(annotation, {allowNullish: true}) === 'boolean');
	}

	return true;
}

function isBooleanTypeInformation(node, context) {
	const {sourceCode} = context;
	if (!hasBooleanType(node, context)) {
		return false;
	}

	if (node.type === 'CallExpression') {
		return withTypeInformation(node, context, ({checker}) => {
			const {esTreeNodeToTSNodeMap, tsNodeToESTreeNodeMap} = sourceCode.parserServices;
			const declaration = checker.getResolvedSignature(esTreeNodeToTSNodeMap.get(node))?.getDeclaration();
			if (!declaration || !('body' in declaration) || !declaration.body || declaration.type) {
				return true;
			}

			// An inferred return type can hide an unchecked read in a local function.
			const declarationNode = tsNodeToESTreeNodeMap.get(declaration);
			if (!declarationNode) {
				return true;
			}

			const functionNode = declarationNode.value ?? declarationNode;
			const annotation = getJSDocumentReturnType(functionNode, context);
			if (annotation && getJSDocumentBooleanState(annotation) === 'boolean') {
				return true;
			}

			// The resolved signature can still refer to a replaced function, including script globals written through `globalThis`.
			const callee = unwrapTypeScriptExpression(node.callee);
			const referencesFunction = callee === functionNode
				|| (sourceCode.ast.sourceType === 'module' && getFunctionFromIdentifier(callee, context) === functionNode);
			if (!referencesFunction) {
				return false;
			}

			const expression = getFunctionReturnExpression(functionNode);
			return Boolean(expression && (isBooleanOperatorExpression(expression) || isBooleanStaticValue(expression, context)));
		}) ?? false;
	}

	const operand = node.type === 'AwaitExpression' ? node.argument : node;
	const binding = operand.type === 'LogicalExpression' ? unwrapChainAndTypeScriptExpression(operand.left) : operand;
	if (binding.type === 'Identifier') {
		return canTrustBooleanBindingType(node, operand, binding, context);
	}

	return binding.type !== 'MemberExpression'
		|| (withTypeInformation(binding, context, typeInformation => hasBooleanPropertyType(node, binding, context, typeInformation)) ?? false);
}

function isBooleanCallSignatureMembers(members, context, scope, visitedTypeReferences) {
	const callSignatures = members.filter(member => member.type === 'TSCallSignatureDeclaration');

	return callSignatures.length > 0
		&& callSignatures.every(member => isBooleanTypeAnnotation(member.returnType, context, scope, visitedTypeReferences));
}

const hasCallSignatureMembers = members =>
	members.some(member => member.type === 'TSCallSignatureDeclaration');

function isTypeReference({
	node,
	context,
	scope,
	visitedTypeReferences,
	predicate,
}) {
	if (node.typeName?.type !== 'Identifier') {
		return false;
	}

	// Use the parser's binding to respect function signature scopes and generic parameters.
	const variable = context.sourceCode.getScope(node).references.find(reference => reference.identifier === node.typeName)?.resolved;
	if (!variable || visitedTypeReferences.has(variable)) {
		return false;
	}

	visitedTypeReferences.add(variable);
	const [definition] = variable.defs;
	const definitionScope = definition?.type === 'Type'
		? context.sourceCode.getScope(definition.node)
		: scope;
	const result = definition?.type === 'Type' && predicate(definition.node, definitionScope);

	visitedTypeReferences.delete(variable);
	return result;
}

const isBooleanTypeReference = (node, context, scope, visitedTypeReferences) => isTypeReference(
	{
		node,
		context,
		scope,
		visitedTypeReferences,
		predicate: (definitionNode, definitionScope) => definitionNode.type === 'TSTypeAliasDeclaration'
			&& isBooleanTypeAnnotation(definitionNode.typeAnnotation, context, definitionScope, visitedTypeReferences),
	},
);

const isBooleanFunctionTypeReference = (node, context, scope, visitedTypeReferences) => isTypeReference(
	{
		node,
		context,
		scope,
		visitedTypeReferences,
		predicate: (definitionNode, definitionScope) => (
			definitionNode.type === 'TSTypeAliasDeclaration'
			&& isBooleanFunctionTypeAnnotation(definitionNode.typeAnnotation, context, definitionScope, visitedTypeReferences)
		) || (
			definitionNode.type === 'TSInterfaceDeclaration'
			&& isBooleanCallSignatureMembers(definitionNode.body.body, context, definitionScope, visitedTypeReferences)
		),
	},
);

const isFunctionTypeReference = (node, context, scope, visitedTypeReferences) => isTypeReference(
	{
		node,
		context,
		scope,
		visitedTypeReferences,
		predicate: (definitionNode, definitionScope) => (
			definitionNode.type === 'TSTypeAliasDeclaration'
			&& isFunctionTypeAnnotation(definitionNode.typeAnnotation, context, definitionScope, visitedTypeReferences)
		) || (
			definitionNode.type === 'TSInterfaceDeclaration'
			&& hasCallSignatureMembers(definitionNode.body.body)
		),
	},
);

function isBooleanTypeAnnotation(node, context, scope, visitedTypeReferences = new Set()) {
	switch (node?.type) {
		case 'TSTypeAnnotation':
		case 'TSParenthesizedType': {
			return isBooleanTypeAnnotation(node.typeAnnotation, context, scope, visitedTypeReferences);
		}

		case 'TSBooleanKeyword': {
			return true;
		}

		case 'TSLiteralType': {
			return typeof node.literal.value === 'boolean';
		}

		case 'TSTypeReference': {
			return isBooleanTypeReference(node, context, scope, visitedTypeReferences);
		}

		case 'TSTypePredicate': {
			return !node.asserts;
		}

		case 'TSUnionType': {
			return node.types.every(type => isBooleanTypeAnnotation(type, context, scope, visitedTypeReferences));
		}

		// Flow annotation from `@babel/eslint-parser`, which the tests do not use.
		/* node:coverage ignore next 3 */
		case 'TypeAnnotation': {
			return node.typeAnnotation?.type === 'BooleanTypeAnnotation';
		}

		default: {
			return false;
		}
	}
}

function hasNullishTypeAnnotation(node, context, visitedTypeReferences = new Set()) {
	switch (node?.type) {
		case 'TSTypeAnnotation':
		case 'TSParenthesizedType': {
			return hasNullishTypeAnnotation(node.typeAnnotation, context, visitedTypeReferences);
		}

		case 'TSUnionType': {
			return node.types.some(type => hasNullishTypeAnnotation(type, context, visitedTypeReferences));
		}

		case 'TSTypeReference': {
			return isTypeReference({
				node,
				context,
				scope: context.sourceCode.getScope(node),
				visitedTypeReferences,
				predicate: definition => definition.type === 'TSTypeAliasDeclaration'
					&& hasNullishTypeAnnotation(definition.typeAnnotation, context, visitedTypeReferences),
			});
		}

		case 'TSLiteralType': {
			return node.literal.type === 'Literal' && node.literal.value === null;
		}

		default: {
			return nullishTypeAnnotationTypes.has(node?.type) || node?.type === 'TSVoidKeyword';
		}
	}
}

function isFunctionTypeAnnotation(node, context, scope, visitedTypeReferences = new Set()) {
	switch (node?.type) {
		case 'TSTypeAnnotation':
		case 'TSParenthesizedType': {
			return isFunctionTypeAnnotation(node.typeAnnotation, context, scope, visitedTypeReferences);
		}

		case 'TSFunctionType': {
			return true;
		}

		case 'TSTypeLiteral': {
			return hasCallSignatureMembers(node.members);
		}

		case 'TSTypeReference': {
			return isFunctionTypeReference(node, context, scope, visitedTypeReferences);
		}

		case 'TSUnionType': {
			const types = node.types.filter(type => !nullishTypeAnnotationTypes.has(type.type));

			return types.length > 0
				&& types.every(type => isFunctionTypeAnnotation(type, context, scope, visitedTypeReferences));
		}

		default: {
			return false;
		}
	}
}

function isBooleanFunctionTypeAnnotation(node, context, scope, visitedTypeReferences = new Set()) {
	switch (node?.type) {
		case 'TSTypeAnnotation':
		case 'TSParenthesizedType': {
			return isBooleanFunctionTypeAnnotation(node.typeAnnotation, context, scope, visitedTypeReferences);
		}

		case 'TSFunctionType': {
			return isBooleanTypeAnnotation(node.returnType, context, scope, visitedTypeReferences);
		}

		case 'TSTypeLiteral': {
			return isBooleanCallSignatureMembers(node.members, context, scope, visitedTypeReferences);
		}

		case 'TSTypeReference': {
			return isBooleanFunctionTypeReference(node, context, scope, visitedTypeReferences);
		}

		case 'TSUnionType': {
			return node.types.every(type => isBooleanFunctionTypeAnnotation(type, context, scope, visitedTypeReferences));
		}

		default: {
			return false;
		}
	}
}

function isBooleanFunction(node, context, visitedVariables = new Set()) {
	if (node.async || node.generator) {
		return false;
	}

	const annotation = getJSDocumentReturnType(node, context);
	if (annotation) {
		return getJSDocumentBooleanState(annotation) === 'boolean';
	}

	const scope = context.sourceCode.getScope(node);
	if (isBooleanTypeAnnotation(node.returnType, context, scope)) {
		return true;
	}

	if (!node.body) {
		return false;
	}

	return isBooleanExpression(getFunctionReturnExpression(node), context, visitedVariables);
}

const isSimpleConstVariableDefinition = definition => definition.type === 'Variable'
	&& definition.parent.kind === 'const'
	&& definition.node.id === definition.name;

const hasStableFunctionNameDefinitions = variable => (
	variable.scope.type === 'function-expression-name'
	|| (variable.scope.type !== 'global' && variable.scope.isStrict)
) && variable.defs.every(definition => definition.type === 'FunctionName');

function isBooleanFunctionReference(node, context, visitedVariables = new Set()) {
	if (node?.type !== 'Identifier') {
		return false;
	}

	const variable = findVariable(context.sourceCode.getScope(node), node);
	if (!variable || visitedVariables.has(variable)) {
		return false;
	}

	visitedVariables.add(variable);

	let isBoolean = false;
	if (
		variable.defs.length > 1
		&& hasStableFunctionNameDefinitions(variable)
	) {
		const overloadDefinitions = variable.defs.filter(definition => definition.node.type === 'TSDeclareFunction');
		const functionDefinitions = overloadDefinitions.length > 0 ? overloadDefinitions : variable.defs;
		isBoolean = variable.references.every(reference => !reference.isWrite())
			&& functionDefinitions.every(definition => isBooleanFunction(definition.node, context, visitedVariables));
	} else if (variable.defs.length === 1) {
		const [definition] = variable.defs;
		const scope = context.sourceCode.getScope(definition.name);
		const annotation = getJSDocumentTypeAnnotation(definition.name, context);
		if (annotation) {
			const initializer = getDefinitionInitializer(definition);
			const value = unwrapTypeScriptExpression(initializer);
			const returnType = getJSDocumentCallableReturnType(annotation.type);
			if (
				!value?.async
				&& !value?.generator
				&& !(definition.type === 'Parameter' && (value?.returnType || hasTypeScriptTypeAssertion(initializer)))
				&& !hasWriteAfterInitialization(variable)
			) {
				isBoolean = value?.returnType
					? isBooleanTypeAnnotation(value.returnType, context, context.sourceCode.getScope(value))
					: !annotation.optional
						&& returnType !== undefined
						&& getJSDocumentBooleanState({type: returnType}) === 'boolean';
			}
		} else if (definition.name?.typeAnnotation) {
			isBoolean = isBooleanFunctionTypeAnnotation(definition.name.typeAnnotation, context, scope);
		} else {
			let functionNode;
			if (hasStableFunctionNameDefinitions(variable)) {
				if (variable.references.every(reference => !reference.isWrite())) {
					functionNode = definition.node;
				}
			} else if (
				definition.type === 'Variable'
				&& definition.node.id === definition.name
				&& !hasWriteAfterInitialization(variable)
			) {
				let initializer = definition.node.init;
				while (
					initializer?.type === 'TSSatisfiesExpression'
					|| initializer?.type === 'TSNonNullExpression'
				) {
					initializer = initializer.expression;
				}

				if (['ArrowFunctionExpression', 'FunctionExpression'].includes(initializer?.type)) {
					functionNode = initializer;
				}
			}

			isBoolean = functionNode
				? (!functionNode.returnType || isBooleanTypeAnnotation(functionNode.returnType, context, context.sourceCode.getScope(functionNode)))
				&& isBooleanFunction(functionNode, context, visitedVariables)
				: false;
		}
	}

	visitedVariables.delete(variable);
	return isBoolean;
}

function isBooleanIdentifier(node, context, visitedVariables) {
	const {sourceCode} = context;
	const variable = findVariable(sourceCode.getScope(node), node);
	const definition = variable?.defs.length === 1 ? variable.defs[0] : undefined;
	const name = definition?.name;

	// The checker can infer `boolean` even when one of the assignments reads a missing key.
	if (definition?.type === 'Variable' && !name.typeAnnotation && hasWriteAfterInitialization(variable)) {
		return false;
	}

	const initializer = getVariableInitializerFromDefinition(definition);
	if (initializer && !name.typeAnnotation) {
		if (definition.parent.kind === 'var' || visitedVariables.has(variable)) {
			return false;
		}

		// An unchecked read can return `undefined` despite the inferred type of its alias.
		visitedVariables.add(variable);
		const isBoolean = isBooleanExpression(initializer, context, visitedVariables);
		visitedVariables.delete(variable);
		return isBoolean;
	}

	return Boolean(name?.typeAnnotation && !name.optional && isBooleanTypeAnnotation(name.typeAnnotation, context, sourceCode.getScope(name)))
		|| isBooleanTypeInformation(node, context);
}

function isBooleanTypeScriptExpression(node, context, visitedVariables) {
	const scope = context.sourceCode.getScope(node);

	return isBooleanTypeAnnotation(node.typeAnnotation, context, scope)
		|| (
			(node.type === 'TSSatisfiesExpression' || ['TSAnyKeyword', 'TSUnknownKeyword'].includes(node.typeAnnotation.type))
			&& isBooleanExpression(node.expression, context, visitedVariables)
		)
		|| isBooleanTypeInformation(node, context);
}

function getKnownLiteralExpressionKind(node) {
	if (typeof node.value === 'string') {
		return 'string';
	}

	if (node.regex) {
		return 'regexp';
	}
}

function getKnownConstructorExpressionKind(node, context) {
	if (
		node.callee.type !== 'Identifier'
		|| !context.sourceCode.isGlobalReference(node.callee)
	) {
		return;
	}

	if (node.callee.name === 'RegExp') {
		return 'regexp';
	}

	if (node.callee.name === 'Array' || typedArray.includes(node.callee.name)) {
		return 'array';
	}

	if (['Map', 'WeakMap', 'URLSearchParams', 'Headers', 'FormData'].includes(node.callee.name)) {
		return 'keyedCollection';
	}

	if (node.callee.name === 'Set') {
		return 'set';
	}

	if (node.callee.name === 'WeakSet') {
		return 'weakSet';
	}
}

// Use runtime syntax for new checks, since TypeScript can keep a receiver narrowed after it changes.
function getDirectBuiltinReceiver(node, context) {
	node = unwrapTypeScriptExpression(node);
	if (!node) {
		return;
	}

	const initializer = getConstVariableInitializer(node, context);
	if (initializer) {
		const {sourceCode} = context;
		return sourceCode.getRange(initializer)[1] <= sourceCode.getRange(node)[0]
			? getDirectBuiltinReceiver(initializer, context)
			: undefined;
	}

	if (
		['ArrayExpression', 'TemplateLiteral'].includes(node.type)
		|| (node.type === 'Literal' && getKnownLiteralExpressionKind(node))
		|| (node.type === 'NewExpression' && getKnownConstructorExpressionKind(node, context))
	) {
		return node;
	}
}

function getTypeCheckedExpressionKind(node, context) {
	for (const [kind, isTarget] of expressionKindCheckers) {
		if (isTarget(node, context)) {
			return kind;
		}
	}
}

function getKnownIdentifierExpressionKind(node, context, visitedVariables) {
	const kind = getTypeCheckedExpressionKind(node, context);
	if (kind || getJSDocumentTypeAnnotation(node, context)) {
		return kind;
	}

	const variable = findVariable(context.sourceCode.getScope(node), node);
	const [definition] = variable?.defs ?? [];
	if (
		!variable
		|| visitedVariables.has(variable)
		|| variable.defs.length !== 1
		|| !isSimpleConstVariableDefinition(definition)
	) {
		return;
	}

	visitedVariables.add(variable);
	const result = getKnownExpressionKind(definition.node.init, context, visitedVariables);
	visitedVariables.delete(variable);
	return result;
}

function getKnownExpressionKind(node, context, visitedVariables = new Set()) {
	switch (node?.type) {
		case 'ArrayExpression': {
			return 'array';
		}

		case 'Literal': {
			return getKnownLiteralExpressionKind(node);
		}

		case 'TemplateLiteral': {
			return 'string';
		}

		case 'NewExpression': {
			return getKnownConstructorExpressionKind(node, context) ?? getTypeCheckedExpressionKind(node, context);
		}

		case 'Identifier': {
			return getKnownIdentifierExpressionKind(node, context, visitedVariables);
		}

		// `ParenthesizedExpression` only comes from `@babel/eslint-parser` with `createParenthesizedExpressions`, which the tests do not use.
		/* node:coverage ignore next */
		case 'ParenthesizedExpression':
		case 'TSNonNullExpression':
		case 'TSSatisfiesExpression': {
			return getKnownExpressionKind(node.expression, context, visitedVariables);
		}

		default: {
			return getTypeCheckedExpressionKind(node, context);
		}
	}
}

function isBooleanWrappedExpression(node, context, visitedVariables) {
	switch (node.type) {
		case 'YieldExpression': {
			// Plain `yield` receives the argument to `.next()`, which can be omitted. `yield*` returns the delegate's completion value.
			return node.delegate ? undefined : false;
		}

		case 'AwaitExpression':
		case 'TSNonNullExpression':
		case 'ParenthesizedExpression': {
			return isBooleanExpression(node.argument ?? node.expression, context, visitedVariables);
		}

		case 'SequenceExpression': {
			return isBooleanExpression(node.expressions.at(-1), context, visitedVariables);
		}

		case 'AssignmentExpression': {
			return node.operator === '=' && isBooleanExpression(node.right, context, visitedVariables);
		}

		default: {
			break;
		}
	}
}

function isKnownBooleanFunctionReference(node, context) {
	if (node.type === 'Identifier') {
		return booleanGlobalFunctions.has(node.name) && context.sourceCode.isGlobalReference(node);
	}

	if (
		node.type !== 'MemberExpression'
		|| node.optional
		|| node.object.type !== 'Identifier'
		|| !context.sourceCode.isGlobalReference(node.object)
	) {
		return false;
	}

	const methods = node.object.name === 'globalThis' ? booleanGlobalFunctions : booleanStaticMethods.get(node.object.name);
	const method = getStablePropertyName(node, context);
	return Boolean(methods?.has(method));
}

function isKnownBooleanInstanceMethodCall(callee, receiver, context) {
	if (callee.type !== 'MemberExpression' || !receiver) {
		return false;
	}

	const method = getStablePropertyName(callee, context);
	if (method === 'delete') {
		return isMutableKeyedCollection(receiver, context);
	}

	const methods = booleanMethodsByExpressionKind.get(getKnownExpressionKind(receiver, context));
	return Boolean(methods?.has(method));
}

function isKnownBooleanPropertyRead(node, receiver, context) {
	if (
		node.type !== 'MemberExpression'
		|| node.optional
		|| !receiver
	) {
		return false;
	}

	const properties = booleanPropertiesByExpressionKind.get(getKnownExpressionKind(receiver, context));
	const property = getStablePropertyName(node, context);
	return Boolean(properties?.has(property));
}

function isBuiltinBooleanCallExpression(node, context) {
	return isKnownBooleanFunctionReference(node.callee, context)
		|| isKnownBooleanInstanceMethodCall(node.callee, getDirectBuiltinReceiver(node.callee.object, context), context);
}

function isBuiltinBooleanPropertyRead(node, context) {
	return isKnownBooleanPropertyRead(node, getDirectBuiltinReceiver(node.object, context), context);
}

function isBooleanExpressionBySyntax(node, context, visitedVariables) {
	switch (node.type) {
		case 'Identifier': {
			return isBooleanIdentifier(node, context, visitedVariables);
		}

		case 'UnaryExpression':
		case 'BinaryExpression': {
			return isBooleanOperatorExpression(node);
		}

		case 'LogicalExpression': {
			return isBooleanExpression(node.left, context, visitedVariables)
				&& isBooleanExpression(node.right, context, visitedVariables);
		}

		case 'ConditionalExpression': {
			return isBooleanExpression(node.consequent, context, visitedVariables)
				&& isBooleanExpression(node.alternate, context, visitedVariables);
		}

		case 'TSAsExpression':
		case 'TSTypeAssertion':
		case 'TSSatisfiesExpression': {
			return isBooleanTypeScriptExpression(node, context, visitedVariables);
		}

		case 'CallExpression': {
			return isKnownBooleanFunctionReference(node.callee, context)
				|| isKnownBooleanInstanceMethodCall(node.callee, node.callee.object, context)
				|| isBooleanFunctionReference(node.callee, context, visitedVariables)
				|| isBooleanTypeInformation(node, context);
		}

		case 'MemberExpression': {
			return isKnownBooleanPropertyRead(node, node.object, context) || undefined;
		}

		default: {
			return isBooleanWrappedExpression(node, context, visitedVariables);
		}
	}
}

function isBooleanExpression(node, context, visitedVariables = new Set()) {
	if (!node) {
		return false;
	}

	// An optional chain can produce `undefined` even when wrapped in a TypeScript assertion.
	if (unwrapTypeScriptExpression(node).type === 'ChainExpression') {
		return isBooleanStaticValue(node, context);
	}

	const annotation = getJSDocumentTypeAnnotation(node, context);
	if (annotation) {
		return getJSDocumentBooleanState(annotation) === 'boolean' || isBooleanTypeInformation(node, context);
	}

	if (
		(node.typeAnnotation && isBooleanTypeAnnotation(node.typeAnnotation, context, context.sourceCode.getScope(node)))
		|| isBooleanStaticValue(node, context)
	) {
		return true;
	}

	return isBooleanExpressionBySyntax(node, context, visitedVariables)
		?? isBooleanTypeInformation(node, context);
}

export {
	hasBooleanType,
	isBooleanExpression,
	isBooleanFunction,
	isBooleanFunctionReference,
	isBooleanFunctionTypeAnnotation,
	isBooleanOperatorExpression,
	isBuiltinBooleanCallExpression,
	isBuiltinBooleanPropertyRead,
	isKnownBooleanFunctionReference,
	isBooleanTypeAnnotation,
	isBooleanTypeInformation,
	isFunctionTypeAnnotation,
};

export default isBooleanExpression;
