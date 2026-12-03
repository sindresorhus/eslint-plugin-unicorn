import {isClosingBraceToken} from '@eslint-community/eslint-utils';
import {canBeDirective} from './ast/index.js';
import {
	isRuntimeImportSpecifier,
	isTypeScriptDeclarationFile,
	needsSemicolon,
} from './utils/index.js';

const MESSAGE_ID_ERROR = 'error';
const MESSAGE_ID_SUGGESTION_REMOVE_DECLARATION = 'suggestion/remove-declaration';
const MESSAGE_ID_SUGGESTION_TO_SIDE_EFFECT_IMPORT = 'suggestion/to-side-effect-import';
const messages = {
	[MESSAGE_ID_ERROR]: '{{type}} statement without specifiers is not allowed.',
	[MESSAGE_ID_SUGGESTION_REMOVE_DECLARATION]: 'Remove this {{type}} statement.',
	[MESSAGE_ID_SUGGESTION_TO_SIDE_EFFECT_IMPORT]: 'Switch to side effect import.',
};

const isFromToken = token => token.type === 'Identifier' && token.value === 'from';

// A standalone export suppresses implicit exports in ambient declaration scopes.
const canHaveImplicitExports = (node, context) =>
	node.parent.type === 'TSModuleBlock' || isTypeScriptDeclarationFile(context.filename);

function hasPossibleDirectiveAfter(node, context) {
	const {body} = node.parent;
	return body.slice(body.indexOf(node) + 1).some(statement => canBeDirective(statement, context));
}

const getRemoveDeclarationFix = (node, context) => {
	// Type-only declarations can establish module scope even though TypeScript erases them.
	const needsModuleMarker = (node.exportKind === 'type' && canHaveImplicitExports(node, context))
		|| (
			(node.importKind === 'type' || node.exportKind === 'type')
			&& node.parent.type === 'Program'
			&& !hasConflictingModuleMarker(node)
		);

	// Adding or removing a module marker can change whether a later bare string is a directive.
	if (
		node.parent.type === 'Program'
		&& (needsModuleMarker || isBareModuleMarker(node))
		&& hasPossibleDirectiveAfter(node, context)
	) {
		return;
	}

	if (needsModuleMarker) {
		return fixer => fixer.replaceText(node, 'export {};');
	}

	const {sourceCode} = context;
	const tokenBefore = sourceCode.getTokenBefore(node);
	return fixer => fixer.replaceText(node, needsSemicolon(tokenBefore, context) ? ';' : '');
};

const isRuntimeImportDeclaration = importDeclaration =>
	importDeclaration.importKind !== 'type'
	&& (
		importDeclaration.specifiers.length === 0
		|| importDeclaration.specifiers.some(specifier => isRuntimeImportSpecifier(specifier))
	);

const isRuntimeExportSpecifier = specifier => specifier.exportKind !== 'type';

const isBareModuleMarker = exportDeclaration =>
	exportDeclaration.type === 'ExportNamedDeclaration'
	&& !exportDeclaration.source
	&& exportDeclaration.exportKind !== 'type'
	&& !exportDeclaration.declaration
	&& exportDeclaration.specifiers.length === 0;

const isRuntimeExportDeclaration = exportDeclaration => {
	if (exportDeclaration.exportKind === 'type') {
		return false;
	}

	if (exportDeclaration.type === 'ExportDefaultDeclaration' || exportDeclaration.type === 'ExportAllDeclaration') {
		return true;
	}

	const {declaration, source, specifiers} = exportDeclaration;
	return Boolean(declaration
		|| (source && specifiers.length === 0)
		|| specifiers.some(specifier => isRuntimeExportSpecifier(specifier)));
};

const hasConflictingModuleMarker = exportDeclaration => {
	const programBody = exportDeclaration.parent.body;
	const exportDeclarationIndex = programBody.indexOf(exportDeclaration);

	return programBody.some((node, index) => {
		if (node === exportDeclaration) {
			return false;
		}

		if (node.type === 'ImportDeclaration') {
			return isRuntimeImportDeclaration(node);
		}

		if (node.type.startsWith('Export')) {
			return isBareModuleMarker(node) ? index < exportDeclarationIndex : isRuntimeExportDeclaration(node);
		}

		return false;
	});
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {sourceCode} = context;

	context.on('ImportDeclaration', importDeclaration => {
		const {specifiers} = importDeclaration;

		if (specifiers.some(node => node.type === 'ImportSpecifier' || node.type === 'ImportNamespaceSpecifier')) {
			return;
		}

		const {source, importKind} = importDeclaration;
		const fromToken = sourceCode.getTokenBefore(source);
		if (!isFromToken(fromToken)) {
			return;
		}

		const closingBraceToken = sourceCode.getTokenBefore(fromToken);
		if (!isClosingBraceToken(closingBraceToken)) {
			return;
		}

		const openingBraceToken = sourceCode.getTokenBefore(closingBraceToken);

		const problem = {
			node: importDeclaration,
			loc: {
				start: sourceCode.getLoc(openingBraceToken).start,
				end: sourceCode.getLoc(closingBraceToken).end,
			},
			messageId: MESSAGE_ID_ERROR,
			data: {
				type: 'import',
			},
		};

		// Removing the whole declaration would remove a comment in it too. Removing only tokens keeps comments.
		const hasComments = sourceCode.getCommentsInside(importDeclaration).length > 0;

		// If there is a `ImportDefaultSpecifier`, it has to be the first.
		const importDefaultSpecifier = specifiers.length === 1 ? specifiers[0] : undefined;
		if (importKind === 'type' && !importDefaultSpecifier) {
			// Adding an export declaration can hide implicit exports in a declaration file.
			if (!hasComments && !isTypeScriptDeclarationFile(context.filename)) {
				problem.fix = getRemoveDeclarationFix(importDeclaration, context);
			}

			return problem;
		}

		if (importDefaultSpecifier) {
			problem.fix = function * (fixer) {
				yield fixer.remove(closingBraceToken);
				yield fixer.remove(openingBraceToken);

				const commaToken = sourceCode.getTokenBefore(openingBraceToken);
				yield fixer.remove(commaToken);

				if (sourceCode.getRange(closingBraceToken)[1] === sourceCode.getRange(fromToken)[0]) {
					yield fixer.insertTextBefore(fromToken, ' ');
				}
			};

			return problem;
		}

		problem.suggest = [
			...(hasComments
				? []
				: [{
					messageId: MESSAGE_ID_SUGGESTION_REMOVE_DECLARATION,
					fix: getRemoveDeclarationFix(importDeclaration, context),
				}]),
			{
				messageId: MESSAGE_ID_SUGGESTION_TO_SIDE_EFFECT_IMPORT,
				* fix(fixer) {
					yield fixer.remove(openingBraceToken);
					yield fixer.remove(closingBraceToken);
					yield fixer.remove(fromToken);
				},
			},
		];

		return problem;
	});

	context.on('ExportNamedDeclaration', exportDeclaration => {
		const {specifiers, declaration} = exportDeclaration;

		if (declaration || specifiers.length > 0) {
			return;
		}

		const {source, exportKind} = exportDeclaration;
		// A bare `export {}` can keep ambient declarations private, even if something else establishes module scope.
		if (!source && exportKind !== 'type' && (canHaveImplicitExports(exportDeclaration, context) || !hasConflictingModuleMarker(exportDeclaration))) {
			return;
		}

		const fromToken = source ? sourceCode.getTokenBefore(source) : undefined;
		const closingBraceToken = fromToken
			? sourceCode.getTokenBefore(fromToken)
			: sourceCode.getLastToken(exportDeclaration, isClosingBraceToken);
		const openingBraceToken = sourceCode.getTokenBefore(closingBraceToken);

		const problem = {
			node: exportDeclaration,
			loc: {
				start: sourceCode.getLoc(openingBraceToken).start,
				end: sourceCode.getLoc(closingBraceToken).end,
			},
			messageId: MESSAGE_ID_ERROR,
			data: {
				type: 'export',
			},
		};

		// Removing the whole declaration would remove a comment in it too. Removing only tokens keeps comments.
		const hasComments = sourceCode.getCommentsInside(exportDeclaration).length > 0;

		if (!source || exportKind === 'type') {
			if (!hasComments) {
				problem.fix = getRemoveDeclarationFix(exportDeclaration, context);
			}

			return problem;
		}

		problem.suggest = [
			...(hasComments
				? []
				: [{
					messageId: MESSAGE_ID_SUGGESTION_REMOVE_DECLARATION,
					fix: getRemoveDeclarationFix(exportDeclaration, context),
				}]),
			{
				messageId: MESSAGE_ID_SUGGESTION_TO_SIDE_EFFECT_IMPORT,
				* fix(fixer) {
					const exportToken = sourceCode.getFirstToken(exportDeclaration);
					yield fixer.replaceText(exportToken, 'import');
					yield fixer.remove(openingBraceToken);
					yield fixer.remove(closingBraceToken);
					yield fixer.remove(fromToken);
				},
			},
		];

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
			description: 'Require non-empty specifier list in import and export statements.',
			recommended: 'unopinionated',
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
