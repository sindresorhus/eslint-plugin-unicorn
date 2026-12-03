import {isMemberExpression} from './ast/index.js';
import {
	getFunctionFromIdentifier,
	getOutermostTypeScriptExpression,
	hasOptionalChainElement,
	withTypeInformation,
} from './utils/index.js';
import {switchCallExpressionToNewExpression} from './fix/index.js';

const messageId = 'throw-new-error';
const messages = {
	[messageId]: 'Use `new` when creating an error.',
};

const customError = /^(?:[A-Z][\da-z]*)*Error$/;

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('CallExpression', node => {
		const expression = getOutermostTypeScriptExpression(node);
		const {parent} = expression;

		// A factory call can supply a decorator, template tag, callee, or superclass.
		if (
			parent.type === 'Decorator'
			|| (parent.type === 'TaggedTemplateExpression' && parent.tag === expression)
			|| parent.callee === expression
			|| parent.superClass === expression
		) {
			return;
		}

		const {callee} = node;

		// `new` cannot be applied to an optional-chained call (e.g. `Error?.()`, `lib?.Error()`).
		if (node.optional || hasOptionalChainElement(callee)) {
			return;
		}

		if (!(
			(callee.type === 'Identifier' && customError.test(callee.name))
			|| (
				callee.type === 'MemberExpression'
				&& !callee.computed
				&& callee.property.type === 'Identifier'
				&& customError.test(callee.property.name)
			)
		)) {
			return;
		}

		const functionNode = getFunctionFromIdentifier(callee, context);
		if (functionNode && (functionNode.type === 'ArrowFunctionExpression' || functionNode.async || functionNode.generator)) {
			return;
		}

		// https://github.com/sindresorhus/eslint-plugin-unicorn/issues/2654 (Effect library)
		if (
			isMemberExpression(callee, {
				object: 'Data',
				property: 'TaggedError',
				computed: false,
			})
		) {
			return;
		}

		if (withTypeInformation(node, context, ({type}) => type.getCallSignatures().length > 0 || type.getConstructSignatures().length > 0)) {
			return;
		}

		return {
			node,
			messageId,
			fix: fixer => switchCallExpressionToNewExpression(node, context, fixer),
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
			description: 'Require `new` when creating an error.',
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
