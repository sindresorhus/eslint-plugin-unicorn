import {
	getCommentSafeProblem,
	getConciseArrowBodyText,
	getFunctionReturnExpression,
	getParenthesizedText,
	hasUnsafeArrowConversionReference,
	wouldRemoveComments,
} from './utils/index.js';

const MESSAGE_ID = 'prefer-short-arrow-method';
const MODE_ALWAYS = 'always';
const MODE_CONSISTENT_AS_NEEDED = 'consistent-as-needed';

const messages = {
	[MESSAGE_ID]: 'Prefer an arrow function property over a method with a single return.',
};

const isPrototypeProperty = property =>
	!property.computed
	&& (
		(property.key.type === 'Identifier' && property.key.name === '__proto__')
		|| (property.key.type === 'Literal' && property.key.value === '__proto__')
	);

const getKeyText = (property, context) =>
	property.computed
		? `[${getParenthesizedText(property.key, context)}]`
		: context.sourceCode.getText(property.key);

const getParametersText = (functionNode, sourceCode) =>
	functionNode.params.map(parameter => sourceCode.getText(parameter)).join(', ');

const hasThisParameter = functionNode =>
	functionNode.params.some(parameter => parameter.type === 'Identifier' && parameter.name === 'this');

const isShorthandInitMethod = property =>
	property.type === 'Property'
	&& property.method
	&& property.kind === 'init';

const getReturnTypeText = (functionNode, sourceCode) =>
	functionNode.returnType
		? sourceCode.getText(functionNode.returnType)
		: '';

const getReplacementText = (property, returnExpression, context) => {
	const {sourceCode} = context;
	const functionNode = property.value;
	const keyText = getKeyText(property, context);
	const asyncText = functionNode.async ? 'async ' : '';
	const parametersText = getParametersText(functionNode, sourceCode);
	const returnTypeText = getReturnTypeText(functionNode, sourceCode);
	const returnArgumentText = getConciseArrowBodyText(returnExpression, context);

	return `${keyText}: ${asyncText}(${parametersText})${returnTypeText} => ${returnArgumentText}`;
};

const getFix = (property, returnExpression, context) => {
	const functionNode = property.value;

	if (functionNode.typeParameters) {
		return;
	}

	return fixer => fixer.replaceText(property, getReplacementText(property, returnExpression, context));
};

const getConvertibleReturnExpression = (property, sourceCode) => {
	if (
		!isShorthandInitMethod(property)
		|| property.value.generator
		|| isPrototypeProperty(property)
		|| hasThisParameter(property.value)
		|| hasUnsafeArrowConversionReference(property.value, sourceCode.visitorKeys)
	) {
		return;
	}

	return getFunctionReturnExpression(property.value);
};

function getPropertyProblem(property, context) {
	const returnExpression = getConvertibleReturnExpression(property, context.sourceCode);
	if (!returnExpression) {
		return;
	}

	return {
		node: property,
		messageId: MESSAGE_ID,
		fix: getFix(property, returnExpression, context),
	};
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const mode = context.options[0];
	if (mode === MODE_ALWAYS) {
		context.on('Property', property => {
			const problem = getPropertyProblem(property, context);
			return problem && getCommentSafeProblem(context, problem);
		});
		return;
	}

	context.on('ObjectExpression', function * ({properties}) {
		const problems = [];
		for (const property of properties) {
			if (!isShorthandInitMethod(property)) {
				continue;
			}

			const problem = getPropertyProblem(property, context);
			if (!problem?.fix) {
				return;
			}

			problems.push(problem);
		}

		// In consistent mode, a comment in one method prevents autofixes for the whole object.
		const canFixAll = problems.every(({node}) => !wouldRemoveComments(context, node));
		for (const problem of problems) {
			yield canFixAll ? problem : {...problem, fix: undefined};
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
			description: 'Prefer arrow function properties over methods with a single return.',
			// The default `always` mode can leave an object mixing arrow properties and method shorthand: https://github.com/sindresorhus/eslint-plugin-unicorn/pull/3118
			recommended: false,
		},
		fixable: 'code',
		schema: [
			{
				description: 'Mode to use when reporting methods.',
				enum: [
					MODE_ALWAYS,
					MODE_CONSISTENT_AS_NEEDED,
				],
			},
		],
		defaultOptions: [MODE_ALWAYS],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
