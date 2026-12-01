import {getPropertyName} from '@eslint-community/eslint-utils';
import {
	containsOptionalChain,
	isReference,
	isSame,
} from './utils/comparison.js';
import {
	isArray,
	isMap,
	isSet,
	trackBranchExits,
	getVisitorChildNodes,
	isSameBinding,
	unwrapTypeScriptExpression,
} from './utils/index.js';

/**
@import {TSESTree as ESTree} from '@typescript-eslint/types';
@import * as ESLint from 'eslint';
*/

const MESSAGE_ID = 'no-loop-iterable-mutation';
const messages = {
	[MESSAGE_ID]: 'Do not mutate `{{iterable}}` while iterating over it.',
};

const arrayMutationMethods = [
	'copyWithin',
	'fill',
	'pop',
	'push',
	'reverse',
	'shift',
	'sort',
	'splice',
	'unshift',
];

const setMutationMethods = [
	'add',
	'clear',
	'delete',
];

const mapMutationMethods = [
	'clear',
	'delete',
	'set',
];

const mutationMethodsByCollectionKind = {
	array: new Set(arrayMutationMethods),
	set: new Set(setMutationMethods),
	map: new Set(mapMutationMethods),
	unknown: new Set([
		...arrayMutationMethods,
		...setMutationMethods,
		...mapMutationMethods,
	]),
};

const iteratorMethods = new Set([
	'entries',
	'keys',
	'values',
]);

const skippedNodeTypes = new Set([
	'ArrowFunctionExpression',
	'ClassDeclaration',
	'ClassExpression',
	'FunctionDeclaration',
	'FunctionExpression',
]);

function getCollectionKind(node, context) {
	if (isArray(node, context)) {
		return 'array';
	}

	if (isSet(node, context)) {
		return 'set';
	}

	if (isMap(node, context)) {
		return 'map';
	}
}

function isMutationMethod(method, collectionKind) {
	return mutationMethodsByCollectionKind[collectionKind ?? 'unknown'].has(method);
}

// Only called for `const` loop bindings
function getLoopBinding(loop) {
	return loop.left.declarations[0].id;
}

function isConstantLoopBinding(loop) {
	return loop.left.type === 'VariableDeclaration' && loop.left.kind === 'const';
}

function getIdentifierFromPattern(node) {
	node = unwrapTypeScriptExpression(node);
	return node.type === 'Identifier' ? node : undefined;
}

function getFirstElementIdentifier(node) {
	node = unwrapTypeScriptExpression(node);

	if (node.type !== 'ArrayPattern') {
		return;
	}

	const [firstElement] = node.elements;
	return firstElement && getIdentifierFromPattern(firstElement);
}

function getLiveIterable(node, context) {
	node = unwrapTypeScriptExpression(node);

	if (containsOptionalChain(node)) {
		return;
	}

	if (isReference(node)) {
		return {
			collectionKind: getCollectionKind(node, context),
			reference: node,
			method: 'direct',
		};
	}

	if (
		node.type !== 'CallExpression'
		|| node.callee.type !== 'MemberExpression'
		|| node.arguments.length > 0
	) {
		return;
	}

	const method = getPropertyName(node.callee, context.sourceCode.getScope(node.callee));

	if (
		!iteratorMethods.has(method)
		|| !isReference(node.callee.object)
	) {
		return;
	}

	return {
		collectionKind: getCollectionKind(node.callee.object, context),
		reference: node.callee.object,
		method,
	};
}

function getAddArgumentIdentifier(loop, iterable) {
	const binding = getLoopBinding(loop);

	if (iterable.method === 'entries') {
		return getFirstElementIdentifier(binding);
	}

	if (
		iterable.method === 'direct'
		&& iterable.collectionKind === 'map'
	) {
		return;
	}

	return getIdentifierFromPattern(binding);
}

function getCurrentKeyIdentifier(loop, iterable) {
	const binding = getLoopBinding(loop);

	if (iterable.method === 'keys') {
		return getIdentifierFromPattern(binding);
	}

	if (iterable.method === 'entries') {
		return getFirstElementIdentifier(binding);
	}

	if (
		iterable.method === 'direct'
		&& iterable.collectionKind !== 'set'
	) {
		return getFirstElementIdentifier(binding);
	}
}

function getDeleteArgumentIdentifier(loop, iterable) {
	const binding = getLoopBinding(loop);

	if (
		iterable.collectionKind === 'set'
		&& (
			iterable.method === 'direct'
			|| iterable.method === 'values'
		)
	) {
		return getIdentifierFromPattern(binding);
	}

	if (iterable.method === 'direct' || iterable.method === 'entries') {
		// `for (const entry of map)` binds the whole `[key, value]` pair, and `map.delete(entry)` looks up an array that is not a key, so it removes nothing
		return getIdentifierFromPattern(binding) ?? getFirstElementIdentifier(binding);
	}

	return getCurrentKeyIdentifier(loop, iterable);
}

function getLoopInformation(loop, iterable) {
	if (!isConstantLoopBinding(loop)) {
		return {
			collectionKind: iterable.collectionKind,
			iterable: iterable.reference,
			loopBody: loop.body,
		};
	}

	const addArgumentIdentifier = getAddArgumentIdentifier(loop, iterable);
	const setKeyIdentifier = getCurrentKeyIdentifier(loop, iterable);
	const deleteArgumentIdentifier = getDeleteArgumentIdentifier(loop, iterable);

	return {
		addArgumentIdentifier,
		collectionKind: iterable.collectionKind,
		deleteArgumentIdentifier,
		iterable: iterable.reference,
		loopBody: loop.body,
		setKeyIdentifier,
	};
}

function * getReferenceIdentifiers(node) {
	node = unwrapTypeScriptExpression(node);

	if (node.type === 'Identifier') {
		yield node;
		return;
	}

	if (node.type === 'MemberExpression') {
		yield * getReferenceIdentifiers(node.object);

		if (node.computed) {
			yield * getReferenceIdentifiers(node.property);
		}
	}
}

function isSameReferenceBinding(left, right, context) {
	if (!isSame(left, right)) {
		return false;
	}

	const leftIdentifiers = [...getReferenceIdentifiers(left)];
	const rightIdentifiers = [...getReferenceIdentifiers(right)];

	if (
		leftIdentifiers.length !== rightIdentifiers.length
		|| leftIdentifiers.length === 0
	) {
		return leftIdentifiers.length === rightIdentifiers.length;
	}

	return leftIdentifiers.every((leftIdentifier, index) =>
		isSameBinding(leftIdentifier, rightIdentifiers[index], context),
	);
}

function hasSameFirstArgument(callExpression, identifier, context) {
	const [argument] = callExpression.arguments;

	return Boolean(
		identifier
		&& argument
		&& isSameReferenceBinding(argument, identifier, context),
	);
}

function getStatementListParent(node) {
	let statement = node;

	while (
		statement.parent
		&& statement.parent.type !== 'BlockStatement'
		&& statement.parent.type !== 'SwitchCase'
	) {
		statement = statement.parent;
	}

	if (!statement.parent) {
		return;
	}

	return {
		parent: statement.parent,
		statement,
		statements: statement.parent.type === 'SwitchCase' ? statement.parent.consequent : statement.parent.body,
	};
}

function getSimpleCallStatement(statement) {
	if (statement.type !== 'ExpressionStatement') {
		return;
	}

	const expression = unwrapTypeScriptExpression(statement.expression);
	return expression.type === 'CallExpression' ? expression : undefined;
}

function isCurrentDeleteCall(callExpression, loopInformation, context) {
	return (
		callExpression.callee.type === 'MemberExpression'
		&& getPropertyName(callExpression.callee, context.sourceCode.getScope(callExpression.callee)) === 'delete'
		&& isSameReferenceBinding(callExpression.callee.object, loopInformation.iterable, context)
		&& hasSameFirstArgument(callExpression, loopInformation.deleteArgumentIdentifier, context)
	);
}

function isCurrentAddOrSetCall(callExpression, loopInformation, method, context) {
	return (
		(
			method === 'add'
			&& hasSameFirstArgument(callExpression, loopInformation.addArgumentIdentifier, context)
		)
		|| (
			method === 'set'
			&& hasSameFirstArgument(callExpression, loopInformation.setKeyIdentifier, context)
		)
	);
}

// Whether a `case` body has a statement matching `predicate`, also inside a plain block
function hasCaseStatement(statements, predicate) {
	return statements.some(statement => statement.type === 'BlockStatement'
		? hasCaseStatement(statement.body, predicate)
		: predicate(statement));
}

const loopExitStatementTypes = new Set([
	'ContinueStatement',
	'ReturnStatement',
	'ThrowStatement',
]);

// Whether a `case` body leaves the loop. A bare `break` only leaves the switch, so the code after the switch still runs, but `continue`, `return` and `throw` all skip it.
function caseLeavesLoop(switchCase) {
	return hasCaseStatement(switchCase.consequent, statement => loopExitStatementTypes.has(statement.type));
}

// Whether a `case` body leaves the switch.
function caseBreaksSwitch(switchCase) {
	return hasCaseStatement(switchCase.consequent, statement => statement.type === 'BreakStatement' && !statement.label);
}

// After a `case` that deletes, the code keeps running until it leaves the loop. A `case` without a `break` falls through into the following ones, so a later `continue` skips the code after the switch just the same.
function hasSwitchDeleteBeforeFollowingCode(cases, loopInformation, context) {
	// Each case inherits the next case's destination unless it exits on its own.
	let reachesFollowingCode = true;
	for (const switchCase of cases.toReversed()) {
		// A loop exit skips the code after the switch
		if (caseLeavesLoop(switchCase)) {
			reachesFollowingCode = false;
			continue;
		}

		// A `break` only leaves the switch, the code after it still runs
		reachesFollowingCode ||= caseBreaksSwitch(switchCase);
		if (reachesFollowingCode && switchCase.consequent.some(statement => hasDirectCurrentDeleteStatement(statement, loopInformation, context))) {
			return true;
		}
	}

	return false;
}

const jumpStatementTypes = new Set([
	...loopExitStatementTypes,
	'BreakStatement',
]);

// A simple last-statement check. `trackBranchExits` only answers for `if` branches. Like there, any `break` counts as a jump, even one that only leaves an inner `switch` or label, so a delete before it is not counted.
const endsWithJump = node => jumpStatementTypes.has((node.type === 'BlockStatement' ? node.body.at(-1) : node)?.type);

function hasDirectCurrentDeleteStatement(statement, loopInformation, context) {
	const callExpression = getSimpleCallStatement(statement);

	if (callExpression) {
		return isCurrentDeleteCall(callExpression, loopInformation, context);
	}

	if (statement.type === 'BlockStatement') {
		return statement.body.some(child => hasDirectCurrentDeleteStatement(child, loopInformation, context));
	}

	if (statement.type === 'IfStatement') {
		return (
			(
				!loopInformation.branchAlwaysExits(statement.consequent)
				&& hasDirectCurrentDeleteStatement(statement.consequent, loopInformation, context)
			)
			|| (
				statement.alternate
				&& !loopInformation.branchAlwaysExits(statement.alternate)
				&& hasDirectCurrentDeleteStatement(statement.alternate, loopInformation, context)
			)
		);
	}

	// A delete in a `try` or a labeled statement may run before the code that follows, so it counts like one in a block
	// A jumping finalizer skips all following code; a jumping `try`/`catch` block or label only skips its own path.
	if (statement.type === 'TryStatement') {
		if (statement.finalizer && endsWithJump(statement.finalizer)) {
			return false;
		}

		return [statement.block, statement.handler?.body, statement.finalizer]
			.some(child => child && !endsWithJump(child) && hasDirectCurrentDeleteStatement(child, loopInformation, context));
	}

	if (statement.type === 'LabeledStatement') {
		return !endsWithJump(statement.body) && hasDirectCurrentDeleteStatement(statement.body, loopInformation, context);
	}

	// A `case` that deletes and is not followed by a loop exit runs into the code after the switch
	if (statement.type === 'SwitchStatement') {
		return hasSwitchDeleteBeforeFollowingCode(statement.cases, loopInformation, context);
	}

	return false;
}

function hasEarlierCurrentDelete(node, loopInformation, context) {
	const parent = getStatementListParent(node);

	if (!parent) {
		return false;
	}

	const {statement, statements} = parent;
	const {sourceCode} = context;
	const [start] = sourceCode.getRange(statement);
	loopInformation.deleteScans ??= new WeakMap();
	const {deleteScans} = loopInformation;
	let scan = deleteScans.get(statements);
	if (!scan) {
		scan = {nextIndex: 0, firstDeleteEnd: Infinity};
		deleteScans.set(statements, scan);
	}

	// Each list is in source order. Resume where the last lookup stopped and only inspect preceding statements.
	while (scan.firstDeleteEnd === Infinity && scan.nextIndex < statements.length) {
		const previous = statements[scan.nextIndex];
		const [, end] = sourceCode.getRange(previous);
		if (end > start) {
			break;
		}

		scan.nextIndex++;
		if (hasDirectCurrentDeleteStatement(previous, loopInformation, context)) {
			scan.firstDeleteEnd = end;
		}
	}

	if (scan.firstDeleteEnd <= start) {
		return true;
	}

	return parent.parent !== loopInformation.loopBody && hasEarlierCurrentDelete(parent.parent, loopInformation, context);
}

function getMutationProblem(callExpression, loopInformation, nestedLoopInformation, context) {
	if (callExpression.callee.type !== 'MemberExpression') {
		return;
	}

	const {
		addArgumentIdentifier,
		deleteArgumentIdentifier,
		iterable,
		reportedCallExpressions,
		setKeyIdentifier,
	} = loopInformation;
	const {object, property} = callExpression.callee;
	const method = getPropertyName(callExpression.callee, context.sourceCode.getScope(callExpression.callee));

	if (!isMutationMethod(method, loopInformation.collectionKind)) {
		return;
	}

	if (!isSameReferenceBinding(object, iterable, context)) {
		return;
	}

	const isCurrentDelete = method === 'delete' && hasSameFirstArgument(callExpression, deleteArgumentIdentifier, context);

	if (isCurrentDelete) {
		return;
	}

	if (
		isCurrentAddOrSetCall(callExpression, {addArgumentIdentifier, setKeyIdentifier}, method, context)
		&& !hasEarlierCurrentDelete(callExpression, loopInformation, context)
	) {
		return;
	}

	if (
		nestedLoopInformation
		&& isCurrentAddOrSetCall(callExpression, nestedLoopInformation, method, context)
	) {
		return;
	}

	if (reportedCallExpressions.has(callExpression)) {
		return;
	}

	reportedCallExpressions.add(callExpression);

	return {
		node: property,
		messageId: MESSAGE_ID,
		data: {
			iterable: context.sourceCode.getText(iterable),
		},
	};
}

function * getMutationProblems(node, loopInformation, nestedLoopInformation, context) {
	if (skippedNodeTypes.has(node.type)) {
		return;
	}

	let childNestedLoopInformation = nestedLoopInformation;

	if (node.type === 'ForOfStatement' && !node.await) {
		const iterable = getLiveIterable(node.right, context);

		if (iterable && isSameReferenceBinding(iterable.reference, loopInformation.iterable, context)) {
			childNestedLoopInformation = getLoopInformation(node, iterable);
		}
	}

	if (node.type === 'CallExpression') {
		const problem = getMutationProblem(node, loopInformation, nestedLoopInformation, context);

		if (problem) {
			yield problem;
		}
	}

	for (const child of getVisitorChildNodes(node, context.sourceCode.visitorKeys)) {
		yield * getMutationProblems(child, loopInformation, childNestedLoopInformation, context);
	}
}

/**
@param {ESLint.Rule.RuleContext} context
*/
const create = context => {
	const reportedCallExpressions = new WeakSet();
	const branchAlwaysExits = trackBranchExits(context);

	context.onExit('ForOfStatement', node => {
		if (node.await) {
			return;
		}

		const iterable = getLiveIterable(node.right, context);

		if (!iterable) {
			return;
		}

		return getMutationProblems(node.body, {
			branchAlwaysExits,
			...getLoopInformation(node, iterable),
			reportedCallExpressions,
		}, undefined, context);
	});
};

/**
@type {ESLint.Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'problem',
		docs: {
			description: 'Disallow mutating a loop iterable during iteration.',
			recommended: true,
		},
		schema: [],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
