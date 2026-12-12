import {getCommentSafeProblem, getParenthesizedRange} from './utils/index.js';
import {isUselessFallbackInSpread, removeFallback} from './shared/useless-fallback.js';

const MESSAGE_ID = 'no-useless-fallback-in-spread';
const messages = {
	[MESSAGE_ID]: 'The empty object is useless.',
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('LogicalExpression', expression => {
		if (!isUselessFallbackInSpread(expression)) {
			return;
		}

		// Don't drop comments around `||`/`??` or the empty object.
		return getCommentSafeProblem(context, {
			node: expression.right,
			messageId: MESSAGE_ID,
			fix: removeFallback(expression, context),
		}, expression, [getParenthesizedRange(expression.left, context)]);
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
			description: 'Disallow useless fallback when spreading in object literals.',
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
