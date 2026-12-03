import {isRegExp} from 'node:util/types';
import {findVariable} from '@eslint-community/eslint-utils';
import {
	containsNode,
	getAvailableVariableName,
	matchesAnyRegExp,
	upperFirst,
} from './utils/index.js';
import {renameVariable} from './fix/index.js';
import {isDirectEvalCall, isMethodCall} from './ast/index.js';

const MESSAGE_ID = 'catch-error-name';
const messages = {
	[MESSAGE_ID]: 'The catch parameter `{{originalName}}` should be named `{{fixedName}}`.',
};

// - `promise.then(…, foo => {})`
// - `promise.then(…, function(foo) {})`
// - `promise.catch(foo => {})`
// - `promise.catch(function(foo) {})`
const isPromiseCatchParameter = node =>
	(node.parent.type === 'FunctionExpression' || node.parent.type === 'ArrowFunctionExpression')
	&& node.parent.params[0] === node
	&& (
		isMethodCall(node.parent.parent, {
			method: 'then',
			argumentsLength: 2,
			optionalCall: false,
		})
		|| isMethodCall(node.parent.parent, {
			method: 'catch',
			argumentsLength: 1,
			optionalCall: false,
		})
	)
	&& node.parent.parent.arguments.at(-1) === node.parent;

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const options = context.options[0];
	const {name: expectedName} = options;
	const ignore = options.ignore.map(pattern => isRegExp(pattern) ? pattern : new RegExp(pattern, 'u'));
	const isNameAllowed = name =>
		name === expectedName
		|| matchesAnyRegExp(name, ignore)
		|| name.endsWith(expectedName)
		|| name.endsWith(upperFirst(expectedName));

	context.on('Identifier', node => {
		if (
			!(node.parent.type === 'CatchClause' && node.parent.param === node)
			&& !isPromiseCatchParameter(node)
		) {
			return;
		}

		const originalName = node.name;

		if (
			isNameAllowed(originalName)
			|| isNameAllowed(originalName.replaceAll(/_+$/g, ''))
		) {
			return;
		}

		const scope = context.sourceCode.getScope(node);
		const variable = findVariable(scope, node);

		// This was reported https://github.com/sindresorhus/eslint-plugin-unicorn/issues/1075#issuecomment-768072967
		// But can't reproduce, just ignore this case
		/* node:coverage ignore next 3 */
		if (!variable) {
			return;
		}

		if (originalName === '_' && variable.references.length === 0) {
			return;
		}

		const scopes = [
			variable.scope,
			...variable.references.map(({from}) => from),
		];

		// The catch parameter gets its own scope, so the block it is used in is only reached through its references. An unused parameter has none, and `error` would then be picked even when the body declares it.
		const {body} = node.parent;
		if (body.type === 'BlockStatement') {
			scopes.push(context.sourceCode.getScope(body));
		}

		const fixedName = getAvailableVariableName(expectedName, scopes);

		const problem = {
			node,
			messageId: MESSAGE_ID,
			data: {
				originalName,
				fixedName: fixedName || expectedName,
			},
		};

		// A direct eval can refer to the original parameter from the body or a parameter default.
		if (fixedName && !containsNode(node.parent, context, isDirectEvalCall)) {
			problem.fix = fixer => renameVariable(variable, fixedName, context, fixer);
		}

		return problem;
	});
};

const schema = [
	{
		type: 'object',
		additionalProperties: false,
		properties: {
			name: {
				type: 'string',
				description: 'The expected name for the error variable.',
			},
			ignore: {
				type: 'array',
				items: {
					type: ['string', 'object'],
					additionalProperties: true,
				},
				uniqueItems: true,
				description: 'Patterns to ignore.',
			},
		},
	},
];

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Enforce a specific parameter name in catch clauses.',
			recommended: true,
		},
		fixable: 'code',
		schema,
		defaultOptions: [{name: 'error', ignore: []}],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
