import {isExpressionStatement} from '../ast/index.js';
import {getOutermostChainAndTypeScriptExpression} from './unwrap-typescript-expression.js';

// A sequence expression discards the value of every element but the last one, and the last element hands the sequence's value on to whatever comes next.
const isDiscardedBySequence = node => {
	const {parent} = node;
	return parent.type === 'SequenceExpression'
		&& (parent.expressions.at(-1) !== node || isValueNotUsable(parent));
};

function isValueNotUsable(node) {
	return isExpressionStatement(node.parent) || isDiscardedBySequence(node);
}

export default isValueNotUsable;

/**
Check for discarded values, including conditional branches, TypeScript wrappers, `void`, and `for` initializers and updates. Use `isValueNotUsable` for direct discards in statements and sequences only.
*/
export function isExpressionValueDiscarded(node) {
	const expression = getOutermostChainAndTypeScriptExpression(node);
	const {parent} = expression;
	switch (parent.type) {
		case 'ExpressionStatement': {
			return true;
		}

		case 'UnaryExpression': {
			// The `void` operator explicitly discards the return value.
			return parent.operator === 'void';
		}

		case 'ForStatement': {
			return parent.init === expression || parent.update === expression;
		}

		case 'SequenceExpression': {
			return parent.expressions.at(-1) !== expression || isExpressionValueDiscarded(parent);
		}

		case 'LogicalExpression': {
			return parent.right === expression && isExpressionValueDiscarded(parent);
		}

		case 'ConditionalExpression': {
			return parent.test !== expression && isExpressionValueDiscarded(parent);
		}

		default: {
			return false;
		}
	}
}
