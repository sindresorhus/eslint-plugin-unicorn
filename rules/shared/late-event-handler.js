import {isRepeatedLoopPart} from '../ast/index.js';
import {
	containsSuspensionPoint,
	getEnclosingFunction,
	getVisitorChildNodes,
	isSuspensionPoint,
	isSuspendingIteration,
} from '../utils/index.js';

const eventParameterNamePattern = /^(?:e|event|evt|[a-z][\dA-Za-z]*Event)$/u;

/**
Track suspension by handler and return a predicate for accesses after suspension.

@param {import('eslint').Rule.RuleContext} context
*/
const trackEventHandlerSuspension = context => {
	const {visitorKeys} = context.sourceCode;
	// Functions that have passed a suspension point at the current point of the traversal.
	const suspendedFunctions = new WeakSet();

	// Suspension visitors run on exit, so later accesses see previous suspension points.
	context.onExit(['AwaitExpression', 'YieldExpression', 'ForOfStatement', 'ForStatement', 'BlockStatement'], node => {
		if (!isSuspensionPoint(node)) {
			return;
		}

		const functionNode = getEnclosingFunction(node);
		if (functionNode) {
			suspendedFunctions.add(functionNode);
		}
	});

	return (node, functionNode) => {
		if (suspendedFunctions.has(functionNode)) {
			return true;
		}

		for (let child = node, current = node.parent; current && current !== functionNode; child = current, current = current.parent) {
			// Classic `for` header resources are disposed on loop exit. Only child suspension points can affect a later iteration.
			if (
				isRepeatedLoopPart(current, child)
				&& (isSuspendingIteration(current) || getVisitorChildNodes(current, visitorKeys).some(child => containsSuspensionPoint(child, visitorKeys)))
			) {
				return true;
			}
		}

		return false;
	};
};

export {
	trackEventHandlerSuspension,
	eventParameterNamePattern,
};
