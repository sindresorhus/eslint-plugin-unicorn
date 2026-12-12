import {findVariable} from '@eslint-community/eslint-utils';
import {functionTypes, getStaticStringValue, isFunction} from './ast/index.js';
import {fixSpaceAroundKeyword, removeStatement} from './fix/index.js';
import {
	getVisitorChildNodes,
	hasWriteAfterInitialization,
	isParenthesized,
	isTypeScriptSource,
	withTypeInformation,
} from './utils/index.js';

const MESSAGE_ID = 'preferDefaultParameters';
const MESSAGE_ID_SUGGEST = 'preferDefaultParametersSuggest';
const MESSAGE_ID_PARAMETER_FALLBACK = 'preferDefaultParameterOverFallback';
const MESSAGE_ID_DESTRUCTURING_FALLBACK = 'preferDestructuringDefaultOverFallback';
const MESSAGE_ID_SUGGEST_DECLARATION = 'moveDefaultToDeclaration';

const isStaticDefaultValue = node => node.type === 'Literal'
	|| getStaticStringValue(node) !== undefined
	|| (
		node.type === 'UnaryExpression'
		&& node.operator === '-'
		&& node.argument.type === 'Literal'
		&& (typeof node.argument.value === 'number' || typeof node.argument.value === 'bigint')
	);

const getStaticDefaultValue = node => node.type === 'UnaryExpression' ? -node.argument.value : getStaticStringValue(node) ?? node.value;

const isSameDefaultValue = (left, right) => {
	if (left.type === 'Identifier' || right.type === 'Identifier') {
		return left.type === right.type && left.name === right.name;
	}

	return Object.is(getStaticDefaultValue(left), getStaticDefaultValue(right));
};

const usesLogicalOr = expression => {
	const operator = expression.operator === '=' ? expression.right.operator : expression.operator;
	return operator === '||' || operator === '||=';
};

const hasSingleReadAfterAssignment = (variable, assignment) => {
	// Skip both occurrences in `value = value ?? fallback`. The parameter must still be used after removing the assignment.
	const remainingReferences = variable.references.slice(assignment.operator === '=' ? 2 : 1);
	// A default can invalidate later writes of undefined and change narrowing across multiple reads or inside closures.
	return remainingReferences.length === 1
		&& remainingReferences[0].isReadOnly()
		&& remainingReferences[0].from.variableScope === variable.scope;
};

const canAutofixType = (type, expression, checker) => {
	// Without strict null checks, TypeScript erases undefined from unions. A standalone undefined type is possible in either mode.
	if (!type.isUnion() || type.types.every(member => member.intrinsicName !== 'undefined')) {
		return false;
	}

	// NonNullable<unknown> excludes null and undefined, even for generic constraints.
	const nonNullishType = checker.getNonNullableType(checker.getUnknownType());
	// The compatibility check already requires the same fallback for false, '' and 0n. Numeric zero can be -0, and branded primitives can hide falsy values.
	const canKeepValue = usesLogicalOr(expression)
		? member => (member.isLiteral() && member.value !== 0) || ['string', 'bigint', 'true', 'false'].includes(member.intrinsicName)
		: member => checker.isTypeAssignableTo(member, nonNullishType);

	return type.types.every(member => member.intrinsicName === 'undefined' || canKeepValue(member));
};

const getObjectPattern = binding => {
	let pattern = binding;
	while (pattern.parent.type === 'Property') {
		const {key, computed} = pattern.parent;
		// Avoid dynamic keys and tuple indexes. Tuple positions can change after .shift() without the type changing.
		if (computed || key.type !== 'Identifier') {
			const name = getStaticStringValue(key);
			if (name === undefined || /^\d+$/.test(name)) {
				return;
			}
		}

		pattern = pattern.parent.parent;
	}

	if (pattern.type === 'ObjectPattern') {
		return pattern;
	}
};

const getDefaultValue = ({left, right, operator}) => {
	if (left.type !== 'Identifier') {
		return;
	}

	if (
		operator === '='
		&& right.type === 'LogicalExpression'
		&& (right.operator === '||' || right.operator === '??')
		&& right.left.type === 'Identifier'
	) {
		// Parameter is reassigned to a different identifier
		if (left.name !== right.left.name) {
			return;
		}

		return right.right;
	}

	if (operator === '||=' || operator === '??=') {
		return right;
	}
};

// Call-like expressions that may have side effects before the assignment.
const callLikeExpressionTypes = new Set([
	'CallExpression',
	'NewExpression',
	'ImportExpression',
	'TaggedTemplateExpression',
]);

const containsCallExpression = (sourceCode, node) => {
	if (callLikeExpressionTypes.has(node.type)) {
		return true;
	}

	return getVisitorChildNodes(node, sourceCode.visitorKeys).some(child => containsCallExpression(sourceCode, child));
};

const hasSideEffects = (sourceCode, function_, node) => {
	for (const element of function_.body.body) {
		if (element === node) {
			break;
		}

		// A call before the assignment can have side effects.
		if (containsCallExpression(sourceCode, element)) {
			return true;
		}
	}

	return false;
};

const needsParentheses = (sourceCode, function_) => {
	if (function_.type !== 'ArrowFunctionExpression' || function_.params.length > 1) {
		return false;
	}

	const [parameter] = function_.params;
	const before = sourceCode.getTokenBefore(parameter);

	return !before || before.value !== '(';
};

/**
@param {import('eslint').Rule.RuleFixer} fixer
*/
const fixDefaultExpression = (fixer, context, node) => {
	// Removing the assignment must not turn a following string into a directive like "use strict".
	const fix = removeStatement(node, context, fixer);
	const [start, end] = context.sourceCode.getRange(fix);
	if (fix.text === '' && context.sourceCode.text[end] === ' ') {
		return fixer.removeRange([start, end + 1]);
	}

	return fix;
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {sourceCode} = context;
	const isTypeScriptParser = Boolean(sourceCode.parserServices?.esTreeNodeToTSNodeMap);

	// Consistent with `default-param-last`, TypeScript allows optional parameters before other optional, defaulted, or rest parameters.
	const canDefaultParameter = (function_, parameter) => parameter.parent === function_
		&& (parameter.optional || function_.params.at(-1) === parameter)
		&& !(function_.body.type === 'BlockStatement' && function_.body.body.some(statement => statement.directive === 'use strict'))
		&& !(isTypeScriptParser && function_.parent.kind === 'set');

	const getDefaultBindingText = (binding, defaultValue) => {
		const name = sourceCode.getText(sourceCode.getFirstToken(binding));
		const annotation = binding.typeAnnotation ? sourceCode.getText(binding.typeAnnotation) : '';
		const replacement = `${name}${annotation} = ${sourceCode.getText(defaultValue)}`;
		return isFunction(binding.parent) && needsParentheses(sourceCode, binding.parent) ? `(${replacement})` : replacement;
	};

	const getDefaultAction = (binding, defaultValue, expression) => withTypeInformation(
		binding.typeAnnotation?.typeAnnotation ?? binding,
		context,
		({type, checker}) => {
			const defaultValueDeclaration = defaultValue.type === 'Identifier'
				? findVariable(sourceCode.getScope(defaultValue), defaultValue).defs[0].name
				: defaultValue;
			const defaultValueType = sourceCode.parserServices.getTypeAtLocation(defaultValueDeclaration);
			const bindingType = sourceCode.parserServices.getTypeAtLocation(binding);
			// Defaults can narrow inferred signatures when a binding or fallback has type any.
			if (bindingType.intrinsicName === 'any' || defaultValueType.intrinsicName === 'any') {
				return 'skip';
			}

			const bindingTypes = bindingType.isUnion() ? bindingType.types : [bindingType];
			const bindingConstraint = checker.getBaseConstraintOfType(bindingType) ?? bindingType;
			const bindingConstraintTypes = bindingConstraint.isUnion() ? bindingConstraint.types : [bindingConstraint];
			// Defaults retain falsy values that logical OR can replace with a different value.
			if (
				usesLogicalOr(expression)
				&& [...bindingTypes, ...bindingConstraintTypes].some(member =>
					// NaN has no literal type, so check any type that admits arbitrary numbers.
					checker.isTypeAssignableTo(checker.getNumberType(), member)
					|| [
						checker.getFalseType(),
						checker.getNumberLiteralType(0),
						checker.getStringLiteralType(''),
						checker.getBigIntLiteralType({negative: false, base10Value: '0'}),
					].some(falsyType =>
						checker.isTypeAssignableTo(falsyType, member)
						&& !checker.isTypeAssignableTo(defaultValueType, falsyType),
					),
				)
			) {
				return 'skip';
			}

			// A nullable fallback can keep null in the result type even though it replaces the binding's null.
			if (
				defaultValueType.intrinsicName !== 'null'
				&& (
					bindingTypes.some(member => member.intrinsicName === 'null' || member.intrinsicName === 'unknown')
					|| bindingConstraintTypes.some(member => member.intrinsicName === 'null')
				)
			) {
				return 'skip';
			}

			const expressionType = sourceCode.parserServices.getTypeAtLocation(expression);
			// A declaration default cannot rely on type narrowing at a fallback read.
			if (
				!checker.isTypeAssignableTo(defaultValueType, type)
				|| !checker.isTypeAssignableTo(defaultValueType, sourceCode.parserServices.getTypeAtLocation(defaultValue))
				|| !checker.isTypeAssignableTo(defaultValueType, expressionType)
				// Defaults replace undefined, but retain other values narrowed away by the fallback.
				|| bindingTypes.some(member => member.intrinsicName !== 'undefined' && !checker.isTypeAssignableTo(member, expressionType))
			) {
				return 'skip';
			}

			if (
				!isTypeScriptSource(binding, context)
				|| checker.getNonNullableType(bindingType) !== expressionType
				|| !canAutofixType(bindingType, expression, checker)
				|| !canAutofixBinding(binding, type, checker)
			) {
				return 'suggest';
			}

			return 'fix';
		},
	) ?? 'suggest';

	const isEarlierBinding = (fallback, variable) => {
		if (fallback.type !== 'Identifier' || variable.defs.length !== 1) {
			return false;
		}

		const fallbackVariable = findVariable(sourceCode.getScope(fallback), fallback);
		const [definition] = fallbackVariable?.defs ?? [];
		return fallbackVariable?.defs.length === 1
			&& definition.type === variable.defs[0].type
			&& definition.node === variable.defs[0].node
			&& sourceCode.getRange(definition.name)[0] < sourceCode.getRange(variable.defs[0].name)[0]
			&& !hasWriteAfterInitialization(fallbackVariable);
	};

	const canAutofixBinding = (binding, declaredType, checker) => {
		const {parent} = binding;
		if (isFunction(parent)) {
			// A default would make a required parameter optional, even if its type already includes undefined.
			if (!binding.optional || !binding.typeAnnotation) {
				return false;
			}

			// Returning the defaulted parameter or a comparison can introduce an inferred type predicate. TypeScript excludes parameters declared as boolean, but not boolean | undefined.
			if (parent.returnType || declaredType === checker.getBooleanType()) {
				return true;
			}

			const declaration = sourceCode.parserServices.esTreeNodeToTSNodeMap.get(parent);
			const signature = checker.getSignatureFromDeclaration(declaration);
			return Boolean(signature) && signature.getReturnType() !== checker.getBooleanType();
		}

		const pattern = getObjectPattern(binding);
		if (!pattern) {
			return false;
		}

		if (pattern.parent.type === 'VariableDeclarator') {
			const declaration = pattern.parent.parent;
			// Other files can read a script's global bindings without applying the fallback.
			return declaration.kind === 'const'
				&& (declaration.parent.type !== 'Program' || Boolean(sourceCode.parserServices.getSymbolAtLocation?.(declaration.parent)));
		}

		// Adding a default can make an inferred parameter property optional.
		return Boolean(pattern.typeAnnotation);
	};

	const getDefaultReadProblem = (variable, node) => {
		const [definition] = variable.defs;
		if (
			variable.defs.length !== 1
			|| definition.node !== node
			|| (definition.type !== 'Parameter' && definition.type !== 'Variable')
			|| (definition.type === 'Variable' && (node.parent.kind === 'var' || node.parent.parent.type === 'ExportNamedDeclaration'))
		) {
			return;
		}

		const binding = definition.name;
		const isDestructuring = binding.parent.type === 'ArrayPattern'
			|| (binding.parent.type === 'Property' && binding.parent.parent.type === 'ObjectPattern');

		if (!isDestructuring && (definition.type !== 'Parameter' || !canDefaultParameter(node, binding))) {
			return;
		}

		const references = variable.references.filter(reference => !reference.init);
		if (references.length === 0 || references.some(reference => !reference.isReadOnly())) {
			return;
		}

		// Keep local declarations and parameter names so defaults cannot capture outer variables.
		// The binding must only be referenced through fallback expressions.
		const expressions = references.map(reference => reference.identifier.parent);
		const [firstExpression] = expressions;
		if (expressions.some((expression, index) =>
			expression.type !== 'LogicalExpression'
			|| (expression.operator !== '??' && expression.operator !== '||')
			|| expression.left !== references[index].identifier
			// Deleting a bare identifier is a syntax error in strict mode.
			|| (expression.parent.type === 'UnaryExpression' && expression.parent.operator === 'delete')
			|| (!isStaticDefaultValue(expression.right) && !isEarlierBinding(expression.right, variable))
			|| expression.right.regex
			|| expression.operator !== firstExpression.operator
			|| !isSameDefaultValue(expression.right, firstExpression.right),
		)) {
			return;
		}

		const actions = expressions.map(expression => getDefaultAction(binding, expression.right, expression));
		if (actions.includes('skip')) {
			return;
		}

		function * fix(fixer, {abort}) {
			if (
				sourceCode.getCommentsInside(binding).length > 0
				|| expressions.some(expression => sourceCode.getCommentsInside(expression).length > 0)
			) {
				return abort();
			}

			yield fixer.replaceText(binding, getDefaultBindingText(binding, firstExpression.right));
			for (const expression of expressions) {
				if (!isParenthesized(expression, context)) {
					yield fixSpaceAroundKeyword(fixer, expression, context);
				}

				yield fixer.replaceText(expression, sourceCode.getText(expression.left));
			}
		}

		const problem = {
			node: binding,
			messageId: isDestructuring ? MESSAGE_ID_DESTRUCTURING_FALLBACK : MESSAGE_ID_PARAMETER_FALLBACK,
		};

		// Replacing repeated reads with the binding can introduce new control flow narrowing.
		if (actions.length === 1 && actions[0] === 'fix') {
			return {...problem, fix};
		}

		return {...problem, suggest: [{messageId: MESSAGE_ID_SUGGEST_DECLARATION, fix}]};
	};

	function * getDefaultReadProblems(node) {
		if (!context.options[0].checkFallbackExpressions) {
			return;
		}

		for (const variable of sourceCode.getDeclaredVariables(node)) {
			yield getDefaultReadProblem(variable, node);
		}
	}

	const getDefaultParameterProblem = node => {
		const {parent: block} = node;
		const currentFunction = block.parent;
		const defaultValue = getDefaultValue(node.expression);

		if (
			!defaultValue
			|| block.type !== 'BlockStatement'
			|| !isFunction(currentFunction)
		) {
			return;
		}

		const {left} = node.expression;
		const scope = sourceCode.getScope(node);
		const variable = findVariable(scope, left);

		// Skip unresolved variables. See https://github.com/sindresorhus/eslint-plugin-unicorn/issues/1122
		/* node:coverage ignore next 3 */
		if (!variable) {
			return;
		}

		const {references} = variable;
		const parameter = variable.defs[0]?.name;

		if (
			parameter?.type !== 'Identifier'
			|| !canDefaultParameter(currentFunction, parameter)
			|| variable.defs.length !== 1
			|| (!isStaticDefaultValue(defaultValue) && !isEarlierBinding(defaultValue, variable))
		) {
			return;
		}

		// Skip assignments that follow a parameter reference or a call with possible side effects.
		if (
			hasSideEffects(sourceCode, currentFunction, node)
			|| references[0].identifier !== left
		) {
			return;
		}

		const action = getDefaultAction(parameter, defaultValue, node.expression);
		if (action === 'skip') {
			return;
		}

		function * fix(fixer, {abort}) {
			if (
				sourceCode.getCommentsInside(node).length > 0
				|| sourceCode.getCommentsInside(parameter).length > 0
			) {
				return abort();
			}

			yield fixer.replaceText(parameter, getDefaultBindingText(parameter, defaultValue));
			yield fixDefaultExpression(fixer, context, node);
		}

		const problem = {node, messageId: MESSAGE_ID};
		if (action === 'fix' && hasSingleReadAfterAssignment(variable, node.expression)) {
			return {...problem, fix};
		}

		return {...problem, suggest: [{messageId: MESSAGE_ID_SUGGEST, fix}]};
	};

	context.onExit([...functionTypes, 'VariableDeclarator'], getDefaultReadProblems);

	context.on('AssignmentExpression', node => {
		if (node.parent.type === 'ExpressionStatement' && node.parent.expression === node) {
			return getDefaultParameterProblem(node.parent);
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
			description: 'Prefer default parameters and destructuring defaults over reassignment and fallback expressions.',
			recommended: 'unopinionated',
		},
		fixable: 'code',
		hasSuggestions: true,
		schema: [{
			type: 'object',
			properties: {
				checkFallbackExpressions: {
					type: 'boolean',
					description: 'Check fallback reads in parameters and destructured variables.',
				},
			},
			additionalProperties: false,
		}],
		defaultOptions: [{checkFallbackExpressions: true}],
		messages: {
			[MESSAGE_ID]: 'Prefer default parameters over reassignment.',
			[MESSAGE_ID_SUGGEST]: 'Replace reassignment with a default parameter. This changes fallback behavior to apply only to undefined.',
			[MESSAGE_ID_PARAMETER_FALLBACK]: 'Prefer a default parameter over fallback expressions.',
			[MESSAGE_ID_DESTRUCTURING_FALLBACK]: 'Prefer a destructuring default over fallback expressions.',
			[MESSAGE_ID_SUGGEST_DECLARATION]: 'Move the default value to the declaration. This changes fallback behavior to apply only to undefined.',
		},
		languages: [
			'js/js',
		],
	},
};

export default config;
