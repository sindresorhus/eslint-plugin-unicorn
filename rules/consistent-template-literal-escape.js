import {replaceTemplateElement} from './fix/index.js';
import {isTaggedTemplateLiteral} from './ast/index.js';
import {getTemplateElementRaw} from './utils/index.js';

const MESSAGE_ID = 'consistent-template-literal-escape';
const messages = {
	[MESSAGE_ID]: 'Use `\\${` instead of `$\\{` to escape in template literals.',
};
const escapedBrace = String.raw`$\{`;
const escapedDollar = '\\${';

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('TemplateElement', node => {
		if (isTaggedTemplateLiteral(node.parent)) {
			return;
		}

		const raw = getTemplateElementRaw(node, context);

		// Match `$\{` or `\$\{` and replace with `\${`.
		// Consume every backslash run once and include the escaped brace when it follows directly.
		// Keep all paired backslashes before the dollar sign.
		const fixedRaw = raw.replaceAll(/\\+(?:\$\\\{)?|\$\\\{/g, match => {
			if (!match.endsWith(escapedBrace)) {
				return match;
			}

			const backslashCount = match.length - escapedBrace.length;
			return match.slice(0, backslashCount - (backslashCount % 2)) + escapedDollar;
		});

		if (raw !== fixedRaw) {
			const problem = {
				node,
				messageId: MESSAGE_ID,
				fix: fixer => replaceTemplateElement(node, fixedRaw, context, fixer),
			};

			return problem;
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
			description: 'Enforce consistent style for escaping `${` in template literals.',
			recommended: true,
		},
		fixable: 'code',
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
