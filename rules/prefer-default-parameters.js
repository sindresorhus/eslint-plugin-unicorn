import {findVariable, isArrowToken} from '@eslint-community/eslint-utils';
import {
	functionTypes,
	hasUseStrictDirective,
	isCallOrNewExpression,
	isFunction,
	isMemberExpression,
	isRepeatedLoopPart,
	isUndefined,
} from './ast/index.js';
import {fixSpaceAroundKeyword, removeStatement} from './fix/index.js';
import hasDirectEval from './shared/has-direct-eval.js';
import {
	containsNode,
	getEvaluatedChildNodes,
	getOnlyExpression,
	getOutermostTypeScriptExpression,
	getPrimitiveLiteralValue,
	hasWriteAfterInitialization,
	isFirstTokenOfExpressionStatement,
	isGlobalIdentifier,
	isLiteralPropertyKey,
	isLiteralValue,
	isParenthesized,
	isSameIdentifier,
	isTemplateLiteralType,
	isTypeScriptSource,
	isUniqueSymbolType,
	isUnknownType,
	needsSemicolon,
	unwrapChainAndTypeScriptExpression,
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

// Defaults retain falsy values that logical OR can replace with a different value.
const canChangeFalsyValue = (types, defaultValueType, checker) => {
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
			&& !checker.isTypeAssignableTo(defaultValueType, falsyType),
		),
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
const canAutofixNullishValues = (bindingType, preservesNull, checker) => {
	const nonNullType = checker.getUnionType([checker.getNonNullableType(checker.getUnknownType()), checker.getUndefinedType()]);
	return !checker.isTypeAssignableTo(checker.getNullType(), nonNullType)
		&& (preservesNull || checker.isTypeAssignableTo(bindingType, nonNullType));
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

const isFallbackExpression = node => node.type === 'LogicalExpression' && (node.operator === '||' || node.operator === '??');

const isSameFallback = (left, right) => {
	if (left.type === 'Identifier') {
		return isSameIdentifier(left, right);
	}

	const value = getPrimitiveLiteralValue(left);
	return value !== undefined && Object.is(value, getPrimitiveLiteralValue(right));
};

const getDefaultValue = ({left, right, operator}) => {
	if (left.type !== 'Identifier') {
		return;
	}

	if (operator === '||=' || operator === '??=') {
		return right;
	}

	// Skip assignments that read a different identifier.
	if (operator === '=' && isFallbackExpression(right) && isSameIdentifier(left, right.left)) {
		return right.right;
	}
};

// Call-like expressions that may have side effects before the assignment.
const callLikeExpressionTypes = new Set([
	'CallExpression',
	'NewExpression',
	'ImportExpression',
	'TaggedTemplateExpression',
]);

const isCallLikeExpression = node => callLikeExpressionTypes.has(node.type);

// A default on the whole parameter, as in `({items} = {})`, also creates initialization references for the destructured bindings.
const getReferencesAfterInitialization = variable => variable.references.filter(reference => !reference.init);

const hasSingleReadAfterAssignment = (references, assignment, scope) => {
	// Removing the only use can leave an unused parameter. Both `x = x ?? value` and an explicit undefined check consume two references.
	const remaining = references.slice(assignment.operator === '=' ? 2 : 1);
	// A default can change narrowing across multiple reads or inside a closure, and invalidate later writes.
	return remaining.length === 1 && remaining[0].isReadOnly() && remaining[0].from.variableScope === scope;
};

// Match ESLint's `default-param-last`. Only required parameters must come before a default.
const canFollowDefaultParameter = node => {
	const parameter = node.type === 'TSParameterProperty' ? node.parameter : node;
	return parameter.optional || parameter.type === 'AssignmentPattern' || parameter.type === 'RestElement';
};

// Later initializers and destructuring can mutate an object before the original property read.
const canMovePropertyReadBefore = parameter => parameter.type === 'Identifier'
	|| (parameter.type === 'RestElement' && parameter.argument.type === 'Identifier')
	|| (parameter.type === 'AssignmentPattern' && parameter.left.type === 'Identifier' && isLiteralValue(parameter.right));

// Only move property reads that run before other statements, guards, or earlier arguments can affect them.
// These nodes always evaluate their first child. An await evaluates its operand before suspending.
const firstChildEvaluatedImmediately = new Set([
	'ArrayExpression',
	'AwaitExpression',
	'BinaryExpression',
	'BlockStatement',
	'ConditionalExpression',
	'ExpressionStatement',
	'IfStatement',
	'LogicalExpression',
	'MemberExpression',
	'ObjectExpression',
	'Property',
	'ReturnStatement',
	'SequenceExpression',
	'SpreadElement',
	'SwitchStatement',
	'ThrowStatement',
	'UnaryExpression',
]);

const getFirstOperand = (node, sourceCode) => {
	if (firstChildEvaluatedImmediately.has(node.type)) {
		return getEvaluatedChildNodes(node, sourceCode.visitorKeys).next().value;
	}

	if (isCallOrNewExpression(node)) {
		// A direct call always evaluates its first argument. An optional call may skip it.
		return !node.optional && node.callee.type === 'Identifier' ? node.arguments[0] : node.callee;
	}

	if (node.type === 'TemplateLiteral') {
		return node.expressions[0];
	}

	// Skip conditional assignments and targets that can run code before the right side.
	if (node.type === 'AssignmentExpression' && node.operator === '=') {
		const {left} = node;
		if (left.type === 'Identifier' || (isMemberExpression(left, {computed: false}) && left.object.type === 'ThisExpression')) {
			return node.right;
		}
	}

	if (node.type === 'VariableDeclaration') {
		return node.declarations[0].init;
	}

	// Only the initializer runs once. The test and update can observe later changes.
	if (node.type === 'ForStatement') {
		return node.init;
	}

	if (node.type === 'ForOfStatement' || node.type === 'ForInStatement') {
		return node.right;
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

	const canAutofixParameter = (binding, declaredType, checker) => {
		const {parent: node} = binding;
		// A default can make a required parameter optional, including in JavaScript with JSDoc.
		const parameter = sourceCode.parserServices.esTreeNodeToTSNodeMap.get(binding).parent;
		if (!checker.isOptionalParameter(parameter)) {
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

	const canAutofixBinding = (variable, declaredType, checker) => {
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

		// A default on a discriminant can prevent TypeScript from narrowing the other properties, including in nested patterns.
		for (let pattern = binding.parent; pattern !== node; pattern = pattern.parent) {
			if (pattern.type === 'ObjectPattern' || pattern.type === 'ArrayPattern') {
				const patternType = sourceCode.parserServices.getTypeAtLocation(pattern);
				if ((checker.getBaseConstraintOfType(patternType) ?? patternType).isUnion()) {
					return false;
				}
			}

			// A default in an inferred parameter pattern can make a required property optional.
			if (pattern.parent === node && pattern.type === 'AssignmentPattern' && !pattern.left.typeAnnotation) {
				return false;
			}
		}

		// Other files can read a script's global binding without applying the fallback.
		return type === 'Parameter' || node.parent.parent.type !== 'Program' || Boolean(sourceCode.parserServices.getSymbolAtLocation?.(node.parent.parent));
	};

	const getEarlierBinding = (fallback, variable) => {
		if (fallback.type !== 'Identifier') {
			return;
		}

		const fallbackVariable = findVariable(sourceCode.getScope(fallback), fallback);
		if (
			fallbackVariable?.defs.length !== 1
			|| hasWriteAfterInitialization(fallbackVariable)
			|| findVariable(variable.scope, fallback.name) !== fallbackVariable
		) {
			return;
		}

		const [definition] = fallbackVariable.defs;
		const [target] = variable.defs;
		if (definition.type === 'Parameter' || (definition.type === 'Variable' && definition.node === target.node)) {
			// Direct eval in an enclosing function can also reassign its parameter.
			const earlier = sourceCode.getRange(definition.name)[0] < sourceCode.getRange(target.name)[0]
				&& !hasDirectEval(fallbackVariable.scope.block, context);
			return earlier ? definition.name : undefined;
		}

		// Parameter defaults cannot see declarations in the function body. Only accept constants initialized before the target.
		if (definition.parent?.kind === 'const' && sourceCode.getRange(definition.node)[1] <= sourceCode.getRange(target.node)[0]) {
			return definition.name;
		}
	};

	const isImmediateFallback = (fallback, expression, variable) => {
		const [{type, node, name}] = variable.defs;
		if (
			type !== 'Parameter'
			|| name.parent !== node
			|| node.params.slice(node.params.indexOf(name) + 1).some(parameter => !canMovePropertyReadBefore(parameter))
			// A generator reads its parameters when called, but its body can run much later.
			|| node.generator
		) {
			return false;
		}

		// Even a const object's properties can change. Never move a call or a dynamic key into the parameter list.
		let member = fallback.type === 'ChainExpression' ? fallback.expression : fallback;
		while (isMemberExpression(member)) {
			if (member.computed && !isLiteralPropertyKey(member.property)) {
				return false;
			}

			member = member.object;
		}

		// TypeScript can emit field initializers between parameter defaults and the first constructor statement. We don't analyze initializers added by decorators.
		if (node.parent.kind === 'constructor' && (member.type === 'ThisExpression' || node.parent.parent.body.some(element => isInstanceFieldWithInitializer(element)))) {
			return false;
		}

		if (member.type !== 'ThisExpression' && !getEarlierBinding(member, variable)) {
			return false;
		}

		let current = unwrapChainAndTypeScriptExpression(node.body);
		while (current && current !== expression) {
			current = unwrapChainAndTypeScriptExpression(getFirstOperand(current, sourceCode));
		}

		return current === expression;
	};

	const getDefaultValueDeclaration = (fallback, expression, variable) => {
		if (fallback.type === 'Identifier') {
			return getEarlierBinding(fallback, variable);
		}

		// Skip spreads, calls, and dynamic keys or values inside literals. Moving them can change when they run or which names they see.
		if (!isLiteralValue(fallback)) {
			return isImmediateFallback(fallback, expression, variable) ? fallback : undefined;
		}

		if (expression.type === 'AssignmentExpression' || getPrimitiveLiteralValue(fallback) !== undefined || isReadAtMostOnce(expression, variable)) {
			return fallback;
		}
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

				const bindingTypes = getUnionMembers(bindingType);
				const bindingConstraintTypes = getUnionMembers(checker.getBaseConstraintOfType(bindingType) ?? bindingType);
				const isLogicalOr = ['||', '||='].includes(defaultValue.parent.operator);
				const possibleTypes = [...bindingTypes, ...bindingConstraintTypes];
				if (isLogicalOr && canChangeFalsyValue(possibleTypes, defaultValueType, checker)) {
					return 'skip';
				}

				// A nullable fallback can keep null in the result type even though it replaces the binding's null.
				const isGuard = expression.type === 'IfStatement';
				const preservesNull = isGuard || defaultValueType.intrinsicName === 'null';
				if (!preservesNull && possibleTypes.some(member => member.intrinsicName === 'null')) {
					return 'skip';
				}

				// A strict undefined check already has the semantics of a default. The assignment alone only describes the missing-value branch.
				const expressionType = isGuard ? bindingType : sourceCode.parserServices.getTypeAtLocation(expression);
				if (!isFunction(binding.parent) && canWidenDestructuredType(bindingTypes, expressionType, checker)) {
					return 'skip';
				}

				// A declaration default cannot rely on type narrowing at a fallback read.
				const expressionTypes = getUnionMembers(expressionType);
				const compatible = checker.isTypeAssignableTo(defaultValueType, declaredType)
					&& checker.isTypeAssignableTo(defaultValueType, sourceCode.parserServices.getTypeAtLocation(defaultValue))
					&& checker.isTypeAssignableTo(defaultValueType, expressionType)
					// A default retains every member except undefined. TypeScript can reduce a fallback to a wider type with a different call signature, even when the types are mutually assignable.
					&& bindingTypes.every(member => member.intrinsicName === 'undefined' || expressionTypes.includes(member));
				if (!compatible) {
					return 'skip';
				}

				if (
					// A fallback can add a distinct type, such as a readonly object from `as const`.
					expressionTypes.some(member => !bindingTypes.includes(member))
					|| !canAutofixBinding(variable, declaredType, checker)
					|| !canAutofixNullishValues(bindingType, preservesNull, checker)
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

		const references = getReferencesAfterInitialization(variable);
		if (references.length === 0 || references.some(reference => !reference.isReadOnly())) {
			return;
		}

		// Keep local declarations and parameter names so defaults cannot capture outer variables.
		// The binding must only be referenced through fallback expressions.
		const expressions = references.map(reference => reference.identifier.parent);
		const [firstExpression] = expressions;
		if (expressions.some((expression, index) =>
			!isFallbackExpression(expression)
			|| expression.left !== references[index].identifier
			|| expression.operator !== firstExpression.operator
			// Deleting a bare identifier is a syntax error in strict mode.
			|| getOutermostTypeScriptExpression(expression).parent.operator === 'delete'
			|| (index > 0 && !isSameFallback(expression.right, firstExpression.right)),
		)) {
			return;
		}

		const actions = expressions.map(expression => getDefaultValueAction(variable, expression.right, expression));
		if (actions.includes('skip')) {
			return;
		}

		// Replacing multiple reads can introduce new control-flow narrowing.
		const canAutofix = actions.length === 1 && actions[0] === 'fix';
		return {
			node: binding,
			messageId: binding.parent === node ? MESSAGE_ID_PARAMETER_FALLBACK : MESSAGE_ID_DESTRUCTURING_FALLBACK,
			...getEdit(canAutofix, MESSAGE_ID_SUGGEST_DECLARATION, function * (fixer, {abort}) {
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
			}),
		};
	};

	const getDefaultParameterProblem = (node, assignment) => {
		const {parent: block} = node;
		const currentFunction = block.parent;
		const isGuard = node.type === 'IfStatement';
		const defaultValue = isGuard ? assignment.right : getDefaultValue(assignment);

		if (
			!defaultValue
			|| block.type !== 'BlockStatement'
			|| !isFunction(currentFunction)
		) {
			return;
		}

		const reference = isGuard ? node.test.left : assignment.left;
		const variable = findVariable(sourceCode.getScope(node), reference);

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
		const precedingStatements = block.body.slice(0, block.body.indexOf(node));
		if (references[0].identifier !== reference || precedingStatements.some(statement => containsNode(statement, context, isCallLikeExpression, isFunction))) {
			return;
		}

		const action = getDefaultValueAction(variable, defaultValue, isGuard ? node : assignment);
		if (action === 'skip') {
			return;
		}

		const canAutofix = action === 'fix' && hasSingleReadAfterAssignment(references, assignment, variable.scope);
		const isDestructuring = binding.parent !== currentFunction;
		const suggestion = isDestructuring ? MESSAGE_ID_SUGGEST_DECLARATION : MESSAGE_ID_SUGGEST;
		return {
			node,
			messageId: isDestructuring ? MESSAGE_ID_DESTRUCTURING_ASSIGNMENT : MESSAGE_ID,
			...getEdit(canAutofix, isGuard ? MESSAGE_ID_SUGGEST_GUARD : suggestion, function * (fixer, {abort}) {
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
		if (node.parent.type === 'ExpressionStatement' && node.parent.expression === node) {
			return getDefaultParameterProblem(node.parent, node);
		}
	});

	context.on('IfStatement', node => {
		const {test, consequent, alternate} = node;
		// Only a strict check against the global `undefined` preserves null and every other falsy value.
		if (alternate || test.operator !== '===' || !isUndefined(test.right) || !isGlobalIdentifier(test.right, context)) {
			return;
		}

		const assignment = getOnlyExpression(consequent);
		if (assignment?.operator === '=' && isSameIdentifier(test.left, assignment.left)) {
			return getDefaultParameterProblem(node, assignment);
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
