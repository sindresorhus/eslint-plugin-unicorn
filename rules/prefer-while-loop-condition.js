import {
	isBooleanLiteral,
	isDirectEvalCall,
	isFunction,
	isLoop,
} from './ast/index.js';
import {removeStatement} from './fix/index.js';
import {
	containsNode,
	getCommentSafeProblem,
	getLastTrailingCommentOnSameLine,
	getNegatedExpressionText,
	getReferencesInside,
	getVisitorChildNodes,
} from './utils/index.js';

/**
@import * as ESLint from 'eslint';
*/

const MESSAGE_ID = 'prefer-while-loop-condition';
const messages = {
	[MESSAGE_ID]: 'Prefer putting the condition in the `while` statement.',
};

const isUnlabeledBreakStatement = node => node?.type === 'BreakStatement' && !node.label;
const isSwitchOrLoop = node => node.type === 'SwitchStatement' || isLoop(node);

const isNodeInsideRange = (node, [start, end], sourceCode) => {
	const [nodeStart, nodeEnd] = sourceCode.getRange(node);
	return nodeStart >= start && nodeEnd <= end;
};

const getOnlyUnlabeledBreakStatement = node => {
	if (isUnlabeledBreakStatement(node)) {
		return node;
	}

	if (node.type !== 'BlockStatement' || node.body.length !== 1) {
		return;
	}

	const [statement] = node.body;
	return isUnlabeledBreakStatement(statement) ? statement : undefined;
};

function hasUnlabeledBreakStatement(node, sourceCode) {
	if (isUnlabeledBreakStatement(node)) {
		return true;
	}

	if (isFunction(node) || isSwitchOrLoop(node)) {
		return false;
	}

	return getVisitorChildNodes(node, sourceCode.visitorKeys).some(child => hasUnlabeledBreakStatement(child, sourceCode));
}

const hasOtherBreakForSameLoop = (loop, sourceCode) =>
	loop.body.body.slice(1).some(node => hasUnlabeledBreakStatement(node, sourceCode));

const isLabeledStatementBody = node => node.parent.type === 'LabeledStatement' && node.parent.body === node;

const isVariableDefinition = definition => definition.type === 'Variable' && definition.parent.kind === 'var';

const hasLoopBodyLexicalDefinition = (variable, loop, sourceCode) => {
	const loopBodyRange = sourceCode.getRange(loop.body);
	return variable.defs.some(definition =>
		!isVariableDefinition(definition)
		&& isNodeInsideRange(definition.name, loopBodyRange, sourceCode));
};

const hasUnsafeLiftReference = (loop, firstStatement, context) =>
	// Direct eval can read the block's lexical bindings without an AST reference to them.
	containsNode(firstStatement.test, context, isDirectEvalCall)
	|| getReferencesInside(firstStatement.test, context).some(reference =>
		reference.resolved
		&& hasLoopBodyLexicalDefinition(reference.resolved, loop, context.sourceCode));

const isInfiniteLoop = node => {
	if (node.type === 'ForStatement') {
		return !node.init
			&& !node.update
			&& (!node.test || isBooleanLiteral(node.test, true));
	}

	// `WhileStatement` or `DoWhileStatement`
	return isBooleanLiteral(node.test, true);
};

const getLoopConditionText = (test, context) => {
	if (
		test.type === 'UnaryExpression'
		&& test.operator === '!'
	) {
		return context.sourceCode.getText(test.argument);
	}

	return getNegatedExpressionText(test, context);
};

const getLoopHeadRange = (node, sourceCode) => [
	sourceCode.getRange(node)[0],
	sourceCode.getRange(node.body)[0],
];

const getDoWhileTailRange = (node, sourceCode) => [
	sourceCode.getRange(node.body)[1],
	sourceCode.getRange(node)[1],
];

function * fixLoop(fixer, {
	loop,
	firstStatement,
	condition,
	sourceCode,
	context,
}) {
	if (loop.type === 'WhileStatement') {
		yield fixer.replaceText(loop.test, condition);
	} else if (loop.type === 'ForStatement') {
		yield fixer.replaceTextRange(getLoopHeadRange(loop, sourceCode), `while (${condition}) `);
	} else {
		yield fixer.replaceText(sourceCode.getFirstToken(loop), `while (${condition})`);
		yield fixer.removeRange(getDoWhileTailRange(loop, sourceCode));
	}

	yield removeStatement(firstStatement, context, fixer);
}

/**
@param {ESLint.Rule.RuleContext} context
*/
const create = context => {
	const {sourceCode} = context;

	context.on([
		'DoWhileStatement',
		'ForStatement',
		'WhileStatement',
	], node => {
		if (
			!isInfiniteLoop(node)
			|| node.body.type !== 'BlockStatement'
			|| isLabeledStatementBody(node)
		) {
			return;
		}

		const [firstStatement] = node.body.body;
		if (
			!firstStatement
			|| firstStatement.type !== 'IfStatement'
			|| firstStatement.alternate
		) {
			return;
		}

		if (
			!getOnlyUnlabeledBreakStatement(firstStatement.consequent)
			|| hasOtherBreakForSameLoop(node, sourceCode)
			|| hasUnsafeLiftReference(node, firstStatement, context)
		) {
			return;
		}

		const firstStatementTrailingComment = getLastTrailingCommentOnSameLine(context, firstStatement);
		const loopTrailingComment = node.type === 'DoWhileStatement' && getLastTrailingCommentOnSameLine(context, node);
		const commentRange = [
			sourceCode.getRange(node)[0],
			sourceCode.getRange(loopTrailingComment || node)[1],
		];
		const preservedBodyRange = [
			sourceCode.getRange(firstStatementTrailingComment ?? firstStatement)[1],
			sourceCode.getRange(node.body)[1],
		];

		return getCommentSafeProblem(context, {
			node: firstStatement,
			messageId: MESSAGE_ID,
			/**
			@param {ESLint.Rule.RuleFixer} fixer
			*/
			fix: fixer => fixLoop(fixer, {
				loop: node,
				firstStatement,
				condition: getLoopConditionText(firstStatement.test, context),
				sourceCode,
				context,
			}),
		}, commentRange, [preservedBodyRange]);
	});
};

/**
@type {ESLint.Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Prefer putting the condition in the while statement.',
			recommended: 'unopinionated',
		},
		fixable: 'code',
		schema: [],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
