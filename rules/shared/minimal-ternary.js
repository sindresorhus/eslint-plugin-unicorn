import {getPropertyName, hasSideEffect} from '@eslint-community/eslint-utils';
import {getStaticStringValue, isFunction} from '../ast/index.js';
import {
	containsNode,
	getConditionalExpressionChildText,
	getEvaluatedChildNodes,
	getParenthesizedText,
	getTokenStore,
	hasOptionalChainElement,
	hasSameTypeArguments,
	hasTypeArguments,
	isConstEnumReference,
	isParenthesized,
	isSameReference,
	isSameTokens,
	isTypeScriptFile,
	isValueNotUsable,
	unwrapTypeScriptExpression,
	withTypeInformation,
} from '../utils/index.js';

const safeSharedExpressionTypes = new Set([
	'Identifier',
	'Literal',
	'Super',
	'ThisExpression',
]);

function getExpressionTokens(node, context) {
	// JSX text entities and literal whitespace can produce different rendered text even when their decoded token values match.
	const tokens = getTokenStore(context, node).getTokens(node).map(token => token.type === 'JSXText'
		? {...token, value: context.sourceCode.getText(token)}
		: token);
	if (node.type === 'ObjectExpression' && tokens.at(-2)?.value === ',') {
		return [...tokens.slice(0, -2), tokens.at(-1)];
	}

	return tokens;
}

function isSameExpression(left, right, context) {
	const leftStringValue = getStaticStringValue(left);
	if (leftStringValue !== undefined) {
		return leftStringValue === getStaticStringValue(right);
	}

	const {sourceCode} = context;
	if (sourceCode.getText(left) === sourceCode.getText(right)) {
		return true;
	}

	if (
		left.type === 'MemberExpression'
		&& right.type === 'MemberExpression'
		&& left.computed === right.computed
		&& left.optional === right.optional
		&& isSameExpression(left.property, right.property, context)
	) {
		return isSameExpression(left.object, right.object, context);
	}

	const isFunctionOrClass = node => isFunction(node) || node.type === 'ClassExpression';
	// Line breaks can change behavior inside statement bodies through automatic semicolon insertion.
	return isSameTokens(getExpressionTokens(left, context), getExpressionTokens(right, context))
		&& !containsNode(left, context, isFunctionOrClass)
		&& !containsNode(right, context, isFunctionOrClass);
}

function isSafeSharedExpression(node) {
	return safeSharedExpressionTypes.has(node.type) || getStaticStringValue(node) !== undefined;
}

function isSafeSharedAccess(node) {
	return isSafeSharedExpression(node)
		|| (node.type === 'MemberExpression'
			&& isSafeSharedAccess(node.object)
			&& (!node.computed || isSafeSharedExpression(node.property)));
}

function getStaticPropertyName(node, context) {
	const propertyName = getPropertyName(node, context.sourceCode.getScope(node));

	return propertyName === null ? undefined : propertyName;
}

function isDifferentIdentifier(left, right) {
	return left.type === 'Identifier'
		&& right.type === 'Identifier'
		&& left.name !== right.name;
}

function hasSameObjectWithDifferentStaticProperty(left, right, context) {
	if (
		left.type !== 'MemberExpression'
		|| right.type !== 'MemberExpression'
		|| hasOptionalChainElement(left)
		|| hasOptionalChainElement(right)
		|| !isSafeSharedAccess(left.object)
		|| !isSameExpression(left.object, right.object, context)
		// Computed access to a `const enum` member requires a string literal (TS2476).
		|| isConstEnumReference(left.object, context)
	) {
		return false;
	}

	const leftPropertyName = getStaticPropertyName(left, context);
	const rightPropertyName = getStaticPropertyName(right, context);

	return leftPropertyName !== undefined
		&& rightPropertyName !== undefined
		&& leftPropertyName !== rightPropertyName;
}

function hasSameStaticPropertyWithDifferentObject(left, right, context) {
	if (
		left.type !== 'MemberExpression'
		|| right.type !== 'MemberExpression'
		// Only an optional final access still short-circuits after the receiver moves into the ternary.
		|| (!left.optional && hasOptionalChainElement(left.object))
		|| (!right.optional && hasOptionalChainElement(right.object))
		|| left.object.type === 'Super'
		|| right.object.type === 'Super'
		// Wrapping either object in a ternary breaks `const enum` access (TS2475).
		|| isConstEnumReference(left.object, context)
		|| isConstEnumReference(right.object, context)
	) {
		return false;
	}

	const leftPropertyName = getStaticPropertyName(left, context);
	const rightPropertyName = getStaticPropertyName(right, context);

	return leftPropertyName !== undefined
		&& leftPropertyName === rightPropertyName
		&& !isSameExpression(left.object, right.object, context);
}

function hasMinimalCalleeDifference(left, right, context, {checkVaryingBase, checkComputedMemberAccess}) {
	// All callee-varying call cases push the ternary in front of the call (`(test ? a : b)()`), hiding the call site, so they are opt-in. `checkVaryingBase` covers plain identifiers and member access with a varying receiver and static property; `checkComputedMemberAccess` additionally produces computed member access (`obj[test ? 'a' : 'b'](…)`).
	return (checkVaryingBase && isDifferentIdentifier(left, right))
		|| (checkComputedMemberAccess && hasSameObjectWithDifferentStaticProperty(left, right, context))
		|| (checkVaryingBase && hasSameStaticPropertyWithDifferentObject(left, right, context));
}

function getMinimalDifferentItemIndex(leftItems, rightItems, context) {
	if (leftItems.length !== rightItems.length) {
		return;
	}

	let differentIndex;

	for (const [index, leftItem] of leftItems.entries()) {
		const rightItem = rightItems[index];

		if (isSameExpression(leftItem, rightItem, context)) {
			continue;
		}

		if (
			differentIndex !== undefined
			|| leftItem.type === 'ConditionalExpression'
			|| rightItem.type === 'ConditionalExpression'
		) {
			return;
		}

		differentIndex = index;
	}

	return differentIndex;
}

function hasSameItems(leftItems, rightItems, context) {
	return leftItems.length === rightItems.length
		&& leftItems.every((leftItem, index) => isSameExpression(leftItem, rightItems[index], context));
}

function hasOneMinimalValueDifference(leftItems, rightItems, context) {
	const differentIndex = getMinimalDifferentItemIndex(leftItems, rightItems, context);

	// Only shared values before the varying value move ahead of the condition.
	return differentIndex !== undefined
		&& leftItems.slice(0, differentIndex).every(item => isSafeSharedAccess(item));
}

function isMinimalObjectExpression(left, right, context) {
	if (left.type !== 'ObjectExpression' || right.type !== 'ObjectExpression') {
		return false;
	}

	const isOrdinaryProperty = property => property.type === 'Property'
		&& !property.computed
		&& !property.method
		&& property.kind === 'init'
		&& (property.shorthand || getStaticPropertyName(property, context) !== '__proto__');

	return left.properties.length === right.properties.length
		&& left.properties.every(property => isOrdinaryProperty(property))
		&& right.properties.every(property => isOrdinaryProperty(property))
		&& left.properties.every((property, index) => getStaticPropertyName(property, context) === getStaticPropertyName(right.properties[index], context))
		&& hasOneMinimalValueDifference(
			left.properties.map(property => property.value),
			right.properties.map(property => property.value),
			context,
		);
}

function isMinimalArrayExpression(left, right, context) {
	return left.type === 'ArrayExpression'
		&& right.type === 'ArrayExpression'
		&& left.elements.every(element => element && element.type !== 'SpreadElement')
		&& right.elements.every(element => element && element.type !== 'SpreadElement')
		&& hasOneMinimalValueDifference(left.elements, right.elements, context);
}

function isMinimalNewExpression(left, right, context) {
	if (
		left.type !== 'NewExpression'
		|| right.type !== 'NewExpression'
		|| left.callee.type !== 'Identifier'
		|| right.callee.type !== 'Identifier'
		|| left.callee.name !== right.callee.name
		|| left.arguments.some(argument => argument.type === 'SpreadElement')
		|| right.arguments.some(argument => argument.type === 'SpreadElement')
	) {
		return false;
	}

	return hasSameTypeArguments(left, right, context)
		&& hasOneMinimalValueDifference(left.arguments, right.arguments, context);
}

function isMinimalCallExpression(left, right, context, options) {
	if (
		left.type !== 'CallExpression'
		|| right.type !== 'CallExpression'
		|| left.optional !== right.optional
	) {
		return false;
	}

	if (isSameExpression(left.callee, right.callee, context)) {
		return !left.optional
			&& !hasOptionalChainElement(left.callee)
			&& !hasOptionalChainElement(right.callee)
			&& isSafeSharedAccess(left.callee)
			&& left.arguments.every(argument => argument.type !== 'SpreadElement')
			&& right.arguments.every(argument => argument.type !== 'SpreadElement')
			&& getMinimalDifferentItemIndex(left.arguments, right.arguments, context) !== undefined;
	}

	if (!hasSameItems(left.arguments, right.arguments, context)) {
		return false;
	}

	if (left.optional) {
		// Both branches are chains, so compare the receiver access separately from the call.
		return options.checkVaryingBase
			&& left.callee.optional === right.callee.optional
			&& hasSameStaticPropertyWithDifferentObject(left.callee, right.callee, context);
	}

	return hasMinimalCalleeDifference(left.callee, right.callee, context, options);
}

function isPrivateBrandCheck(node) {
	return node.operator === 'in' && node.left.type === 'PrivateIdentifier';
}

function isMinimalBinaryExpression(left, right, context) {
	if (
		left.type !== 'BinaryExpression'
		|| right.type !== 'BinaryExpression'
		|| left.operator !== right.operator
		|| isPrivateBrandCheck(left)
		|| isPrivateBrandCheck(right)
	) {
		return false;
	}

	const isLeftSame = isSameExpression(left.left, right.left, context);
	const isRightSame = isSameExpression(left.right, right.right, context);

	if (isLeftSame === isRightSame) {
		return false;
	}

	return isRightSame || isSafeSharedAccess(left.left);
}

function hasSameObjectWithDifferentDynamicKey(left, right, context) {
	if (
		left.type !== 'MemberExpression'
		|| right.type !== 'MemberExpression'
		// Non-computed access can't be a dynamic key, and the `computed` guard also excludes private fields (`obj.#a`), which have no static name but can't be made computed.
		|| !left.computed
		|| !right.computed
		|| hasOptionalChainElement(left)
		|| hasOptionalChainElement(right)
		|| !isSafeSharedAccess(left.object)
		|| !isSameExpression(left.object, right.object, context)
	) {
		return false;
	}

	// A statically known key (`obj[0]`, `obj['a']`) is treated as a static property, not a dynamic key.
	return getStaticPropertyName(left, context) === undefined
		&& getStaticPropertyName(right, context) === undefined
		&& !isSameExpression(left.property, right.property, context);
}

function isMinimalMemberExpression(left, right, context, {checkVaryingBase, checkComputedMemberAccess}) {
	// Dynamic computed-key swaps (`obj[a] : obj[b]`) are always reported: the access is already computed, so `obj[test ? a : b]` removes the duplication with no regression. Object swaps (`a.foo : b.foo`) are opt-in via `checkVaryingBase`: minimizing them moves the ternary into the base (`(test ? a : b).foo`), which wraps the receiver in a conditional and breaks TypeScript `const enum` access. Static property swaps (`obj.a : obj.b`) are opt-in via `checkComputedMemberAccess`, since minimizing them forces computed access in place of clearer property access.
	return hasSameObjectWithDifferentDynamicKey(left, right, context)
		|| (checkComputedMemberAccess && hasSameObjectWithDifferentStaticProperty(left, right, context))
		|| (checkVaryingBase && hasSameStaticPropertyWithDifferentObject(left, right, context));
}

/**
Return whether the expressions share a supported shape with one varying part.
*/
function isMinimalTernary(consequent, alternate, context, options) {
	if (consequent.type !== alternate.type) {
		return false;
	}

	return isMinimalCallExpression(consequent, alternate, context, options)
		|| isMinimalBinaryExpression(consequent, alternate, context)
		|| isMinimalMemberExpression(consequent, alternate, context, options)
		|| isMinimalObjectExpression(consequent, alternate, context)
		|| isMinimalArrayExpression(consequent, alternate, context)
		|| isMinimalNewExpression(consequent, alternate, context);
}

/**
Match the underlying expressions and determine whether the rule can autofix them.
*/
export function getMinimalTernary(consequent, alternate, context, options) {
	const left = consequent.type === 'ChainExpression' ? consequent.expression : consequent;
	const right = alternate.type === 'ChainExpression' ? alternate.expression : alternate;
	if (!isMinimalTernary(left, right, context, options)) {
		return;
	}

	const typeSafety = getTypeSafetyToMinimize(left, right, context);
	// Making a plain access optional can turn a thrown error into undefined.
	const hasMixedAccess = consequent.type !== alternate.type;
	return {
		consequent: left,
		alternate: right,
		typeSafety,
		canFix: !hasMixedAccess && (typeSafety ?? isSyntaxSafeToMinimize(left, right, context)),
	};
}

// Only known expression forms may move before the condition, since `hasSideEffect` does not detect every implicit call.
function isSafeToReorderExpression(node) {
	node = unwrapTypeScriptExpression(node);
	if (isSafeSharedExpression(node)) {
		return true;
	}

	switch (node.type) {
		case 'MemberExpression': {
			return isSafeToReorderExpression(node.object)
				&& (!node.computed || isSafeSharedExpression(node.property));
		}

		case 'ChainExpression': {
			return isSafeToReorderExpression(node.expression);
		}

		case 'UnaryExpression': {
			return ['!', 'typeof', 'void'].includes(node.operator)
				&& isSafeToReorderExpression(node.argument);
		}

		case 'BinaryExpression': {
			return ['===', '!=='].includes(node.operator)
				&& isSafeToReorderExpression(node.left)
				&& isSafeToReorderExpression(node.right);
		}

		case 'LogicalExpression': {
			return isSafeToReorderExpression(node.left) && isSafeToReorderExpression(node.right);
		}

		case 'ConditionalExpression': {
			return isSafeToReorderExpression(node.test)
				&& isSafeToReorderExpression(node.consequent)
				&& isSafeToReorderExpression(node.alternate);
		}

		default: {
			return false;
		}
	}
}

function canMoveBeforeCondition(node, context) {
	return isSafeToReorderExpression(node)
		&& !hasSideEffect(node, context.sourceCode);
}

function getExpressionItems(node) {
	return node.type === 'ObjectExpression' ? node.properties.map(property => property.value) : node.elements ?? node.arguments;
}

function canAffectCallControlFlow(node, signature, type, checker) {
	if (node.type !== 'CallExpression' || !signature) {
		return false;
	}

	const predicate = checker.getTypePredicateOfSignature(signature);
	// Exposing an assertion or never-returning call can change narrowing or reachability.
	const isAssertion = predicate?.kind === 2 || predicate?.kind === 3; // AssertsThis and AssertsIdentifier.
	if (isAssertion || type.intrinsicName === 'never') {
		return true;
	}

	// Boolean type predicates only affect code that uses the result.
	const {parent} = node;
	const expression = parent.type === 'ConditionalExpression' ? parent : node;
	return Boolean(predicate) && !isValueNotUsable(expression);
}

function isIndependentlyCheckedRestType(restType, checker) {
	if (!checker.isTupleType(restType)) {
		// TypeScript treats an any-typed rest parameter as any[].
		return checker.isArrayType(restType) || restType === checker.getAnyType();
	}

	// TypeScript checks fixed tuple elements and a trailing array rest element independently.
	const {elementFlags, fixedLength} = restType.target;
	return fixedLength === elementFlags.length
		|| (fixedLength === elementFlags.length - 1 && elementFlags.at(-1) === 4); // ElementFlags.Rest.
}

function canMinimizeRestCall(consequent, alternate, resolvedSignature, {checker, parserServices}) {
	const restDeclaration = resolvedSignature.declaration.parameters.at(-1);
	for (const call of [consequent, alternate]) {
		const calleeType = parserServices.getTypeAtLocation(call.callee);
		const isSuperCall = call.callee.type === 'Super';
		const isConstructorCall = call.type === 'NewExpression' || isSuperCall;
		const visibleSignatures = isConstructorCall ? calleeType.getConstructSignatures() : calleeType.getCallSignatures();
		// A combined argument may select another overload even if the original calls selected the same one.
		if (visibleSignatures.length !== 1) {
			return false;
		}

		// Use the visible signature before call-site inference. TypeScript specializes the base constructor before checking a super call.
		const signature = isSuperCall || hasTypeArguments(call) ? resolvedSignature : visibleSignatures[0];
		const restParameter = signature.parameters.at(-1);
		if (restParameter?.valueDeclaration !== restDeclaration || !isIndependentlyCheckedRestType(checker.getTypeOfSymbol(restParameter), checker)) {
			return false;
		}
	}

	return true;
}

// Moving the property outside the condition can lose narrowing of the property itself.
function hasPreservedPropertyTypes(left, right, context, checker) {
	const {parserServices} = context.sourceCode;
	const {noUncheckedIndexedAccess} = parserServices.program.getCompilerOptions();
	return [left, right].every(member => {
		const receiver = parserServices.getTypeAtLocation(member.object).getNonNullableType();
		const propertyName = getStaticPropertyName(member, context);
		const accessType = parserServices.getTypeAtLocation(member);

		// Index signatures omit the undefined that noUncheckedIndexedAccess adds to reads.
		if (noUncheckedIndexedAccess && !receiver.getProperty(propertyName) && !checker.isTypeAssignableTo(checker.getUndefinedType(), accessType)) {
			return false;
		}

		const propertyType = checker.getTypeOfPropertyOfType(receiver, propertyName);
		return !propertyType || checker.isTypeAssignableTo(propertyType, accessType);
	});
}

/**
Check whether factoring the branches preserves their types, or return undefined when type information is unavailable.
*/
function getTypeSafetyToMinimize(consequent, alternate, context) {
	return withTypeInformation(consequent, context, ({type, checker}) => {
		const {parserServices} = context.sourceCode;
		const areTypesCompatible = (left, right) => checker.isTypeAssignableTo(left, right)
			&& checker.isTypeAssignableTo(right, left);

		// An optional receiver can narrow a shared argument in one branch while the condition narrows it in the other.
		const isNarrowedReceiver = (branch, node) => branch.callee?.optional === true
			&& containsNode(branch.callee, context, member =>
				member.type === 'MemberExpression'
				&& member.optional
				&& isSameReference(member.object, node)
				&& !checker.isTypeAssignableTo(parserServices.getTypeAtLocation(member.object), parserServices.getTypeAtLocation(node)),
			);

		const hasCompatibleExpressionTypes = (left, right) => {
			if (
				isNarrowedReceiver(consequent, left)
				|| isNarrowedReceiver(alternate, right)
				|| !areTypesCompatible(parserServices.getTypeAtLocation(left), parserServices.getTypeAtLocation(right))
			) {
				return false;
			}

			if (getStaticStringValue(left) !== undefined && getStaticStringValue(right) !== undefined) {
				return true;
			}

			const rightChildren = [...getEvaluatedChildNodes(right, context.sourceCode.visitorKeys)];
			return [...getEvaluatedChildNodes(left, context.sourceCode.visitorKeys)].every((child, index) => hasCompatibleExpressionTypes(child, rightChildren[index]));
		};

		const hasCompatibleMemberReceivers = (left, right) => left.type !== 'MemberExpression'
			|| right.type !== 'MemberExpression'
			|| (isSameExpression(left.object, right.object, context)
				? hasCompatibleExpressionTypes(left.object, right.object)
				: hasPreservedPropertyTypes(left, right, context, checker));

		if (consequent.type === 'MemberExpression') {
			return hasCompatibleMemberReceivers(consequent, alternate);
		}

		const getExpressionParts = node => node.type === 'BinaryExpression' ? [node.left, node.right] : getExpressionItems(node);

		const alternateParts = getExpressionParts(alternate);
		// Shared expressions leave the branches, including descendants that may require narrowing even when their result types match.
		if (getExpressionParts(consequent).some((part, index) => isSameExpression(part, alternateParts[index], context) && !hasCompatibleExpressionTypes(part, alternateParts[index]))) {
			return false;
		}

		if (consequent.type === 'BinaryExpression') {
			return ['left', 'right'].every(key => {
				const consequentOperandType = checker.getBaseTypeOfLiteralType(parserServices.getTypeAtLocation(consequent[key]));
				const alternateOperandType = checker.getBaseTypeOfLiteralType(parserServices.getTypeAtLocation(alternate[key]));
				return areTypesCompatible(consequentOperandType, alternateOperandType);
			});
		}

		// Optional chaining can add undefined to the method or its result.
		const getComparableType = type => consequent.parent.type === 'ChainExpression' || alternate.parent.type === 'ChainExpression'
			? type.getNonNullableType()
			: type;
		const alternateType = parserServices.getTypeAtLocation(alternate);
		// Combining distinct branch types can lose discriminant correlations and generic or tuple inference.
		if (!areTypesCompatible(getComparableType(type), getComparableType(alternateType))) {
			return false;
		}

		if (consequent.type === 'CallExpression' || consequent.type === 'NewExpression') {
			if (!hasCompatibleMemberReceivers(consequent.callee, alternate.callee)) {
				return false;
			}

			const consequentNode = parserServices.esTreeNodeToTSNodeMap.get(consequent);
			const alternateNode = parserServices.esTreeNodeToTSNodeMap.get(alternate);
			const consequentSignature = checker.getResolvedSignature(consequentNode);
			const alternateSignature = checker.getResolvedSignature(alternateNode);
			if (
				canAffectCallControlFlow(consequent, consequentSignature, type, checker)
				|| canAffectCallControlFlow(alternate, alternateSignature, alternateType, checker)
			) {
				return false;
			}

			if (!isSameExpression(consequent.callee, alternate.callee, context)) {
				const consequentCalleeType = parserServices.getTypeAtLocation(consequent.callee);
				const alternateCalleeType = parserServices.getTypeAtLocation(alternate.callee);
				return areTypesCompatible(getComparableType(consequentCalleeType), getComparableType(alternateCalleeType));
			}

			// Separate overloads or generic instantiations can accept each branch while rejecting their combined arguments.
			if (
				!consequentSignature?.declaration
				|| consequentSignature.declaration !== alternateSignature?.declaration
				|| consequentSignature.parameters.length !== alternateSignature.parameters.length
			) {
				return false;
			}

			const restParameter = consequentSignature.declaration.parameters.at(-1);
			// Rest parameters checked as a group can correlate argument types that lose their relationship when combined.
			if (restParameter && 'dotDotDotToken' in restParameter && restParameter.dotDotDotToken) {
				return consequentSignature === alternateSignature
					&& canMinimizeRestCall(consequent, alternate, consequentSignature, {checker, parserServices});
			}

			return consequentSignature.parameters.every((parameter, index) => {
				const consequentParameterType = checker.getTypeOfSymbolAtLocation(parameter, consequentNode);
				const alternateParameterType = checker.getTypeOfSymbolAtLocation(alternateSignature.parameters[index], alternateNode);
				return areTypesCompatible(consequentParameterType, alternateParameterType);
			});
		}

		return true;
	});
}

/**
Check whether factoring the branches is safe without type information.
*/
function isSyntaxSafeToMinimize(consequent, alternate, context) {
	if (
		consequent.type !== 'ObjectExpression'
		|| (!context.sourceCode.parserServices?.esTreeNodeToTSNodeMap && !isTypeScriptFile(context.physicalFilename))
	) {
		return true;
	}

	const consequentItems = getExpressionItems(consequent);
	const differentIndex = getMinimalDifferentItemIndex(consequentItems, getExpressionItems(alternate), context);
	// Shared non-literal values can lose branch narrowing when moved outside the ternary.
	return consequentItems.every((item, index) => index === differentIndex || item.type === 'Literal' || getStaticStringValue(item) !== undefined);
}

/**
Build the minimal expression, or return undefined when its evaluation order or syntax would be unsafe.
*/
// eslint-disable-next-line complexity
export function getMinimalExpressionText(left, right, {condition, context}) {
	const {sourceCode} = context;
	const getText = node => {
		const text = getParenthesizedText(node, context);
		return ['SequenceExpression', 'ConditionalExpression'].includes(node.type) && !isParenthesized(node, context) ? `(${text})` : text;
	};

	const conditionText = getConditionalExpressionChildText(condition, context);
	const getConditionalText = (consequent, alternate) => `${conditionText} ? ${getText(consequent)} : ${getText(alternate)}`;

	if (left.type === 'Identifier') {
		if (left.name === 'eval' || right.name === 'eval') {
			return;
		}

		return `(${getConditionalText(left, right)})`;
	}

	// Keep the whole optional chain together, including the call when the plain callee has parentheses.
	const template = right.optional || right.callee?.optional ? right : left;
	const replace = (node, text) => {
		const [start, end] = sourceCode.getRange(node);
		const [expressionStart, expressionEnd] = sourceCode.getRange(template);
		return sourceCode.text.slice(expressionStart, start) + text + sourceCode.text.slice(end, expressionEnd);
	};

	// Literal values cannot be changed by the condition.
	const canMoveBeforeTest = expressions => expressions.every(expression => expression.type === 'Literal' || getStaticStringValue(expression) !== undefined)
		|| (canMoveBeforeCondition(condition, context) && expressions.every(expression => canMoveBeforeCondition(expression, context)));

	if (left.type === 'MemberExpression') {
		if (!isSameExpression(left.object, right.object, context)) {
			if ([left, right].some(member => member.computed && member.property.type !== 'Literal' && getStaticStringValue(member.property) === undefined)) {
				return;
			}

			return replace(template.object, `(${getConditionalText(left.object, right.object)})`);
		}

		if (!canMoveBeforeTest([left.object])) {
			return;
		}

		const getKeyText = member => member.computed ? getText(member.property) : JSON.stringify(member.property.name);
		return `${getText(left.object)}[${conditionText} ? ${getKeyText(left)} : ${getKeyText(right)}]`;
	}

	if (left.type === 'BinaryExpression') {
		const isLeftSame = isSameExpression(left.left, right.left, context);
		if (isLeftSame && !canMoveBeforeTest([left.left])) {
			return;
		}

		const key = isLeftSame ? 'right' : 'left';
		return replace(left[key], `(${getConditionalText(left[key], right[key])})`);
	}

	if (left.type === 'CallExpression' || left.type === 'NewExpression') {
		if (!hasSameTypeArguments(left, right, context)) {
			return;
		}

		if (!isSameExpression(left.callee, right.callee, context)) {
			const calleeText = getMinimalExpressionText(left.callee, right.callee, {condition, context});
			return calleeText === undefined ? undefined : replace(template.callee, calleeText);
		}

		if (!canMoveBeforeTest([left.callee])) {
			return;
		}
	}

	const leftItems = getExpressionItems(left);
	const rightItems = getExpressionItems(right);
	const differentIndex = getMinimalDifferentItemIndex(leftItems, rightItems, context);
	if (!canMoveBeforeTest(leftItems.slice(0, differentIndex))) {
		return;
	}

	if (
		left.type === 'ObjectExpression'
		&& [leftItems[differentIndex], rightItems[differentIndex]].some(item => {
			const {type} = unwrapTypeScriptExpression(item);
			return type.startsWith('TS') || ['ArrowFunctionExpression', 'FunctionExpression', 'ClassExpression'].includes(type);
		})
	) {
		return;
	}

	const conditionalText = getConditionalText(leftItems[differentIndex], rightItems[differentIndex]);

	if (left.type === 'ObjectExpression' && left.properties[differentIndex].shorthand) {
		const property = left.properties[differentIndex];
		return replace(property, `${sourceCode.getText(property.key)}: ${conditionalText}`);
	}

	return replace(leftItems[differentIndex], conditionalText);
}

export const minimalTernaryOptionsSchema = {
	type: 'object',
	additionalProperties: false,
	properties: {
		checkVaryingBase: {
			type: 'boolean',
			description: 'Also report expressions that differ only by the base of a call or member access, whose minimization moves the ternary into the base (`(test ? a : b).foo`).',
		},
		checkComputedMemberAccess: {
			type: 'boolean',
			description: 'Whether to also report static property or method name differences on a shared receiver, including member chains, requiring computed member access.',
		},
	},
};

export const minimalTernaryDefaultOptions = {checkVaryingBase: false, checkComputedMemberAccess: false};
