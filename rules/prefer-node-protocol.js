// We use `is-builtin-module` (static list) instead of `node:module`'s `isBuiltin` because the latter depends on the running Node.js version, causing inconsistent results across environments.
import isBuiltinModule from 'is-builtin-module';
import {
	getStaticStringValue,
	isCallExpression,
	isMethodCall,
} from './ast/index.js';

const MESSAGE_ID = 'prefer-node-protocol';
const messages = {
	[MESSAGE_ID]: 'Prefer `node:{{moduleName}}` over `{{moduleName}}`.',
};
const NODE_PROTOCOL = 'node:';

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on(['Literal', 'TemplateLiteral'], node => {
		if (!(
			(
				(
					[
						'ImportDeclaration',
						'ExportNamedDeclaration',
						'ExportAllDeclaration',
						'ImportExpression',
						'TSImportType',
					].includes(node.parent.type)
				)
				&& node.parent.source === node
			)
			|| (node.parent.type === 'TSExternalModuleReference' && node.parent.expression === node)
			|| (
				(
					isMethodCall(node.parent, {
						object: 'process',
						method: 'getBuiltinModule',
						argumentsLength: 1,
						optionalCall: false,
						optionalMember: false,
					})
					|| isCallExpression(node.parent, {name: 'require', argumentsLength: 1, optional: false})
				)
				&& node.parent.arguments[0] === node
			)
		)) {
			return;
		}

		const value = getStaticStringValue(node);

		if (!(
			typeof value === 'string'
			&& !value.startsWith(NODE_PROTOCOL)
			&& isBuiltinModule(value)
			&& isBuiltinModule(`${NODE_PROTOCOL}${value}`)
		)) {
			return;
		}

		const insertPosition = context.sourceCode.getRange(node)[0] + 1; // After quote
		return {
			node,
			messageId: MESSAGE_ID,
			data: {moduleName: value},
			/**
			@param {import('eslint').Rule.RuleFixer} fixer
			*/
			fix: fixer => fixer.insertTextAfterRange([insertPosition, insertPosition], NODE_PROTOCOL),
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
			description: 'Prefer using the `node:` protocol when importing Node.js builtin modules.',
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
