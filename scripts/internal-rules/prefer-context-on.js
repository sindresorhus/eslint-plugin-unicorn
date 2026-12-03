import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {isIdentifierNamed} from '../../rules/ast/index.js';
import {removeParentheses} from '../../rules/fix/index.js';
import {getFunctionBodyReturnStatements, getLinebreak, getParenthesizedRange} from '../../rules/utils/index.js';

const messageId = path.basename(fileURLToPath(import.meta.url), '.js');

function isRuleCreate(functionNode) {
	return (
		functionNode.params.length < 2
		&& (
			(functionNode.id?.name === 'create')
			|| (
				functionNode.parent.type === 'VariableDeclarator'
				&& functionNode.parent.init === functionNode
				&& functionNode.parent.id.type === 'Identifier'
				&& functionNode.parent.id.name === 'create'
				&& functionNode.parent.parent.type === 'VariableDeclaration'
				&& functionNode.parent.parent.kind === 'const'
				&& functionNode.parent.parent.declarations.length === 1
				&& functionNode.parent.parent.declarations[0] === functionNode.parent
			)
			|| (
				functionNode.parent.type === 'Property'
				&& functionNode.parent.value === functionNode
				&& functionNode.parent.key.type === 'Identifier'
				&& functionNode.parent.key.name === 'create'
			)
		)
	);
}

const printComments = (comments, linebreak) => comments.map(({text}) => `\t${text}${linebreak}`).join('');

function canMigrateVisitors(functionNode, listeners) {
	if (
		!isIdentifierNamed(functionNode.params[0], 'context')
		|| listeners.type !== 'ObjectExpression'
		|| (listeners.parent.type === 'ReturnStatement' && !['BlockStatement', 'SwitchCase'].includes(listeners.parent.parent.type))
	) {
		return false;
	}

	const selectors = new Set();
	for (const property of listeners.properties) {
		if (property.type !== 'Property' || property.shorthand || property.computed || property.kind !== 'init' || property.value.async) {
			return false;
		}

		const selector = property.key.name ?? property.key.value;
		if (typeof selector !== 'string' || selectors.has(selector)) {
			return false;
		}

		selectors.add(selector);
	}

	return true;
}

function * migrateListeners(context, listeners, fixer) {
	const {sourceCode} = context;
	const linebreak = getLinebreak(context);
	const isArrowFunctionBody = listeners.parent.type === 'ArrowFunctionExpression';

	const range = getParenthesizedRange(isArrowFunctionBody ? listeners : listeners.parent, context);

	if (isArrowFunctionBody) {
		yield fixer.insertTextBeforeRange(range, `{${linebreak}`);
		yield fixer.insertTextAfterRange(range, '}');
	}

	const commentsInObjectExpression = sourceCode.getCommentsInside(listeners).map(comment => {
		const [start, end] = sourceCode.getRange(comment);
		const text = sourceCode.getText(comment);
		return {
			text,
			start,
			end,
			isType: text.startsWith('/**'),
		};
	});

	let previousEnd = sourceCode.getRange(sourceCode.getFirstToken(listeners))[1];
	for (const {key, value, method: isMethod} of listeners.properties) {
		const selector = key.type === 'Identifier'
			? `'${key.name}'`
			: sourceCode.getText(key);
		const [valueStart, valueEnd] = getParenthesizedRange(value, context);
		const listener = `${isMethod ? `function${value.generator ? ' * ' : ''}` : ''}${sourceCode.text.slice(valueStart, valueEnd)}`;
		const comments = commentsInObjectExpression.filter(({start, end}) => start >= previousEnd && end <= valueStart);
		previousEnd = valueEnd;

		const commentsBefore = [];
		const commentsForListener = [];

		for (const comment of comments) {
			if (comment.isType) {
				commentsForListener.push(comment);
			} else {
				commentsBefore.push(comment);
			}
		}

		yield fixer.insertTextBeforeRange(
			range,
			`${printComments(commentsBefore, linebreak)}\tcontext.on(${selector}, ${printComments(commentsForListener, linebreak)} ${listener});${linebreak}${linebreak}`,
		);
	}

	const trailingComments = commentsInObjectExpression.filter(({start}) => start >= previousEnd);
	if (trailingComments.length > 0) {
		yield fixer.insertTextBeforeRange(range, printComments(trailingComments, linebreak));
	}

	yield * removeParentheses(listeners, fixer, context);
	yield fixer.remove(listeners);
}

function check(context, functionNode) {
	if (!isRuleCreate(functionNode)) {
		return;
	}

	const {body} = functionNode;
	const visitorExpressions = body.type === 'BlockStatement'
		? getFunctionBodyReturnStatements(body, context.sourceCode.visitorKeys).map(({argument}) => argument).filter(Boolean).toArray()
		: [body];

	// The Unicorn adapter rejects a `create` that still returns listeners after registration. Migrate only synchronous listeners with unique static selectors in a statement list or a concise arrow body.
	const canMigrate = visitorExpressions.every(listeners => canMigrateVisitors(functionNode, listeners));
	for (const [index, listeners] of visitorExpressions.entries()) {
		const problem = {node: listeners, messageId};
		if (index === 0 && canMigrate) {
			problem.fix = function * (fixer) {
				for (const listeners of visitorExpressions) {
					yield * migrateListeners(context, listeners, fixer);
				}
			};
		}

		context.report(problem);
	}
}

const config = {
	create: context => ({
		':function:exit': node => check(context, node),
	}),
	meta: {
		fixable: 'code',
		messages: {
			[messageId]: 'Use `context.on()` instead of return listeners.',
		},
	},
};

export default config;
