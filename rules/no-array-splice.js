import {findVariable} from '@eslint-community/eslint-utils';
import {isCallOrNewExpression, isMethodCall} from './ast/index.js';
import {
	getOutermostChainAndTypeScriptExpression,
	getStaticValueForControlFlow,
	hasPossibleSideEffect,
	isLeftHandSide,
	isReferenceContext,
	isValueNotUsable,
	shouldSkipKnownNonArrayReceiver,
	unwrapTypeScriptExpression,
	withTypeInformation,
} from './utils/index.js';
import {getUnnecessarySpliceReplacement} from './shared/splice-replacements.js';

const MESSAGE_ID_ERROR = 'error';
const MESSAGE_ID_SUGGESTION = 'suggestion';
const localMutationMethods = new Set(['copyWithin', 'fill', 'pop', 'push', 'reverse', 'shift', 'sort', 'splice', 'unshift']);

const messages = {
	[MESSAGE_ID_ERROR]: 'Use `Array#toSpliced()` instead of `Array#splice()`.',
	[MESSAGE_ID_SUGGESTION]: 'Assign the `.toSpliced()` result back to the array.',
};

// Methods that always return a new array, so a variable initialized with one of
// these provably owns a fresh array. In-place methods (`reverse`, `sort`, `fill`,
// `copyWithin`, `splice`) and ambiguous ones (`slice`/`concat` can be `String`'s)
// are intentionally excluded.
const newArrayMethods = [
	'filter',
	'flat',
	'flatMap',
	'map',
	'toReversed',
	'toSorted',
	'toSpliced',
	'with',
];

// Whether the variable is a reassignable local (`let`/`var`) initialized with a
// freshly-created array. Reassigning such a variable to `array.toSpliced(…)` is
// observationally equivalent to an in-place `splice()` because the scope owns the
// only reference to the array.
function isFreshLocalArrayInit(variable) {
	const [definition] = variable.defs;

	if (
		!definition
		// A redeclared `var` may be reinitialized with a non-fresh array later.
		|| variable.defs.length !== 1
		|| variable.scope.type === 'global'
		|| definition.type !== 'Variable'
		|| definition.node.id.type !== 'Identifier'
		// An exported binding has references outside the scope, which observe the mutation
		|| definition.parent.parent.type === 'ExportNamedDeclaration'
		|| (definition.parent.kind !== 'let' && definition.parent.kind !== 'var')
	) {
		return false;
	}

	const init = definition.node.init && unwrapTypeScriptExpression(definition.node.init);

	if (!init) {
		return false;
	}

	return init.type === 'ArrayExpression'
		|| isCallOrNewExpression(init, {name: 'Array', optional: false})
		|| isMethodCall(init, {
			object: 'Array',
			methods: ['from', 'of'],
			optionalCall: false,
			optionalMember: false,
		})
		|| isMethodCall(init, {
			methods: newArrayMethods,
			optionalCall: false,
			optionalMember: false,
		});
}

function isLocalArrayMemberUse(member, context) {
	const key = member.computed ? getStaticValueForControlFlow(member.property, context)?.value : member.property.name;
	const property = typeof key === 'number' || typeof key === 'bigint' ? String(key) : key;
	const expression = getOutermostChainAndTypeScriptExpression(member);
	const {parent} = expression;
	if (parent.type === 'CallExpression' && parent.callee === expression) {
		// A callback or argument can splice the array while the outer call still holds its receiver.
		return localMutationMethods.has(property)
			&& (property !== 'sort' || parent.arguments.length === 0)
			&& parent.arguments.every(argument => !hasPossibleSideEffect(argument, context))
			&& isValueNotUsable(getOutermostChainAndTypeScriptExpression(parent));
	}

	// The copy preserves element keys and length, so only allow reads of those properties.
	return typeof property === 'string'
		&& (property === 'length' || /^(?:0|[1-9]\d*)$/v.test(property))
		&& !isLeftHandSide(expression)
		&& !isReferenceContext(expression);
}

// Reassign the array only when all other references keep it local and use it as an array.
function hasUnsafeArrayReference(variable, receiver, context) {
	for (const reference of variable.references) {
		if (reference.init || reference.identifier === receiver) {
			continue;
		}

		// A later write reassigns the variable, so it no longer holds the fresh array.
		if (reference.isWrite()) {
			return true;
		}

		const {identifier} = reference;
		const {parent} = identifier;

		if (parent.type === 'MemberExpression' && parent.object === identifier && isLocalArrayMemberUse(parent, context)) {
			continue;
		}

		if (parent.type === 'SpreadElement' && parent.argument === identifier) {
			continue;
		}

		return true;
	}

	return false;
}

function getReceiverIdentifier(node) {
	const unwrappedNode = unwrapTypeScriptExpression(node);

	return unwrappedNode.type === 'Identifier' ? unwrappedNode : undefined;
}

function isPlainArrayTypeAnnotation(node) {
	switch (node?.type) {
		case 'TSTypeAnnotation':
		case 'TSParenthesizedType': {
			return isPlainArrayTypeAnnotation(node.typeAnnotation);
		}

		case 'TSArrayType': {
			return true;
		}

		case 'TSTypeReference': {
			return node.typeName.type === 'Identifier' && node.typeName.name === 'Array';
		}

		default: {
			return false;
		}
	}
}

function hasTypeParameterOrTuple(type, checker) {
	if (type.isTypeParameter() || checker.isTupleType(type)) {
		return true;
	}

	return (type.isUnion() || type.isIntersection())
		&& type.types.some(type => hasTypeParameterOrTuple(type, checker));
}

function isTypeParameterOrTuple(node, context) {
	return withTypeInformation(node, context, ({type, checker}) => hasTypeParameterOrTuple(type, checker)) ?? false;
}

function shouldSkipReceiver(node, variable, context) {
	const [definition] = variable.defs;
	const typeAnnotation = definition?.name?.typeAnnotation;

	// A non-plain-array annotation (tuple, readonly array, alias, …) means the
	// receiver may not be a reassignable plain array, so skip it.
	return (typeAnnotation && !isPlainArrayTypeAnnotation(typeAnnotation))
		|| isTypeParameterOrTuple(node, context);
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('CallExpression', callExpression => {
		if (
			!isValueNotUsable(callExpression)
			|| !isMethodCall(callExpression, {
				method: 'splice',
				optionalCall: false,
				optionalMember: false,
				computed: false,
			})
		) {
			return;
		}

		const {object, property} = callExpression.callee;
		const receiver = getReceiverIdentifier(object);

		if (
			!receiver
			|| getUnnecessarySpliceReplacement(callExpression)
			|| shouldSkipKnownNonArrayReceiver(object, context)
		) {
			return;
		}

		const variable = findVariable(context.sourceCode.getScope(receiver), receiver);

		if (
			!variable
			|| !isFreshLocalArrayInit(variable)
			|| shouldSkipReceiver(object, variable, context)
			|| hasUnsafeArrayReference(variable, receiver, context)
		) {
			return;
		}

		const receiverText = context.sourceCode.getText(receiver);

		return {
			node: property,
			messageId: MESSAGE_ID_ERROR,
			suggest: [
				{
					messageId: MESSAGE_ID_SUGGESTION,
					fix: fixer => [
						fixer.insertTextBefore(callExpression, `${receiverText} = `),
						fixer.replaceText(property, 'toSpliced'),
					],
				},
			],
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
			description: 'Prefer `Array#toSpliced()` over `Array#splice()`.',
			recommended: true,
		},
		hasSuggestions: true,
		schema: [],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
