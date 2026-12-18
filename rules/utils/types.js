/**
@import {InterfaceType, Program, Symbol, Type, TypeChecker} from 'typescript'
*/
/**
@import {ParserServices, ParserServicesWithTypeInformation} from '@typescript-eslint/parser'
*/
/**
@import {TSESTree} from '@typescript-eslint/types'
*/

/**
@typedef {Type & {intrinsicName?: string}} CompilerType
*/

/**
Checker methods used by rules that are available at runtime but omitted from TypeScript's declarations.

@typedef {TypeChecker & {
	getTypeOfPropertyOfType(type: Type, name: string): Type | undefined,
}} CompilerTypeChecker
*/

/**
@typedef {{type: CompilerType, checker: CompilerTypeChecker, program: Program}} TypeInformation
*/

const unknownTypeNames = new Set(['any', 'error', 'unknown']);
const nullishTypeNames = new Set(['null', 'undefined']);

// `TypeFlags` bit values from TypeScript.
const templateLiteralTypeFlag = 4_194_304; // TypeFlags.TemplateLiteral
const uniqueSymbolTypeFlag = 16_384; // TypeFlags.UniqueESSymbol
const stringMappingTypeFlag = 8_388_608; // TypeFlags.StringMapping
const typeParameterTypeFlag = 524_288; // TypeFlags.TypeParameter

// `SymbolFlags` bit values from TypeScript.
const classSymbolFlag = 32; // SymbolFlags.Class
const interfaceSymbolFlag = 64; // SymbolFlags.Interface
const constEnumSymbolFlag = 128; // SymbolFlags.ConstEnum
const aliasSymbolFlag = 2_097_152; // SymbolFlags.Alias
const optionalSymbolFlag = 16_777_216; // SymbolFlags.Optional

// Test a single flag bit. Uses modulo rather than bitwise `&`, which truncates to 32 bits, to stay correct if the flags ever grow past that.
/**
@type {(flags: number, flag: number) => boolean}
*/
const hasFlag = (flags, flag) => (flags % (flag * 2)) >= flag;

/**
@type {(type: Type, flag: number) => boolean}
*/
const typeHasFlag = (type, flag) => hasFlag(type.flags, flag);

/**
@param {Symbol} symbol
*/
const isConstEnumSymbol = symbol => hasFlag(symbol.flags, constEnumSymbolFlag);

/**
@param {Symbol} symbol
*/
const isAliasSymbol = symbol => hasFlag(symbol.flags, aliasSymbolFlag);

/**
@param {Symbol} symbol
*/
const isOptionalSymbol = symbol => hasFlag(symbol.flags, optionalSymbolFlag);

/**
@param {Symbol | undefined} symbol
*/
const isInterfaceOnlySymbol = symbol =>
	symbol !== undefined
	&& hasFlag(symbol.flags, interfaceSymbolFlag)
	&& !hasFlag(symbol.flags, classSymbolFlag);

/**
@param {Type} type
*/
const isTemplateLiteralType = type => typeHasFlag(type, templateLiteralTypeFlag);

/**
@param {Type} type
*/
const isUniqueSymbolType = type => typeHasFlag(type, uniqueSymbolTypeFlag);

/**
@param {Type} type
*/
const isStringMappingType = type => typeHasFlag(type, stringMappingTypeFlag);

/**
@param {Type} type
*/
const isTypeParameterType = type =>
	type.isTypeParameter?.() || typeHasFlag(type, typeParameterTypeFlag);

/**
@param {Type} type
*/
const getTypeSymbol = type => type.getSymbol() ?? type.aliasSymbol;

/**
@type {(symbol: Symbol | undefined, program: Program) => boolean}
*/
const isDefaultLibrarySymbol = (symbol, program) =>
	symbol?.declarations?.some(declaration => program.isSourceFileDefaultLibrary(declaration.getSourceFile())) ?? false;

/**
@param {CompilerType} type
*/
const isUnknownType = type => unknownTypeNames.has(type.intrinsicName ?? '');

/**
@param {CompilerType} type
*/
const isNullishType = type => nullishTypeNames.has(type.intrinsicName ?? '');

/**
Check assignability to `{}` with an optional null or undefined exception, without constructing a union through private compiler APIs.

@param {Type} type
@param {TypeChecker} checker
@param {Type} [allowedType]
*/
function isAssignableToNonNullishType(type, checker, allowedType) {
	const constraint = checker.getBaseConstraintOfType(type) ?? type;
	if (isUnknownType(constraint)) {
		return false;
	}

	if (constraint.isUnion()) {
		return constraint.types.every(member => isAssignableToNonNullishType(member, checker, allowedType));
	}

	return checker.isTypeAssignableTo(constraint, checker.getNonNullableType(checker.getUnknownType()))
		|| (allowedType !== undefined && checker.isTypeAssignableTo(constraint, allowedType));
}

/**
@param {Program | null | undefined} program
*/
function hasStrictNullChecks(program) {
	// Ask the checker because the default for `strict` changed in TypeScript 6.
	const checker = program?.getTypeChecker();
	return checker !== undefined && !checker.isTypeAssignableTo(checker.getNullType(), checker.getStringType());
}

/**
@param {Type} type
@param {TypeChecker} checker
*/
function getBaseTypes(type, checker) {
	try {
		return checker.getBaseTypes(/** @type {InterfaceType} */ (type));
	} catch {
		return [];
	}
}

/**
Call `callback` with the TypeScript type information of `node`: `{type, checker, program}`.

Returns what `callback` returns, or `undefined` when the file has no full type information (no `parserServices.program`) or TypeScript throws. `callback` runs inside the `try`, so it can use the checker without its own error handling.

@template Result
@param {import('../ast/ast-node.js').AstNode} node
@param {import('eslint').Rule.RuleContext} context
@param {(typeInformation: TypeInformation) => Result} callback
@returns {Result | undefined}
*/
function withTypeInformation(node, context, callback) {
	/**
	@type {{parserServices?: ParserServices}}
	*/
	const {parserServices} = context.sourceCode;
	if (!parserServices?.program) {
		return;
	}

	try {
		const {program} = parserServices;
		const typeServices = /** @type {ParserServicesWithTypeInformation} */ (parserServices);
		return callback({
			type: typeServices.getTypeAtLocation(/** @type {TSESTree.Node} */ (node)),
			checker: /** @type {CompilerTypeChecker} */ (program.getTypeChecker()),
			program,
		});
	} catch {
		// `getTypeAtLocation()` throws for a node that the TypeScript program does not map, and the checker can throw while resolving incomplete projects. Type information is best-effort, so callers fall back to their syntax-based result.
	}
}

function hasCustomMethodSignatures(call, context) {
	return withTypeInformation(call.callee, context, ({type, program}) => {
		const methodType = type.getNonNullableType();
		// A combined union signature can hide declarations from other members.
		const members = methodType.isUnion() ? methodType.types : [methodType];
		return members.some(member => member.getCallSignatures().some(signature => {
			const declaration = signature.getDeclaration();
			return declaration !== undefined && !program.isSourceFileDefaultLibrary(declaration.getSourceFile());
		}));
	}) ?? false;
}

export {
	getBaseTypes,
	getTypeSymbol,
	hasCustomMethodSignatures,
	hasStrictNullChecks,
	isAliasSymbol,
	isAssignableToNonNullishType,
	isConstEnumSymbol,
	isDefaultLibrarySymbol,
	isInterfaceOnlySymbol,
	isNullishType,
	isOptionalSymbol,
	isStringMappingType,
	isTemplateLiteralType,
	isTypeParameterType,
	isUniqueSymbolType,
	isUnknownType,
	withTypeInformation,
};
