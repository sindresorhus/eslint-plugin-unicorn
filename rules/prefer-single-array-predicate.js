import {
	containsNode,
	getCommentSafeProblem,
	getFunctionReturnExpression,
	getLogicalExpressionOperands,
	getParentheses,
	getParenthesizedRange,
	getScopes,
	hasTypeArguments,
	isKnownNonIndexedCollection,
	isOutermostLogicalExpression,
	isParenthesized,
	isSameReference,
	isSameTokens,
	isTypeScriptExpressionWrapper,
	isUnassignedParameter,
	toLocation,
	withTypeInformation,
} from './utils/index.js';
import {isMethodCall} from './ast/index.js';
import {replaceReferenceIdentifier} from './fix/index.js';
import {getArrayPredicateNarrowing} from './shared/array-predicate-methods.js';
import {hasLowerLogicalOperatorPrecedence, negatedLogicalOperators} from './utils/comparison.js';

const MESSAGE_ID_ERROR = 'prefer-single-array-predicate/error';
const MESSAGE_ID_SUGGESTION = 'prefer-single-array-predicate/suggestion';
const messages = {
	[MESSAGE_ID_ERROR]: 'Prefer a single `Array#{{method}}()` with a combined predicate.',
	[MESSAGE_ID_SUGGESTION]: 'Merge predicates into one `Array#{{method}}()` call.',
};

const methodByOperator = new Map([
	['||', 'some'],
	['&&', 'every'],
]);

const predicateBodyTypesRequiringParentheses = new Set([
	'AssignmentExpression',
	'ArrowFunctionExpression',
	'ConditionalExpression',
	'SequenceExpression',
	'YieldExpression',
]);

const needsParenthesesInPredicate = (node, operator) => {
	if (node.type === 'LogicalExpression') {
		return node.operator === '??' || hasLowerLogicalOperatorPrecedence(node.operator, operator);
	}

	return isTypeScriptExpressionWrapper(node) || predicateBodyTypesRequiringParentheses.has(node.type);
};

function isSupportedCallback(node) {
	return node.type === 'ArrowFunctionExpression'
		&& !node.async
		&& !node.returnType
		&& !node.typeParameters
		&& node.params.length > 0
		&& node.params.length <= 3
		&& node.params.every(parameter => parameter.type === 'Identifier');
}

function getPredicateCall(operand, logicalOperator, context) {
	const negated = operand.type === 'UnaryExpression' && operand.operator === '!';
	const operator = negated ? negatedLogicalOperators.get(logicalOperator) : logicalOperator;
	const method = methodByOperator.get(operator);
	const expression = negated ? operand.argument : operand;
	const isChain = expression.type === 'ChainExpression';
	const node = isChain ? expression.expression : expression;

	if (!isMethodCall(node, {method, argumentsLength: 1}) || hasTypeArguments(node)) {
		return;
	}

	const [callback] = node.arguments;
	if (!isSupportedCallback(callback)) {
		return;
	}

	const {sourceCode} = context;
	const body = getFunctionReturnExpression(callback);
	const scope = sourceCode.getScope(callback);
	const parameters = callback.params.map(parameter => ({
		name: parameter.name,
		variable: scope.set.get(parameter.name),
		// Compare the optional marker and type annotation independently of the parameter name.
		typeTokens: sourceCode.getTokens(parameter).slice(1),
	}));
	if (!body || parameters.some(({variable}) => !isUnassignedParameter(variable))) {
		return;
	}

	// Resolving types is expensive, so it runs last.
	const {object} = node.callee;
	if (isKnownNonIndexedCollection(object, context)) {
		return;
	}

	// Combining predicates can prevent TypeScript from narrowing the array.
	if (method === 'every' && withTypeInformation(node, context, ({checker}) => getArrayPredicateNarrowing(node, context, checker))) {
		return;
	}

	const parentheses = getParentheses(operand, context);
	return {
		operator,
		object,
		optionalCalleeTokens: isChain ? sourceCode.getTokens(node.callee) : [],
		optionalCall: node.optional,
		parameters,
		body,
		start: parentheses[0] ?? operand,
		end: parentheses.at(-1) ?? operand,
		bodyRange: getParenthesizedRange(body, context),
	};
}

function areCompatiblePredicateCalls(first, next, context) {
	if (
		first.operator !== next.operator
		|| !isSameTokens(first.optionalCalleeTokens, next.optionalCalleeTokens)
		|| first.optionalCall !== next.optionalCall
		|| first.parameters.length !== next.parameters.length
		|| !isSameReference(first.object, next.object)
	) {
		return false;
	}

	return first.parameters.every(({name, typeTokens}, index) => {
		const parameter = next.parameters[index];
		if (!isSameTokens(typeTokens, parameter.typeTokens)) {
			return false;
		}

		if (name === parameter.name) {
			return true;
		}

		// Renaming must neither capture a free reference nor introduce a shadowed reference in a nested scope.
		const {scope, references} = parameter.variable;
		return scope.through.every(({identifier}) => identifier.name !== name)
			&& getScopes(scope).every(scope => !scope.set.has(name))
			// A parameter can also be referenced in another parameter's type annotation.
			&& references.every(({identifier}) => context.sourceCode.getRange(identifier)[0] >= next.bodyRange[0])
			// JSX can use the parameter as a component or an implicit factory.
			&& !containsNode(next.body, context, node => node.type === 'JSXElement' || node.type === 'JSXFragment');
	});
}

function getMergeProblem(calls, logicalExpression, context, isWholeExpression = false) {
	const {sourceCode} = context;
	const [first] = calls;
	const {operator} = first;
	const method = methodByOperator.get(operator);
	const last = calls.at(-1);
	const firstStart = sourceCode.getRange(first.start)[0];
	const range = isWholeExpression ? sourceCode.getRange(logicalExpression) : [firstStart, sourceCode.getRange(last.end)[1]];

	function * fix(fixer, {abort}) {
		// Keep the first call's opening and closing syntax and join the callback bodies in place.
		let suffix = sourceCode.text.slice(first.bodyRange[1], sourceCode.getRange(first.end)[1]);
		if (range[0] < firstStart) {
			// Keep one pair of grouping parentheses so `return(a || b) || c` cannot become `returna`.
			yield fixer.replaceTextRange([range[0], firstStart], '(');
			suffix += ')';
		}

		for (const [index, call] of calls.entries()) {
			const previous = calls[index - 1];
			if (previous) {
				// A partial merge must not remove parentheses belonging to a larger logical expression.
				if (!isWholeExpression && sourceCode.getTokensBetween(previous.end, call.start).length !== 1) {
					return abort();
				}

				yield fixer.replaceTextRange([previous.bodyRange[1], call.bodyRange[0]], ` ${operator} `);
			}

			if (!isParenthesized(call.body, context) && needsParenthesesInPredicate(call.body, operator)) {
				yield fixer.insertTextBefore(call.body, '(');
				yield fixer.insertTextAfter(call.body, ')');
			}

			for (const [parameterIndex, parameter] of call.parameters.entries()) {
				const {name} = first.parameters[parameterIndex];
				if (parameter.name === name) {
					continue;
				}

				for (const {identifier} of parameter.variable.references) {
					yield replaceReferenceIdentifier(identifier, name, context, fixer);
				}
			}
		}

		yield fixer.replaceTextRange([last.bodyRange[1], range[1]], suffix);
	}

	return getCommentSafeProblem(context, {
		node: logicalExpression,
		loc: toLocation(range, context),
		messageId: MESSAGE_ID_ERROR,
		data: {method},
		suggest: [{messageId: MESSAGE_ID_SUGGESTION, data: {method}, fix}],
	}, range);
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('LogicalExpression', function * (logicalExpression) {
		const {operator} = logicalExpression;
		if (!methodByOperator.has(operator) || !isOutermostLogicalExpression(logicalExpression)) {
			return;
		}

		const operands = getLogicalExpressionOperands(logicalExpression, operator);
		let calls = [];
		for (const operand of operands) {
			const call = getPredicateCall(operand, operator, context);
			if (calls.length > 0 && (!call || !areCompatiblePredicateCalls(calls[0], call, context))) {
				if (calls.length > 1) {
					yield getMergeProblem(calls, logicalExpression, context);
				}

				calls = [];
			}

			if (call) {
				calls.push(call);
			}
		}

		if (calls.length > 1) {
			yield getMergeProblem(calls, logicalExpression, context, calls.length === operands.length);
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
			description: 'Prefer a single `Array#some()` or `Array#every()` with a combined predicate.',
			recommended: 'unopinionated',
		},
		hasSuggestions: true,
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
