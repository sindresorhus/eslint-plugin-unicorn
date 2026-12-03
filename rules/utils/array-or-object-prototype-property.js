import {
	isMemberExpression,
	isEmptyArrayExpression,
} from '../ast/index.js';

/**
@param {
	{
		object?: string,
		property?: string,
		properties?: string[],
	}
} [options]
@returns {boolean | undefined}
*/
function isPrototypeProperty(node, options) {
	const {
		object,
		property,
		properties,
	} = {
		property: '',
		properties: [],
		...options,
	};

	if (!isMemberExpression(node, {
		property,
		properties,
		optional: false,
	})) {
		return;
	}

	const objectNode = node.object;

	return (
		// `Object.prototype.method` or `Array.prototype.method`
		isMemberExpression(objectNode, {
			object,
			property: 'prototype',
			optional: false,
		})
		// `[].method`
		|| (object === 'Array' && isEmptyArrayExpression(objectNode))
	);
}

export const isArrayPrototypeProperty = (node, options) => isPrototypeProperty(node, {...options, object: 'Array'});
