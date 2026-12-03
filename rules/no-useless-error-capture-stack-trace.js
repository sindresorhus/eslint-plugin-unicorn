import {findVariable} from '@eslint-community/eslint-utils';
import {
	isFunction,
	isMethodCall,
	isMemberExpression,
} from './ast/index.js';
import builtinErrors from './shared/builtin-errors.js';
import {needsSemicolon} from './utils/index.js';

const MESSAGE_ID_ERROR = 'no-useless-error-capture-stack-trace/error';
const messages = {
	[MESSAGE_ID_ERROR]: 'Unnecessary `Error.captureStackTrace(…)` call.',
};

const isSubclassOfBuiltinErrors = (node, context) =>
	node?.superClass
	&& node.superClass.type === 'Identifier'
	&& builtinErrors.includes(node.superClass.name)
	&& context.sourceCode.isGlobalReference(node.superClass);

const isClassReference = (node, classNode, context) => {
	// `new.target`
	if (
		node.type === 'MetaProperty'
		&& node.meta.type === 'Identifier'
		&& node.meta.name === 'new'
		&& node.property.type === 'Identifier'
		&& node.property.name === 'target'
	) {
		return true;
	}

	// `this.constructor`
	if (
		isMemberExpression(node, {
			property: 'constructor',
			computed: false,
			optional: false,
		})
		&& node.object.type === 'ThisExpression'
	) {
		return true;
	}

	if (node.type !== 'Identifier' || !classNode.id) {
		return false;
	}

	const scope = context.sourceCode.getScope(node);
	const variable = findVariable(scope, node);

	return variable
		&& variable.defs.length === 1
		&& variable.defs[0].type === 'ClassName'
		&& variable.defs[0].node === classNode;
};

function getConstructorClass(node) {
	for (let ancestor = node.parent; ancestor; ancestor = ancestor.parent) {
		if (ancestor.type === 'ClassDeclaration' || ancestor.type === 'ClassExpression') {
			return;
		}

		if (!isFunction(ancestor)) {
			continue;
		}

		// An arrow keeps the constructor's `this`, but it can run after the constructor returned and re-capture the stack.
		const method = ancestor.parent;
		if (method.type === 'MethodDefinition' && method.kind === 'constructor' && method.value === ancestor && method.parent.type === 'ClassBody') {
			return method.parent.parent;
		}

		return;
	}
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('CallExpression', callExpression => {
		if (!isMethodCall(callExpression, {
			object: 'Error',
			method: 'captureStackTrace',
			argumentsLength: 2,
			optionalMember: false,
		})) {
			return;
		}

		const errorClass = getConstructorClass(callExpression);
		if (!isSubclassOfBuiltinErrors(errorClass, context) || !context.sourceCode.isGlobalReference(callExpression.callee.object)) {
			return;
		}

		const [firstArgument, secondArgument] = callExpression.arguments;

		if (
			firstArgument.type !== 'ThisExpression'
			|| !isClassReference(secondArgument, errorClass, context)
		) {
			return;
		}

		const problem = {
			node: callExpression,
			messageId: MESSAGE_ID_ERROR,
		};

		const maybeExpressionStatement = callExpression.parent.type === 'ChainExpression'
			? callExpression.parent.parent
			: callExpression.parent;

		if (
			maybeExpressionStatement.type === 'ExpressionStatement'
			&& maybeExpressionStatement.parent.type === 'BlockStatement'
			// The whole statement is removed, so a comment inside it would be lost
			&& context.sourceCode.getCommentsInside(maybeExpressionStatement).length === 0
		) {
			problem.fix = fixer => {
				const {sourceCode} = context;
				const replacement = needsSemicolon(sourceCode.getTokenBefore(maybeExpressionStatement), context) ? ';' : '';
				return fixer.replaceText(maybeExpressionStatement, replacement);
			};
		}

		return problem;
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
			description: 'Disallow unnecessary `Error.captureStackTrace(…)`.',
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
