import {getPropertyName, isCommentToken} from '@eslint-community/eslint-utils';
import {
	upperFirst,
	getFunctionReturnExpression,
	getIndentUnit,
	getLinebreak,
	getLineIndent,
	getParenthesizedText,
	hasCommentInRange,
	hasPossibleSideEffect,
	isNodeMatchesNameOrPath,
	isGlobalIdentifier,
	isGlobalNameAvailable,
	isParenthesized,
	isTypeScriptFile,
	needsSemicolon,
	unwrapTypeScriptExpression,
	getVisitorChildNodes,
} from './utils/index.js';
import {
	getStaticStringValue,
	isFunction,
	isMemberExpression,
	isMethodCall,
	isUndefined,
} from './ast/index.js';
import {removeStatement} from './fix/index.js';
import builtinErrors from './shared/builtin-errors.js';

const MESSAGE_ID_INVALID_EXPORT = 'invalidExport';
const MESSAGE_ID_DO_NOT_PASS_MESSAGE_TO_SUPER = 'doNotPassMessageToSuper';
const MESSAGE_ID_DO_NOT_ASSIGN_MESSAGE_WITHOUT_SETTER = 'doNotAssignMessageWithoutSetter';
const MESSAGE_ID_MISSING_OPTIONS_PARAMETER = 'missingOptionsParameter';
const MESSAGE_ID_INVALID_OPTIONS_PARAMETER = 'invalidOptionsParameter';
const MESSAGE_ID_PASS_MESSAGE_TO_SUPER = 'passMessageToSuper';
const MESSAGE_ID_PASS_OPTIONS_TO_SUPER = 'passOptionsToSuper';
const MESSAGE_ID_PREFER_PROTOTYPE_NAME = 'preferPrototypeName';
const MESSAGE_ID_MOVE_NAME_TO_PROTOTYPE = 'moveNameToPrototype';
const messages = {
	[MESSAGE_ID_INVALID_EXPORT]: 'Exported error name should match error class',
	[MESSAGE_ID_DO_NOT_PASS_MESSAGE_TO_SUPER]: 'Do not pass the error message to `super()` when the class defines a `message` accessor.',
	[MESSAGE_ID_DO_NOT_ASSIGN_MESSAGE_WITHOUT_SETTER]: 'Do not assign to `this.message` when the class defines a `message` getter without a setter.',
	[MESSAGE_ID_MISSING_OPTIONS_PARAMETER]: 'Error constructors should accept an `options` parameter.',
	[MESSAGE_ID_INVALID_OPTIONS_PARAMETER]: 'Error constructors should use a non-rest parameter named `options`.',
	[MESSAGE_ID_PASS_MESSAGE_TO_SUPER]: 'Pass the error message to `super()` as the first argument.',
	[MESSAGE_ID_PASS_OPTIONS_TO_SUPER]: 'Pass `options` to `super()` as the second argument.',
	[MESSAGE_ID_PREFER_PROTOTYPE_NAME]: 'Prefer a non-enumerable `name` property on the error prototype.',
	[MESSAGE_ID_MOVE_NAME_TO_PROTOTYPE]: 'Move `name` to the error prototype.',
};

const nameRegexp = /^(?:[A-Z][\da-z]*)*Error$/;
// `AggregateError` accepts `ErrorOptions` as its third argument, and `SuppressedError` does not accept it.
const errorBasesWithoutStandardOptions = new Set(['AggregateError', 'SuppressedError']);

const getClassName = name => upperFirst(name).replace(/(?:error)?$/i, 'Error');

const getPrototypeNameBlock = (name, indent, context) => {
	const linebreak = getLinebreak(context);
	const descriptor = `Object.defineProperty(this.prototype, 'name', {value: '${name}', writable: true, configurable: true});`;
	return `static {${linebreak}${indent}${getIndentUnit(context)}${descriptor}${linebreak}${indent}}`;
};

// The name property is inserted right after the class body `{`, so it follows the file's line ending and indentation
const getNameProperty = (className, classNode, context) => {
	const {sourceCode} = context;
	const linebreak = getLinebreak(context);
	// Match the indentation of the members that are already there, or one unit deeper than the class
	const [firstMember] = classNode.body.body;
	const indent = firstMember
		? getLineIndent(firstMember, context)
		: getLineIndent(classNode, context) + getIndentUnit(context);
	// The text is inserted right after the class body `{`, the rest of the body keeps its own line break
	const hasOwnLineBreak = sourceCode.text.startsWith(linebreak, sourceCode.getRange(classNode.body)[0] + 1);
	const nameProperty = canUsePrototypeName(classNode, context)
		&& !classNode.decorators?.length
		&& !hasConflictingNameMember(classNode, -1, context)
		? getPrototypeNameBlock(className, indent, context)
		: `name = '${className}';`;
	return `${linebreak}${indent}${nameProperty}${hasOwnLineBreak ? '' : linebreak + getLineIndent(classNode, context)}`;
};

const getSuperClassName = superClass => {
	if (superClass?.type === 'Identifier') {
		return superClass.name;
	}

	if (
		superClass?.type === 'MemberExpression'
		&& !superClass.computed
		&& superClass.property.type === 'Identifier'
	) {
		return superClass.property.name;
	}
};

const hasValidSuperClass = node => {
	const superClass = unwrapTypeScriptExpression(node.superClass);
	const superClassName = getSuperClassName(superClass);
	return Boolean(superClassName) && nameRegexp.test(superClassName);
};

const getNativeErrorBaseName = superClass => {
	const superClassName = getSuperClassName(superClass);

	if (builtinErrors.includes(superClassName)
		&& (
			superClass.type === 'Identifier'
			|| isNodeMatchesNameOrPath(superClass, `globalThis.${superClassName}`)
		)) {
		return superClassName;
	}
};

const hasStandardErrorOptions = node => {
	const name = getNativeErrorBaseName(unwrapTypeScriptExpression(node.superClass));
	return name !== undefined && !errorBasesWithoutStandardOptions.has(name);
};

const canUsePrototypeName = (classNode, context) => {
	if (!context.options[0].checkNamePlacement || context.languageOptions.ecmaVersion < 2022) {
		return false;
	}

	const superClass = unwrapTypeScriptExpression(classNode.superClass);
	return getNativeErrorBaseName(superClass) !== undefined
		&& isGlobalIdentifier(superClass.type === 'MemberExpression' ? superClass.object : superClass, context)
		&& isGlobalNameAvailable('Object', classNode, context);
};

const isSuperExpression = node =>
	node.type === 'ExpressionStatement'
	&& node.expression.type === 'CallExpression'
	&& isNodeMatchesNameOrPath(node.expression.callee, 'super');

const isAssignmentStatement = node =>
	node.type === 'ExpressionStatement'
	&& node.expression.type === 'AssignmentExpression'
	&& node.expression.operator === '=';

const isNameKey = (key, computed) =>
	(!computed && key.type === 'Identifier' && key.name === 'name')
	|| getStaticStringValue(unwrapTypeScriptExpression(key)) === 'name';

const isNameMember = (node, objectPath) =>
	node.type === 'MemberExpression'
	&& isNodeMatchesNameOrPath(node.object, objectPath)
	&& isNameKey(node.property, node.computed);

const isNameAssignment = (node, objectPath) =>
	isAssignmentStatement(node)
	&& isNameMember(node.expression.left, objectPath);

const getInvalidNameProblem = (value, fallbackNode, name) => {
	if (getStaticStringValue(unwrapTypeScriptExpression(value)) !== name) {
		return {
			node: value ?? fallbackNode,
			message: `The \`name\` property should be set to \`${name}\`.`,
		};
	}
};

const getPrototypeNameDescriptor = node => {
	if (
		!isMethodCall(node, {
			object: 'Object',
			methods: ['defineProperty', 'defineProperties'],
			minimumArguments: 2,
			maximumArguments: 3,
			optionalCall: false,
			optionalMember: false,
			computed: false,
		})
		|| !isNodeMatchesNameOrPath(unwrapTypeScriptExpression(node.arguments[0]), 'this.prototype')
	) {
		return;
	}

	const keyOrDescriptors = unwrapTypeScriptExpression(node.arguments[1]);
	if (node.callee.property.name === 'defineProperty') {
		return getStaticStringValue(keyOrDescriptors) === 'name' ? unwrapTypeScriptExpression(node.arguments[2]) : undefined;
	}

	if (
		node.arguments.length !== 2
		|| keyOrDescriptors.type !== 'ObjectExpression'
		|| keyOrDescriptors.properties.some(property => property.type === 'SpreadElement')
	) {
		return;
	}

	const nameProperty = keyOrDescriptors.properties.findLast(property => getPropertyName(property) === 'name');
	if (nameProperty?.kind === 'init' && !nameProperty.method) {
		return unwrapTypeScriptExpression(nameProperty.value);
	}
};

const nameDescriptorKeys = new Set(['value', 'writable', 'enumerable', 'configurable', 'get', 'set']);

const getDefinedPrototypeName = (node, previous) => {
	const descriptor = getPrototypeNameDescriptor(node);
	if (!descriptor) {
		return previous;
	}

	// An unrecognized descriptor can replace the existing name or its getter.
	if (descriptor.type !== 'ObjectExpression') {
		return;
	}

	const fields = new Map();
	for (const property of descriptor.properties) {
		if (property.type !== 'Property' || property.kind !== 'init') {
			return;
		}

		const key = getPropertyName(property);
		if (!nameDescriptorKeys.has(key)) {
			return;
		}

		fields.set(key, property.value);
	}

	const getter = fields.get('get');
	const hasSetter = fields.has('set');
	const value = fields.get('value');
	if (value || fields.has('writable')) {
		if (getter || hasSetter) {
			return;
		}

		// Converting an accessor to a data property drops the getter even without a new value.
		return value ? {value} : previous?.value && previous;
	}

	// Updating only the setter preserves an existing getter, but drops a data value.
	if (getter) {
		return {getter};
	}

	return !hasSetter || previous?.getter ? previous : undefined;
};

function getPrototypeNameValue(staticBlocks, getter) {
	let definition = getter && {getter};
	for (const {body} of staticBlocks) {
		for (const statement of body) {
			if (isNameAssignment(statement, 'this.prototype')) {
				definition = {value: statement.expression.right};
			} else if (statement.type === 'ExpressionStatement') {
				const {expression} = statement;
				definition = expression.type === 'UnaryExpression' && expression.operator === 'delete' && isNameMember(expression.argument, 'this.prototype')
					? undefined
					: getDefinedPrototypeName(expression, definition);
			}
		}
	}

	const functionNode = unwrapTypeScriptExpression(definition?.getter);
	return functionNode && isFunction(functionNode) && functionNode.body && !functionNode.async && !functionNode.generator
		? getFunctionReturnExpression(functionNode)
		: definition?.value;
}

const isMessageAccessor = (node, kind) =>
	node.type === 'MethodDefinition'
	&& node.kind === kind
	&& !node.static
	&& !node.computed
	&& node.key.type === 'Identifier'
	&& node.key.name === 'message';

const isMissingOrUndefined = node =>
	!node
	|| isUndefined(unwrapTypeScriptExpression(node));

const getParameterIdentifier = parameter => {
	if (parameter?.type === 'TSParameterProperty') {
		return getParameterIdentifier(parameter.parameter);
	}

	if (parameter?.type === 'Identifier') {
		return parameter;
	}

	if (
		parameter?.type === 'AssignmentPattern'
		&& parameter.left.type === 'Identifier'
	) {
		return parameter.left;
	}
};

const isNameParameterProperty = parameter =>
	parameter.type === 'TSParameterProperty' && getParameterIdentifier(parameter)?.name === 'name';

const isOptionsIdentifier = node =>
	getParameterIdentifier(unwrapTypeScriptExpression(node))?.name === 'options';

const hasCommentImmediatelyAfter = (sourceCode, node) =>
	isCommentToken(sourceCode.getTokenAfter(node, {includeComments: true}));

const isSameUnwrappedText = (left, right, sourceCode) =>
	sourceCode.getText(unwrapTypeScriptExpression(left)) === sourceCode.getText(unwrapTypeScriptExpression(right));

const hasThisOrSuper = (node, visitorKeys) => {
	if (node.type === 'ThisExpression' || node.type === 'Super') {
		return true;
	}

	return getVisitorChildNodes(node, visitorKeys).some(childNode => hasThisOrSuper(childNode, visitorKeys));
};

const getOptionsParameterText = (firstParameter, context) =>
	isTypeScriptFile(context.filename) || getParameterIdentifier(firstParameter).typeAnnotation
		? 'options?: ErrorOptions'
		: 'options';

const canAddOptionsParameter = (constructor, sourceCode) => {
	const scope = sourceCode.getScope(constructor.value);
	return !scope.set.has('options')
		&& scope.through.every(({identifier}) => identifier.name !== 'options')
		&& !hasCommentImmediatelyAfter(sourceCode, constructor.value.params[0]);
};

const fixSuperOptionsArgument = (context, superCallExpression, messageArgumentText) => fixer => {
	const {sourceCode} = context;
	if (sourceCode.getCommentsInside(superCallExpression).length > 0) {
		return;
	}

	const superArguments = superCallExpression.arguments;

	if (superArguments.length === 0) {
		const openingParenthesis = sourceCode.getTokenAfter(superCallExpression.callee, token => token.value === '(');
		return fixer.insertTextAfter(openingParenthesis, `${messageArgumentText}, options`);
	}

	if (superArguments.length !== 1 || superArguments[0].type === 'SpreadElement' || isParenthesized(superArguments[0], context)) {
		return;
	}

	if (
		messageArgumentText !== 'undefined'
		&& isMissingOrUndefined(superArguments[0])
	) {
		return fixer.replaceText(superArguments[0], `${messageArgumentText}, options`);
	}

	return fixer.insertTextAfter(superArguments[0], ', options');
};

const fixMissingOptionsParameter = (context, constructor, superCallExpression, messageArgumentText) => function * (fixer) {
	const {sourceCode} = context;
	const firstParameter = constructor.value.params[0];
	if (!canAddOptionsParameter(constructor, sourceCode)) {
		return;
	}

	const superOptionsFix = fixSuperOptionsArgument(context, superCallExpression, messageArgumentText)(fixer);
	if (!superOptionsFix) {
		return;
	}

	yield fixer.insertTextAfter(firstParameter, `, ${getOptionsParameterText(firstParameter, context)}`);
	yield superOptionsFix;
};

const fixSuperMessageArgument = (context, superCallExpression, messageArgumentText) => fixer => {
	const {sourceCode} = context;
	if (sourceCode.getCommentsInside(superCallExpression).length > 0) {
		return;
	}

	const superArguments = superCallExpression.arguments;

	if (superArguments.length === 0) {
		const openingParenthesis = sourceCode.getTokenAfter(superCallExpression.callee, token => token.value === '(');
		return fixer.insertTextAfter(openingParenthesis, `${messageArgumentText}, options`);
	}

	if (!isMissingOrUndefined(superArguments[0]) || isParenthesized(superArguments[0], context)) {
		return;
	}

	return fixer.replaceText(
		superArguments[0],
		superArguments.length === 1 ? `${messageArgumentText}, options` : messageArgumentText,
	);
};

const isSameIdentifier = (node, identifier) => {
	node = unwrapTypeScriptExpression(node);
	return node?.type === 'Identifier'
		&& node.name === identifier.name;
};

// Whether `super()` already forwards the error options inline, e.g. `super('Fixed message', {cause})`.
const hasInlineErrorOptions = (superCallExpression, optionsParameter) => {
	const [rawMessageArgument, rawOptionsArgument] = superCallExpression.arguments;
	const optionsArgument = unwrapTypeScriptExpression(rawOptionsArgument);

	if (
		superCallExpression.arguments.length !== 2
		|| optionsArgument.type !== 'ObjectExpression'
		|| optionsArgument.properties.length !== 1
		|| getPropertyName(optionsArgument.properties[0]) !== 'cause'
	) {
		return false;
	}

	// A dedicated `options` parameter is only unneeded when `super()` already forwards its `cause`, an unrelated cause does not stand in for it.
	if (optionsParameter) {
		let causeNode = unwrapTypeScriptExpression(optionsArgument.properties[0].value);
		if (causeNode.type === 'ChainExpression') {
			causeNode = causeNode.expression;
		}

		return isMemberExpression(causeNode, {
			property: 'cause',
			object: getParameterIdentifier(optionsParameter).name,
		});
	}

	// Without one, a fixed message plus an inline cause needs no parameter either
	return getStaticStringValue(unwrapTypeScriptExpression(rawMessageArgument)) !== undefined;
};

const getErrorOptionsProblem = (context, constructor, superExpression, hasMessageAccessor) => {
	const parameters = constructor.value.params;
	const firstParameter = parameters[0];
	const firstParameterIdentifier = getParameterIdentifier(firstParameter);

	if (
		parameters.length === 0
		|| !firstParameterIdentifier
	) {
		return;
	}

	const superCallExpression = superExpression.expression;
	const optionsParameter = parameters.find(parameter => isOptionsIdentifier(parameter));

	if (optionsParameter === firstParameter) {
		if (!isOptionsIdentifier(superCallExpression.arguments[1])) {
			const problem = {
				node: superCallExpression,
				messageId: MESSAGE_ID_PASS_OPTIONS_TO_SUPER,
			};

			if (!isSameIdentifier(superCallExpression.arguments[0], firstParameterIdentifier)) {
				problem.fix = fixSuperOptionsArgument(context, superCallExpression, 'undefined');
			}

			return problem;
		}

		return;
	}

	// When `options` is already forwarded to `super()` (e.g. `super('Fixed message', {cause})` or `super(message, {cause: options.cause})`), a dedicated `options` parameter isn't needed, whether the constructor declares one or not. The message is still checked.
	const hasInlineOptions = hasInlineErrorOptions(superCallExpression, optionsParameter);
	if (hasInlineOptions && !optionsParameter) {
		return;
	}

	const shouldPassMessageToSuper = !hasMessageAccessor && firstParameterIdentifier.name === 'message';
	const messageArgumentText = shouldPassMessageToSuper ? firstParameterIdentifier.name : 'undefined';
	const secondParameter = parameters[1];
	if (!secondParameter) {
		return {
			node: firstParameter,
			messageId: MESSAGE_ID_MISSING_OPTIONS_PARAMETER,
			fix: fixMissingOptionsParameter(context, constructor, superCallExpression, messageArgumentText),
		};
	}

	if (!optionsParameter) {
		return {
			node: constructor.key,
			messageId: MESSAGE_ID_INVALID_OPTIONS_PARAMETER,
		};
	}

	if (
		shouldPassMessageToSuper
		&& !isSameIdentifier(superCallExpression.arguments[0], firstParameterIdentifier)
	) {
		return {
			node: superCallExpression,
			messageId: MESSAGE_ID_PASS_MESSAGE_TO_SUPER,
			fix: fixSuperMessageArgument(context, superCallExpression, messageArgumentText),
		};
	}

	if (hasInlineOptions || isOptionsIdentifier(superCallExpression.arguments[1])) {
		return;
	}

	const problem = {
		node: superCallExpression,
		messageId: MESSAGE_ID_PASS_OPTIONS_TO_SUPER,
	};

	if (!isSameIdentifier(superCallExpression.arguments[0], getParameterIdentifier(optionsParameter))) {
		problem.fix = fixSuperOptionsArgument(context, superCallExpression, messageArgumentText);
	}

	return problem;
};

function * getConstructorBodyProblems(context, constructor, errorDefinition) {
	const {sourceCode} = context;
	const constructorBodyNode = constructor.value.body;

	// Verify the constructor has a body (TypeScript)
	if (!constructorBodyNode) {
		return;
	}

	const constructorBody = constructorBodyNode.body;
	const {name, nameValue, hasMessageGetter, hasMessageSetter, checkOptions} = errorDefinition;

	const superExpressionIndex = constructorBody.findIndex(bodyNode => isSuperExpression(bodyNode));
	const superExpression = constructorBody[superExpressionIndex];
	const messageExpressionIndex = constructorBody.findIndex(bodyNode =>
		isAssignmentStatement(bodyNode) && isNodeMatchesNameOrPath(bodyNode.expression.left, 'this.message'),
	);
	const hasMessageAccessor = hasMessageGetter || hasMessageSetter;
	let hasConstructorBodyProblem = false;

	if (!superExpression) {
		hasConstructorBodyProblem = true;
		yield {
			node: constructorBodyNode,
			message: 'Missing call to `super()` in constructor.',
		};
	} else if (hasMessageAccessor && !isMissingOrUndefined(superExpression.expression.arguments[0])) {
		hasConstructorBodyProblem = true;
		yield {
			node: superExpression,
			messageId: MESSAGE_ID_DO_NOT_PASS_MESSAGE_TO_SUPER,
		};
	} else if (
		hasMessageGetter
		&& !hasMessageSetter
		&& messageExpressionIndex !== -1
	) {
		hasConstructorBodyProblem = true;
		yield {
			node: constructorBody[messageExpressionIndex],
			messageId: MESSAGE_ID_DO_NOT_ASSIGN_MESSAGE_WITHOUT_SETTER,
		};
	} else if (!hasMessageSetter && messageExpressionIndex !== -1) {
		const expression = constructorBody[messageExpressionIndex];
		hasConstructorBodyProblem = true;

		yield {
			node: superExpression,
			message: 'Pass the error message to `super()` instead of setting `this.message`.',
			* fix(fixer) {
				if (messageExpressionIndex < superExpressionIndex) {
					return;
				}

				const rhs = expression.expression.right;
				const [firstParameter, secondParameter] = constructor.value.params;
				const firstParameterIdentifier = getParameterIdentifier(firstParameter);
				const shouldAddOptionsParameter = constructor.value.params.length === 1
					&& firstParameterIdentifier
					&& !isOptionsIdentifier(firstParameter);
				// The `super()` call is before the message assignment, so there is always a previous statement.
				const [, start] = sourceCode.getRange(constructorBody[messageExpressionIndex - 1]);
				const [, end] = sourceCode.getRange(expression);

				if (shouldAddOptionsParameter && !canAddOptionsParameter(constructor, sourceCode)) {
					return;
				}

				if (hasCommentInRange(context, [start, end]) || hasCommentImmediatelyAfter(sourceCode, expression)) {
					return;
				}

				const superCallExpression = superExpression.expression;
				if (sourceCode.getCommentsInside(superCallExpression).length > 0) {
					return;
				}

				const shouldAddOptionsArgument = shouldAddOptionsParameter || isOptionsIdentifier(secondParameter);

				if (superCallExpression.arguments.length === 0) {
					if (
						messageExpressionIndex !== superExpressionIndex + 1
						|| hasThisOrSuper(rhs, sourceCode.visitorKeys)
					) {
						return;
					}

					// Use the parenthesis token to preserve spacing between `super` and `(`.
					const openingParenthesis = sourceCode.getTokenAfter(superCallExpression.callee, token => token.value === '(');
					yield fixer.insertTextAfter(
						openingParenthesis,
						shouldAddOptionsArgument
							? `${getParenthesizedText(rhs, context)}, options`
							: getParenthesizedText(rhs, context),
					);
				} else if (!isSameUnwrappedText(superCallExpression.arguments[0], rhs, sourceCode)) {
					return;
				} else if (
					shouldAddOptionsArgument
					&& superCallExpression.arguments.length === 1
				) {
					if (isParenthesized(superCallExpression.arguments[0], context)) {
						return;
					}

					yield fixer.insertTextAfter(superCallExpression.arguments[0], ', options');
				}

				if (shouldAddOptionsParameter) {
					yield fixer.insertTextAfter(firstParameter, `, ${getOptionsParameterText(firstParameter, context)}`);
				}

				const replacement = needsSemicolon(sourceCode.getTokenBefore(expression), context) ? ';' : '';
				yield fixer.replaceTextRange([start, end], replacement);
			},
		};
	}

	const nameAssignment = constructorBody.findLast(bodyNode => isNameAssignment(bodyNode, 'this'));
	const nameParameterProperty = constructor.value.params.find(parameter => isNameParameterProperty(parameter));
	const effectiveNameValue = nameAssignment?.expression.right ?? nameParameterProperty ?? nameValue;
	const invalidNameProblem = getInvalidNameProblem(effectiveNameValue, constructorBodyNode, name);

	if (invalidNameProblem) {
		yield invalidNameProblem;
	}

	if (invalidNameProblem || !checkOptions || hasConstructorBodyProblem) {
		return;
	}

	const errorOptionsProblem = getErrorOptionsProblem(context, constructor, superExpression, hasMessageAccessor);

	if (errorOptionsProblem) {
		yield errorOptionsProblem;
	}
}

const isOtherInstanceAssignment = (statement, context) => {
	if (!isAssignmentStatement(statement)) {
		return false;
	}

	const {left, right} = statement.expression;
	if (!isMemberExpression(left) || left.object.type !== 'ThisExpression') {
		return false;
	}

	const property = getPropertyName(left);
	return typeof property === 'string' && property !== 'name' && property !== '__proto__' && !hasPossibleSideEffect(right, context);
};

const hasConflictingNameMember = (classNode, nameFieldIndex, context) => {
	const {body} = classNode.body;
	return body.some((member, index) => {
		if (index === nameFieldIndex) {
			return false;
		}

		const isField = member.type === 'PropertyDefinition' || member.type === 'AccessorProperty';
		const propertyName = member.computed ? getPropertyName(member) : undefined;
		return member.type === 'StaticBlock'
			|| member.decorators?.length > 0
			|| (isField && (member.static || index < nameFieldIndex || (member.value && hasPossibleSideEffect(member.value, context))))
			|| propertyName === null
			|| propertyName === 'name'
			|| (member.key && isNameKey(member.key, member.computed));
	});
};

function getConstructorAssignments(constructor) {
	if (!constructor) {
		return [];
	}

	const [superCall, ...assignments] = constructor.value.body?.body ?? [];
	if (superCall && isSuperExpression(superCall) && constructor.value.params.every(parameter => !isNameParameterProperty(parameter))) {
		return assignments;
	}
}

function getPrototypeNameNode(context, classNode, nameField, constructor) {
	const {sourceCode} = context;
	const assignments = getConstructorAssignments(constructor);
	const {body} = classNode.body;
	const nameFieldIndex = nameField ? body.indexOf(nameField) : body.length;
	if (!assignments || classNode.decorators?.length > 0 || hasConflictingNameMember(classNode, nameFieldIndex, context)) {
		return;
	}

	const [firstAssignment] = assignments;
	const nameAssignment = !nameField && firstAssignment && isNameAssignment(firstAssignment, 'this') ? firstAssignment : undefined;
	if ((!nameField && !nameAssignment) || assignments.some(statement => statement !== nameAssignment && !isOtherInstanceAssignment(statement, context))) {
		return;
	}

	// Keep explicit TypeScript field declarations and decorators in place.
	if (nameField && (
		nameField.typeAnnotation
		|| sourceCode.getFirstToken(nameField).value !== (nameField.computed ? '[' : sourceCode.getFirstToken(nameField.key).value)
	)) {
		return;
	}

	const value = nameField ? nameField.value : nameAssignment.expression.right;
	if (getStaticStringValue(value) === classNode.id.name) {
		return nameField ?? nameAssignment;
	}
}

function getPrototypeNameProblem(context, classNode, nameField, constructor) {
	const {sourceCode} = context;
	const {name} = classNode.id;
	if (name !== getClassName(name) || !canUsePrototypeName(classNode, context)) {
		return;
	}

	const node = getPrototypeNameNode(context, classNode, nameField, constructor);
	if (!node) {
		return;
	}

	const member = nameField ?? constructor;
	const problem = {node, messageId: MESSAGE_ID_PREFER_PROTOTYPE_NAME};
	const firstLine = sourceCode.getLoc(member).start.line;
	const lastLine = sourceCode.getLoc(node).end.line;
	if (
		sourceCode.getCommentsBefore(member).length > 0
		|| sourceCode.getAllComments().some(comment => {
			const {start, end} = sourceCode.getLoc(comment);
			return start.line <= lastLine && end.line >= firstLine - 1;
		})
	) {
		return problem;
	}

	problem.suggest = [{
		messageId: MESSAGE_ID_MOVE_NAME_TO_PROTOTYPE,
		* fix(fixer) {
			const indent = getLineIndent(member, context);
			const block = getPrototypeNameBlock(name, indent, context);
			if (nameField) {
				yield fixer.replaceText(nameField, block);
				return;
			}

			yield fixer.insertTextBefore(constructor, `${block}${getLinebreak(context)}${indent}`);
			yield removeStatement(node, context, fixer);
		},
	}];
	return problem;
}

function * customErrorDefinition(context, node) {
	if (node.abstract || node.id === null || !hasValidSuperClass(node)) {
		return;
	}

	const {name} = node.id;
	const className = getClassName(name);

	if (name !== className) {
		yield {
			node: node.id,
			message: `Invalid class name, use \`${className}\`.`,
		};
	}

	const {body} = node.body;
	const {sourceCode} = context;
	const constructor = body.find(classNode => classNode.kind === 'constructor' && classNode.value.body)
		?? body.find(classNode => classNode.kind === 'constructor');
	const nameField = body.findLast(member => member.type === 'PropertyDefinition' && !member.static && isNameKey(member.key, member.computed));
	const prototypeNameProblem = getPrototypeNameProblem(context, node, nameField, constructor);
	if (prototypeNameProblem) {
		yield prototypeNameProblem;
	}

	// Methods and auto-accessors replace earlier getters. A setter only adds the setter to the accessor pair.
	const nameMember = body.findLast(member =>
		(member.type === 'AccessorProperty' || (member.type === 'MethodDefinition' && member.kind !== 'set'))
		&& !member.static
		&& isNameKey(member.key, member.computed));
	const nameGetter = nameMember?.kind === 'get' ? nameMember : undefined;
	const staticBlocks = body.filter(member => member.type === 'StaticBlock');
	const nameValue = nameField && !nameField.declare
		? nameField.value
		: getPrototypeNameValue(staticBlocks, nameGetter?.value);

	if (!constructor) {
		const problem = getInvalidNameProblem(nameValue, node, name);
		if (!problem) {
			return;
		}

		// A static block may define a prototype name the rule cannot infer. An added field would shadow an existing named member.
		if (nameField ? !nameField.value : nameMember || staticBlocks.length > 0) {
			yield problem;
			return;
		}

		const range = sourceCode.getRange(node.body);
		yield {
			...problem,
			fix(fixer) {
				if (nameField?.value) {
					const value = unwrapTypeScriptExpression(nameField.value);
					if (getStaticStringValue(value) !== undefined) {
						return fixer.replaceText(value, `'${name}'`);
					}

					if (hasPossibleSideEffect(value, context) || sourceCode.getCommentsInside(nameField.value).length > 0) {
						return;
					}

					return fixer.replaceText(nameField.value, `'${name}'`);
				}

				return fixer.insertTextAfterRange([
					range[0],
					range[0] + 1,
				], getNameProperty(name, node, context));
			},
		};

		return;
	}

	const hasMessageGetter = body.some(classNode => isMessageAccessor(classNode, 'get'));
	const hasMessageSetter = body.some(classNode => isMessageAccessor(classNode, 'set'));

	yield * getConstructorBodyProblems(context, constructor, {
		name,
		nameValue,
		hasMessageGetter,
		hasMessageSetter,
		checkOptions: name === className && hasStandardErrorOptions(node),
	});
}

const customErrorExport = node => {
	const maybeError = node.right;

	if (maybeError.type !== 'ClassExpression' || !hasValidSuperClass(maybeError) || !maybeError.id) {
		return;
	}

	// Assume rule has already fixed the error name
	const errorName = maybeError.id.name;
	const isComputed = node.left.computed;
	const exportProperty = node.left.property;
	const exportPropertyValue = unwrapTypeScriptExpression(exportProperty);
	const exportsName = isComputed
		? getStaticStringValue(exportPropertyValue)
		: exportProperty.name;

	if (exportsName === undefined || exportsName === errorName) {
		return;
	}

	const propertyToReplace = isComputed ? exportPropertyValue : exportProperty;
	const replacementText = isComputed ? `'${errorName}'` : errorName;

	return {
		node: exportProperty,
		messageId: MESSAGE_ID_INVALID_EXPORT,
		fix: fixer => fixer.replaceText(propertyToReplace, replacementText),
	};
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('ClassDeclaration', node => customErrorDefinition(context, node));
	context.on('AssignmentExpression', node => {
		if (node.right.type === 'ClassExpression') {
			return customErrorDefinition(context, node.right);
		}
	});
	context.on('AssignmentExpression', node => {
		if (
			node.left.type === 'MemberExpression'
			&& node.left.object.type === 'Identifier'
			&& node.left.object.name === 'exports'
		) {
			return customErrorExport(node);
		}
	});
};

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'problem',
		docs: {
			description: 'Enforce correct `Error` subclassing.',
			// Disabled in 2018 for false positives and never re-enabled: https://github.com/sindresorhus/eslint-plugin-unicorn/issues/151
			recommended: false,
		},
		fixable: 'code',
		hasSuggestions: true,
		schema: [{
			type: 'object',
			additionalProperties: false,
			properties: {
				checkNamePlacement: {
					type: 'boolean',
					description: 'Whether to prefer a non-enumerable prototype name for direct subclasses of built-in errors.',
				},
			},
		}],
		defaultOptions: [{checkNamePlacement: false}],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
