import {getStaticStringValue, isRegexLiteral} from '../ast/index.js';
import {isSignedNumericLiteral} from './numeric.js';
import {isTypeScriptConstAssertion} from './unwrap-typescript-expression.js';

// Object-valued keys can invoke user code during coercion.
export const isLiteralPropertyKey = node => (node.type === 'Literal' && !node.regex)
	|| getStaticStringValue(node) !== undefined
	|| isSignedNumericLiteral(node);

export const isPropertyWithStaticKey = node => node.type === 'Property' && (!node.computed || isLiteralPropertyKey(node.key));

export function isLiteralValue(node) {
	switch (node.type) {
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
			return isRegexLiteral(node) || isLiteralPropertyKey(node);
		}
	}
}
