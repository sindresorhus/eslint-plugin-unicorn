import {isFunction} from '../ast/index.js';
import {isProcessExitCallAlwaysEvaluated} from './is-branch-exit.js';

/**
@import * as ESLint from 'eslint';
@import * as ESTree from 'estree';
*/

/**
@typedef {{activeSegments: Set<ESLint.Rule.CodePathSegment>, terminatedSegments: WeakSet<ESLint.Rule.CodePathSegment>}} CodePathState
*/

const isInTryBlockWithFinallyAsLastStatement = node => {
	let child = node;
	let {parent} = node;
	while (parent) {
		if (isFunction(parent)) {
			return false;
		}

		if (parent.type === 'TryStatement' && parent.finalizer && parent.block === child) {
			const lastStatement = parent.block.body.at(-1);
			return parent.block.body.length === 1
				&& lastStatement?.type === 'ExpressionStatement'
				&& lastStatement.expression === node;
		}

		child = parent;
		({parent} = parent);
	}

	return false;
};

/**
Track whether each `if` branch always exits, using ESLint's code path analysis.

A branch “always exits” when control never falls through from it to the code after the `if`
statement, i.e. every path through it ends in `return`, `throw`, `break`, `continue`, an
exhaustive `switch`, an infinite loop, and so on. This is detected by checking whether any of
the branch's terminal code path segments flows into the merge point after the `if` statement,
which correctly handles control flow that a structural AST walk would miss.

The returned predicate must only be queried after the branch's `IfStatement` has exited. Use `isExitBranch` to add simple branch exits that ESLint code path analysis cannot model. The extra check is still ignored for unreachable `if` statements.

@param {ESLint.Rule.RuleContext} context
@param {(branch: ESTree.Node) => boolean} [isExitBranch]
@returns {(branch: ESTree.Node | null | undefined) => boolean}
*/
export default function trackBranchExits(context, isExitBranch) {
	// Each code path owns its active and terminated segments, so nested functions don't pollute the enclosing path.
	/**
	@type {CodePathState[]}
	*/
	const codePaths = [];
	const currentCodePath = () => /** @type {CodePathState} */ (codePaths.at(-1));
	const branchTerminalSegments = new WeakMap();
	const branchAlwaysExits = new WeakMap();
	const reachableIfStatements = new WeakSet();

	context.on('onCodePathStart', () => {
		codePaths.push({activeSegments: new Set(), terminatedSegments: new WeakSet()});
	});
	context.on('onCodePathEnd', () => {
		codePaths.pop();
	});
	/**
	@param {ESLint.Rule.CodePathSegment} segment
	*/
	const startSegment = segment => {
		const {activeSegments, terminatedSegments} = currentCodePath();
		activeSegments.add(segment);
		if (
			segment.prevSegments.length > 0
			&& segment.prevSegments.every(previous => !previous.reachable || terminatedSegments.has(previous))
		) {
			terminatedSegments.add(segment);
		}
	};

	context.on(['onCodePathSegmentStart', 'onUnreachableCodePathSegmentStart'], startSegment);
	context.on(['onCodePathSegmentEnd', 'onUnreachableCodePathSegmentEnd'], segment => {
		currentCodePath().activeSegments.delete(segment);
	});

	context.onExit('CallExpression', node => {
		if (isInTryBlockWithFinallyAsLastStatement(node) || !isProcessExitCallAlwaysEvaluated(node, context)) {
			return;
		}

		const {activeSegments, terminatedSegments} = currentCodePath();
		for (const segment of activeSegments) {
			if (segment.reachable) {
				terminatedSegments.add(segment);
			}
		}
	});

	// Remember whether the `if` itself is reachable. In unreachable (dead) code every segment is
	// unreachable and the post-`if` merge point has no predecessors, which would otherwise make
	// every branch look like it always exits. We don't analyze dead code, so skip those.
	context.on('IfStatement', ifStatement => {
		const {activeSegments, terminatedSegments} = currentCodePath();
		if ([...activeSegments].some(segment => segment.reachable && !terminatedSegments.has(segment))) {
			reachableIfStatements.add(ifStatement);
		}
	});

	// Snapshot each branch's terminal segments before the next branch or the code after the `if` starts.
	context.onExit(['IfStatement > .consequent', 'IfStatement > .alternate'], branch => {
		branchTerminalSegments.set(branch, new Set(currentCodePath().activeSegments));
	});

	context.onExit('IfStatement', ifStatement => {
		const {activeSegments: postIfSegments} = currentCodePath();
		for (const branch of [ifStatement.consequent, ifStatement.alternate]) {
			if (!branch) {
				continue;
			}

			const terminalSegments = branchTerminalSegments.get(branch);
			const exitsByCodePath = terminalSegments
				&& [...postIfSegments].every(segment =>
					segment.prevSegments.every(previous => !terminalSegments.has(previous)),
				);
			// `isExitBranch` walks the whole branch, so defer it until a rule actually asks about this branch.
			branchAlwaysExits.set(branch, reachableIfStatements.has(ifStatement) && (exitsByCodePath || undefined));
		}
	});

	return branch => {
		if (!branch || !branchAlwaysExits.has(branch)) {
			return false;
		}

		let exits = branchAlwaysExits.get(branch);
		if (exits === undefined) {
			// `isExitBranch` may query this same branch while computing. Treat it as non-exiting meanwhile, which matches the old eager evaluation where the entry did not exist yet.
			branchAlwaysExits.set(branch, false);
			exits = Boolean(isExitBranch?.(branch));
			branchAlwaysExits.set(branch, exits);
		}

		return exits;
	};
}
