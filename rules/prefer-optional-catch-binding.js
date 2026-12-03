import {isOpeningParenToken, isClosingParenToken} from '@eslint-community/eslint-utils';
import {isDirectEvalCall} from './ast/index.js';
import {containsNode} from './utils/index.js';
import assertToken from './utils/assert-token.js';

const MESSAGE_ID = 'with-name';
const messages = {
	[MESSAGE_ID]: 'Remove unused catch binding `{{name}}`.',
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('CatchClause', catchClause => {
		const node = catchClause.param;
		// Destructuring can throw or evaluate expressions such as `getKey()` in `catch ({[getKey()]: error})`.
		if (node?.type !== 'Identifier') {
			return;
		}

		const {sourceCode} = context;
		const variables = sourceCode.getDeclaredVariables(node.parent);

		if (
			variables.some(variable => variable.references.length > 0)
			|| containsNode(catchClause.body, context, isDirectEvalCall)
		) {
			return;
		}

		const {name, parent} = node;

		// Removing the binding would drop comments inside a type annotation (`catch (error: /* keep */ unknown)`).
		// Comments around the binding (between the parentheses) are preserved by the token-level removals below.
		const hasCommentsInsideBinding = sourceCode.getCommentsInside(node).length > 0;

		return {
			node,
			messageId: MESSAGE_ID,
			data: {name},
			fix: hasCommentsInsideBinding
				? undefined
				: function * (fixer) {
					const tokenBefore = sourceCode.getTokenBefore(node);
					assertToken(tokenBefore, {
						test: isOpeningParenToken,
						expected: '(',
						ruleId: 'prefer-optional-catch-binding',
					});

					const tokenAfter = sourceCode.getTokenAfter(node);
					assertToken(tokenAfter, {
						test: isClosingParenToken,
						expected: ')',
						ruleId: 'prefer-optional-catch-binding',
					});

					yield fixer.remove(tokenBefore);
					yield fixer.remove(node);
					yield fixer.remove(tokenAfter);

					const [, endOfClosingParenthesis] = sourceCode.getRange(tokenAfter);
					const [startOfCatchClauseBody] = sourceCode.getRange(parent.body);
					const text = sourceCode.text.slice(endOfClosingParenthesis, startOfCatchClauseBody);
					const leadingSpacesLength = text.length - text.trimStart().length;
					if (leadingSpacesLength !== 0) {
						yield fixer.removeRange([endOfClosingParenthesis, endOfClosingParenthesis + leadingSpacesLength]);
					}
				},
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
			description: 'Prefer omitting the `catch` binding parameter.',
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
