import {getPropertyName} from '@eslint-community/eslint-utils';
import {replaceNodeOrTokenAndSpacesBefore} from './fix/index.js';
import {
	getFunctionReturnExpression,
	getNextNode,
	getPreviousNode,
	getStaticValueForControlFlow,
	hasPossibleSideEffect,
	hasTypeArguments,
	isComparableStaticValue,
	isTypeScriptFile,
	withTypeInformation,
} from './utils/index.js';

const MESSAGE_ID = 'no-useless-override';
const messages = {
	[MESSAGE_ID]: 'Useless override; this method only forwards to `{{superCall}}(…)`.',
};

const nonPublicModifiers = new Set(['private', 'protected']);

/**
@typedef {import('typescript').SignatureDeclaration & {
	modifiers?: readonly import('typescript').ModifierLike[],
	jsDoc?: readonly import('typescript').JSDoc[],
}} InheritedSignatureDeclaration
*/

// Even without annotations, a TypeScript forwarding method can expose a different signature or make a protected method public.
function hasEquivalentPublicSignature(methodDefinition, callee, context) {
	const {parserServices} = context.sourceCode;
	return withTypeInformation(callee, context, ({type, checker}) => {
		const [inheritedSignature, additionalSignature] = type.getCallSignatures();
		const inheritedDeclaration = /** @type {InheritedSignatureDeclaration | undefined} */ (inheritedSignature?.getDeclaration());
		const inheritedMember = parserServices.getSymbolAtLocation(callee.property);
		if (
			!inheritedDeclaration
			|| additionalSignature
			|| inheritedSignature.typeParameters?.length
			|| inheritedSignature.thisParameter
			|| checker.getTypePredicateOfSignature(inheritedSignature)
			|| !inheritedMember?.declarations?.includes(inheritedDeclaration)
			|| inheritedDeclaration.modifiers?.some(modifier => nonPublicModifiers.has(modifier.getText()))
			|| inheritedDeclaration.jsDoc?.some(comment => comment.tags?.some(tag => nonPublicModifiers.has(tag.tagName.text)))
			|| !inheritedDeclaration.parameters[0]?.dotDotDotToken
		) {
			return false;
		}

		const declaration = parserServices.esTreeNodeToTSNodeMap.get(methodDefinition);
		const signature = checker.getSignatureFromDeclaration(declaration);
		if (!signature) {
			return false;
		}

		const [inheritedParameter, additionalParameter] = inheritedSignature.getParameters();
		const [parameter] = signature.getParameters();
		return !additionalParameter
			&& checker.getTypeOfSymbol(parameter) === checker.getTypeOfSymbol(inheritedParameter)
			&& checker.getReturnTypeOfSignature(signature) === checker.getReturnTypeOfSignature(inheritedSignature);
	}) === true;
}

// Check whether `super.method(…)` forwards every argument unchanged.
// A sole rest parameter forwarded as a spread, such as `foo(...args) { super.foo(...args); }`, preserves omitted and extra arguments.
// Default values, destructuring, and TypeScript parameter properties are not plain forwarding.
function forwardsAllArguments(callArguments, parameters) {
	const [argument] = callArguments;
	const [parameter] = parameters;
	return parameters.length === 1
		&& parameter.type === 'RestElement'
		&& parameter.argument.type === 'Identifier'
		&& callArguments.length === 1
		&& argument.type === 'SpreadElement'
		&& argument.argument.type === 'Identifier'
		&& argument.argument.name === parameter.argument.name;
}

function getMethodKey(node, context) {
	if (!node.computed) {
		return getPropertyName(node) ?? undefined;
	}

	const key = node.type === 'MemberExpression' ? node.property : node.key;
	if (hasPossibleSideEffect(key, context)) {
		return;
	}

	const result = getStaticValueForControlFlow(key, context);
	if (result && isComparableStaticValue(result.value)) {
		return typeof result.value === 'symbol' ? result.value : String(result.value);
	}
}

// Returns the `super.<name>(…)` call when the method body is a single passthrough that forwards its parameters unchanged.
function getForwardedSuperCall(methodDefinition, context) {
	const {value} = methodDefinition;
	// Async functions and generators wrap the result. Type annotations and type parameters can change the signature.
	if (
		value.type !== 'FunctionExpression'
		|| !value.body
		|| value.async
		|| value.generator
		|| value.typeParameters
		|| value.returnType
	) {
		return;
	}

	// The body must be exactly one `return super.method(…)` statement to preserve the return value.
	const callExpression = getFunctionReturnExpression(value);
	if (callExpression?.type !== 'CallExpression' || callExpression.optional || hasTypeArguments(callExpression)) {
		return;
	}

	const {callee} = callExpression;
	if (
		callee.type !== 'MemberExpression'
		|| callee.optional
		|| callee.object.type !== 'Super'
	) {
		return;
	}

	const name = getMethodKey(methodDefinition, context);
	// Dynamic computed names like `[key]` and keys with side effects must remain evaluated.
	if (name === undefined || getMethodKey(callee, context) !== name) {
		return;
	}

	if (!forwardsAllArguments(callExpression.arguments, value.params)) {
		return;
	}

	return {callee, name};
}

// Removing a method can expose another definition of the same property or orphan TypeScript overload signatures.
const hasOtherMethodDefinition = (methodDefinition, name, context) =>
	methodDefinition.parent.body.some(member => {
		if (
			member === methodDefinition
			|| member.type !== 'MethodDefinition'
			|| member.kind === 'constructor'
			|| member.static !== methodDefinition.static
		) {
			return false;
		}

		const key = getMethodKey(member, context);
		return key === name || (member.computed && key === undefined);
	});

function * removeMethod(methodDefinition, context, fixer) {
	const {sourceCode} = context;
	const previousMember = getPreviousNode(methodDefinition, context);
	const hasInitializer = ['PropertyDefinition', 'AccessorProperty'].includes(previousMember?.type) && Boolean(previousMember.value);
	if ((hasInitializer || previousMember?.typeAnnotation) && getNextNode(methodDefinition, context)) {
		const lastToken = sourceCode.getLastToken(previousMember);
		if (lastToken.value !== ';') {
			// A later member can start with `[` or `*`, including when the same pass removes other methods.
			yield fixer.insertTextAfter(lastToken, ';');
		}
	}

	yield replaceNodeOrTokenAndSpacesBefore(methodDefinition, '', fixer, context);
}

const hasTypeScriptSvelteScript = sourceCode => sourceCode.parserServices?.isSvelte === true
	&& sourceCode.ast.body.some(node => node.type === 'SvelteScriptElement' && node.startTag.attributes.some(attribute =>
		attribute.type === 'SvelteAttribute'
		&& attribute.key.name === 'lang'
		&& ['ts', 'typescript'].includes(attribute.value[0]?.value),
	));

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {sourceCode} = context;
	const scriptKind = sourceCode.parserServices?.esTreeNodeToTSNodeMap?.get(sourceCode.ast)?.getSourceFile().scriptKind;
	// TypeScript's public `ScriptKind.TS` and `ScriptKind.TSX` values.
	const isTypeScript = isTypeScriptFile(context.physicalFilename) || scriptKind === 3 || scriptKind === 4 || hasTypeScriptSvelteScript(sourceCode);

	context.on('MethodDefinition', methodDefinition => {
		// Skip constructors (handled by `no-useless-constructor`), getters, and setters.
		if (methodDefinition.kind !== 'method') {
			return;
		}

		// TypeScript modifiers that change the API surface or behavior. `override` and `static` are fine.
		if (
			methodDefinition.accessibility
			|| methodDefinition.optional
			|| methodDefinition.decorators?.length > 0
			// A parameter decorator registers metadata when the method is defined, so removing the method drops that side effect.
			|| methodDefinition.value.params.some(parameter => parameter.decorators?.length > 0)
		) {
			return;
		}

		// `super` is only meaningful when the class has a superclass.
		const classNode = methodDefinition.parent.parent;
		if (!classNode.superClass) {
			return;
		}

		const forwardedSuperCall = getForwardedSuperCall(methodDefinition, context);
		if (!forwardedSuperCall) {
			return;
		}

		const {callee, name} = forwardedSuperCall;

		// An instance method named `constructor` can hide the class constructor on the prototype.
		// A class has its own `name` and `length` properties when it does not define static methods with these names.
		if (
			(name === 'constructor' && !methodDefinition.static)
			|| (methodDefinition.static && (name === 'name' || name === 'length'))
			|| hasOtherMethodDefinition(methodDefinition, name, context)
			|| (isTypeScript && !hasEquivalentPublicSignature(methodDefinition, callee, context))
		) {
			return;
		}

		return {
			node: methodDefinition.key,
			messageId: MESSAGE_ID,
			data: {superCall: sourceCode.getText(callee)},
			* fix(fixer, {abort}) {
				// Don't drop comments inside the removed method.
				if (sourceCode.getCommentsInside(methodDefinition).length > 0) {
					return abort();
				}

				yield removeMethod(methodDefinition, context, fixer);
			},
		};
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
			description: 'Disallow useless overrides of class methods.',
			recommended: 'unopinionated',
		},
		fixable: 'code',
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
