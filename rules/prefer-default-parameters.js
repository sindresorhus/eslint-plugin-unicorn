import {findVariable, isArrowToken} from '@eslint-community/eslint-utils';
import {
	functionTypes,
	getStaticStringValue,
	hasUseStrictDirective,
	isCallOrNewExpression,
	isClassMethodFunction,
	isEmptyArrayExpression,
	isEmptyObjectExpression,
	isFunction,
} from './ast/index.js';
import {fixSpaceAroundKeyword, removeStatement} from './fix/index.js';
import hasDirectEval from './shared/has-direct-eval.js';
import {
	containsNode,
	getOutermostTypeScriptExpression,
	getStaticPropertyName,
	getTypeScriptTypeAssertion,
	isFirstTokenOfExpressionStatement,
	isLeftHandSide,
	isParenthesized,
	isSameIdentifier,
	isSignedNumericLiteral,
	isTemplateLiteralType,
	isTypeScriptConstAssertion,
	isTypeScriptSource,
	isUniqueSymbolType,
	isUnknownType,
	needsSemicolon,
	unwrapChainAndTypeScriptExpression,
	withTypeInformation,
} from './utils/index.js';

const MESSAGE_ID = 'preferDefaultParameters';
const MESSAGE_ID_SUGGEST = 'preferDefaultParametersSuggest';
const MESSAGE_ID_DESTRUCTURING_ASSIGNMENT = 'preferDestructuringDefaultOverReassignment';
const MESSAGE_ID_PARAMETER_FALLBACK = 'preferDefaultParameterOverFallback';
const MESSAGE_ID_DESTRUCTURING_FALLBACK = 'preferDestructuringDefaultOverFallback';
const MESSAGE_ID_SUGGEST_DECLARATION = 'moveDefaultToDeclaration';

const getStaticDefaultValue = node => {
	// Other assertions can refer to types that are out of scope at the declaration.
	const literal = isTypeScriptConstAssertion(node) ? node.expression : node;
	if (isSignedNumericLiteral(literal)) {
		return literal.operator === '-' ? -literal.argument.value : literal.argument.value;
	}

	if (literal.type === 'Literal' && !literal.regex) {
		return literal.value;
	}

	return getStaticStringValue(literal);
};

const isSameDefaultValue = (left, right) => {
	if (left.type === 'Identifier' || right.type === 'Identifier') {
		return isSameIdentifier(left, right);
	}

	return Object.is(getStaticDefaultValue(left), getStaticDefaultValue(right));
};

const getUnionMembers = type => type.isUnion() ? type.types : [type];

// A destructured fallback can be missing even when its type is exactly false, '' or 0n. A literal default covers missing values, but another binding may itself be missing.
const canFallbackBeMissing = ({type, parent}) => type === 'Identifier'
	&& !isFunction(parent)
	&& !(parent.type === 'AssignmentPattern' && getStaticDefaultValue(parent.right) !== undefined);

const canChangeFalsyValue = (types, defaultValueDeclaration, defaultValueType, checker) => {
	const falsyTypes = [
		checker.getFalseType(),
		checker.getNumberLiteralType(0),
		checker.getStringLiteralType(''),
		checker.getBigIntLiteralType({negative: false, base10Value: '0'}),
	];

	return types.some(member =>
		// NaN has no literal type, so check any type that admits arbitrary numbers.
		checker.isTypeAssignableTo(checker.getNumberType(), member)
		|| falsyTypes.some(falsyType =>
			// A string enum member can be assignable to '' even though '' is not assignable to the enum.
			(checker.isTypeAssignableTo(falsyType, member) || checker.isTypeAssignableTo(member, falsyType))
			&& (canFallbackBeMissing(defaultValueDeclaration) || !checker.isTypeAssignableTo(defaultValueType, falsyType)),
		),
	);
};

// The TypeScript scope manager can mark a wrapped assignment target such as `(value satisfies number) = 2` as a read.
const isReadOnlyReference = reference => reference.isReadOnly() && !isLeftHandSide(reference.identifier);

// An earlier binding can itself be undefined, in which case the default preserves the full binding type.
const getDefaultedType = (bindingType, defaultValueType, checker) => checker.isTypeAssignableTo(checker.getUndefinedType(), defaultValueType)
	? bindingType
	: checker.getNonNullableType(bindingType);

const canAutofixType = (type, logicalOr, checker) => {
	const members = getUnionMembers(type);
	if (!type.isUnion() || members.every(member => member.intrinsicName !== 'undefined')) {
		// Array elements and dictionary entries can be missing even without noUncheckedIndexedAccess. If both bindings are missing, both forms return undefined.
		// A default can reduce a union of object types or widen an enum. Enum literals have a symbol.
		const isPrimitive = members.every(member =>
			['string', 'number', 'bigint', 'true', 'false'].includes(member.intrinsicName)
			|| (member.isLiteral() && !member.getSymbol()),
		);
		// Without strict null checks, null is assignable to each of these types.
		if (!isPrimitive || checker.isTypeAssignableTo(checker.getNullType(), type)) {
			return false;
		}
	}

	if (!logicalOr) {
		// NonNullable<unknown> excludes null and undefined, even for generic constraints.
		const nonNullishType = checker.getNonNullableType(checker.getUnknownType());
		return members.every(member => member.intrinsicName === 'undefined' || checker.isTypeAssignableTo(member, nonNullishType));
	}

	// The compatibility check already requires the same fallback for false, '' and 0n. Numeric zero can be -0, and branded primitives can hide falsy values.
	return members.every(member =>
		['undefined', 'string', 'bigint', 'true', 'false', 'symbol'].includes(member.intrinsicName)
		|| (member.isLiteral() && member.value !== 0)
		// Fixed text guarantees a nonempty string without having to reason about the interpolated types.
		|| (isTemplateLiteralType(member) && member.texts.some(Boolean))
		|| isUniqueSymbolType(member)
		|| checker.isArrayType(member)
		|| checker.isTupleType(member)
		|| member.getCallSignatures().length > 0
		|| member.getConstructSignatures().length > 0,
	);
};

const isFallbackExpression = node => node.type === 'LogicalExpression' && (node.operator === '||' || node.operator === '??');

// A default can narrow the inferred type of an object literal or generic call, even for an optional property. References and calls with fixed return types are independent of the pattern.
const hasIndependentInitializerType = (node, sourceCode) => {
	// An explicit type assertion fixes the source type. `as const` and `satisfies` still use the inferred type.
	const assertion = getTypeScriptTypeAssertion(node);
	if (assertion && !isTypeScriptConstAssertion(assertion)) {
		return true;
	}

	const initializer = unwrapChainAndTypeScriptExpression(node);
	if (initializer.type === 'AwaitExpression') {
		return hasIndependentInitializerType(initializer.argument, sourceCode);
	}

	// Check every possible source. An empty fallback has no values to narrow.
	if (isFallbackExpression(initializer)) {
		return hasIndependentInitializerType(initializer.left, sourceCode) && hasIndependentInitializerType(initializer.right, sourceCode);
	}

	if (initializer.type === 'ConditionalExpression') {
		return hasIndependentInitializerType(initializer.consequent, sourceCode) && hasIndependentInitializerType(initializer.alternate, sourceCode);
	}

	// A dynamic import gets its type from the module, independently of the pattern.
	if (initializer.type === 'ImportExpression' || isEmptyObjectExpression(initializer) || isEmptyArrayExpression(initializer)) {
		return true;
	}

	// An immediately invoked function can infer its return type from the pattern.
	const isCall = isCallOrNewExpression(initializer);
	const reference = isCall ? unwrapChainAndTypeScriptExpression(initializer.callee) : initializer;
	if (!['Identifier', 'MemberExpression', 'ThisExpression'].includes(reference.type)) {
		return false;
	}

	// Explicit type arguments prevent the pattern from influencing generic inference. Omitted type parameters use their defaults.
	if (!isCall || initializer.typeArguments?.params.length > 0) {
		return true;
	}

	// Use the callee's asserted signature. An optional call can hide a generic signature until we exclude undefined.
	const calleeType = sourceCode.parserServices.getTypeAtLocation(initializer.callee).getNonNullableType();
	const signatures = initializer.type === 'NewExpression' ? calleeType.getConstructSignatures() : calleeType.getCallSignatures();
	return signatures.length > 0 && signatures.every(signature => !signature.typeParameters?.length);
};

const getDestructuringPattern = (binding, context, checker) => {
	const {sourceCode} = context;
	let pattern;
	let {parent} = binding;
	while (parent.type === 'Property' || parent.type === 'ArrayPattern') {
		pattern = parent.type === 'Property' ? parent.parent : parent;
		const type = sourceCode.parserServices.getTypeAtLocation(pattern);
		// Avoid dynamic keys and tuple indexes. Both [value] and {0: value} need a uniform element type because .shift() can change tuple positions without changing the type.
		const isArray = checker.isArrayType(type);
		if (parent.type === 'Property') {
			const name = getStaticPropertyName(parent, context, sourceCode.getScope(parent));
			if (name === undefined || (!isArray && /^\d+$/.test(name))) {
				return;
			}

			// A default on a discriminant can prevent TypeScript from narrowing the other properties.
			if ((checker.getBaseConstraintOfType(type) ?? type).isUnion()) {
				return;
			}
		} else if (!isArray) {
			return;
		}

		parent = pattern.parent.type === 'AssignmentPattern' ? pattern.parent.parent : pattern.parent;
	}

	return pattern;
};

// Consistent with `default-param-last`, only optional, defaulted, or rest parameters can follow a default.
const canFollowDefaultParameter = node => {
	const parameter = node.type === 'TSParameterProperty' ? node.parameter : node;
	return parameter.optional === true || parameter.type === 'AssignmentPattern' || parameter.type === 'RestElement';
};

const getDefaultValue = ({left, right, operator}) => {
	if (left.type !== 'Identifier') {
		return;
	}

	// Ignore reassignments that read a different identifier.
	if (operator === '=' && isFallbackExpression(right) && isSameIdentifier(left, right.left)) {
		return right.right;
	}

	if (operator === '||=' || operator === '??=') {
		return right;
	}
};

// Call-like expressions that may have side effects before the assignment.
const isCallLikeExpression = node => isCallOrNewExpression(node)
	|| node.type === 'ImportExpression'
	|| node.type === 'TaggedTemplateExpression';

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

	const canDefaultParameter = (function_, parameter) => {
		const index = function_.params.indexOf(parameter);
		return index !== -1
			&& function_.params.slice(index + 1).every(item => canFollowDefaultParameter(item))
			&& !(function_.body.type === 'BlockStatement' && hasUseStrictDirective(function_.body.body, context))
			&& !(isTypeScriptParser && function_.parent.kind === 'set');
	};

	function * fixDefaultBinding(fixer, binding, defaultValue) {
		// The opening parenthesis before a bare arrow parameter can belong to the enclosing call.
		const needsParentheses = isArrowToken(sourceCode.getTokenAfter(binding));
		if (needsParentheses) {
			const needsSeparator = isFirstTokenOfExpressionStatement(binding, context) && needsSemicolon(sourceCode.getTokenBefore(binding), context, '(');
			yield fixer.insertTextBefore(binding, needsSeparator ? ';(' : '(');
		}

		if (binding.optional) {
			yield fixer.remove(sourceCode.getTokenAfter(sourceCode.getFirstToken(binding)));
		}

		yield fixer.insertTextAfter(binding, ` = ${sourceCode.getText(defaultValue)}${needsParentheses ? ')' : ''}`);
	}

	const getDefaultValueDeclaration = (variable, fallback, expression) => {
		// Direct eval can read the original value or reassign the fallback without a visible reference.
		if (hasDirectEval(variable.scope.block, context)) {
			return;
		}

		// A reassignment creates a regular expression once, while a fallback read can create a new one on each iteration.
		if (getStaticDefaultValue(fallback) !== undefined || (expression.type === 'AssignmentExpression' && fallback.regex)) {
			return fallback;
		}

		if (fallback.type !== 'Identifier') {
			return;
		}

		const [definition] = variable.defs;
		const fallbackVariable = findVariable(sourceCode.getScope(fallback), fallback);
		const [fallbackDefinition] = fallbackVariable?.defs ?? [];
		if (
			fallbackVariable?.defs.length === 1
			&& fallbackDefinition.type === definition.type
			&& fallbackDefinition.node === definition.node
			&& sourceCode.getRange(fallbackDefinition.name)[0] < sourceCode.getRange(definition.name)[0]
			&& fallbackVariable.references.every(reference => reference.init || isReadOnlyReference(reference))
		) {
			return fallbackDefinition.name;
		}
	};

	const getDefaultAction = (variable, defaultValue, expression) => {
		const defaultValueDeclaration = getDefaultValueDeclaration(variable, defaultValue, expression);
		if (!defaultValueDeclaration) {
			return 'skip';
		}

		const binding = variable.defs[0].name;
		return withTypeInformation(binding.typeAnnotation?.typeAnnotation ?? binding, context, ({type: declaredType, checker}) => {
			const defaultValueType = sourceCode.parserServices.getTypeAtLocation(defaultValueDeclaration);
			const bindingType = sourceCode.parserServices.getTypeAtLocation(binding);
			// Defaults can narrow inferred signatures when a binding or fallback has type any or unknown.
			if (isUnknownType(bindingType) || isUnknownType(defaultValueType)) {
				return 'skip';
			}

			// Even with an outer type annotation, adding a default to `[{count} = {count: 1}]` can make the initializer's required property optional.
			if (variable.references.some(({init, writeExpr}) =>
				init
				&& writeExpr.parent.type === 'AssignmentPattern'
				&& !isFunction(writeExpr.parent.parent)
				&& !hasIndependentInitializerType(writeExpr, sourceCode),
			)) {
				return 'skip';
			}

			const bindingTypes = getUnionMembers(bindingType);
			const constraint = checker.getBaseConstraintOfType(bindingType);
			const possibleTypes = constraint ? [...bindingTypes, ...getUnionMembers(constraint)] : bindingTypes;
			const logicalOr = ['||', '||='].includes(defaultValue.parent.operator);
			// Defaults retain falsy values that logical OR can replace with a different value.
			if (logicalOr && canChangeFalsyValue(possibleTypes, defaultValueDeclaration, defaultValueType, checker)) {
				return 'skip';
			}

			// A nullable fallback can keep null in the result type even though it replaces the binding's null.
			if (defaultValueType.intrinsicName !== 'null' && possibleTypes.some(member => member.intrinsicName === 'null')) {
				return 'skip';
			}

			const expressionType = sourceCode.parserServices.getTypeAtLocation(expression);
			// A destructuring default widens a unique symbol to symbol, even with an explicit property type.
			if (!isFunction(binding.parent) && isUniqueSymbolType(expressionType)) {
				return 'skip';
			}

			// A declaration default cannot rely on type narrowing at a fallback read.
			const expressionTypes = getUnionMembers(expressionType);
			if (
				!checker.isTypeAssignableTo(defaultValueType, declaredType)
				|| !checker.isTypeAssignableTo(defaultValueType, sourceCode.parserServices.getTypeAtLocation(defaultValue))
				|| !checker.isTypeAssignableTo(defaultValueType, expressionType)
				// A default retains every member except undefined. TypeScript can reduce a fallback to a wider type with a different call signature, even when the types are mutually assignable.
				|| bindingTypes.some(member => member.intrinsicName !== 'undefined' && !expressionTypes.includes(member))
			) {
				return 'skip';
			}

			if (
				!isTypeScriptSource(binding, context)
				|| getDefaultedType(bindingType, defaultValueType, checker) !== expressionType
				|| !canAutofixType(constraint ?? bindingType, logicalOr, checker)
				|| !canAutofixBinding(variable, declaredType, checker)
			) {
				return 'suggest';
			}

			return 'fix';
		}) ?? 'suggest';
	};

	const isContextuallyTypedCallback = (function_, checker) => {
		const {parent} = function_;
		if (function_.type === 'FunctionDeclaration' || isClassMethodFunction(function_)) {
			return false;
		}

		// Object methods get their context from the object literal.
		const expression = parent.method ? parent.parent : function_;
		return Boolean(checker.getContextualType(sourceCode.parserServices.esTreeNodeToTSNodeMap.get(expression)));
	};

	const canAutofixBinding = (variable, declaredType, checker) => {
		const binding = variable.defs[0].name;
		const {parent} = binding;
		if (isFunction(parent)) {
			// A default would make a required parameter optional, even if its type already includes undefined.
			if (!binding.optional || !binding.typeAnnotation) {
				return false;
			}

			// Removing `?` from a callback parameter can drop undefined from a generic call's inferred type.
			if (isContextuallyTypedCallback(parent, checker)) {
				return false;
			}

			// A rest tuple can have required elements. TypeScript then emits a required parameter in place of the optional one.
			const lastParameter = parent.params.at(-1);
			if (lastParameter.type === 'RestElement') {
				const restType = sourceCode.parserServices.getTypeAtLocation(lastParameter);
				if (checker.isTupleType(restType) && restType.target.minLength > 0) {
					return false;
				}
			}

			// Returning the defaulted parameter or a comparison can introduce an inferred type predicate. TypeScript excludes parameters declared as boolean, but not boolean | undefined.
			if (parent.returnType || declaredType === checker.getBooleanType()) {
				return true;
			}

			const declaration = sourceCode.parserServices.esTreeNodeToTSNodeMap.get(parent);
			const signature = checker.getSignatureFromDeclaration(declaration);
			return Boolean(signature) && signature.getReturnType() !== checker.getBooleanType();
		}

		const pattern = getDestructuringPattern(binding, context, checker);
		if (!pattern) {
			return false;
		}

		// Other files can read a script's global bindings without applying the fallback.
		const {block} = variable.scope;
		if (block.type === 'Program' && !sourceCode.parserServices.getSymbolAtLocation?.(block)) {
			return false;
		}

		// An annotation fixes the type of the outer initializer. A callback can get its parameter type from context, and a for-of pattern cannot influence the type of the iterable.
		const initializer = pattern.parent.type === 'AssignmentPattern' ? pattern.parent.right : pattern.parent.init;
		return Boolean(pattern.typeAnnotation) || !initializer || hasIndependentInitializerType(initializer, sourceCode);
	};

	const getDefaultCandidate = (variable, node) => {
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

		// A default on the whole pattern, as in `({count} = {})`, also initializes its bindings.
		const references = variable.references.filter(reference => !reference.init);
		if (references.length > 0) {
			return {binding, isDestructuring, references};
		}
	};

	const getDefaultReadProblem = (variable, node) => {
		const candidate = getDefaultCandidate(variable, node);
		if (!candidate) {
			return;
		}

		const {binding, isDestructuring, references} = candidate;
		// Keep local declarations and parameter names so defaults cannot capture outer variables.
		// The binding must only be referenced through fallback expressions.
		const firstExpression = references[0].identifier.parent;
		const expressions = [];
		for (const {identifier} of references) {
			const expression = identifier.parent;
			if (
				!isFallbackExpression(expression)
				|| expression.left !== identifier
				// Deleting a bare identifier is a syntax error in strict mode, even if TypeScript wrappers hide it.
				|| getOutermostTypeScriptExpression(expression).parent.operator === 'delete'
				|| expression.operator !== firstExpression.operator
				|| !isSameDefaultValue(expression.right, firstExpression.right)
			) {
				return;
			}

			expressions.push(expression);
		}

		const actions = expressions.map(expression => getDefaultAction(variable, expression.right, expression));
		if (actions.includes('skip')) {
			return;
		}

		function * fix(fixer, {abort}) {
			if (expressions.some(expression => sourceCode.getCommentsInside(expression).length > 0)) {
				return abort();
			}

			yield fixDefaultBinding(fixer, binding, firstExpression.right);
			for (const expression of expressions) {
				if (!isParenthesized(expression, context)) {
					yield fixSpaceAroundKeyword(fixer, expression, context);
				}

				// Removing `as const` can turn the next statement or class member into a call, property access, or tagged template.
				const needsSeparator = expression.right.type === 'TSAsExpression'
					&& ['(', '[', '`'].includes(sourceCode.getTokenAfter(expression)?.value[0]);
				yield fixer.replaceText(expression, sourceCode.getText(expression.left) + (needsSeparator ? ';' : ''));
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

		// The assignment must be the first reference to the parameter.
		const candidate = getDefaultCandidate(variable, currentFunction);
		if (!candidate || candidate.references[0].identifier !== left) {
			return;
		}

		const {binding, isDestructuring, references} = candidate;
		// Skip both occurrences in `value = value ?? fallback`. A default can make later writes of undefined invalid in TypeScript.
		const remainingReferences = references.slice(node.expression.operator === '=' ? 2 : 1);
		if (isTypeScriptSource(binding, context) && remainingReferences.some(reference => !isReadOnlyReference(reference))) {
			return;
		}

		const action = getDefaultAction(variable, defaultValue, node.expression);
		if (action === 'skip') {
			return;
		}

		function * fix(fixer, {abort}) {
			if (sourceCode.getCommentsInside(node).length > 0) {
				return abort();
			}

			yield fixDefaultBinding(fixer, binding, defaultValue);
			yield fixDefaultExpression(fixer, context, node);
		}

		const problem = {node, messageId: isDestructuring ? MESSAGE_ID_DESTRUCTURING_ASSIGNMENT : MESSAGE_ID};
		const isCaptured = remainingReferences.some(reference => reference.from.variableScope !== variable.scope);

		// The parameter must still be used. A default can change narrowing across multiple reads or inside closures.
		// With one later read in this function, an earlier call like super() cannot observe the parameter. The fallback is a literal or an unchanged earlier binding.
		if (action === 'fix' && remainingReferences.length === 1 && !isCaptured) {
			return {...problem, fix};
		}

		// An earlier statement can call a hoisted function or return it before the assignment runs.
		const precedingStatements = block.body.slice(0, block.body.indexOf(node));
		if (
			(isCaptured && precedingStatements.length > 0)
			|| precedingStatements.some(statement => containsNode(statement, context, isCallLikeExpression, isFunction))
		) {
			return;
		}

		return {...problem, suggest: [{messageId: isDestructuring ? MESSAGE_ID_SUGGEST_DECLARATION : MESSAGE_ID_SUGGEST, fix}]};
	};

	if (context.options[0].checkFallbackExpressions) {
		context.onExit([...functionTypes, 'VariableDeclarator'], function * (node) {
			for (const variable of sourceCode.getDeclaredVariables(node)) {
				yield getDefaultReadProblem(variable, node);
			}
		});
	}

	context.on('AssignmentExpression', node => {
		if (node.parent.type === 'ExpressionStatement') {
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
			[MESSAGE_ID_DESTRUCTURING_ASSIGNMENT]: 'Prefer a destructuring default over reassignment.',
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
