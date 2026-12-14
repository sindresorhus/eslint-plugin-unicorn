import path from 'node:path';
import {fileURLToPath} from 'node:url';

const messageId = path.basename(fileURLToPath(import.meta.url), '.js');

const isNotExplanation = ({value}) => value.trim() === '' || value.trimStart().startsWith('eslint-');

const config = {
	create(context) {
		const {sourceCode} = context;

		return {
			'Property[key.name="docs"] > ObjectExpression > Property[key.name="recommended"]'(property) {
				if (property.value.type !== 'Literal' || property.value.value !== false) {
					return;
				}

				if (sourceCode.getCommentsBefore(property).every(comment => isNotExplanation(comment))) {
					context.report({node: property, messageId});
				}
			},
		};
	},
	meta: {
		messages: {
			[messageId]: 'Add a comment above `recommended: false` explaining why the rule is not enabled by default. Include a URL to the related issue or PR if there is one.',
		},
	},
};

export default config;
