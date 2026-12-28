import {isEmptyObjectExpression, isNullLiteral, isUndefined} from '../ast/index.js';
import {isGlobalIdentifier} from '../utils/index.js';

// `{...{}}`, `{...undefined}`, and `{...null}` all spread nothing.
const isEmptySpreadBranch = (node, context) =>
	isEmptyObjectExpression(node)
	|| (isUndefined(node) && isGlobalIdentifier(node, context))
	|| isNullLiteral(node);

// Get the branch that contributes properties and the condition under which it runs.
export function getConditionalSpreadParts(node, context) {
	if (node.type === 'LogicalExpression' && node.operator === '&&' && !isEmptySpreadBranch(node.right, context)) {
		return {test: node.left, value: node.right, negated: false};
	}

	if (node.type !== 'ConditionalExpression') {
		return;
	}

	const negated = isEmptySpreadBranch(node.consequent, context);
	if (negated === isEmptySpreadBranch(node.alternate, context)) {
		return;
	}

	return {
		test: node.test,
		value: negated ? node.alternate : node.consequent,
		fallback: negated ? node.consequent : node.alternate,
		negated,
	};
}
