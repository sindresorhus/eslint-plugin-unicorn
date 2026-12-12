import {hasCommentInRange} from './utils/index.js';
import {getArgumentRemovalRange, removeArgument} from './fix/index.js';
import {getUselessCollectionArgument, removeFallback} from './shared/useless-fallback.js';

/**
@import {TSESTree as ESTree} from '@typescript-eslint/types';
@import * as ESLint from 'eslint';
*/

const MESSAGE_ID_ERROR = 'no-useless-collection-argument/error';
const MESSAGE_ID_SUGGESTION = 'no-useless-collection-argument/suggestion';
const messages = {
	[MESSAGE_ID_ERROR]: 'The {{description}} is useless.',
	[MESSAGE_ID_SUGGESTION]: 'Remove the {{description}}',
};

/**
@param {ESLint.Rule.RuleContext} context
*/
const create = context => {
	context.on('NewExpression', (/** @type {ESTree.NewExpression} */ newExpression) => {
		const argument = getUselessCollectionArgument(newExpression);
		if (!argument) {
			return;
		}

		const {iterable, node, description} = argument;
		const fix = iterable === node
			? fixer => removeArgument(fixer, node, context)
			: removeFallback(iterable, context);

		// A fix could drop or move a comment inside the argument, so only suggest it
		const shouldUseSuggestion = hasCommentInRange(context, getArgumentRemovalRange(iterable, context));

		const problem = {
			node,
			messageId: MESSAGE_ID_ERROR,
			data: {description},
		};

		if (shouldUseSuggestion) {
			problem.suggest = [
				{
					messageId: MESSAGE_ID_SUGGESTION,
					fix,
				},
			];
		} else {
			problem.fix = fix;
		}

		return problem;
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
			description: 'Disallow useless values or fallbacks in `Set`, `Map`, `WeakSet`, or `WeakMap`.',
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
