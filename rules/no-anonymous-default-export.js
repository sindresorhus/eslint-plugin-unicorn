import path from 'node:path';
import {getFunctionHeadLocation, getFunctionNameWithKind, isOpeningParenToken} from '@eslint-community/eslint-utils';
import {camelCase} from 'change-case';
import {
	getClassHeadLocation,
	getOutermostTypeScriptExpression,
	getParenthesizedRange,
	getScopes,
	getAvailableVariableName,
	upperFirst,
	isVirtualFilename,
	isIdentifierName,
	getLinebreak,
	getLineIndent,
	unwrapTypeScriptExpression,
} from './utils/index.js';
import {isMemberExpression} from './ast/index.js';

const MESSAGE_ID_ERROR = 'no-anonymous-default-export/error';
const MESSAGE_ID_SUGGESTION = 'no-anonymous-default-export/suggestion';
const messages = {
	[MESSAGE_ID_ERROR]: 'The {{description}} should be named.',
	[MESSAGE_ID_SUGGESTION]: 'Name it as `{{name}}`.',
};

const isClassKeywordToken = token => token.type === 'Keyword' && token.value === 'class';
const isAnonymousClassOrFunction = node =>
	(
		[
			'FunctionDeclaration',
			'FunctionExpression',
			'ClassDeclaration',
			'ClassExpression',
		].includes(node.type)
		&& !node.id
	)
	|| node.type === 'ArrowFunctionExpression';

function getSuggestionName(node, filename, sourceCode) {
	if (isVirtualFilename(filename)) {
		return;
	}

	let [name] = path.basename(filename).split('.', 1);
	name = camelCase(name);

	if (!isIdentifierName(name)) {
		return;
	}

	name = node.type === 'ClassDeclaration' || node.type === 'ClassExpression' ? upperFirst(name) : name;
	name = getAvailableVariableName(name, getScopes(sourceCode.getScope(node)));

	return name;
}

// `export default …` or the `module.exports = …;` expression statement
const getExportStatement = node => {
	const {parent} = getOutermostTypeScriptExpression(node);
	return parent.type === 'ExportDefaultDeclaration' ? parent : parent.parent;
};

function addName(fixer, node, name, context) {
	const {sourceCode} = context;
	switch (node.type) {
		case 'ClassDeclaration':
		case 'ClassExpression': {
			const lastDecorator = node.decorators?.at(-1);
			const classToken = lastDecorator
				? sourceCode.getTokenAfter(lastDecorator, isClassKeywordToken)
				: sourceCode.getFirstToken(node, isClassKeywordToken);
			return fixer.insertTextAfter(classToken, ` ${name}`);
		}

		case 'FunctionDeclaration':
		case 'FunctionExpression': {
			const nameTarget = node.typeParameters ?? sourceCode.getFirstToken(
				node,
				isOpeningParenToken,
			);
			const characterBefore = sourceCode.text.charAt(sourceCode.getRange(nameTarget)[0] - 1);
			return fixer.insertTextBefore(
				nameTarget,
				`${characterBefore === ' ' ? '' : ' '}${name}${node.typeParameters ? '' : ' '}`,
			);
		}

		case 'ArrowFunctionExpression': {
			const exportDeclaration = getExportStatement(node);
			const [exportDeclarationStart, exportDeclarationEnd]
				= sourceCode.getRange(exportDeclaration);
			const expression = getOutermostTypeScriptExpression(node);
			const [expressionStart, expressionEnd] = getParenthesizedRange(expression, context);

			let textBefore = sourceCode.text.slice(exportDeclarationStart, expressionStart);
			let textAfter = sourceCode.text.slice(expressionEnd, exportDeclarationEnd);

			// The statement is re-emitted on its own line, so it has to keep the indentation of the line it came from.
			textBefore = `${getLinebreak(context)}${getLineIndent(exportDeclaration, context)}${textBefore}`;
			if (!/\s$/.test(textBefore)) {
				textBefore += ' ';
			}

			if (!textAfter.endsWith(';')) {
				textAfter += ';';
			}

			return [
				fixer.replaceTextRange(
					[exportDeclarationStart, expressionStart],
					`const ${name} = `,
				),
				fixer.replaceTextRange(
					[expressionEnd, exportDeclarationEnd],
					';',
				),
				fixer.insertTextAfterRange(
					[exportDeclarationEnd, exportDeclarationEnd],
					`${textBefore}${name}${textAfter}`,
				),
			];
		}

		// No default
	}
}

function getProblem(node, context) {
	const {sourceCode, physicalFilename} = context;

	const suggestionName = getSuggestionName(node, physicalFilename, sourceCode);

	let loc;
	let description;
	if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
		loc = getClassHeadLocation(node, context);
		description = 'class';
	} else {
		loc = getFunctionHeadLocation(node, sourceCode);
		// [TODO: @fisker]: Ask `@eslint-community/eslint-utils` to expose `getFunctionKind`
		const nameWithKind = getFunctionNameWithKind(node);
		description = nameWithKind.replace(/ '.*?'$/, '');
	}

	const problem = {
		node,
		loc,
		messageId: MESSAGE_ID_ERROR,
		data: {
			description,
		},
	};

	// The arrow function suggestion turns the statement into a declaration, which is only allowed in a statement list, not in `if (a) module.exports = () => {};`
	const {parent: statementParent} = getExportStatement(node);
	if (
		!suggestionName
		|| (
			node.type === 'ArrowFunctionExpression'
			&& !Array.isArray(statementParent.body)
			&& statementParent.type !== 'SwitchCase'
		)
	) {
		return problem;
	}

	problem.suggest = [
		{
			messageId: MESSAGE_ID_SUGGESTION,
			data: {
				name: suggestionName,
			},
			fix: fixer => addName(fixer, node, suggestionName, context),
		},
	];

	return problem;
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('ExportDefaultDeclaration', node => {
		const declaration = unwrapTypeScriptExpression(node.declaration);
		if (!isAnonymousClassOrFunction(declaration)) {
			return;
		}

		return getProblem(declaration, context);
	});

	context.on('AssignmentExpression', node => {
		const value = unwrapTypeScriptExpression(node.right);
		if (
			!isAnonymousClassOrFunction(value)
			|| !(
				node.parent.type === 'ExpressionStatement'
				&& node.parent.expression === node
			)
			|| !(
				isMemberExpression(node.left, {
					object: 'module',
					property: 'exports',
					computed: false,
					optional: false,
				})
				|| (
					node.left.type === 'Identifier'
					&& node.left.name === 'exports'
				)
			)
		) {
			return;
		}

		return getProblem(value, context);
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
			description: 'Disallow anonymous functions and classes as the default export.',
			recommended: 'unopinionated',
		},
		hasSuggestions: true,
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
