import {isOpeningBraceToken} from '@eslint-community/eslint-utils';
import {isStringLiteral} from './ast/index.js';
import {getStatementSeparator, removeSpecifier} from './fix/index.js';
import {
	getLastTrailingCommentOnSameLine,
	getLineIndent,
	getLinebreak,
	getModuleRequestPhase,
	isSameModuleRequest,
	isTypeImportSpecifier,
	isTypeScriptFile,
} from './utils/index.js';

const MESSAGE_ID_ERROR = 'error';
const MESSAGE_ID_SUGGESTION = 'suggestion';
const messages = {
	[MESSAGE_ID_ERROR]: 'Use `export…from` to re-export `{{exported}}`.',
	[MESSAGE_ID_SUGGESTION]: 'Switch to `export…from`.',
};

// Default import/export can be `Identifier`, have to use `Symbol.for`
const DEFAULT_SPECIFIER_NAME = Symbol.for('default');
const NAMESPACE_SPECIFIER_NAME = Symbol('NAMESPACE_SPECIFIER_NAME');

const getSpecifierName = node => {
	switch (node.type) {
		case 'Identifier': {
			return Symbol.for(node.name);
		}

		case 'Literal': {
			return node.value;
		}
		// No default
	}
};

const isTypeExport = specifier => specifier.exportKind === 'type' || specifier.parent.exportKind === 'type';

function hasAttachedJSDocumentComment(node, sourceCode) {
	const comment = sourceCode.getTokenBefore(node, {includeComments: true});
	if (
		comment?.type !== 'Block'
		|| !comment.value.startsWith('*')
		|| comment.value.startsWith('**')
	) {
		return false;
	}

	const previousToken = sourceCode.getTokenBefore(comment);
	const commentStart = sourceCode.getLoc(comment).start;
	const commentEnd = sourceCode.getLoc(comment).end;
	const nodeStart = sourceCode.getLoc(node).start;
	return (
		(!previousToken || sourceCode.getLoc(previousToken).end.line < commentStart.line)
		&& (commentEnd.line === nodeStart.line || commentEnd.line === nodeStart.line - 1)
	);
}

function * removeImportOrExport(node, fixer, context) {
	switch (node.type) {
		case 'ImportSpecifier':
		case 'ExportSpecifier':
		case 'ImportDefaultSpecifier':
		case 'ImportNamespaceSpecifier': {
			yield removeSpecifier(node, fixer, context);
			return;
		}

		case 'ExportDefaultDeclaration':
		case 'ExportNamedDeclaration': {
			yield fixer.replaceText(node, getStatementSeparator(node, context));
		}

		// No default
	}
}

function getSourceAndAssertionsText(declaration, context) {
	const {sourceCode} = context;
	const keywordFromToken = sourceCode.getTokenBefore(
		declaration.source,
		token => token.type === 'Identifier' && token.value === 'from',
	);
	const [start] = sourceCode.getRange(keywordFromToken);
	const [, end] = sourceCode.getRange(declaration);
	return sourceCode.text.slice(start, end);
}

function getLastModuleRequests(program) {
	const requests = program.body.filter(node => isStringLiteral(node.source));
	const last = requests.pop();
	// If the last request matches the import, use the last one before it with a different destination, phase, or attributes.
	return [last, last && requests.findLast(request => !isSameModuleRequest(request, last))];
}

function mayChangeExportTiming({isTypeScript, shouldExportAsType, imported, exported, sourceCode}) {
	// With CommonJS emit, snapshot exports assign at their original statement, after any intervening code.
	return isTypeScript
		&& !shouldExportAsType
		&& exported.node.type !== 'ExportSpecifier'
		&& sourceCode.getTokenAfter(imported.declaration) !== sourceCode.getFirstToken(exported.node);
}

function getFixFunction({
	context,
	imported,
	exported,
	exportDeclarations,
	program,
	lastModuleRequests,
	isTypeScript,
}) {
	const importDeclaration = imported.declaration;
	const shouldExportAsType = imported.isTypeImport || exported.isTypeExport;
	const isTypeOnlyImport = importDeclaration.importKind === 'type';
	const isNamespaceImport = imported.name === NAMESPACE_SPECIFIER_NAME;
	const {sourceCode} = context;
	// A type-only namespace export has no inline form that preserves dependency evaluation.
	if (isNamespaceImport && shouldExportAsType && !isTypeOnlyImport) {
		return;
	}

	if (mayChangeExportTiming({
		isTypeScript,
		shouldExportAsType,
		imported,
		exported,
		sourceCode,
	})) {
		return;
	}

	const matchesImport = declaration => isSameModuleRequest(importDeclaration, declaration);
	const canRemoveImport = imported.variable.references.length === 1;
	const [lastRequest, lastDifferentRequest] = lastModuleRequests;
	const lastOtherRequest = lastRequest && matchesImport(lastRequest) ? lastDifferentRequest : lastRequest;
	const canReplaceImport = canRemoveImport && importDeclaration.specifiers.length === 1;
	// TypeScript can erase requests or emit them as require calls between executable statements.
	const keepImportPosition = isTypeScript
		? !isTypeOnlyImport
		: canReplaceImport && lastOtherRequest && sourceCode.getRange(lastOtherRequest)[0] > sourceCode.getRange(importDeclaration)[0];
	const replaceImport = keepImportPosition && canReplaceImport;
	// A trailing comment can control the next line, so leave that boundary intact.
	if (keepImportPosition && !replaceImport && getLastTrailingCommentOnSameLine(context, importDeclaration)) {
		return;
	}

	let exportDeclaration;
	if (!keepImportPosition) {
		// Inline `type` imports can still evaluate their module under `verbatimModuleSyntax`.
		if (isTypeOnlyImport) {
			// Prefer a type export declaration when reusing an existing declaration.
			exportDeclaration = exportDeclarations.find(declaration => declaration.exportKind === 'type' && matchesImport(declaration));
		}

		exportDeclaration ||= exportDeclarations.find(declaration => declaration.exportKind !== 'type' && matchesImport(declaration));
	}

	/**
	@param {import('eslint').Rule.RuleFixer} fixer
	*/
	return function * (fixer) {
		const addExport = specifiers => {
			const text = `export ${specifiers} ${getSourceAndAssertionsText(importDeclaration, context)}`;
			if (replaceImport) {
				return fixer.replaceText(importDeclaration, text);
			}

			const linebreak = getLinebreak(context);
			if (keepImportPosition) {
				return fixer.insertTextAfter(importDeclaration, linebreak + getLineIndent(importDeclaration, context) + text);
			}

			return fixer.insertTextAfter(program, linebreak + text);
		};

		if (isNamespaceImport) {
			yield addExport(`${shouldExportAsType ? 'type ' : ''}* as ${exported.text}`);
		} else {
			const isTypeOnlyExport = exportDeclaration ? exportDeclaration.exportKind === 'type' : isTypeOnlyImport;
			let specifierText = exported.name === imported.name
				? exported.text
				: `${imported.text} as ${exported.text}`;

			// Add an inline type specifier if the value is a type and the export declaration is a value declaration
			if (shouldExportAsType && !isTypeOnlyExport) {
				specifierText = `type ${specifierText}`;
			}

			if (exportDeclaration) {
				const lastSpecifier = exportDeclaration.specifiers.at(-1);

				// `export {} from 'foo';`
				if (lastSpecifier) {
					yield fixer.insertTextAfter(lastSpecifier, `, ${specifierText}`);
				} else {
					const openingBraceToken = context.sourceCode.getFirstToken(exportDeclaration, isOpeningBraceToken);
					yield fixer.insertTextAfter(openingBraceToken, specifierText);
				}
			} else {
				yield addExport(`${isTypeOnlyExport ? 'type ' : ''}{${specifierText}}`);
			}
		}

		if (canRemoveImport && !replaceImport) {
			yield removeImportOrExport(imported.node, fixer, context);
		}

		yield removeImportOrExport(exported.node, fixer, context);
	};
}

function getExported(identifier, sourceCode) {
	const {parent} = identifier;
	switch (parent.type) {
		case 'ExportDefaultDeclaration': {
			return {
				node: parent,
				name: DEFAULT_SPECIFIER_NAME,
				text: 'default',
				isTypeExport: isTypeExport(parent),
			};
		}

		case 'ExportSpecifier': {
			return {
				node: parent,
				name: getSpecifierName(parent.exported),
				text: sourceCode.getText(parent.exported),
				isTypeExport: isTypeExport(parent),
			};
		}

		case 'VariableDeclarator': {
			const exportDeclaration = parent.parent.parent;
			if (
				parent.init === identifier
				&& parent.id.type === 'Identifier'
				&& !parent.id.typeAnnotation
				&& parent.parent.type === 'VariableDeclaration'
				&& parent.parent.kind === 'const'
				&& parent.parent.declarations.length === 1
				&& parent.parent.declarations[0] === parent
				&& exportDeclaration.type === 'ExportNamedDeclaration'
				&& isVariableUnused(parent, sourceCode)
			) {
				return {
					node: exportDeclaration,
					name: Symbol.for(parent.id.name),
					text: sourceCode.getText(parent.id),
					isJSDocumentComment: hasAttachedJSDocumentComment(exportDeclaration, sourceCode),
				};
			}

			break;
		}

		// No default
	}
}

function isVariableUnused(node, sourceCode) {
	const variables = sourceCode.getDeclaredVariables(node);

	/* node:coverage ignore next 3 */
	if (variables.length !== 1) {
		return false;
	}

	const [{identifiers, references}] = variables;
	return identifiers.length === 1
		&& identifiers[0] === node.id
		&& references.length === 1
		&& references[0].identifier === node.id;
}

function getImported(variable, sourceCode) {
	const specifier = variable.defs[0].node;
	const result = {
		node: specifier,
		declaration: specifier.parent,
		variable,
		isTypeImport: isTypeImportSpecifier(specifier),
	};

	switch (specifier.type) {
		case 'ImportDefaultSpecifier': {
			return {
				name: DEFAULT_SPECIFIER_NAME,
				text: 'default',
				...result,
			};
		}

		case 'ImportSpecifier': {
			return {
				name: getSpecifierName(specifier.imported),
				text: sourceCode.getText(specifier.imported),
				...result,
			};
		}

		case 'ImportNamespaceSpecifier': {
			return {
				name: NAMESPACE_SPECIFIER_NAME,
				text: '*',
				...result,
			};
		}

		// No default
	}
}

function getExports(imported, sourceCode) {
	const exports = [];
	for (const {identifier} of imported.variable.references) {
		const exported = getExported(identifier, sourceCode);

		if (!exported) {
			continue;
		}

		/*
		There is no substitution for:

		```js
		import * as foo from 'foo';
		export default foo;
		```
		*/
		if (imported.name === NAMESPACE_SPECIFIER_NAME && exported.name === DEFAULT_SPECIFIER_NAME) {
			continue;
		}

		exports.push(exported);
	}

	return exports;
}

function * getReportableExports(exports) {
	for (const exported of exports) {
		if (exported.isJSDocumentComment) {
			continue;
		}

		yield exported;
	}
}

const schema = [
	{
		type: 'object',
		additionalProperties: false,
		properties: {
			checkUsedVariables: {
				type: 'boolean',
				description: 'Whether to check variables that are used in the module.',
			},
		},
	},
];

/**
@param {import('eslint').Rule.RuleContext} context
*/
function create(context) {
	const {sourceCode} = context;
	const {checkUsedVariables} = context.options[0];
	const isTypeScript = isTypeScriptFile(context.physicalFilename) || Boolean(sourceCode.parserServices.esTreeNodeToTSNodeMap);
	const importDeclarations = new Set();
	const exportDeclarations = [];

	context.on('ImportDeclaration', node => {
		// Direct re-exports evaluate their dependencies.
		if (node.specifiers.length > 0 && getModuleRequestPhase(node) === 'evaluation') {
			importDeclarations.add(node);
		}
	});

	// `ExportAllDeclaration` and `ExportDefaultDeclaration` can't be reused
	context.on('ExportNamedDeclaration', node => {
		if (isStringLiteral(node.source)) {
			exportDeclarations.push(node);
		}
	});

	context.on('Program:exit', function * (program) {
		if (importDeclarations.size === 0) {
			return;
		}

		const lastModuleRequests = isTypeScript ? [] : getLastModuleRequests(program);
		for (const importDeclaration of importDeclarations) {
			let variables = sourceCode.getDeclaredVariables(importDeclaration);

			if (variables.some(variable => variable.defs.length !== 1 || variable.defs[0].parent !== importDeclaration)) {
				continue;
			}

			variables = variables.map(variable => {
				const imported = getImported(variable, sourceCode);
				const exports = getExports(imported, sourceCode);

				return {
					variable,
					imported,
					exports,
				};
			});

			if (
				!checkUsedVariables
				&& variables.some(({variable, exports}) => variable.references.length !== exports.length)
			) {
				continue;
			}

			const hasUnusedImport = !checkUsedVariables
				&& variables.some(({variable}) => variable.references.length === 0);

			for (const {imported, exports} of variables) {
				for (const exported of getReportableExports(exports)) {
					const problem = {
						node: exported.node,
						messageId: MESSAGE_ID_ERROR,
						data: {
							exported: exported.text,
						},
					};
					// The fix removes the import and export declarations, a comment in them would be dropped
					const exportDeclaration = exported.node.type === 'ExportSpecifier'
						? exported.node.parent
						: exported.node;
					const wouldRemoveComment = [imported.declaration, exportDeclaration]
						.some(node => sourceCode.getCommentsInside(node).length > 0);
					const fix = wouldRemoveComment
						? undefined
						: getFixFunction({
							context,
							imported,
							exported,
							exportDeclarations,
							program,
							lastModuleRequests,
							isTypeScript,
						});

					// A live re-export can expose a snapshot binding early in a module cycle.
					if (!hasUnusedImport && exported.node.type === 'ExportSpecifier') {
						problem.fix = fix;
					} else if (fix) {
						problem.suggest = [
							{
								messageId: MESSAGE_ID_SUGGESTION,
								fix,
							},
						];
					}

					yield problem;
				}
			}
		}
	});
}

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Prefer `export…from` when re-exporting.',
			recommended: true,
		},
		fixable: 'code',
		hasSuggestions: true,
		schema,
		defaultOptions: [{checkUsedVariables: true}],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
