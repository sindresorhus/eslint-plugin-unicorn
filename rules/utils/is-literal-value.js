import {getStaticStringValue, isNumericLiteral} from '../ast/index.js';
import {isNumeric} from './numeric.js';
import {isTypeScriptConstAssertion} from './unwrap-typescript-expression.js';

const isSignedNumericLiteral = node => node.type === 'UnaryExpression'
	&& ((node.operator === '-' && isNumeric(node.argument))
		|| (node.operator === '+' && isNumericLiteral(node.argument)));

// Object-valued keys can invoke user code during coercion.
export const isLiteralPropertyKey = node => (node.type === 'Literal' && !node.regex)
	|| getStaticStringValue(node) !== undefined
	|| isSignedNumericLiteral(node);

export const isPropertyWithStaticKey = node => node.type === 'Property' && (!node.computed || isLiteralPropertyKey(node.key));

export function isLiteralValue(node) {
	switch (node.type) {
		case 'Literal': {
			return true;
		}

		case 'TemplateLiteral': {
			return getStaticStringValue(node) !== undefined;
		}

		case 'UnaryExpression': {
			return isSignedNumericLiteral(node);
		}

		case 'ArrayExpression': {
			return node.elements.every(element => !element || isLiteralValue(element));
		}

		case 'ObjectExpression': {
			return node.properties.every(property =>
				isPropertyWithStaticKey(property)
				&& property.kind === 'init'
				&& isLiteralValue(property.value));
		}

		case 'TSAsExpression':
		case 'TSTypeAssertion': {
			return isTypeScriptConstAssertion(node) && isLiteralValue(node.expression);
		}

		default: {
			return false;
		}
	}
}
