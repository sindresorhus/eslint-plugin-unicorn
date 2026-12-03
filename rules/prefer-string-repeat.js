import {isStringLiteral} from './ast/index.js';
import {fixSpaceAroundKeyword} from './fix/index.js';
import isJestInlineSnapshot from './shared/is-jest-inline-snapshot.js';
import {
	hasJavaScriptTypeChecking,
	isInUnparenthesizedNewExpressionCallee,
	isInTypeScriptLiteralContext,
	isStringLiteralRequired,
	isTypeScriptSource,
} from './utils/index.js';

const MESSAGE_ID = 'prefer-string-repeat';
const MESSAGE_ID_SUGGESTION = 'replace';
const messages = {
	[MESSAGE_ID]: 'Use `String#repeat()` for repeated whitespace.',
	[MESSAGE_ID_SUGGESTION]: 'Replace the literal with `String#repeat()`.',
};

const singleWhitespace = /^\s$/u;
const namedEscapes = new Map([
	['\t', String.raw`\t`],
	['\n', String.raw`\n`],
	['\r', String.raw`\r`],
	['\f', String.raw`\f`],
]);

// Escape a single whitespace character into a readable single-quoted string literal.
function quoteWhitespace(character) {
	if (character === ' ') {
		return '\' \'';
	}

	const escape = namedEscapes.get(character)
		?? String.raw`\u{${character.codePointAt(0).toString(16).toUpperCase()}}`;

	return `'${escape}'`;
}

function getRepeatedWhitespace(value, minimumRepetitions) {
	const character = value[0];
	if (value.length < minimumRepetitions || !singleWhitespace.test(character)) {
		return;
	}

	for (const element of value) {
		if (element !== character) {
			return;
		}
	}

	// Each character matched by `\s` uses one UTF-16 code unit.
	return {character, count: value.length};
}

function getProblem(node, value, needsJavaScriptTypeReview, context) {
	if (isStringLiteralRequired(node) || isJestInlineSnapshot(node)) {
		return;
	}

	const {minimumRepetitions} = context.options[0];
	const repeatedWhitespace = getRepeatedWhitespace(value, minimumRepetitions);
	if (!repeatedWhitespace || isInTypeScriptLiteralContext(node)) {
		return;
	}

	let replacement = `${quoteWhitespace(repeatedWhitespace.character)}.repeat(${repeatedWhitespace.count})`;
	if (isInUnparenthesizedNewExpressionCallee(node, context)) {
		replacement = `(${replacement})`;
	}

	const fix = function * (fixer) {
		yield fixSpaceAroundKeyword(fixer, node, context);
		yield fixer.replaceText(node, replacement);
	};

	const needsTypeReview = needsJavaScriptTypeReview || isTypeScriptSource(node, context);
	return {
		node,
		messageId: MESSAGE_ID,
		...(needsTypeReview ? {suggest: [{messageId: MESSAGE_ID_SUGGESTION, fix}]} : {fix}),
	};
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const needsJavaScriptTypeReview = hasJavaScriptTypeChecking(context);

	context.on('Literal', node => {
		if (!isStringLiteral(node)) {
			return;
		}

		return getProblem(node, node.value, needsJavaScriptTypeReview, context);
	});

	context.on('TemplateLiteral', node => {
		if (
			node.parent.type === 'TaggedTemplateExpression'
			|| node.expressions.length > 0
		) {
			return;
		}

		// An invalid escape sequence is only allowed in a tagged template, so `cooked` is always a string here
		const [{value}] = node.quasis;
		return getProblem(node, value.cooked, needsJavaScriptTypeReview, context);
	});
};

const schema = [
	{
		type: 'object',
		additionalProperties: false,
		properties: {
			minimumRepetitions: {
				type: 'integer',
				minimum: 2,
				description: 'The minimum number of repeated whitespace characters before `String#repeat()` is enforced.',
			},
		},
	},
];

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Prefer `String#repeat()` for repeated whitespace.',
			recommended: 'unopinionated',
		},
		fixable: 'code',
		hasSuggestions: true,
		schema,
		defaultOptions: [
			{
				minimumRepetitions: 3,
			},
		],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
