import {getStaticStringValue} from '../ast/index.js';

/**
Get the expression after an exact string prefix in a concatenation or a template literal.
*/
export default function getStringPrefixedExpression(node, ...prefixes) {
	if (
		node.type === 'BinaryExpression'
		&& node.operator === '+'
		&& prefixes.includes(getStaticStringValue(node.left))
	) {
		return node.right;
	}

	if (
		node.type === 'TemplateLiteral'
		&& node.expressions.length === 1
		&& prefixes.includes(node.quasis[0].value.cooked)
		&& node.quasis[1].value.cooked === ''
	) {
		return node.expressions[0];
	}
}
