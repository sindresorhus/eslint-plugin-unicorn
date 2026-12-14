import {unwrapExpression} from './shared/iterator-helpers.js';
import {getOnlyExpression, isUsingDeclaration} from './utils/index.js';

const MESSAGE_ID = 'no-two-element-array-literal-loop';
const messages = {
	[MESSAGE_ID]: 'Write the two operations directly.',
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('ForOfStatement', node => {
		if (node.await || isUsingDeclaration(node.left)) {
			return;
		}

		const iterable = unwrapExpression(node.right);
		if (
			iterable.type !== 'ArrayExpression'
			|| iterable.elements.length !== 2
			|| iterable.elements.some(element => !element || element.type === 'SpreadElement')
			|| !getOnlyExpression(node.body)
		) {
			return;
		}

		return {
			node: node.right,
			messageId: MESSAGE_ID,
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
			description: 'Disallow `for…of` loops over two-element array literals with a single expression statement.',
			// Opt-in because a two-item loop can intentionally share one operation.
			recommended: false,
		},
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
