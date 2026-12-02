import {getStaticStringValue, isMethodCall} from './ast/index.js';
import {removeParentheses, removeMemberExpressionProperty} from './fix/index.js';
import {
	getConstVariableInitializer,
	getParenthesizedRange,
	getStaticNumberValue,
	isGlobalIdentifier,
	isIndexedCollection,
	unwrapTypeScriptExpression,
	wouldRemoveComments,
} from './utils/index.js';

const MESSAGE_ID = 'no-await-expression-member';
const messages = {
	[MESSAGE_ID]: 'Do not access a member directly from an await expression.',
};

function getAwaitedValue(node, context) {
	node = unwrapTypeScriptExpression(node);
	if (
		isMethodCall(node, {
			object: 'Promise', method: 'resolve', argumentsLength: 1, optionalCall: false, optionalMember: false,
		})
		&& isGlobalIdentifier(node.callee.object, context)
	) {
		return unwrapTypeScriptExpression(node.arguments[0]);
	}

	return node;
}

function canDestructureIndex(node, index, context) {
	if (isIndexedCollection(node, context)) {
		return true;
	}

	const value = getStaticStringValue(node)
		?? getStaticStringValue(unwrapTypeScriptExpression(getConstVariableInitializer(node, context)));
	// Index access returns a UTF-16 code unit. Iteration combines surrogate pairs.
	return value !== undefined
		&& !(value.codePointAt(0) > 0xFF_FF || (index === 1 && value.codePointAt(1) > 0xFF_FF));
}

function getOpeningDelimiter(memberExpression, variable, context) {
	const {property} = memberExpression;
	if (!memberExpression.computed) {
		// `const foo = (await bar).foo`
		return property.type === 'Identifier' && property.name === variable.name ? '{' : undefined;
	}

	// `const foo = (await bar)[0]`. `[-0]` and `[+0]` are the same index as `[0]`.
	const index = getStaticNumberValue(property);
	const awaitedValue = getAwaitedValue(memberExpression.object.argument, context);
	if (
		(index !== 0 && index !== 1)
		// Destructuring needs the awaited value to iterate in index order, while `[…]` works on any array-like.
		|| !canDestructureIndex(awaitedValue, index, context)
	) {
		return;
	}

	return index === 0 ? '[' : '[, ';
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('MemberExpression', memberExpression => {
		const {object, parent, property} = memberExpression;
		if (object.type !== 'AwaitExpression') {
			return;
		}

		const problem = {
			node: property,
			messageId: MESSAGE_ID,
		};

		if (
			memberExpression.optional
			|| parent.type !== 'VariableDeclarator'
			// Resource declarations require an identifier and do not support destructuring.
			|| parent.parent.kind === 'using'
			|| parent.parent.kind === 'await using'
			|| parent.init !== memberExpression
			|| parent.id.type !== 'Identifier'
			|| parent.id.typeAnnotation
		) {
			return problem;
		}

		const {id: variable} = parent;
		const openingDelimiter = getOpeningDelimiter(memberExpression, variable, context);
		if (
			!openingDelimiter
			// The fix removes the member access, so comments outside the retained await expression would be dropped
			|| wouldRemoveComments(context, memberExpression, [getParenthesizedRange(object, context)])
		) {
			return problem;
		}

		return {
			...problem,
			* fix(fixer) {
				yield fixer.insertTextBefore(variable, openingDelimiter);
				yield fixer.insertTextAfter(variable, memberExpression.computed ? ']' : '}');
				yield removeMemberExpressionProperty(fixer, memberExpression, context);
				yield removeParentheses(object, fixer, context);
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
			description: 'Disallow member access from await expression.',
			recommended: true,
		},
		fixable: 'code',
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
