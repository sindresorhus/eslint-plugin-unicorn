import {isInTypeQuery} from './ast/index.js';
import {getClassOrExplicitThisBinding} from './utils/index.js';

const MESSAGE_ID = 'no-this-outside-of-class';
const messages = {
	[MESSAGE_ID]: 'Do not use `this` outside of classes.',
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('ThisExpression', node => {
		// A type query has no `this` value at runtime
		// `typeof this` and `typeof this.foo` are a `TSTypeQuery`, the `ThisExpression` is nested in the queried name, so the whole chain is a type position.
		if (isInTypeQuery(node) || getClassOrExplicitThisBinding(node)) {
			return;
		}

		return {
			node,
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
		type: 'problem',
		docs: {
			description: 'Disallow `this` outside of classes.',
			recommended: true,
		},
		schema: [],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
