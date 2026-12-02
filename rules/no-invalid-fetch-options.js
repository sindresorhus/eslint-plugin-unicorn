import {getPropertyName} from '@eslint-community/eslint-utils';
import {isCallExpression, isNewExpression, isPrototypeSetterProperty} from './ast/index.js';
import {
	getConstVariableInitializer,
	getStaticValueForControlFlow,
	isString,
	unwrapTypeScriptExpression,
} from './utils/index.js';

const MESSAGE_ID_ERROR = 'no-invalid-fetch-options';
const messages = {
	[MESSAGE_ID_ERROR]: '"body" is not allowed when method is "{{method}}".',
};

// `'method'`, `['method']` and `[`method`]` are the same property
const isObjectPropertyWithName = (node, name) =>
	node.type === 'Property'
	&& getPropertyName(node) === name;

// A spread or a computed key with an unknown name can replace an earlier option.
const mayOverrideProperty = (properties, propertyIndex) => properties.slice(propertyIndex + 1).some(property =>
	property.type === 'SpreadElement' || (property.computed && getPropertyName(property) === null));

function getOption(options, name) {
	if (!options) {
		return {};
	}

	const node = unwrapTypeScriptExpression(options);
	if (node.type !== 'ObjectExpression') {
		return;
	}

	const {properties} = node;
	// The last own property with this name overrides all earlier ones.
	const index = properties.findLastIndex(property => isObjectPropertyWithName(property, name));
	if (mayOverrideProperty(properties, index)) {
		return;
	}

	const property = properties[index];
	if (property) {
		return property.kind === 'init' ? {property} : undefined;
	}

	// An explicit prototype can supply an inherited option when there is no own property.
	if (properties.some(property => isPrototypeSetterProperty(property))) {
		return;
	}

	return {};
}

function getMethodValue(options, context) {
	const option = getOption(options, 'method');
	if (option) {
		return option.property ? getStaticValueForControlFlow(option.property.value, context) : {value: undefined};
	}
}

function getBodyProperty(options, context, mustBeKnown = false) {
	const property = getOption(options, 'body')?.property;
	if (!property) {
		return;
	}

	const valueNode = unwrapTypeScriptExpression(property.value);
	// `void …` always evaluates to `undefined`, so the body is effectively absent.
	if (valueNode.type === 'UnaryExpression' && valueNode.operator === 'void') {
		return;
	}

	const result = getStaticValueForControlFlow(valueNode, context);
	if (result) {
		return result.value === null || result.value === undefined ? undefined : property;
	}

	if (!mustBeKnown || isString(property.value, context) || valueNode.type === 'NewExpression') {
		return property;
	}
}

function getInputInitializer(node, context) {
	node = unwrapTypeScriptExpression(node);
	return unwrapTypeScriptExpression(getConstVariableInitializer(node, context) ?? node);
}

function getInputChain(input, context) {
	const requests = new Set();
	while (true) {
		const initializer = getInputInitializer(input, context);
		if (
			!isNewExpression(initializer, {name: 'Request', minimumArguments: 1})
			|| initializer.arguments[0].type === 'SpreadElement'
			|| requests.has(initializer)
		) {
			return {requests, input, initializer};
		}

		requests.add(initializer);
		input = initializer.arguments[0];
	}
}

function getInputMethod({requests, input, initializer}, context) {
	// A Request input supplies its own method when the options omit it.
	for (const request of requests) {
		const method = getMethodValue(request.arguments[1], context);
		if (!method || method.value !== undefined) {
			return method?.value;
		}
	}

	// An unknown input can be a Request with a different method. Keep the original node for its type annotation.
	if (isNewExpression(initializer, {name: 'URL'}) || isString(input, context) || isString(initializer, context)) {
		return 'GET';
	}
}

function getFetchOptionsProblem(context, call) {
	const [input, options] = call.arguments;
	if (input.type === 'SpreadElement') {
		return;
	}

	// `as`, `satisfies` and `!` are erased at compile time, the object literal is what runs
	const node = unwrapTypeScriptExpression(options);
	if (node.type !== 'ObjectExpression') {
		return;
	}

	const explicitMethod = getMethodValue(node, context);
	if (!explicitMethod) {
		return;
	}

	const inputChain = getInputChain(input, context);
	let method = explicitMethod.value === undefined ? getInputMethod(inputChain, context) : explicitMethod.value;

	if (typeof method !== 'string') {
		return;
	}

	method = method.toUpperCase();
	if (method !== 'GET' && method !== 'HEAD') {
		return;
	}

	const body = getBodyProperty(node, context);
	// An absent or null body option does not clear a Request's body.
	if (!body && inputChain.requests.values().every(request => !getBodyProperty(request.arguments[1], context, true))) {
		return;
	}

	return {
		node: body?.key ?? getOption(node, 'method')?.property?.key ?? node,
		messageId: MESSAGE_ID_ERROR,
		data: {method},
	};
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	context.on('CallExpression', callExpression => {
		if (!isCallExpression(callExpression, {
			name: 'fetch',
			minimumArguments: 2,
			optional: false,
		})) {
			return;
		}

		return getFetchOptionsProblem(context, callExpression);
	});

	context.on('NewExpression', newExpression => {
		if (!isNewExpression(newExpression, {
			name: 'Request',
			minimumArguments: 2,
		})) {
			return;
		}

		return getFetchOptionsProblem(context, newExpression);
	});
};

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'problem',
		docs: {
			description: 'Disallow invalid options in `fetch()` and `new Request()`.',
			recommended: 'unopinionated',
		},
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
