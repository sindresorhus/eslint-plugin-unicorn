import {
	findVariable,
	isCommaToken,
	hasSideEffect,
} from '@eslint-community/eslint-utils';
import {
	getConstVariableInitializer,
	getIdentifierReference,
	getParentheses,
	getParenthesizedRange,
	getOnlyExpression,
	getParenthesizedText,
	getPreviousNode,
	needsSemicolon,
	isGlobalIdentifier,
	isNodeMatches,
	isMethodNamed,
	isReferencedByNestedFunction,
	isSameBinding,
	isSameReference,
	isTypeParameterType,
	isUnknownType,
	hasUnparenthesizedOptionalChainElement,
	isTypeScriptAnnotatedExpression,
	isTypeScriptExpressionWrapper,
	isTypeScriptSource,
	getTypeScriptTypeAssertion,
	isDefaultLibrarySymbol,
	isOptionalSymbol,
	getTypeSymbol,
	getStaticValueIfNoSideEffects,
	hasPossibleSideEffect,
	hasPotentiallyMutableMemberAccess,
	getVisitorChildNodes,
	unwrapChainAndTypeScriptExpression,
	wouldRemoveComments,
	withTypeInformation,
} from './utils/index.js';
import {removeMethodCall} from './fix/index.js';
import {
	isEmptyArrayExpression,
	isFunction,
	isIdentifierNamed,
	isLiteral,
	isMethodCall,
} from './ast/index.js';
import {isArrayConcatInLoopCall} from './shared/array-concat-in-loop.js';
import {getArrayRangeLength} from './shared/array-range.js';
import {isBufferReference} from './shared/buffer-reference.js';
import {isToArrayCall} from './shared/iterator-helpers.js';
import {
	getEmptyArrayDeclarator,
	getForOfBinding,
} from './shared/for-of-collection-loop.js';
import typedArrayTypes from './shared/typed-array.js';

const ERROR_ARRAY_FROM = 'array-from';
const ERROR_ARRAY_CONCAT = 'array-concat';
const ERROR_ARRAY_SLICE = 'array-slice';
const ERROR_ARRAY_TO_SPLICED = 'array-to-spliced';
const ERROR_FOR_OF = 'for-of';
const SUGGESTION_SPREAD = 'spread';
const SUGGESTION_CONCAT_ARGUMENT_IS_SPREADABLE = 'argument-is-spreadable';
const SUGGESTION_CONCAT_ARGUMENT_IS_NOT_SPREADABLE = 'argument-is-not-spreadable';
const SUGGESTION_CONCAT_TEST_ARGUMENT = 'test-argument';
const SUGGESTION_CONCAT_SPREAD_ALL_ARGUMENTS = 'spread-all-arguments';
const messages = {
	[ERROR_ARRAY_FROM]: 'Prefer the spread operator over `Array.from(…)`.',
	[ERROR_ARRAY_CONCAT]: 'Prefer the spread operator over `Array#concat(…)`.',
	[ERROR_ARRAY_SLICE]: 'Prefer the spread operator over `Array#slice()`.',
	[ERROR_ARRAY_TO_SPLICED]: 'Prefer the spread operator over `Array#toSpliced()`.',
	[ERROR_FOR_OF]: 'Prefer the spread operator over this `for…of` loop.',
	[SUGGESTION_SPREAD]: 'Use the spread operator.',
	[SUGGESTION_CONCAT_ARGUMENT_IS_SPREADABLE]: 'First argument is an `array`.',
	[SUGGESTION_CONCAT_ARGUMENT_IS_NOT_SPREADABLE]: 'First argument is not an `array`.',
	[SUGGESTION_CONCAT_TEST_ARGUMENT]: 'Test first argument with `Array.isArray(…)`.',
	[SUGGESTION_CONCAT_SPREAD_ALL_ARGUMENTS]: 'Spread all unknown arguments.',
};

const ignoredSliceCallee = [
	'arrayBuffer',
	'blob',
	'buffer',
	'file',
	'this',
];
const arrayTypeNames = new Set(['Array', 'ReadonlyArray']);
const knownNonArrayTypeNames = new Set(['ApolloLink', 'Buffer', ...typedArrayTypes, 'ArrayBuffer', 'SharedArrayBuffer']);
const nonArrayFactoryNames = new Set(['String', 'Number', 'Boolean', 'BigInt', 'RegExp']);
const arrayTypeAnnotationTypes = new Set(['TSArrayType', 'TSTupleType']);
const transparentTypeAnnotationTypes = new Set(['TSTypeAnnotation', 'TSParenthesizedType']);
const unknownTypeAnnotationTypes = new Set(['TSAnyKeyword', 'TSUnknownKeyword']);
const nonArrayTypeAnnotationTypes = new Set([
	'TSNeverKeyword',
	'TSVoidKeyword',
	'TSNullKeyword',
	'TSUndefinedKeyword',
	'TSStringKeyword',
	'TSNumberKeyword',
	'TSBooleanKeyword',
	'TSBigIntKeyword',
	'TSSymbolKeyword',
	'TSObjectKeyword',
	'TSTypeLiteral',
	'TSFunctionType',
	'TSConstructorType',
	'TSLiteralType',
]);

// TypedArray and ArrayBuffer constructors - these have .slice() but spreading them
// either doesn't work (ArrayBuffer has no iterator) or changes the type (TypedArray.slice()
// returns the same typed array, but spreading converts to number[])
const typedArrayConstructors = new Set([
	...typedArrayTypes,
	'ArrayBuffer',
	'SharedArrayBuffer',
]);

/**
Check if node is a TypedArray/ArrayBuffer construction (new Uint8Array(...)).

@param {import('estree').Node} node
@returns {boolean}
*/
function isTypedArrayConstruction(node) {
	if (node.type === 'CallExpression' && !node.optional) {
		// `Uint8Array.from(…)` / `Uint8Array.of(…)`
		return (
			node.callee.type === 'MemberExpression'
			&& !node.callee.computed
			&& !node.callee.optional
			&& node.callee.object.type === 'Identifier'
			&& typedArrayConstructors.has(node.callee.object.name)
			&& (node.callee.property.name === 'from' || node.callee.property.name === 'of')
		);
	}

	return (
		node.type === 'NewExpression'
		&& node.callee.type === 'Identifier'
		&& typedArrayConstructors.has(node.callee.name)
	);
}

// `ArrayBuffer` and `DataView` are array-like but not iterable, `Array.from()` accepts them
const nonIterableConstructors = new Set([
	'ArrayBuffer',
	'SharedArrayBuffer',
	'DataView',
]);

/**
Check if node is a construction of something that cannot be spread (new ArrayBuffer(...)).

@param {import('estree').Node} node
@returns {boolean}
*/
function isNonIterableConstruction(node) {
	return (
		node.type === 'NewExpression'
		&& node.callee.type === 'Identifier'
		&& nonIterableConstructors.has(node.callee.name)
	);
}

function isNonIterableArrayLike(node, context) {
	const isNonIterable = withTypeInformation(node, context, ({type, checker}) => {
		// Use the iterator symbol exposed by the standard library, including its compiler-assigned name.
		const iterator = checker.getStringType().getProperties().find(property => property.name.startsWith('__@iterator@'));
		if (!iterator) {
			return;
		}

		/**
		@param {import('typescript').Type} type
		*/
		function hasNonIterableMember(type) {
			if (type.isUnion()) {
				return type.types.some(type => hasNonIterableMember(type));
			}

			if (isTypeParameterType(type)) {
				const constraint = checker.getBaseConstraintOfType(type);
				return Boolean(constraint && constraint !== type && hasNonIterableMember(constraint));
			}

			if (!type.getNumberIndexType() || !type.getProperty('length')) {
				return false;
			}

			const property = type.getProperties().find(property => property.escapedName === iterator.escapedName);
			return !property || isOptionalSymbol(property) || checker.getTypeOfSymbol(property).getCallSignatures().length === 0;
		}

		return hasNonIterableMember(type);
	});
	if (isNonIterable !== undefined) {
		return isNonIterable;
	}

	const expression = unwrapChainAndTypeScriptExpression(node);
	const declaration = expression.type === 'Identifier'
		? getIdentifierReference(expression, context.sourceCode.getScope(expression))?.resolved?.defs[0]?.name
		: undefined;
	const type = getTypeScriptTypeAssertion(node)?.typeAnnotation ?? declaration?.typeAnnotation?.typeAnnotation;
	const members = type?.type === 'TSUnionType' ? type.types : [type];
	return members.some(type => type?.type === 'TSTypeReference' && isIdentifierNamed(type.typeName, 'ArrayLike'));
}

function shouldSkipArrayFromSource(node, context) {
	const expression = unwrapChainAndTypeScriptExpression(node);
	const source = unwrapChainAndTypeScriptExpression(getConstVariableInitializer(expression, context) ?? expression);

	return (
		// Allow `Array.from({length})`
		source.type === 'ObjectExpression'
		// `Array.from(5)` is `[]` but `[...5]` throws, only a string is a known iterable
		|| (source.type === 'Literal' && typeof source.value !== 'string')
		// `Array.from(new ArrayBuffer(8))` is `[]` but `[...new ArrayBuffer(8)]` throws
		|| isNonIterableConstruction(source)
		|| isNonIterableArrayLike(node, context)
	);
}

const isArrayLiteral = node => node.type === 'ArrayExpression';
const hasArrayHoles = node => node.elements.some(element => element?.type === undefined);
const isPreferIteratorConcatArrayLiteral = node =>
	isArrayLiteral(node)
	&& node.elements.length >= 2
	&& node.elements.every(element => element?.type === 'SpreadElement')
	&& node.elements.every(element => !isToArrayCall(element.argument));
const isArrayLiteralHasTrailingComma = (node, sourceCode) => !isEmptyArrayExpression(node) && isCommaToken(sourceCode.getLastToken(node, 1));

const isStaticString = (node, context) => {
	const staticValue = getStaticValueIfNoSideEffects(node, context);
	return typeof staticValue?.value === 'string';
};

const isArrayLiteralOuterCommentsPreservable = (node, context) => {
	if (hasArrayHoles(node)) {
		return false;
	}

	const parentheses = getParentheses(node, context);
	if (parentheses.length === 0) {
		return false;
	}

	const {sourceCode} = context;
	return sourceCode.commentsExistBetween(parentheses[0], node) || sourceCode.commentsExistBetween(node, parentheses.at(-1));
};

function fixConcat(node, context, fixableArguments) {
	const {sourceCode} = context;
	const array = node.callee.object;
	const concatCallArguments = node.arguments;
	const arrayParenthesizedRange = getParenthesizedRange(array, context);
	const isArrayIsArrayLiteral = isArrayLiteral(array);
	const arrayHasTrailingComma = isArrayIsArrayLiteral && isArrayLiteralHasTrailingComma(array, sourceCode);

	const getArrayLiteralElementsText = (node, keepTrailingComma) => {
		if (
			!keepTrailingComma
			&& isArrayLiteralHasTrailingComma(node, sourceCode)
		) {
			const start = sourceCode.getRange(node)[0] + 1;
			const [end] = sourceCode.getRange(sourceCode.getLastToken(node, 1));
			return sourceCode.text.slice(start, end);
		}

		return sourceCode.getText(node, -1, -1);
	};

	const getFixedText = () => {
		const nonEmptyArguments = fixableArguments
			.filter(({node, isArrayLiteral}) => (!isArrayLiteral || !isEmptyArrayExpression(node)));
		const lastArgument = nonEmptyArguments.at(-1);

		let text = nonEmptyArguments
			.map(({node, isArrayLiteral, isSpreadable, testArgument}) => {
				if (isArrayLiteral) {
					return isArrayLiteralOuterCommentsPreservable(node, context) ? `...${getParenthesizedText(node, context)}` : getArrayLiteralElementsText(node, node === lastArgument.node);
				}

				let text = getParenthesizedText(node, context);

				if (testArgument) {
					return `...(Array.isArray(${text}) ? ${text} : [${text}])`;
				}

				if (isSpreadable) {
					text = `...${text}`;
				}

				return text;
			})
			.join(', ');

		if (!text) {
			return '';
		}

		if (isArrayIsArrayLiteral) {
			if (!isEmptyArrayExpression(array)) {
				text = ` ${text}`;

				if (!arrayHasTrailingComma) {
					text = `,${text}`;
				}

				if (
					arrayHasTrailingComma
					&& (!lastArgument.isArrayLiteral || !isArrayLiteralHasTrailingComma(lastArgument.node, sourceCode))
				) {
					text += ',';
				}
			}
		} else {
			text = `, ${text}`;
		}

		return text;
	};

	function removeArguments(fixer) {
		const [firstArgument] = concatCallArguments;
		const lastArgument = concatCallArguments[fixableArguments.length - 1];

		const [start] = getParenthesizedRange(firstArgument, context);
		let [, end] = sourceCode.getRange(sourceCode.getTokenAfter(lastArgument, isCommaToken));

		const textAfter = sourceCode.text.slice(end);
		const [leadingSpaces] = textAfter.match(/^\s*/v);
		end += leadingSpaces.length;

		return fixer.removeRange([start, end]);
	}

	return function * (fixer) {
		// Fixed code always starts with `[`
		if (
			!isArrayIsArrayLiteral
			&& needsSemicolon(sourceCode.getTokenBefore(node), context, '[')
		) {
			yield fixer.insertTextBefore(node, ';');
		}

		yield (
			concatCallArguments.length === fixableArguments.length
				? removeMethodCall(fixer, node, context)
				: removeArguments(fixer)
		);

		const text = getFixedText();

		if (isArrayIsArrayLiteral) {
			const closingBracketToken = sourceCode.getLastToken(array);
			yield fixer.insertTextBefore(closingBracketToken, text);
		} else {
			// The array is already accessing `.concat`, there should be no case where extra `()` are needed.
			yield fixer.insertTextBeforeRange(arrayParenthesizedRange, '[...');
			yield fixer.insertTextAfterRange(arrayParenthesizedRange, text);
			yield fixer.insertTextAfterRange(arrayParenthesizedRange, ']');
		}
	};
}

const getConcatArgumentSpreadable = (node, context) => {
	if (node.type === 'SpreadElement' || isArrayConstructorWithOneArgument(node, context)) {
		return;
	}

	if (isArrayLiteral(node)) {
		return {node, isArrayLiteral: true};
	}

	const result = getStaticValueIfNoSideEffects(node, context);

	if (!result) {
		return;
	}

	const isSpreadable = Array.isArray(result.value);

	return {node, isSpreadable};
};

function getConcatFixableArguments(argumentsList, context) {
	const fixableArguments = [];

	for (const node of argumentsList) {
		const result = getConcatArgumentSpreadable(node, context);

		if (result) {
			fixableArguments.push(result);
		} else {
			break;
		}
	}

	return fixableArguments;
}

function fixArrayFrom(node, context) {
	const {sourceCode} = context;
	const [object] = node.arguments;

	function getObjectText() {
		// `Array.from` densifies holes, so a holey array literal must be spread, not used directly.
		if (isArrayLiteral(object) && !hasArrayHoles(object)) {
			return sourceCode.getText(object);
		}

		const [start, end] = getParenthesizedRange(object, context);
		const text = sourceCode.text.slice(start, end);

		return `[...${text}]`;
	}

	return function * (fixer) {
		// Fixed code always starts with `[`
		if (needsSemicolon(sourceCode.getTokenBefore(node), context, '[')) {
			yield fixer.insertTextBefore(node, ';');
		}

		const objectText = getObjectText();

		yield fixer.replaceText(node, objectText);
	};
}

function methodCallToSpread(node, context) {
	return function * (fixer) {
		const {sourceCode} = context;
		// Fixed code always starts with `[`
		if (needsSemicolon(sourceCode.getTokenBefore(node), context, '[')) {
			yield fixer.insertTextBefore(node, ';');
		}

		yield fixer.insertTextBefore(node, '[...');
		yield fixer.insertTextAfter(node, ']');

		// The receiver is already accessing `.slice` or `.toSpliced`, there should be no case where extra `()` are needed.

		yield removeMethodCall(fixer, node, context);
	};
}

function shouldSuggestSpread(node, context, array) {
	if (!isTypeScriptSource(node, context)) {
		return false;
	}

	const {parent} = node;
	// Removing the outer call can change contextual typing of an inline source expression.
	if (
		array?.type !== 'Identifier'
		|| parent.type !== 'VariableDeclarator'
		|| parent.init !== node
		|| parent.id.type !== 'Identifier'
		|| parent.id.typeAnnotation
	) {
		return true;
	}

	// Array literals can infer different types through contextual typing or const assertions, unlike the original array-producing call.
	const isSafe = withTypeInformation(node, context, ({type, checker, program}) => {
		const sourceType = context.sourceCode.parserServices.getTypeAtLocation(array);
		const symbol = type.getSymbol();

		return checker.isArrayType(type)
			&& symbol?.getName() === 'Array'
			&& isDefaultLibrarySymbol(symbol, program)
			&& (checker.isArrayType(sourceType) || checker.isTupleType(sourceType))
			&& type.getNumberIndexType() === sourceType.getNumberIndexType();
	});

	return isSafe !== true;
}

function getSpreadFix(node, context, fix, array) {
	return shouldSuggestSpread(node, context, array)
		? {suggest: [{messageId: SUGGESTION_SPREAD, fix}]}
		: {fix};
}

function getConcatFix(node, context, fix) {
	// Spreading reads the receiver before later arguments are evaluated, so an argument that can run code could change what is read.
	if (node.arguments.some(argument => hasPossibleSideEffect(argument, context))) {
		return {suggest: [{messageId: SUGGESTION_SPREAD, fix}]};
	}

	return getSpreadFix(node, context, fix, node.arguments.length === 0 ? node.callee.object : undefined);
}

function isClassName(node) {
	if (node.type === 'MemberExpression') {
		node = node.property;
	}

	if (node.type !== 'Identifier') {
		return false;
	}

	const {name} = node;

	return /^[A-Z]./v.test(name) && name.toUpperCase() !== name;
}

const isGlobalIdentifierNamed = (node, name, context) =>
	node.name === name
	&& isGlobalIdentifier(node, context);

function isGlobalMemberExpression(node, objectName, propertyName, context) {
	if (
		node.type !== 'MemberExpression'
		|| !isGlobalIdentifierNamed(node.object, objectName, context)
	) {
		return false;
	}

	if (!node.computed) {
		return node.property.type === 'Identifier' && node.property.name === propertyName;
	}

	const staticValue = getStaticValueIfNoSideEffects(node.property, context);
	return staticValue?.value === propertyName;
}

function getTypeReferenceDefinitionState(typeName, variable, visitedTypeVariables) {
	const [definition] = variable?.defs ?? [];

	if (!definition) {
		return knownNonArrayTypeNames.has(typeName) ? false : undefined;
	}

	if (definition.type === 'ClassName') {
		return false;
	}

	if (definition.type === 'ImportBinding') {
		const importedName = definition.node.type === 'ImportSpecifier' && definition.node.imported.type === 'Identifier'
			? definition.node.imported.name
			: typeName;

		return knownNonArrayTypeNames.has(importedName) ? false : undefined;
	}

	if (definition.type !== 'Type') {
		return;
	}

	if (definition.node.type === 'TSTypeAliasDeclaration') {
		return getTypeAnnotationArrayState(definition.node.typeAnnotation, variable.scope, visitedTypeVariables);
	}

	if (definition.node.type === 'TSTypeParameter') {
		return definition.node.constraint
			? getTypeAnnotationArrayState(definition.node.constraint, variable.scope, visitedTypeVariables)
			: undefined;
	}

	if (definition.node.type === 'TSInterfaceDeclaration') {
		return false;
	}
}

const combineArrayStates = (states, isArrayState) => {
	if (isArrayState(states)) {
		return true;
	}

	return states.includes(undefined) || states.some(Boolean) ? undefined : false;
};

const getUnionArrayState = states => combineArrayStates(states, states => states.every(Boolean));

const getIntersectionArrayState = states => combineArrayStates(states, states => states.some(Boolean));

function getTypeNameIdentifierName(node) {
	return node.type === 'TSQualifiedName'
		? getTypeNameIdentifierName(node.right)
		: node.name;
}

function getTypeNameNamespaceIdentifierName(node) {
	return node.type === 'TSQualifiedName'
		? getTypeNameNamespaceIdentifierName(node.left)
		: node.name;
}

function getTypeReferenceArrayState(node, scope, visitedTypeVariables) {
	if (node.typeName.type === 'TSQualifiedName') {
		if (
			knownNonArrayTypeNames.has(getTypeNameIdentifierName(node.typeName))
		) {
			const namespace = findVariable(scope, getTypeNameNamespaceIdentifierName(node.typeName));
			const [definition] = namespace?.defs ?? [];

			return definition?.type === 'ImportBinding' && definition.node.type === 'ImportNamespaceSpecifier'
				? false
				: undefined;
		}

		return;
	}

	const {name} = node.typeName;

	if (arrayTypeNames.has(name)) {
		return true;
	}

	const variable = findVariable(scope, name);
	if (visitedTypeVariables.has(variable)) {
		return;
	}

	visitedTypeVariables.add(variable);
	const state = getTypeReferenceDefinitionState(name, variable, visitedTypeVariables);
	visitedTypeVariables.delete(variable);

	return state;
}

function getTypeAnnotationArrayState(node, scope, visitedTypeVariables = new Set()) {
	if (!node || unknownTypeAnnotationTypes.has(node.type)) {
		return;
	}

	if (transparentTypeAnnotationTypes.has(node.type)) {
		return getTypeAnnotationArrayState(node.typeAnnotation, scope, visitedTypeVariables);
	}

	if (arrayTypeAnnotationTypes.has(node.type)) {
		return true;
	}

	if (node.type === 'TSTypeOperator') {
		return node.operator === 'readonly'
			? getTypeAnnotationArrayState(node.typeAnnotation, scope, visitedTypeVariables)
			: false;
	}

	if (node.type === 'TSTypeReference') {
		return getTypeReferenceArrayState(node, scope, visitedTypeVariables);
	}

	if (
		node.type === 'TSImportType'
		&& node.qualifier
		&& knownNonArrayTypeNames.has(getTypeNameIdentifierName(node.qualifier))
	) {
		return false;
	}

	if (node.type === 'TSUnionType') {
		return getUnionArrayState(node.types.map(type => getTypeAnnotationArrayState(type, scope, visitedTypeVariables)));
	}

	if (node.type === 'TSIntersectionType') {
		return getIntersectionArrayState(node.types.map(type => getTypeAnnotationArrayState(type, scope, visitedTypeVariables)));
	}

	if (nonArrayTypeAnnotationTypes.has(node.type)) {
		return false;
	}
}

function getIdentifierAnnotationArrayState(node, context) {
	const variable = findVariable(context.sourceCode.getScope(node), node);

	for (const definition of variable?.defs ?? []) {
		const state = getTypeAnnotationArrayState(definition.name?.typeAnnotation, context.sourceCode.getScope(definition.name));

		if (state !== undefined) {
			return state;
		}
	}
}

function getReceiverAnnotationArrayState(node, context) {
	while (node) {
		if (isTypeScriptAnnotatedExpression(node)) {
			const state = getTypeAnnotationArrayState(node.typeAnnotation, context.sourceCode.getScope(node));

			if (state !== undefined) {
				return state;
			}
		}

		if (
			isTypeScriptExpressionWrapper(node)
			|| node.type === 'ChainExpression'
			|| node.type === 'ParenthesizedExpression'
		) {
			node = node.expression;
			continue;
		}

		break;
	}

	if (node?.type === 'Identifier') {
		return getIdentifierAnnotationArrayState(node, context);
	}
}

/**
@param {import('typescript').Type} type
@param {import('typescript').TypeChecker} checker
@param {import('typescript').Program} program
@returns {boolean | undefined}
*/
function getTypeArrayState(type, checker, program) {
	if (isUnknownType(type)) {
		return;
	}

	if (type.isUnion()) {
		const states = type.types.map(type => getTypeArrayState(type, checker, program));

		if (states.includes(undefined)) {
			return;
		}

		if (states.every(Boolean)) {
			return true;
		}

		return states.some(Boolean) ? undefined : false;
	}

	// Checked before the base constraint, which would replace an unconstrained type parameter in `T & {…}` with `unknown` and make the intersection look like a non-array
	if (type.isIntersection()) {
		const states = type.types.map(type => getTypeArrayState(type, checker, program));

		if (states.some(Boolean)) {
			return true;
		}

		return states.includes(undefined) ? undefined : false;
	}

	const constraint = checker.getBaseConstraintOfType(type);
	if (constraint && constraint !== type) {
		return getTypeArrayState(constraint, checker, program);
	}

	if (isTypeParameterType(type)) {
		return;
	}

	if (checker.isArrayType(type) || checker.isTupleType(type)) {
		return true;
	}

	const symbol = getTypeSymbol(type);
	return symbol !== undefined
		&& isDefaultLibrarySymbol(symbol, program)
		&& arrayTypeNames.has(symbol.getName());
}

function getTypeInformationArrayState(node, context) {
	return withTypeInformation(node, context, ({type, checker, program}) => getTypeArrayState(type, checker, program));
}

function isKnownNonArrayCall(node, context) {
	if (
		isMethodCall(node, {
			method: 'concat',
			optionalCall: false,
			optionalMember: false,
		})
		&& isBufferReference(node.callee.object, context)
	) {
		return true;
	}

	if (
		node.type !== 'CallExpression'
		|| node.callee.type !== 'Identifier'
		|| !nonArrayFactoryNames.has(node.callee.name)
	) {
		return false;
	}

	return context.sourceCode.isGlobalReference(node.callee);
}

function isKnownNonArrayConstruction(node, context) {
	if (
		node.type !== 'NewExpression'
		|| node.callee.type !== 'Identifier'
	) {
		return false;
	}

	return !isGlobalIdentifierNamed(node.callee, 'Array', context);
}

function isGlobalArrayReference(node, context) {
	return (
		isGlobalIdentifierNamed(node, 'Array', context)
		|| isGlobalMemberExpression(node, 'global', 'Array', context)
		|| isGlobalMemberExpression(node, 'globalThis', 'Array', context)
	);
}

function isArrayConstructorCall(node, context) {
	node = unwrapChainAndTypeScriptExpression(node);

	return (
		(
			node.type === 'CallExpression'
			|| node.type === 'NewExpression'
		)
		&& isGlobalArrayReference(node.callee, context)
	);
}

function isArrayConstructorWithOneArgument(node, context) {
	node = unwrapChainAndTypeScriptExpression(node);

	return (
		(
			node.type === 'CallExpression'
			|| node.type === 'NewExpression'
		)
		&& node.arguments.length === 1
		&& isGlobalArrayReference(node.callee, context)
	);
}

function isSameReceiverReference(left, right, context) {
	left = unwrapChainAndTypeScriptExpression(left);
	right = unwrapChainAndTypeScriptExpression(right);

	if (!isSameReference(left, right)) {
		return false;
	}

	if (left.type === 'Identifier' && right.type === 'Identifier') {
		return isSameBinding(left, right, context);
	}

	if (left.type === 'MemberExpression' && right.type === 'MemberExpression') {
		return (
			isSameReceiverReference(left.object, right.object, context)
			&& (
				!left.computed
				|| !right.computed
				|| isSameReceiverReference(left.property, right.property, context)
			)
		);
	}

	return true;
}

function isVariableDeclaratorWriteToReceiver(node, receiverNode) {
	if (!node.init) {
		return false;
	}

	if (node.id.type !== 'Identifier' || receiverNode.type !== 'Identifier') {
		return true;
	}

	return node.id.name === receiverNode.name;
}

function hasWriteBeforeNode(startNode, endNode, context) {
	const {sourceCode} = context;
	const [start] = sourceCode.getRange(startNode);
	const [end] = sourceCode.getRange(endNode);

	const visit = node => {
		const [nodeStart, nodeEnd] = sourceCode.getRange(node);
		if (nodeEnd <= start || nodeStart >= end || isFunction(node)) {
			return false;
		}

		if (nodeEnd <= end && (
			node.type === 'AssignmentExpression'
			|| node.type === 'UpdateExpression'
			|| (node.type === 'VariableDeclarator' && isVariableDeclaratorWriteToReceiver(node, endNode))
		)) {
			return true;
		}

		return getVisitorChildNodes(node, sourceCode.visitorKeys).some(child => visit(child));
	};

	return visit(startNode);
}

const isArrayIsArrayCallWithArgument = (node, argument, context) =>
	isMethodCall(node, {
		object: 'Array',
		method: 'isArray',
		argumentsLength: 1,
		optionalCall: false,
		optionalMember: false,
	})
	&& isGlobalIdentifierNamed(node.callee.object, 'Array', context)
	&& isSameReceiverReference(node.arguments[0], argument, context);

function getArrayIsArrayTestState(node, argument, context) {
	if (isArrayIsArrayCallWithArgument(node, argument, context)) {
		return true;
	}

	if (
		node.type === 'UnaryExpression'
		&& node.operator === '!'
		&& isArrayIsArrayCallWithArgument(node.argument, argument, context)
	) {
		return false;
	}
}

function isDescendantOf(node, ancestor) {
	while (node) {
		if (node === ancestor) {
			return true;
		}

		node = node.parent;
	}

	return false;
}

function isNotArrayByArrayIsArrayTest(node, context) {
	for (let ancestor = node.parent; ancestor; ancestor = ancestor.parent) {
		if (isFunction(ancestor)) {
			break;
		}

		if (ancestor.type !== 'IfStatement') {
			continue;
		}

		const arrayState = getArrayIsArrayTestState(ancestor.test, node, context);
		const nonArrayBranch = arrayState === false
			? ancestor.consequent
			: ancestor.alternate;

		if (!nonArrayBranch || !isDescendantOf(node, nonArrayBranch) || hasWriteBeforeNode(nonArrayBranch, node, context)) {
			continue;
		}

		if (arrayState !== undefined) {
			return true;
		}
	}

	return false;
}

function isNotArray(node, context) {
	if (
		node.type === 'TemplateLiteral'
		|| node.type === 'Literal'
		|| node.type === 'BinaryExpression'
		|| isClassName(node)
		// `foo.join(…)`
		|| isMethodNamed(node, 'join')
	) {
		return true;
	}

	const staticValue = getStaticValueIfNoSideEffects(node, context);
	return Boolean(staticValue && !Array.isArray(staticValue.value));
}

function getSyntacticReceiverArrayState(node, context) {
	if (
		isArrayLiteral(node)
		|| isArrayConstructorCall(node, context)
	) {
		return true;
	}

	// A receiver written as a variable is as non-array as the expression it was bound to. Only one level is resolved, as `const a = a` would otherwise never end.
	const value = unwrapChainAndTypeScriptExpression(getConstVariableInitializer(node, context) ?? node);

	if (
		isNotArray(node, context)
		|| node.type === 'ObjectExpression'
		|| node.type === 'FunctionExpression'
		|| node.type === 'ArrowFunctionExpression'
		|| node.type === 'ClassExpression'
		|| isKnownNonArrayCall(value, context)
		|| isKnownNonArrayConstruction(value, context)
		// Typed array and buffer copies do not produce arrays.
		|| isTypedArrayConstruction(value)
		|| isNotArrayByArrayIsArrayTest(node, context)
	) {
		return false;
	}
}

function getReceiverArrayState(node, context) {
	// `super` cannot be used as a spread operand, even when its type is an array.
	if (node.type === 'Super') {
		return false;
	}

	const typeState = getTypeInformationArrayState(node, context);
	if (typeState !== undefined) {
		return typeState;
	}

	const annotationState = getReceiverAnnotationArrayState(node, context);
	return annotationState === undefined ? getSyntacticReceiverArrayState(unwrapChainAndTypeScriptExpression(node), context) : annotationState;
}

const hasIdentifierName = (node, name, visitorKeys) => {
	if (node.type === 'Identifier' && node.name === name) {
		return true;
	}

	return getVisitorChildNodes(node, visitorKeys).some(child => hasIdentifierName(child, name, visitorKeys));
};

const getForOfIterableNode = (node, arrayName, context) => {
	const expression = getOnlyExpression(node.body);

	if (!expression) {
		return;
	}

	const binding = getForOfBinding(node);

	if (
		!binding
		|| binding.element.name === arrayName
		|| binding.index?.name === arrayName
	) {
		return;
	}

	if (
		!binding.index
		&& isMethodCall(expression, {
			method: 'push',
			argumentsLength: 1,
			optionalCall: false,
			optionalMember: false,
		})
		&& isIdentifierNamed(expression.callee.object, arrayName)
		&& isIdentifierNamed(expression.arguments[0], binding.element.name)
	) {
		return node.right;
	}

	if (
		!binding.index
		|| !isMethodCall(node.right, {
			method: 'entries',
			argumentsLength: 0,
			optionalCall: false,
			optionalMember: false,
		})
		|| getReceiverArrayState(node.right.callee.object, context) !== true
		|| expression.type !== 'AssignmentExpression'
		|| expression.operator !== '='
		|| expression.left.type !== 'MemberExpression'
		|| !expression.left.computed
		|| !isIdentifierNamed(expression.left.object, arrayName)
		|| !isIdentifierNamed(expression.left.property, binding.index.name)
		|| !isIdentifierNamed(expression.right, binding.element.name)
	) {
		return;
	}

	return node.right.callee.object;
};

const getForOfCopyFix = ({
	declaration,
	node,
	iterableNode,
	context,
}) => {
	const {sourceCode} = context;
	const iterableRange = getParenthesizedRange(iterableNode, context);
	const replaceRange = [
		sourceCode.getRange(declaration)[0],
		sourceCode.getRange(node)[1],
	];

	if (wouldRemoveComments(context, replaceRange, [iterableRange])) {
		return;
	}

	return fixer => fixer.replaceTextRange(
		replaceRange,
		`${declaration.kind} ${sourceCode.getText(declaration.declarations[0].id)} = [...${sourceCode.text.slice(...iterableRange)}];`,
	);
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {sourceCode} = context;

	// Any inner comment outside preserved ranges means the autofix would relocate or drop comments.
	const hasExtraComments = (node, preservedNodeOrRange) => {
		const preservedRange = Array.isArray(preservedNodeOrRange)
			? preservedNodeOrRange
			: getParenthesizedRange(preservedNodeOrRange, context);

		return wouldRemoveComments(context, node, [preservedRange]);
	};

	context.on('ForOfStatement', node => {
		if (node.await) {
			return;
		}

		const declaration = getPreviousNode(node, context);
		const declarator = getEmptyArrayDeclarator(declaration);

		if (!declarator) {
			return;
		}

		const arrayName = declarator.id.name;
		const iterableNode = getForOfIterableNode(node, arrayName, context);

		if (
			!iterableNode
			|| hasIdentifierName(iterableNode, arrayName, sourceCode.visitorKeys)
		) {
			return;
		}

		const fix = getForOfCopyFix({
			declaration,
			node,
			iterableNode,
			context,
		});

		return {
			node,
			messageId: ERROR_FOR_OF,
			// A function that can run during the loop and reads the array would then run while the iterable is spread, before the array is initialized.
			...(fix && (isReferencedByNestedFunction(sourceCode.getDeclaredVariables(declarator)[0], node, context)
				? {suggest: [{messageId: SUGGESTION_SPREAD, fix}]}
				: {fix})),
		};
	});

	// Collect ranges whose comments are guaranteed to survive the concat-to-spread fix.
	const getConcatPreservedRanges = (node, fixedArgumentsCount) => {
		const fixedArguments = node.arguments.slice(0, fixedArgumentsCount);
		// Needed to decide whether a trailing comma comment can still stay in place.
		const lastNonEmptyFixedArgument = fixedArguments.findLast(argument =>
			!isArrayLiteral(argument)
			|| !isEmptyArrayExpression(argument));
		const preservedRanges = [
			getParenthesizedRange(node.callee.object, context),
			...fixedArguments.flatMap(argument => {
				if (isArrayLiteral(argument)) {
					if (isEmptyArrayExpression(argument)) {
						return [];
					}

					if (isArrayLiteralOuterCommentsPreservable(argument, context)) {
						return [getParenthesizedRange(argument, context)];
					}

					const arrayRange = sourceCode.getRange(argument);

					if (
						isArrayLiteralHasTrailingComma(argument, sourceCode)
						&& argument !== lastNonEmptyFixedArgument
					) {
						const [trailingCommaStart] = sourceCode.getRange(sourceCode.getLastToken(argument, 1));

						// Preserve comments after the last element but before trailing comma,
						// since the comma itself disappears when this argument is flattened.
						return [[arrayRange[0] + 1, trailingCommaStart]];
					}

					if (hasArrayHoles(argument)) {
						// Hole positions must stay stable, so preserve the full literal range.
						return [arrayRange];
					}
				}

				return [getParenthesizedRange(argument, context)];
			}),
		];

		if (fixedArgumentsCount < node.arguments.length) {
			// Comments between `.concat(` and the first fixed argument can be moved to the
			// remaining arguments by the partial fix, so they are intentionally not preserved.
			const lastFixedArgument = fixedArguments.at(-1);
			const commaToken = sourceCode.getTokenAfter(lastFixedArgument, isCommaToken);
			const [, start] = sourceCode.getRange(commaToken);
			const [, end] = sourceCode.getRange(node);
			preservedRanges.push([start, end]);
		}

		return preservedRanges;
	};

	// `Array.from()`
	context.on('CallExpression', node => {
		if (!(
			isMethodCall(node, {
				object: 'Array',
				method: 'from',
				argumentsLength: 1,
				optionalCall: false,
				optionalMember: false,
			})
			&& sourceCode.isGlobalReference(node.callee.object)
			&& !shouldSkipArrayFromSource(node.arguments[0], context)
			&& !getArrayRangeLength(node.arguments[0], context)
			&& !isPreferIteratorConcatArrayLiteral(node.arguments[0])
		)) {
			return;
		}

		const [firstArgument] = node.arguments;
		const preservedRange = isArrayLiteral(firstArgument)
			? sourceCode.getRange(firstArgument)
			: getParenthesizedRange(firstArgument, context);

		return {
			node,
			messageId: ERROR_ARRAY_FROM,
			...(!hasExtraComments(node, preservedRange) && getSpreadFix(node, context, fixArrayFrom(node, context), firstArgument)),
		};
	});

	// `array.concat()`
	context.on('CallExpression', node => {
		if (!isMethodCall(node, {
			method: 'concat',
			optionalCall: false,
			optionalMember: false,
		}) || isArrayConcatInLoopCall(node, context)) {
			return;
		}

		const {object} = node.callee;
		const receiverArrayState = getReceiverArrayState(object, context);

		if (receiverArrayState === false) {
			return;
		}

		if (
			receiverArrayState !== true
			&& node.arguments.length > 0
			&& node.arguments.every(argument => isStaticString(argument, context))
		) {
			return;
		}

		const problem = {
			node: node.callee.property,
			messageId: ERROR_ARRAY_CONCAT,
		};

		const fixableArguments = getConcatFixableArguments(node.arguments, context);
		const isReceiverSafeToSpread = !hasPotentiallyMutableMemberAccess(object, context)
			&& !isArrayConstructorWithOneArgument(object, context);

		if (fixableArguments.length > 0 || node.arguments.length === 0) {
			if (
				isReceiverSafeToSpread
				&& !wouldRemoveComments(context, node, getConcatPreservedRanges(node, fixableArguments.length))
			) {
				Object.assign(problem, getConcatFix(node, context, fixConcat(node, context, fixableArguments)));
			}

			return problem;
		}

		const [firstArgument, ...restArguments] = node.arguments;
		if (firstArgument.type === 'SpreadElement' || !isReceiverSafeToSpread || isArrayConstructorWithOneArgument(firstArgument, context)) {
			return problem;
		}

		const fixableArgumentsAfterFirstArgument = getConcatFixableArguments(restArguments, context);
		const hasUnsafeArrayConstructorRestArgument = restArguments.some(argument => isArrayConstructorWithOneArgument(argument, context));
		const suggestions = [
			{
				messageId: SUGGESTION_CONCAT_ARGUMENT_IS_SPREADABLE,
				isSpreadable: true,
			},
			{
				messageId: SUGGESTION_CONCAT_ARGUMENT_IS_NOT_SPREADABLE,
				isSpreadable: false,
			},
		];

		if (!hasSideEffect(firstArgument, sourceCode)) {
			suggestions.push({
				messageId: SUGGESTION_CONCAT_TEST_ARGUMENT,
				testArgument: true,
			});
		}

		problem.suggest = suggestions.map(({messageId, isSpreadable, testArgument}) => ({
			messageId,
			fix: fixConcat(
				node,
				context,
				// When applying a suggestion, we also merge fixable arguments after the first one
				[
					{
						node: firstArgument,
						isSpreadable,
						testArgument,
					},
					...fixableArgumentsAfterFirstArgument,
				],
			),
		}));

		if (
			!hasUnsafeArrayConstructorRestArgument
			&& fixableArgumentsAfterFirstArgument.length < restArguments.length
			&& restArguments.every(({type}) => type !== 'SpreadElement')
		) {
			problem.suggest.push({
				messageId: SUGGESTION_CONCAT_SPREAD_ALL_ARGUMENTS,
				fix: fixConcat(
					node,
					context,
					node.arguments.map(node => getConcatArgumentSpreadable(node, context) || {node, isSpreadable: true}),
				),
			});
		}

		return problem;
	});

	// `array.slice()`, `array.slice(0)`, and `array.toSpliced()`
	context.on('CallExpression', node => {
		if (!isMethodCall(node, {
			methods: ['slice', 'toSpliced'],
			maximumArguments: 1,
			optionalCall: false,
			optionalMember: false,
		})) {
			return;
		}

		const {object, property} = node.callee;
		const isSlice = property.name === 'slice';
		const [firstArgument] = node.arguments;
		if (
			(firstArgument && (!isSlice || !isLiteral(firstArgument, 0)))
			|| isArrayLiteral(object)
			|| hasUnparenthesizedOptionalChainElement(object, context)
			|| isNodeMatches(object, ignoredSliceCallee)
			// Other methods with the same name, such as `String#slice()`, do not return arrays.
			|| getReceiverArrayState(object, context) === false
		) {
			return;
		}

		return {
			node: property,
			messageId: isSlice ? ERROR_ARRAY_SLICE : ERROR_ARRAY_TO_SPLICED,
			...(!hasExtraComments(node, object) && getSpreadFix(node, context, methodCallToSpread(node, context), object)),
		};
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
			description: 'Prefer the spread operator over `Array.from(…)`, `Array#concat(…)`, `Array#{slice,toSpliced}()`, and trivial `for…of` copies.',
			recommended: true,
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
