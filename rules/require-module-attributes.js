import {isCommaToken} from '@eslint-community/eslint-utils';
import {isEmptyObjectExpression} from './ast/index.js';
import {removeObjectProperty} from './fix/index.js';
import {getParentheses, getStaticPropertyName} from './utils/index.js';

const MESSAGE_ID = 'require-module-attributes';
const messages = {
	[MESSAGE_ID]: '{{type}} with empty attribute list is not allowed.',
};

const isWithToken = token => token?.type === 'Keyword' && token.value === 'with';

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {sourceCode} = context;

	context.on(['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'], declaration => {
		const {source, attributes} = declaration;

		if (!source || (Array.isArray(attributes) && attributes.length > 0)) {
			return;
		}

		const withToken = sourceCode.getTokenAfter(source);

		if (!isWithToken(withToken)) {
			return;
		}

		// `WithStatement` is not possible in modules, so we don't need worry it's not attributes

		const openingBraceToken = sourceCode.getTokenAfter(withToken);
		const closingBraceToken = sourceCode.getTokenAfter(openingBraceToken);

		return {
			node: declaration,
			loc: {
				start: sourceCode.getLoc(openingBraceToken).start,
				end: sourceCode.getLoc(closingBraceToken).end,
			},
			messageId: MESSAGE_ID,
			data: {
				type: declaration.type === 'ImportDeclaration' ? 'import statement' : 'export statement',
			},
			// The removed tokens are the whole attribute clause, so a comment inside it would be left behind pointing at nothing
			/**
			@param {import('eslint').Rule.RuleFixer} fixer
			*/
			fix: sourceCode.commentsExistBetween(withToken, closingBraceToken)
				? undefined
				: fixer => [withToken, closingBraceToken, openingBraceToken].map(token => fixer.remove(token)),
		};
	});

	context.on('ImportExpression', importExpression => {
		const {options: optionsNode} = importExpression;

		if (optionsNode?.type !== 'ObjectExpression') {
			return;
		}

		const getPropertyName = property => property.type === 'Property' ? getStaticPropertyName(property, context) : undefined;
		// Only report the effective `with` property. A later spread or unknown key can replace it.
		const attributeSource = optionsNode.properties.findLast(property => [undefined, 'with'].includes(getPropertyName(property)));
		const emptyWithProperty = attributeSource
			&& getPropertyName(attributeSource) === 'with'
			&& !attributeSource.method
			&& !attributeSource.shorthand
			&& attributeSource.kind === 'init'
			&& isEmptyObjectExpression(attributeSource.value)
			? attributeSource
			: undefined;

		const nodeToRemove = optionsNode.properties.length === 0 || (emptyWithProperty && optionsNode.properties.length === 1)
			? optionsNode
			: emptyWithProperty;

		if (!nodeToRemove) {
			return;
		}

		const isProperty = nodeToRemove.type === 'Property';
		// Removing `with` can expose another value, including one inherited through `__proto__`.
		const hasOtherAttributeSource = isProperty && optionsNode.properties.some(property => {
			if (property === nodeToRemove) {
				return false;
			}

			return [undefined, 'with', '__proto__'].includes(getPropertyName(property));
		});

		return {
			node: emptyWithProperty?.value ?? nodeToRemove,
			messageId: MESSAGE_ID,
			data: {
				type: 'import expression',
			},
			/**
			@param {import('eslint').Rule.RuleFixer} fixer
			*/
			fix: hasOtherAttributeSource || sourceCode.getCommentsInside(nodeToRemove).length > 0
				? undefined
				: fixer => isProperty
					? removeObjectProperty(fixer, nodeToRemove, context)
					: [
						// Comma token before
						sourceCode.getTokenBefore(nodeToRemove, isCommaToken),
						...sourceCode.getTokens(nodeToRemove),
						...getParentheses(nodeToRemove, context),
					].map(token => fixer.remove(token)),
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
			description: 'Require non-empty module attributes for imports and exports',
			recommended: 'unopinionated',
		},
		fixable: 'code',
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
