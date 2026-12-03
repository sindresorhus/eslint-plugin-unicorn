import {getStaticStringValue, isReturnOrThrowStatement} from './ast/index.js';
import {
	addParenthesesToReturnOrThrowExpression,
	removeSpacesAfter,
} from './fix/index.js';
import {
	needsSemicolon,
	isOnSameLine,
	isParenthesized,
	getIdentifierReference,
	getUnparenthesizedKeywordArgumentParent,
	shouldAddParenthesesToExpressionStart,
	unwrapTypeScriptExpression,
} from './utils/index.js';

const MESSAGE_ID_ERROR = 'no-typeof-undefined/error';
const MESSAGE_ID_SUGGESTION = 'no-typeof-undefined/suggestion';
const messages = {
	[MESSAGE_ID_ERROR]: 'Compare with `undefined` directly instead of using `typeof`.',
	[MESSAGE_ID_SUGGESTION]: 'Switch to `… {{operator}} undefined`.',
};

/**
@param {{type: string, node: object, parent?: object | null | undefined}} definition
*/
const isAmbientDefinition = definition => {
	const declaration = definition.type === 'Variable' ? definition.parent : definition.node;
	return Boolean(declaration && 'declare' in declaration && declaration.declare === true);
};

const isAmbientVariable = variable => {
	if (!variable) {
		return false;
	}

	return variable.defs.some(definition => isAmbientDefinition(definition))
		&& variable.defs.every(definition =>
			definition.type === 'Type'
			|| isAmbientDefinition(definition));
};

/**
@returns {'local' | 'global' | 'ambient'}
*/
function getOperandBinding(node, sourceCode) {
	if (node.type !== 'Identifier') {
		return 'local';
	}

	const reference = getIdentifierReference(node, sourceCode.getScope(node));
	if (isAmbientVariable(reference?.resolved)) {
		return 'ambient';
	}

	return sourceCode.isGlobalReference(node) || !reference?.resolved ? 'global' : 'local';
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {checkGlobalVariables} = context.options[0];

	context.on('BinaryExpression', binaryExpression => {
		if (!(
			(
				[
					'===',
					'!==',
					'==',
					'!=',
				].includes(binaryExpression.operator)
			)
			&& binaryExpression.left.type === 'UnaryExpression'
			&& binaryExpression.left.operator === 'typeof'
			&& binaryExpression.left.prefix
			&& getStaticStringValue(binaryExpression.right) === 'undefined'
		)) {
			return;
		}

		const {left: typeofNode, right: undefinedString, operator} = binaryExpression;
		const {sourceCode} = context;
		const operandBinding = getOperandBinding(unwrapTypeScriptExpression(typeofNode.argument), sourceCode);
		if (operandBinding === 'ambient' || (operandBinding === 'global' && !checkGlobalVariables)) {
			return;
		}

		const [typeofToken, secondToken] = sourceCode.getFirstTokens(typeofNode, 2);
		const keywordParent = getUnparenthesizedKeywordArgumentParent(typeofNode, context);
		const needsParentheses = !isParenthesized(typeofNode.argument, context)
			&& shouldAddParenthesesToExpressionStart(typeofNode.argument, context, typeofNode);

		const fix = function * (fixer) {
			// Change `==`/`!=` to `===`/`!==`
			if (operator === '==' || operator === '!=') {
				const operatorToken = sourceCode.getTokenAfter(
					typeofNode,
					token => token.type === 'Punctuator' && token.value === operator,
				);

				yield fixer.insertTextAfter(operatorToken, '=');
			}

			yield fixer.replaceText(undefinedString, 'undefined');

			yield fixer.remove(typeofToken);
			yield removeSpacesAfter(typeofToken, context, fixer);

			if (needsParentheses) {
				yield fixer.insertTextBefore(typeofNode.argument, '(');
				yield fixer.insertTextAfter(typeofNode.argument, ')');
			}

			if (
				isReturnOrThrowStatement(keywordParent)
				&& !isOnSameLine(typeofToken, secondToken, context)
			) {
				yield addParenthesesToReturnOrThrowExpression(fixer, keywordParent, context);
				return;
			}

			const tokenBefore = sourceCode.getTokenBefore(binaryExpression);
			if (needsSemicolon(tokenBefore, context, needsParentheses ? '(' : secondToken.value)) {
				yield fixer.insertTextBefore(binaryExpression, ';');
			}
		};

		const problem = {
			node: binaryExpression,
			loc: sourceCode.getLoc(typeofToken),
			messageId: MESSAGE_ID_ERROR,
		};

		if (
			keywordParent?.type === 'YieldExpression'
			&& !isOnSameLine(typeofToken, secondToken, context)
		) {
			return problem;
		}

		if (operandBinding === 'global') {
			problem.suggest = [
				{
					messageId: MESSAGE_ID_SUGGESTION,
					data: {operator: operator.startsWith('!') ? '!==' : '==='},
					fix,
				},
			];
		} else {
			problem.fix = fix;
		}

		return problem;
	});
};

const schema = [
	{
		type: 'object',
		additionalProperties: false,
		properties: {
			checkGlobalVariables: {
				type: 'boolean',
				description: 'Whether to also check `typeof` comparisons against global variables.',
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
			description: 'Disallow comparing `undefined` using `typeof`.',
			recommended: 'unopinionated',
		},
		fixable: 'code',
		hasSuggestions: true,
		schema,
		defaultOptions: [{checkGlobalVariables: false}],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
