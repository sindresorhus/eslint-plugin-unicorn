import {
	getEslintDisableDirectives,
	onRoot,
} from './utils/index.js';

const MESSAGE_ID = 'no-abusive-eslint-disable';
const messages = {
	[MESSAGE_ID]: 'Specify the rules you want to disable.',
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	onRoot(context, function * () {
		for (const directive of getEslintDisableDirectives(context)) {
			// ESLint ignores empty entries and empty quoted strings in a comma-separated rule list.
			if (directive.value.split(',').some(ruleId => !/^(?:''|"")?$/u.test(ruleId.trim()))) {
				continue;
			}

			const {start, end} = context.sourceCode.getLoc(directive.node);

			yield {
				// Can't set it at the given location as the warning
				// will be ignored due to the disable comment
				loc: {
					start: {
						...start,
						column: -1,
					},
					end,
				},
				messageId: MESSAGE_ID,
			};
		}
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
			description: 'Enforce specifying rules to disable in `eslint-disable` comments.',
			recommended: 'unopinionated',
		},
		messages,
		languages: [
			'*',
		],
	},
};

export default config;
