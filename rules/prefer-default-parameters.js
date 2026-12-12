import {findVariable, isArrowToken} from '@eslint-community/eslint-utils';
import {
	functionTypes,
	getStaticStringValue,
	hasUseStrictDirective,
	isCallOrNewExpression,
	isClassMethodFunction,
	isDirective,
	isEmptyArrayExpression,
	isEmptyObjectExpression,
	isErasedTypeScriptStatement,
	isFunction,
	isLoop,
	isMemberExpression,
	isRepeatedLoopPart,
} from './ast/index.js';
import {fixSpaceAroundKeyword, removeStatement} from './fix/index.js';
import {getArrayPredicateMethod} from './shared/array-predicate-methods.js';
import hasDirectEval from './shared/has-direct-eval.js';
import {getUselessCollectionArgument, isFallbackExpression, isUselessFallbackInSpread} from './shared/useless-fallback.js';
import {
	containsNode,
	getClassOrExplicitThisBinding,
	getEnclosingFunction,
	getEvaluatedChildNodes,
	getIdentifierReference,
	getModuleRequestPhase,
	getOnlyExpression,
	getOutermostTypeScriptExpression,
	getPrimitiveLiteralValue,
	getStaticPropertyName,
	getStaticValueForControlFlow,
	getTypeScriptTypeAssertion,
	hasPossibleSideEffect,
	isBooleanContext,
	isExpressionValueDiscarded,
	isFirstTokenOfExpressionStatement,
	isGlobalIdentifier,
	isLeftHandSide,
	isLiteralPropertyKey,
	isLiteralValue,
	isParenthesized,
	isPropertyWithStaticKey,
	isRuntimeImportSpecifier,
	isSafeStaticGlobalMember,
	isSameIdentifier,
	isTemplateLiteralType,
	isTypeScriptConstAssertion,
	isTypeScriptSource,
	isUndefinedSentinel,
	isUniqueSymbolType,
	isUnknownType,
	isUsingDeclaration,
	needsSemicolon,
	unwrapChainAndTypeScriptExpression,
	unwrapTypeScriptExpression,
	unwrapTypeScriptNonNullExpression,
	withTypeInformation,
} from './utils/index.js';

const MESSAGE_ID = 'preferDefaultParameters';
const MESSAGE_ID_DESTRUCTURING_ASSIGNMENT = 'preferDestructuringDefaultOverReassignment';
const MESSAGE_ID_SUGGEST = 'preferDefaultParametersSuggest';
const MESSAGE_ID_PARAMETER_FALLBACK = 'preferDefaultParameterOverFallback';
const MESSAGE_ID_DESTRUCTURING_FALLBACK = 'preferDestructuringDefaultOverFallback';
const MESSAGE_ID_SUGGEST_DECLARATION = 'moveDefaultToDeclaration';
const MESSAGE_ID_SUGGEST_GUARD = 'moveGuardedDefault';

const getEdit = (canAutofix, messageId, fix) => canAutofix ? {fix} : {suggest: [{messageId, fix}]};

const getUnionMembers = type => type.isUnion() ? type.types : [type];

const canWidenDestructuredType = (bindingTypes, expressionType, checker) => {
	// TypeScript widens a unique symbol to symbol in a destructuring default, even with an explicit property type.
	if (isUniqueSymbolType(checker.getNonNullableType(expressionType))) {
		return true;
	}

	// If a generic constraint includes undefined, TypeScript can infer the constraint instead of the type parameter.
	return bindingTypes.some(member => {
		const constraint = checker.getBaseConstraintOfType(member);
		return constraint && getUnionMembers(constraint).includes(checker.getUndefinedType());
	});
};

// Indexed reads and destructured bindings can be missing even with a literal type or a non-null assertion.
const canFallbackBeMissing = node => {
	if (node.type !== 'Identifier') {
		return !isLiteralValue(node);
	}

	const {parent} = node;
	const initializer = parent.type === 'AssignmentPattern' ? parent.right : parent.init;
	return !isFunction(parent) && (!initializer || !isLiteralValue(initializer));
};

// The TypeScript scope manager can mark a wrapped assignment target such as `(value satisfies number) = 2` as a read.
const isReadOnlyReference = reference => reference.isReadOnly() && !isLeftHandSide(reference.identifier);

// Defaults retain falsy values that logical OR can replace with a different value.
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
			// A string enum member can be assignable to '' even when '' is not assignable to the enum.
			(checker.isTypeAssignableTo(falsyType, member) || checker.isTypeAssignableTo(member, falsyType))
			&& (canFallbackBeMissing(defaultValueDeclaration) || !checker.isTypeAssignableTo(defaultValueType, falsyType)),
		),
	);
};

const canAutofixBindingType = (binding, bindingTypes, expressionTypes) => {
	// A fallback can add a distinct type, such as a readonly object from `as const`.
	if (expressionTypes.some(member => !bindingTypes.includes(member))) {
		return false;
	}

	// Without undefined in the binding type, a destructuring default can reduce an object union or widen an enum. Enum literals have a symbol.
	return isFunction(binding.parent)
		|| bindingTypes.some(member => member.intrinsicName === 'undefined')
		|| bindingTypes.every(member =>
			['string', 'number', 'bigint', 'true', 'false'].includes(member.intrinsicName) || (member.isLiteral() && !member.getSymbol()),
		);
};

// Even after the falsy checks, a branded primitive can look like an object, and 0 includes -0.
const canAutofixLogicalOr = (member, checker) =>
	(member.isLiteral() && member.value !== 0)
	// Fixed text rules out the empty string without having to interpret the placeholders.
	|| (isTemplateLiteralType(member) && member.texts.some(Boolean))
	|| ['undefined', 'true', 'false', 'string', 'bigint', 'symbol'].includes(member.intrinsicName)
	|| isUniqueSymbolType(member)
	|| (!member.isIntersection() && checker.isTypeAssignableTo(member, checker.getNonPrimitiveType()));

// `{} | undefined` excludes null only with strict null checks. Ask the checker so this also works when strict mode is implicit.
// An unconstrained type parameter can still include null even if no union member explicitly mentions it.
const canAutofixNullishValues = (bindingType, expression, nullFallback, checker) => {
	const preservesNull = isUndefinedGuard(expression) || (nullFallback !== undefined && !canFallbackBeMissing(nullFallback));
	const nonNullType = checker.getUnionType([checker.getNonNullableType(checker.getUnknownType()), checker.getUndefinedType()]);
	return !checker.isTypeAssignableTo(checker.getNullType(), nonNullType)
		&& (preservesNull || checker.isTypeAssignableTo(bindingType, nonNullType));
};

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

const isInstanceFieldWithInitializer = element => !element.static
	&& (element.type === 'PropertyDefinition' || element.type === 'AccessorProperty')
	&& Boolean(element.value);

// A single reference can run repeatedly in a loop, closure, or instance field. A default would share one array, object, or regular expression across those reads.
const isReadAtMostOnce = (expression, variable) => {
	for (let child = expression; child.parent; child = child.parent) {
		const {parent} = child;
		if (parent === variable.scope.block) {
			// A `for…of` or `for…in` binding is initialized on each iteration. A classic `for` initializer runs only once.
			return parent.type !== 'ForStatement' || parent.init === child;
		}

		if (isFunction(parent) || (isInstanceFieldWithInitializer(parent) && parent.value === child) || isRepeatedLoopPart(parent, child)) {
			return false;
		}
	}

	return false;
};

// Accessing a deferred namespace can run the imported module.
const isEagerImport = definition => definition.type === 'ImportBinding'
	&& definition.parent.type === 'ImportDeclaration'
	&& getModuleRequestPhase(definition.parent) === 'evaluation'
	&& isRuntimeImportSpecifier(definition.node);

const isGlobalNumericConstant = (node, context) => {
	const value = node.type === 'UnaryExpression' && node.operator === '-' ? node.argument : node;
	return value.type === 'Identifier'
		? (value.name === 'Infinity' || value.name === 'NaN') && isGlobalIdentifier(value, context)
		: isSafeStaticGlobalMember(value, context) && (value.object.name === 'Number' || value.object.name === 'Math');
};

const getConstantFallbackValue = (node, context) => isGlobalNumericConstant(node, context)
	? getStaticValueForControlFlow(node, context)?.value
	: getPrimitiveLiteralValue(node);

const isSameFallback = (left, right, context) => {
	if (isSameIdentifier(left, right)) {
		return true;
	}

	// Match NaN with itself, but keep 0 and -0 distinct.
	const value = getConstantFallbackValue(left, context);
	return value !== undefined && Object.is(value, getConstantFallbackValue(right, context));
};

// In a condition, `isAdmin || isOwner` tests two independent flags. A default would ignore the second flag when the first is false.
const isLogicalOrCondition = (expression, context) => {
	if (expression.operator !== '||') {
		return false;
	}

	let root = getOutermostTypeScriptExpression(expression);
	while (
		root.parent.type === 'LogicalExpression'
		|| (root.parent.type === 'ConditionalExpression' && root.parent.test !== root)
	) {
		// In `ready && (isAdmin || isOwner) && allow()` and `isAdmin || isOwner || deny()`, the flags control the last call.
		const {left, operator, right} = root.parent;
		if (left === root && (operator === '&&' || hasPossibleSideEffect(right, context))) {
			return true;
		}

		root = getOutermostTypeScriptExpression(root.parent);
	}

	// Array predicates also use the callback's return value as a condition.
	const {parent} = root;
	return !isLiteralValue(expression.right) && (
		isBooleanContext(root, context)
		|| (parent.type === 'ArrowFunctionExpression' && Boolean(getArrayPredicateMethod(parent)))
		|| (parent.type === 'ReturnStatement' && Boolean(getArrayPredicateMethod(getEnclosingFunction(parent))))
	);
};

const getUndefinedComparison = ({left, right, operator}, context) => {
	const negated = operator === '!==' || operator === '!=';
	if (!negated && operator !== '===' && operator !== '==') {
		return;
	}

	for (const [operand, sentinel] of [[left, right], [right, left]]) {
		// Only a strict check against undefined preserves null and every other falsy value.
		if ((operator === '===' || operator === '!==') && isUndefinedSentinel(sentinel, context)) {
			return {identifier: operand, negated};
		}

		// Both sides are strings, so loose and strict comparisons are equivalent.
		// The operand must be a declared binding. We don't account for the legacy document.all exception to typeof.
		if (operand.operator === 'typeof' && getStaticStringValue(sentinel) === 'undefined') {
			return {identifier: operand.argument, negated};
		}
	}
};

const isUndefinedGuard = node => node.type === 'IfStatement' || node.type === 'ConditionalExpression';

const canReplaceFallbackRead = (expression, context) => {
	// Let `no-useless-fallback-in-spread` and `no-useless-collection-argument` remove redundant fallbacks instead of moving them.
	if (isUselessFallbackInSpread(expression) || getUselessCollectionArgument(expression.parent, context)?.iterable === expression) {
		return false;
	}

	// Don't leave a standalone identifier. Deleting a bare identifier is a syntax error in strict mode.
	return getOutermostTypeScriptExpression(expression).parent.operator !== 'delete' && !isExpressionValueDiscarded(expression);
};

const getConditionalFallback = (expression, context) => {
	const comparison = getUndefinedComparison(expression.test, context);
	if (!comparison) {
		return;
	}

	const {identifier, negated} = comparison;
	const {consequent, alternate} = expression;
	if (isSameIdentifier(identifier, negated ? consequent : alternate)) {
		return {identifier, expression, defaultValue: negated ? alternate : consequent};
	}
};

// A default on the whole parameter, as in `({items} = {})`, also creates initialization references for the destructured bindings.
const getReferencesAfterInitialization = variable => variable.references.filter(reference => !reference.init);

const getFallbackReads = (variable, context) => {
	const references = getReferencesAfterInitialization(variable);
	if (references.length === 0 || references.some(reference => !isReadOnlyReference(reference))) {
		return;
	}

	const [{identifier: first}, second] = references;

	// A single conditional reads the binding twice, once in the test and once in the non-default branch.
	if (references.length === 2 && second.identifier.parent.type === 'ConditionalExpression') {
		const read = getConditionalFallback(second.identifier.parent, context);
		return read?.identifier === first ? [read] : undefined;
	}

	const firstExpression = first.parent;
	const reads = [];
	for (const {identifier} of references) {
		const expression = identifier.parent;
		if (
			!isFallbackExpression(expression)
			|| expression.left !== identifier
			|| isLogicalOrCondition(expression, context)
			|| expression.operator !== firstExpression.operator
			|| (expression !== firstExpression && !isSameFallback(expression.right, firstExpression.right, context))
		) {
			return;
		}

		reads.push({identifier, expression, defaultValue: expression.right});
	}

	return reads;
};

const getAssignmentDefaultValue = ({left, right, operator}, context) => {
	if (left.type !== 'Identifier') {
		return;
	}

	if (operator === '||=' || operator === '??=') {
		return right;
	}

	if (operator !== '=') {
		return;
	}

	// Skip assignments that read a different identifier.
	if (isFallbackExpression(right) && isSameIdentifier(left, right.left)) {
		return right.right;
	}

	if (right.type === 'ConditionalExpression') {
		const read = getConditionalFallback(right, context);
		if (read && isSameIdentifier(left, read.identifier)) {
			return read.defaultValue;
		}
	}
};

// Call-like expressions that may have side effects before the assignment.
const isCallLikeExpression = node => isCallOrNewExpression(node)
	|| node.type === 'ImportExpression'
	|| node.type === 'TaggedTemplateExpression';

// Match ESLint's `default-param-last`. Only required parameters must come before a default.
const canFollowDefaultParameter = node => {
	const parameter = node.type === 'TSParameterProperty' ? node.parameter : node;
	return parameter.optional || parameter.type === 'AssignmentPattern' || parameter.type === 'RestElement';
};

// Parameter initializers and switch discriminants can see a different binding than a name lookup in the enclosing scope finds.
const getReferencedVariable = (identifier, sourceCode) => getIdentifierReference(identifier, sourceCode.getScope(identifier))?.resolved;

// Assume ordinary property access. Stop at calls, dynamic keys, and optional chains that can skip the next operand.
const getReferenceRoot = node => {
	const isChain = node.type === 'ChainExpression';
	// Non-null assertions introduce no names. Other assertions can refer to types declared inside the function.
	let root = unwrapTypeScriptNonNullExpression(isChain ? node.expression : node);
	while (isMemberExpression(root) && (!root.computed || isLiteralPropertyKey(root.property))) {
		// A complete chain in an earlier argument, as in `render(options?.label, size)`, cannot skip the next argument.
		if (root.optional && !isChain) {
			break;
		}

		root = unwrapTypeScriptNonNullExpression(root.object);
	}

	return root;
};

const isSimpleReference = (node, sourceCode) => {
	const root = getReferenceRoot(node);
	if (root.type !== 'Identifier') {
		return root.type === 'ThisExpression' || root.type === 'Super';
	}

	const definition = getReferencedVariable(root, sourceCode)?.defs[0];
	return definition?.type !== 'ImportBinding' || isEagerImport(definition);
};

// Only the substitutions in a template literal evaluate expressions. A tagged template also calls its tag.
const getOperands = (node, sourceCode) => node.type === 'TemplateLiteral' ? node.expressions : getEvaluatedChildNodes(node, sourceCode.visitorKeys);

// Earlier operands can mutate the fallback or suspend execution. Creating a callback does not run its body.
const getFirstNonTrivialOperand = (operands, sourceCode) => {
	for (const operand of operands) {
		const value = unwrapTypeScriptExpression(isPropertyWithStaticKey(operand) ? operand.value : operand);
		// Earlier expressions stay in place, so they can reference local bindings. `delete` mutates its target and `instanceof` can call `Symbol.hasInstance`.
		if (
			['ArrayExpression', 'ObjectExpression', 'TemplateLiteral'].includes(value.type)
			|| (value.type === 'UnaryExpression' && value.operator !== 'delete')
			|| (value.type === 'BinaryExpression' && value.operator !== 'instanceof')
		) {
			const child = getFirstNonTrivialOperand(getOperands(value, sourceCode), sourceCode);
			if (child) {
				return child;
			}
		} else if (!isLiteralValue(value) && !isFunction(value) && !isSimpleReference(value, sourceCode)) {
			return value;
		}
	}
};

const isSimpleValue = (node, sourceCode) => getFirstNonTrivialOperand([node], sourceCode) === undefined;

// Later initializers and destructuring can mutate an object before the original property read.
const isSimpleBinding = (binding, sourceCode) => binding.type === 'Identifier'
	|| (binding.type === 'RestElement' && binding.argument.type === 'Identifier')
	|| (binding.type === 'AssignmentPattern' && binding.left.type === 'Identifier' && isSimpleValue(binding.right, sourceCode));

const hasOnlySimpleBindings = (properties, sourceCode) => properties.every(property =>
	isPropertyWithStaticKey(property) && isSimpleBinding(property.value, sourceCode));

const getFirstNonTrivialStatementOrInitializer = (statements, sourceCode) => {
	for (const statement of statements) {
		if (isDirective(statement) || statement.type === 'FunctionDeclaration' || isErasedTypeScriptStatement(statement)) {
			continue;
		}

		if (statement.type !== 'VariableDeclaration') {
			return statement;
		}

		// Array destructuring and resource registration can run code after the initializer.
		for (const {id, init} of statement.declarations) {
			const simpleBinding = id.type === 'Identifier' || (id.type === 'ObjectPattern' && hasOnlySimpleBindings(id.properties, sourceCode));
			if (!simpleBinding || isUsingDeclaration(statement) || (init && !isSimpleValue(init, sourceCode))) {
				return init;
			}
		}
	}
};

// Only move property reads that run before other statements, guards, or earlier operands can affect them.
// These nodes always evaluate their first child. An await evaluates its operand before suspending.
const firstChildEvaluatedImmediately = new Set([
	'AwaitExpression',
	'ConditionalExpression',
	'ExpressionStatement',
	'IfStatement',
	'ImportExpression',
	'LogicalExpression',
	'Property',
	'ReturnStatement',
	'SpreadElement',
	'SwitchStatement',
	'ThrowStatement',
	'UnaryExpression',
]);

const getNextImmediateExpression = (node, sourceCode) => {
	if (node.type === 'BlockStatement') {
		return getFirstNonTrivialStatementOrInitializer(node.body, sourceCode);
	}

	if (node.type === 'VariableDeclaration') {
		return getFirstNonTrivialStatementOrInitializer([node], sourceCode);
	}

	// Optional calls and member accesses can skip their arguments or computed key.
	if (node.optional || firstChildEvaluatedImmediately.has(node.type)) {
		return getEvaluatedChildNodes(node, sourceCode.visitorKeys).next().value;
	}

	if (['ArrayExpression', 'BinaryExpression', 'MemberExpression', 'ObjectExpression', 'SequenceExpression', 'TemplateLiteral'].includes(node.type)) {
		return getFirstNonTrivialOperand(getOperands(node, sourceCode), sourceCode);
	}

	// A direct call always evaluates its arguments. Skip TypeScript type arguments.
	if (isCallOrNewExpression(node)) {
		return getFirstNonTrivialOperand([node.callee, ...node.arguments], sourceCode);
	}

	if (node.type === 'TaggedTemplateExpression') {
		return getFirstNonTrivialOperand([node.tag, node.quasi], sourceCode);
	}

	// Skip conditional assignments and targets that can run code before the right side.
	if (node.type === 'AssignmentExpression' && node.operator === '=') {
		// Destructuring evaluates the right side before any part of the pattern.
		const {left, right} = node;
		if (left.type === 'ObjectPattern' || left.type === 'ArrayPattern' || isSimpleReference(left, sourceCode)) {
			return right;
		}
	}

	// Only the initializer of a classic `for` and the right side of `for…in` or `for…of` run once. The test and update can observe later changes.
	if (isLoop(node)) {
		return node.init ?? node.right;
	}
};

/**
@param {import('eslint').Rule.RuleFixer} fixer
*/
const fixDefaultExpression = (fixer, context, node) => {
	// Preserve statement boundaries, including a possible "use strict" directive after the assignment.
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

	// ESLint can parse a file as a module even when TypeScript treats its declarations as globals.
	const isTypeScriptGlobalScript = () => Boolean(sourceCode.parserServices?.program) && !sourceCode.parserServices.getSymbolAtLocation?.(sourceCode.ast);

	function * fixDefaultBinding(fixer, binding, defaultValue) {
		// The opening parenthesis in `rows.map(items => …)` belongs to the call.
		const needsParentheses = isArrowToken(sourceCode.getTokenAfter(binding));
		if (needsParentheses) {
			const needsSeparator = isFirstTokenOfExpressionStatement(binding, context) && needsSemicolon(sourceCode.getTokenBefore(binding), context, '(');
			yield fixer.insertTextBefore(binding, needsSeparator ? ';(' : '(');
		}

		// Remove only the optional marker so comments and the type annotation stay in place.
		if (binding.optional) {
			yield fixer.remove(sourceCode.getTokenAfter(sourceCode.getFirstToken(binding)));
		}

		yield fixer.insertTextAfter(binding, ` = ${sourceCode.getText(defaultValue)}${needsParentheses ? ')' : ''}`);
	}

	const canDefaultParameter = (node, binding) => {
		const index = node.params.indexOf(binding);
		return index !== -1
			&& node.params.slice(index + 1).every(parameter => canFollowDefaultParameter(parameter))
			&& !(node.body.type === 'BlockStatement' && hasUseStrictDirective(node.body.body, context))
			&& !(isTypeScriptParser && node.parent.kind === 'set');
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

	const canAutofixParameter = (binding, declaredType, checker) => {
		const {parent: node} = binding;
		// A default can make a required parameter optional, including in JavaScript with JSDoc.
		const parameter = sourceCode.parserServices.esTreeNodeToTSNodeMap.get(binding).parent;
		// Removing the optional marker can change a generic call's inferred type.
		if (!checker.isOptionalParameter(parameter) || isContextuallyTypedCallback(node, checker)) {
			return false;
		}

		// A required rest tuple element can turn an optional parameter into a required one in the emitted declaration.
		const lastParameter = node.params.at(-1);
		if (lastParameter.type === 'RestElement') {
			const restType = sourceCode.parserServices.getTypeAtLocation(lastParameter);
			if (checker.isTupleType(restType) && restType.target.minLength > 0) {
				return false;
			}
		}

		// Returning a comparison of the defaulted parameter can turn an inferred boolean return type into a type predicate.
		if (node.returnType || declaredType === checker.getBooleanType()) {
			return true;
		}

		const signature = checker.getSignatureFromDeclaration(parameter.parent);
		return Boolean(signature) && signature.getReturnType() !== checker.getBooleanType();
	};

	const canAutofixBinding = (variable, expression, declaredType, checker) => {
		const [{name: binding, node, type}] = variable.defs;
		// ESLint's scope analysis cannot see `typeof binding` in JSDoc. A default can narrow that type.
		if (!isTypeScriptSource(binding, context) && sourceCode.getCommentsInside(variable.scope.block).some(comment =>
			comment.type === 'Block'
			&& comment.value.startsWith('*')
			&& comment.value.matchAll(/\btypeof\s+([\p{ID_Continue}\p{Join_Control}$]+)/gv).some(([, name]) => name === binding.name),
		)) {
			return false;
		}

		if (type === 'Parameter' && binding.parent === node) {
			return canAutofixParameter(binding, declaredType, checker);
		}

		const pattern = getDestructuringPattern(binding, context, checker);
		if (!pattern) {
			return false;
		}

		// Other files can read a script's global binding without applying the fallback.
		if (type === 'Variable' && node.parent.parent.type === 'Program' && isTypeScriptGlobalScript()) {
			return false;
		}

		// An annotation fixes the type of the outer initializer. A default can otherwise narrow its inferred type or make a required property optional.
		// An `if` guard has no result type to compare against the union inferred for a destructuring default.
		const initializer = pattern.parent.type === 'AssignmentPattern' ? pattern.parent.right : pattern.parent.init;
		return Boolean(pattern.typeAnnotation) || (expression.type !== 'IfStatement' && (!initializer || hasIndependentInitializerType(initializer, sourceCode)));
	};

	const isEarlierBinding = (definition, target, fallback) => {
		if (sourceCode.getRange(definition.name)[0] >= sourceCode.getRange(target.name)[0]) {
			return false;
		}

		return definition.type === 'Parameter'
			|| (definition.type === 'Variable' && definition.node === target.node)
			|| (fallback.parent.type === 'MemberExpression' && ['ClassName', 'TSEnumName'].includes(definition.type));
	};

	const getFallbackDefinition = (fallback, variable) => {
		const fallbackVariable = getReferencedVariable(fallback, sourceCode);
		if (
			fallbackVariable?.defs.length !== 1
			|| getReferencesAfterInitialization(fallbackVariable).some(reference => !isReadOnlyReference(reference))
			|| findVariable(variable.scope, fallback.name) !== fallbackVariable
		) {
			return;
		}

		const [definition] = fallbackVariable.defs;
		if (isEagerImport(definition)) {
			return definition;
		}

		const [target] = variable.defs;
		if (isEarlierBinding(definition, target, fallback)) {
			// Direct eval in an enclosing scope can also reassign the binding.
			return hasDirectEval(fallbackVariable.scope.block, context) ? undefined : definition;
		}

		// Module functions are hoisted. Parameter defaults cannot see functions declared in the body.
		if (
			definition.node.type === 'FunctionDeclaration'
			&& fallbackVariable.scope.type === 'module'
			&& definition.node !== target.node
			&& !isTypeScriptGlobalScript()
			&& !hasDirectEval(fallbackVariable.scope.block, context)
		) {
			return definition;
		}

		// Parameter defaults cannot see declarations in the function body. Only accept constants initialized before the target.
		if (definition.parent?.kind === 'const' && sourceCode.getRange(definition.node)[1] <= sourceCode.getRange(target.node)[0]) {
			return definition;
		}
	};

	const isImmediateRead = (root, expression, variable) => {
		const [{type, node, name}] = variable.defs;
		// Later properties can run initializers, and even the last array element can be followed by iterator cleanup.
		let parameter = name;
		if (name.parent.type === 'Property') {
			const pattern = name.parent.parent;
			const laterProperties = pattern.properties.slice(pattern.properties.indexOf(name.parent) + 1);
			if (!hasOnlySimpleBindings(laterProperties, sourceCode)) {
				return false;
			}

			parameter = pattern.parent.type === 'AssignmentPattern' ? pattern.parent : pattern;
		}

		if (
			type !== 'Parameter'
			|| parameter.parent !== node
			|| node.params.slice(node.params.indexOf(parameter) + 1).some(parameter => !isSimpleBinding(parameter, sourceCode))
			// A generator reads its parameters when called, but its body can run much later.
			|| node.generator
		) {
			return false;
		}

		if (root.type === 'ThisExpression' && isTypeScriptParser) {
			// TypeScript cannot infer an object method's contextual `this` in a parameter initializer.
			const binding = getClassOrExplicitThisBinding(root);
			if (!binding) {
				return false;
			}

			// Even in a class, a JSDoc `@this` type only applies inside the method body.
			if (
				isFunction(binding)
				&& !isTypeScriptSource(binding, context)
				&& withTypeInformation(binding, context, ({type}) => type.getCallSignatures().some(signature => signature.thisParameter))
			) {
				return false;
			}
		}

		// TypeScript can emit field initializers between parameter defaults and the first constructor statement. We don't analyze initializers added by decorators.
		if (node.parent.kind === 'constructor' && (root.type === 'ThisExpression' || node.parent.parent.body.some(element => isInstanceFieldWithInitializer(element)))) {
			return false;
		}

		let current = unwrapChainAndTypeScriptExpression(node.body);
		while (current && current !== expression) {
			current = unwrapChainAndTypeScriptExpression(getNextImmediateExpression(current, sourceCode));
		}

		return current === expression;
	};

	const getDefaultValueDeclaration = (fallback, expression, variable) => {
		if (isGlobalNumericConstant(fallback, context)) {
			return fallback;
		}

		// Skip spreads, calls, and dynamic keys or values inside literals. Moving them can change when they run or which names they see.
		if (isLiteralValue(fallback)) {
			// A non-empty object literal on a plain parameter would violate `no-object-as-default-parameter`.
			const literal = unwrapTypeScriptExpression(fallback);
			if (literal.type === 'ObjectExpression' && literal.properties.length > 0 && isFunction(variable.defs[0].name.parent)) {
				return;
			}

			const canMove = getPrimitiveLiteralValue(literal) !== undefined || isReadAtMostOnce(expression, variable);
			return canMove ? fallback : undefined;
		}

		// Even a const object's properties can change. Never move a call or a dynamic key into the parameter list.
		const root = getReferenceRoot(fallback);
		if (root.type !== 'ThisExpression') {
			// Moving a script's `await` identifier into an async function can produce invalid syntax.
			if (root.type !== 'Identifier' || root.name === 'await') {
				return;
			}

			const definition = getFallbackDefinition(root, variable);
			if (!definition) {
				return;
			}

			// Imports are live bindings. The exporting module can change the value before a later read.
			if (root === fallback && definition.type !== 'ImportBinding') {
				return definition.name;
			}
		}

		return isImmediateRead(root, expression, variable) ? fallback : undefined;
	};

	const getDefaultValueAction = (variable, defaultValue, expression) => {
		const defaultValueDeclaration = getDefaultValueDeclaration(defaultValue, expression, variable);
		// Direct eval can read the original value without a visible reference.
		if (!defaultValueDeclaration || hasDirectEval(variable.scope.block, context)) {
			return 'skip';
		}

		const [{name: binding}] = variable.defs;
		return withTypeInformation(
			binding.typeAnnotation?.typeAnnotation ?? binding,
			context,
			({type: declaredType, checker}) => {
				const defaultValueType = sourceCode.parserServices.getTypeAtLocation(defaultValueDeclaration);
				const bindingType = sourceCode.parserServices.getTypeAtLocation(binding);
				// Defaults can narrow inferred signatures when a binding or fallback has type any or unknown.
				if ([bindingType, defaultValueType].some(type => isUnknownType(type))) {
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
				const bindingConstraintTypes = getUnionMembers(checker.getBaseConstraintOfType(bindingType) ?? bindingType);
				const isLogicalOr = ['||', '||='].includes(expression.operator);
				const possibleTypes = [...bindingTypes, ...bindingConstraintTypes];
				if (isLogicalOr && canChangeFalsyValue(possibleTypes, defaultValueDeclaration, defaultValueType, checker)) {
					return 'skip';
				}

				// A nullable fallback can keep null in the result type even though it replaces the binding's null.
				const nullFallback = defaultValueType.intrinsicName === 'null' ? defaultValueDeclaration : undefined;
				if (!isUndefinedGuard(expression) && !nullFallback && possibleTypes.some(member => member.intrinsicName === 'null')) {
					return 'skip';
				}

				// A strict undefined check already has the semantics of a default. The assignment alone only describes the missing-value branch.
				const expressionType = expression.type === 'IfStatement' ? bindingType : sourceCode.parserServices.getTypeAtLocation(expression);
				if (!isFunction(binding.parent) && canWidenDestructuredType(bindingTypes, expressionType, checker)) {
					return 'skip';
				}

				// A declaration default cannot rely on type narrowing at a fallback read.
				const expressionTypes = getUnionMembers(expressionType);
				const targetTypes = [declaredType, sourceCode.parserServices.getTypeAtLocation(defaultValue), expressionType];
				const compatible = targetTypes.every(type => checker.isTypeAssignableTo(defaultValueType, type))
					// A default retains every member except undefined. TypeScript can reduce a fallback to a wider type with a different call signature, even when the types are mutually assignable.
					&& bindingTypes.every(member => member.intrinsicName === 'undefined' || expressionTypes.includes(member));
				if (!compatible) {
					return 'skip';
				}

				if (
					!canAutofixBindingType(binding, bindingTypes, expressionTypes)
					|| !canAutofixBinding(variable, expression, declaredType, checker)
					|| !canAutofixNullishValues(bindingType, expression, nullFallback, checker)
					|| (isLogicalOr && bindingConstraintTypes.some(member => !canAutofixLogicalOr(member, checker)))
				) {
					return 'suggest';
				}

				return 'fix';
			},
		) ?? 'suggest';
	};

	const getDefaultableBinding = (variable, node) => {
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

		if (isDestructuring || (definition.type === 'Parameter' && canDefaultParameter(node, binding))) {
			return binding;
		}
	};

	const getDefaultReadProblem = (variable, node) => {
		const binding = getDefaultableBinding(variable, node);
		if (!binding) {
			return;
		}

		// Keep local declarations and parameter names so defaults cannot capture outer variables.
		// The binding must only be referenced through fallback expressions.
		const reads = getFallbackReads(variable, context);
		if (!reads?.every(({expression}) => canReplaceFallbackRead(expression, context))) {
			return;
		}

		const actions = reads.map(({expression, defaultValue}) => getDefaultValueAction(variable, defaultValue, expression));
		if (actions.includes('skip')) {
			return;
		}

		// Replacing multiple reads can introduce new control-flow narrowing.
		const canAutofix = actions.length === 1 && actions[0] === 'fix';
		const suggestion = isUndefinedGuard(reads[0].expression) ? MESSAGE_ID_SUGGEST_GUARD : MESSAGE_ID_SUGGEST_DECLARATION;
		return {
			node: binding,
			messageId: binding.parent === node ? MESSAGE_ID_PARAMETER_FALLBACK : MESSAGE_ID_DESTRUCTURING_FALLBACK,
			...getEdit(canAutofix, suggestion, function * (fixer, {abort}) {
				if (reads.some(({expression}) => sourceCode.getCommentsInside(expression).length > 0)) {
					return abort();
				}

				yield fixDefaultBinding(fixer, binding, reads[0].defaultValue);
				for (const {identifier, expression} of reads) {
					if (!isParenthesized(expression, context)) {
						yield fixSpaceAroundKeyword(fixer, expression, context);
					}

					// Removing `as const` can turn the next statement or class member into a call, property access, or tagged template.
					const needsSeparator = (expression.alternate ?? expression.right).type === 'TSAsExpression'
						&& ['(', '[', '`'].includes(sourceCode.getTokenAfter(expression)?.value[0]);
					yield fixer.replaceText(expression, sourceCode.getText(identifier) + (needsSeparator ? ';' : ''));
				}
			}),
		};
	};

	const getDefaultParameterProblem = (node, reference, defaultValue) => {
		const {parent: block} = node;
		const currentFunction = block.parent;

		if (
			!defaultValue
			|| block.type !== 'BlockStatement'
			|| !isFunction(currentFunction)
		) {
			return;
		}

		const variable = getReferencedVariable(reference, sourceCode);

		// Skip unresolved variables. See https://github.com/sindresorhus/eslint-plugin-unicorn/issues/1122
		/* node:coverage ignore next 3 */
		if (!variable) {
			return;
		}

		const binding = getDefaultableBinding(variable, currentFunction);
		if (!binding) {
			return;
		}

		// Don't move the assignment past an earlier reference or a call that could have side effects.
		const references = getReferencesAfterInitialization(variable);
		if (references[0].identifier !== reference) {
			return;
		}

		// The number of references in the assignment varies. Only count uses after the statement.
		const end = sourceCode.getRange(node)[1];
		const remaining = references.filter(({identifier}) => sourceCode.getRange(identifier)[0] >= end);
		// A default can remove undefined from the binding's type and invalidate later writes.
		if (isTypeScriptParser && remaining.some(reference => !isReadOnlyReference(reference))) {
			return;
		}

		const expression = node.type === 'IfStatement' ? node : defaultValue.parent;
		const action = getDefaultValueAction(variable, defaultValue, expression);
		if (action === 'skip') {
			return;
		}

		// Removing the only use can leave an unused parameter. A default can change narrowing across multiple reads or inside a closure.
		// An earlier return can also expose a hoisted closure before the assignment executes.
		const isCaptured = remaining.some(reference => reference.from.variableScope !== variable.scope);
		const canAutofix = action === 'fix' && remaining.length === 1 && !isCaptured;
		if (!canAutofix) {
			const precedingStatements = block.body.slice(0, block.body.indexOf(node));
			if (
				(isCaptured && precedingStatements.length > 0)
				|| precedingStatements.some(statement => containsNode(statement, context, isCallLikeExpression, isFunction))
			) {
				return;
			}
		}

		const isDestructuring = binding.parent !== currentFunction;
		const suggestion = isDestructuring ? MESSAGE_ID_SUGGEST_DECLARATION : MESSAGE_ID_SUGGEST;
		return {
			node,
			messageId: isDestructuring ? MESSAGE_ID_DESTRUCTURING_ASSIGNMENT : MESSAGE_ID,
			...getEdit(canAutofix, isUndefinedGuard(expression) ? MESSAGE_ID_SUGGEST_GUARD : suggestion, function * (fixer, {abort}) {
				if (sourceCode.getCommentsInside(node).length > 0) {
					return abort();
				}

				yield fixDefaultBinding(fixer, binding, defaultValue);
				yield fixDefaultExpression(fixer, context, node);
			}),
		};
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
			return getDefaultParameterProblem(node.parent, node.left, getAssignmentDefaultValue(node, context));
		}
	});

	context.on('IfStatement', node => {
		const comparison = getUndefinedComparison(node.test, context);
		if (node.alternate || !comparison || comparison.negated) {
			return;
		}

		const assignment = getOnlyExpression(node.consequent);
		if (assignment?.operator === '=' && isSameIdentifier(comparison.identifier, assignment.left)) {
			return getDefaultParameterProblem(node, comparison.identifier, assignment.right);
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
					description: 'Whether to check fallback reads of parameters and destructured variables.',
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
			[MESSAGE_ID_SUGGEST_GUARD]: 'Move the default value to the declaration.',
		},
		languages: [
			'js/js',
		],
	},
};

export default config;
