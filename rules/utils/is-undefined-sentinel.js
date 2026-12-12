import {isUndefined} from '../ast/index.js';
import isGlobalIdentifier from './is-global-identifier.js';

// Other `void` operands can have side effects that removing the comparison would discard.
const isVoidZero = node => node.type === 'UnaryExpression'
	&& node.operator === 'void'
	&& node.argument.type === 'Literal'
	&& node.argument.value === 0;

export default function isUndefinedSentinel(node, context) {
	return (isUndefined(node) && isGlobalIdentifier(node, context)) || isVoidZero(node);
}
