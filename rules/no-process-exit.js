import {isMethodCall} from './ast/index.js';
import {isImportOf, isRequireOf} from './utils/index.js';

const MESSAGE_ID = 'no-process-exit';
const messages = {
	[MESSAGE_ID]: 'Only use `process.exit()` in CLI apps. Throw an error instead.',
};

const workerThreadsModules = new Set(['node:worker_threads', 'worker_threads']);

// `addListener` is a documented alias of `on`, the `prepend*` ones register the same way.
const isProcessEventHandler = node => isMethodCall(node, {
	object: 'process',
	methods: ['on', 'once', 'addListener', 'prependListener', 'prependOnceListener'],
	minimumArguments: 1,
	optionalCall: false,
	optionalMember: false,
});

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const isStartsWithHashBang = context.sourceCode.lines[0].indexOf('#!') === 0;

	if (isStartsWithHashBang) {
		return;
	}

	// An import or require of `worker_threads` discards pending reports for the whole file. See #328.
	/**
	@type {import('estree').CallExpression[] | undefined}
	*/
	let pending = [];
	context.on('ImportDeclaration', node => {
		if (isImportOf(node, workerThreadsModules)) {
			pending = undefined;
		}
	});

	context.on('CallExpression', node => {
		if (!pending) {
			return;
		}

		if (isRequireOf(node, workerThreadsModules)) {
			pending = undefined;
			return;
		}

		// Check `process.exit()` calls outside any enclosing event registration.
		if (
			isMethodCall(node, {
				object: 'process',
				method: 'exit',
				optionalCall: false,
				optionalMember: false,
			})
			// Check each enclosing registration so nested or sibling handlers cannot end the exemption.
			&& context.sourceCode.getAncestors(node).every(ancestor => !isProcessEventHandler(ancestor))
		) {
			pending.push(node);
		}
	});

	context.onExit('Program', function * () {
		for (const node of pending ?? []) {
			yield {
				node,
				messageId: MESSAGE_ID,
			};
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
			description: 'Disallow `process.exit()`.',
			recommended: 'unopinionated',
		},
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
