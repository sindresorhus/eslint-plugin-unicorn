import {isFunction} from './ast/index.js';

const MESSAGE_ID = 'try-complexity';
const messages = {
	[MESSAGE_ID]: 'Try block has a complexity of {{complexity}}. Maximum allowed is {{max}}.',
};

const DEFAULT_MAXIMUM_COMPLEXITY = 1;

const logicalAssignmentOperators = new Set(['&&=', '||=', '??=']);

const increasesComplexity = node => {
	switch (node.type) {
		case 'AssignmentExpression': {
			return logicalAssignmentOperators.has(node.operator);
		}

		case 'CallExpression':
		case 'MemberExpression': {
			return node.optional === true;
		}

		case 'SwitchCase': {
			return Boolean(node.test);
		}

		default: {
			return true;
		}
	}
};

const isTryBlock = node =>
	node.parent?.type === 'TryStatement'
	&& node.parent.block === node;

const classFieldTypes = new Set(['AccessorProperty', 'PropertyDefinition']);

// Functions and instance field initializers run independently of their containing block.
const getExecutionContext = node => {
	let child = node;
	for (let {parent} = node; parent; child = parent, parent = parent.parent) {
		if (
			isFunction(parent)
			|| (classFieldTypes.has(parent.type) && !parent.static && parent.value === child)
		) {
			return parent;
		}
	}
};

const schema = [
	{
		type: 'object',
		additionalProperties: false,
		properties: {
			max: {
				type: 'integer',
				minimum: 1,
				description: 'The maximum allowed complexity of a `try` block.',
			},
		},
	},
];

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {max} = context.options[0];
	const tryBlockStack = [];

	const increaseComplexity = node => {
		if (
			tryBlockStack.length === 0
			|| !increasesComplexity(node)
		) {
			return;
		}

		const executionContext = getExecutionContext(node);
		for (const tryBlock of tryBlockStack) {
			if (tryBlock.executionContext === executionContext) {
				tryBlock.complexity++;
			}
		}
	};

	context.on('BlockStatement', node => {
		if (!isTryBlock(node)) {
			return;
		}

		tryBlockStack.push({
			block: node,
			executionContext: getExecutionContext(node),
			complexity: 1,
		});
	});

	context.onExit('BlockStatement', node => {
		if (tryBlockStack.at(-1)?.block !== node) {
			return;
		}

		const {complexity} = tryBlockStack.pop();

		if (complexity <= max) {
			return;
		}

		return {
			node: node.parent,
			messageId: MESSAGE_ID,
			data: {
				complexity,
				max,
			},
		};
	});

	context.on([
		'AssignmentExpression',
		'AssignmentPattern',
		'CallExpression',
		'CatchClause',
		'ConditionalExpression',
		'DoWhileStatement',
		'ForInStatement',
		'ForOfStatement',
		'ForStatement',
		'IfStatement',
		'LogicalExpression',
		'MemberExpression',
		'SwitchCase',
		'WhileStatement',
	], increaseComplexity);
};

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Limit the complexity of `try` blocks.',
			// No universal complexity limit, and it risks being more annoying than useful. Revisit after real-world use: https://github.com/sindresorhus/eslint-plugin-unicorn/issues/651
			recommended: false,
		},
		schema,
		defaultOptions: [{max: DEFAULT_MAXIMUM_COMPLEXITY}],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
