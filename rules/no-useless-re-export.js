import {isStringLiteral} from './ast/index.js';
import {
	getModuleRequestPhase,
	getNextNode,
	getPreviousNode,
	isSameModuleRequest,
	isTypeScriptFile,
} from './utils/index.js';

/**
@import * as ESLint from 'eslint';
*/

const MESSAGE_ID = 'no-useless-re-export';
const messages = {
	[MESSAGE_ID]: 'This export is redundant because the same module is already exported with `export *`.',
};

const getName = node => node.type === 'Identifier' ? node.name : node.value;

function isTypeExport(specifier, declaration) {
	return specifier.exportKind === 'type' || declaration.exportKind === 'type';
}

function getOrderSensitiveExport(program, wildcard) {
	let firstNamedExport;
	for (const statement of program.body) {
		if (
			!isStringLiteral(statement.source)
			|| statement.importKind === 'type'
			|| statement.exportKind === 'type'
			|| getModuleRequestPhase(statement) !== 'evaluation'
		) {
			continue;
		}

		if (isSameModuleRequest(statement, wildcard)) {
			if (statement.type !== 'ExportNamedDeclaration' || statement.specifiers.length === 0) {
				return;
			}

			firstNamedExport ??= statement;
		} else if (firstNamedExport) {
			// Keep the first request before other dependencies even if all later named re-exports are removed.
			return firstNamedExport;
		}
	}
}

/**
@param {ESLint.Rule.RuleContext} context
*/
const create = context => {
	const {sourceCode} = context;
	const wildcards = [];
	const exportDeclarations = [];

	context.on('ExportAllDeclaration', declaration => {
		if (!declaration.exported) {
			wildcards.push(declaration);
		}
	});

	context.on('ExportNamedDeclaration', declaration => {
		if (declaration.source) {
			exportDeclarations.push(declaration);
		}
	});

	const getRedundantExportProblem = (declaration, specifier, hasValueWildcard) => {
		const exportedName = getName(specifier.exported);
		if (exportedName === 'default') {
			return;
		}

		const importedName = getName(specifier.local);
		const [localStart] = sourceCode.getRange(specifier.local);
		const [exportedStart] = sourceCode.getRange(specifier.exported);
		if (importedName === exportedName && localStart !== exportedStart) {
			return;
		}

		if (
			importedName === exportedName
			&& (hasValueWildcard || isTypeExport(specifier, declaration))
		) {
			return {
				node: specifier,
				messageId: MESSAGE_ID,
			};
		}
	};

	context.on('Program:exit', function * (program) {
		const [firstWildcard] = wildcards;
		if (!firstWildcard || wildcards.some(wildcard => !isSameModuleRequest(wildcard, firstWildcard))) {
			return;
		}

		const valueWildcards = new Set(wildcards.filter(wildcard => wildcard.exportKind !== 'type'));
		const hasValueWildcard = valueWildcards.size > 0;
		// TypeScript may erase imports or expose exports before or after the wildcard in CommonJS.
		const needsAdjacentWildcard = hasValueWildcard && isTypeScriptFile(context.physicalFilename);
		const orderSensitiveExport = hasValueWildcard && !needsAdjacentWildcard ? getOrderSensitiveExport(program, firstWildcard) : undefined;
		for (const declaration of exportDeclarations) {
			if (declaration === orderSensitiveExport || !isSameModuleRequest(declaration, firstWildcard)) {
				continue;
			}

			// Check adjacent value re-exports only when emit may change which declaration loads the dependency or exposes the binding.
			if (needsAdjacentWildcard && declaration.exportKind !== 'type' && !valueWildcards.has(getPreviousNode(declaration, context)) && !valueWildcards.has(getNextNode(declaration, context))) {
				continue;
			}

			for (const specifier of declaration.specifiers) {
				const problem = getRedundantExportProblem(declaration, specifier, hasValueWildcard);
				if (problem) {
					yield problem;
				}
			}
		}
	});
};

/**
@type {ESLint.Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Disallow redundant re-exports.',
			recommended: 'unopinionated',
		},
		schema: [],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
