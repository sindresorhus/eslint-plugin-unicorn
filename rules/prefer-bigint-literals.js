import {
	isCallExpression,
	isNumericLiteral,
	getStaticStringValue,
} from './ast/index.js';
import {fixSpaceAroundKeyword} from './fix/index.js';
import {
	needsSemicolon,
	isLegacyOctal,
	isParenthesized,
} from './utils/index.js';

const MESSAGE_ID_ERROR = 'prefer-bigint-literals/error';
const MESSAGE_ID_SUGGESTION = 'prefer-bigint-literals/suggestion';
const messages = {
	[MESSAGE_ID_ERROR]: 'Prefer using bigint literal over `BigInt(…)`.',
	[MESSAGE_ID_SUGGESTION]: 'Replace with {{replacement}}.',
};

const canUseLiteralText = (text, bigint) => {
	const normalized = text.toLowerCase();

	// Keep prefixed literals with canonical digits, such as `0b1`, `0o7`, and `0xf`.
	for (const {prefix, base} of [
		{prefix: '0b', base: 2},
		{prefix: '0o', base: 8},
		{prefix: '0x', base: 16},
	]) {
		if (normalized.startsWith(prefix)) {
			return normalized.slice(2) === bigint.toString(base);
		}
	}

	// A decimal bigint literal cannot have leading zeros or an exponent like `1e+21`.
	// Compare with the exact integer because converting a number to a string can hide rounding.
	return normalized === bigint.toString();
};

function getReplacement(valueNode) {
	const stringValue = getStaticStringValue(valueNode);
	if (stringValue !== undefined) {
		let bigint;
		try {
			bigint = BigInt(stringValue);
		} catch {
			return;
		}

		// Use canonical digits for strings like `"00001"` because `00001n` is a syntax error.
		const text = stringValue.trim();
		const literal = canUseLiteralText(text, bigint) ? text : bigint.toString();
		return {shouldUseSuggestion: text.startsWith('+'), text: `${literal}n`, bigint};
	}

	let shouldUseSuggestion = false;
	let isNegated = false;
	while (valueNode.type === 'UnaryExpression' && valueNode.prefix) {
		if (valueNode.operator === '+') {
			shouldUseSuggestion = true;
			valueNode = valueNode.argument;
		} else if (valueNode.operator === '-') {
			isNegated = !isNegated;
			valueNode = valueNode.argument;
		} else {
			return;
		}
	}

	if (!isNumericLiteral(valueNode)) {
		return;
	}

	// Espree can round large prefixed numbers while reading individual digits. Keep the parser's value for legacy octal literals because `Number('0777')` reads them as decimal.
	const {raw} = valueNode;
	const digits = raw.replaceAll('_', '');
	const value = isLegacyOctal(valueNode) ? valueNode.value : Number(digits);

	// Intentionally `Number.isInteger`, not `Number.isSafeInteger`: large integers beyond the safe range are exactly what bigint literals are for.
	// eslint-disable-next-line unicorn/prefer-number-is-safe-integer
	if (!Number.isInteger(value)) {
		return;
	}

	// `BigInt()` does not throw for an integer
	let bigint = BigInt(value);

	let text;
	if (canUseLiteralText(digits, bigint)) {
		text = `${raw}n`;
	} else {
		text = `${bigint}n`;
		shouldUseSuggestion = true;
	}

	if (isNegated && bigint !== 0n) {
		text = `-${text}`;
		bigint = -bigint;
	}

	return {shouldUseSuggestion, text, bigint};
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('CallExpression', callExpression => {
		if (!isCallExpression(callExpression, {
			name: 'BigInt',
			argumentsLength: 1,
			optional: false,
		})) {
			return;
		}

		const [valueNode] = callExpression.arguments;
		const replacement = getReplacement(valueNode);
		if (!replacement) {
			return;
		}

		const problem = {
			node: callExpression,
			messageId: MESSAGE_ID_ERROR,
		};

		const {shouldUseSuggestion, text, bigint} = replacement;

		/**
		@param {import('eslint').Rule.RuleFixer} fixer
		*/
		function * fix(fixer) {
			let replacementText = text;
			if (!isParenthesized(callExpression, context) && bigint < 0n) {
				replacementText = `(${replacementText})`;

				const tokenBefore = context.sourceCode.getTokenBefore(callExpression);

				if (needsSemicolon(tokenBefore, context, replacementText)) {
					replacementText = `;${replacementText}`;
				}
			}

			yield fixer.replaceText(callExpression, replacementText);
			yield fixSpaceAroundKeyword(fixer, callExpression, context);
		}

		if (shouldUseSuggestion || context.sourceCode.getCommentsInside(callExpression).length > 0) {
			problem.suggest = [
				{
					messageId: MESSAGE_ID_SUGGESTION,
					data: {
						replacement: text.length < 20 ? `\`${text}\`` : 'a bigint literal',
					},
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
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Prefer `BigInt` literals over the constructor.',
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
