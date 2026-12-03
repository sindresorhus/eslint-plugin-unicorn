import toLocation from './utils/to-location.js';
import {getStaticValueForControlFlow, isEscapedCharacter, unwrapTypeScriptExpression} from './utils/index.js';
import {getStaticStringValue, isStringLiteral, isMethodCall} from './ast/index.js';

const MESSAGE_ID = 'no-console-spaces';
const messages = {
	[MESSAGE_ID]: 'Do not use {{position}} space between `console.{{method}}` parameters.',
};

// Find exactly one leading space, allow exactly one space
const hasLeadingSpace = value => value.length > 1 && value.charAt(0) === ' ' && value.charAt(1) !== ' ';

// Find exactly one trailing space, allow exactly one space
// A space escaped by a backslash belongs to an escape sequence, removing it would break the literal
const hasTrailingSpace = value => value.length > 1 && value.at(-1) === ' ' && value.at(-2) !== ' ' && !isEscapedCharacter(value, value.length - 1);

// A format specifier substitutes an argument without inserting a space. `%%` only escapes a percent sign.
function hasFormatSubstitution(node, context) {
	node = unwrapTypeScriptExpression(node);
	const value = getStaticStringValue(node) ?? getStaticValueForControlFlow(node, context)?.value;

	// An interpolation can itself supply part of a format specifier.
	return typeof value === 'string'
		? value.matchAll(/%[%Ocdfijos]/g).some(match => match[0] !== '%%')
		: node.type === 'TemplateLiteral';
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {sourceCode} = context;
	const getProblem = (node, method, position) => {
		const [start, end] = sourceCode.getRange(node);
		const index = position === 'leading'
			? start + 1
			: end - 2;
		const range = [index, index + 1];

		return {
			loc: toLocation(range, context),
			messageId: MESSAGE_ID,
			data: {method, position},
			fix: fixer => fixer.removeRange(range),
		};
	};

	context.on('CallExpression', function * (node) {
		if (
			!isMethodCall(node, {
				object: 'console',
				methods: [
					'log',
					'debug',
					'info',
					'warn',
					'error',
				],
				minimumArguments: 2,
				optionalCall: false,
				optionalMember: false,
			})
		) {
			return;
		}

		const method = node.callee.property.name;
		const {arguments: messages} = node;
		if (hasFormatSubstitution(messages[0], context)) {
			return;
		}

		const {length} = messages;
		for (const [index, node] of messages.entries()) {
			if (!isStringLiteral(node) && node.type !== 'TemplateLiteral') {
				continue;
			}

			const raw = sourceCode.getText(node).slice(1, -1);

			if (index !== 0 && hasLeadingSpace(raw)) {
				yield getProblem(node, method, 'leading');
			}

			if (index !== length - 1 && hasTrailingSpace(raw)) {
				yield getProblem(node, method, 'trailing');
			}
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
			description: 'Do not use leading/trailing space between `console.log` parameters.',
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
