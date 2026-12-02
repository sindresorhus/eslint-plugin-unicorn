import {
	getDescriptorArgument,
	getObjectExpression,
	getEffectiveProperties,
	hasIncompatibleDescriptorFields,
	isNonObjectDescriptor,
	isNonCallableAccessorProperty,
} from './shared/property-descriptor.js';

/**
@import * as ESLint from 'eslint';
*/

const messages = {
	'incompatible-fields': 'A property descriptor cannot combine `get` or `set` with `value` or `writable`.',
	'non-object-descriptor': 'A property descriptor must be an object.',
	'non-callable-accessor': 'The `{{name}}` field must be a function or `undefined`.',
	'unknown-field': 'Unknown property descriptor field `{{name}}`.',
	'rename-writeable': 'Rename `writeable` to `writable`.',
};

const descriptorFields = new Set(['value', 'writable', 'get', 'set', 'enumerable', 'configurable']);

function getWriteableSuggestion(property, context) {
	const {sourceCode} = context;
	if (sourceCode.getCommentsInside(property.key).length > 0) {
		return;
	}

	let replacement = property.computed || property.key.type === 'Literal' ? '\'writable\'' : 'writable';
	if (property.shorthand) {
		replacement = `writable: ${sourceCode.getText(property.key)}`;
	}

	return {messageId: 'rename-writeable', fix: fixer => fixer.replaceText(property.key, replacement)};
}

function * getDescriptorProblems(node, context, checkedDescriptors) {
	const descriptor = getObjectExpression(node, false, context);
	if (!descriptor) {
		if (isNonObjectDescriptor(node, context)) {
			yield {node, messageId: 'non-object-descriptor'};
		}

		return;
	}

	if (checkedDescriptors.has(descriptor)) {
		return;
	}

	checkedDescriptors.add(descriptor);
	const properties = getEffectiveProperties(descriptor, false, context);
	if (!properties) {
		return;
	}

	const hasAccessor = properties.has('get') || properties.has('set');
	if (hasIncompatibleDescriptorFields(properties)) {
		yield {node: descriptor, messageId: 'incompatible-fields'};
	}

	for (const [name, property] of properties) {
		if (!descriptorFields.has(name)) {
			const problem = {
				node: property.key,
				messageId: 'unknown-field',
				data: {name: typeof name === 'symbol' ? context.sourceCode.getText(property.key) : name},
			};
			if (name === 'writeable' && !hasAccessor && !properties.has('writable')) {
				const suggestion = getWriteableSuggestion(property, context);
				if (suggestion) {
					problem.suggest = [suggestion];
				}
			}

			yield problem;
			continue;
		}

		// Accessor syntax on the descriptor itself supplies the result of reading a field, not the function stored in the field.
		if (isNonCallableAccessorProperty(name, property, context)) {
			yield {node: property.value, messageId: 'non-callable-accessor', data: {name}};
		}
	}
}

/**
@param {ESLint.Rule.RuleContext} context
*/
const create = context => {
	const checkedDescriptors = new WeakSet();
	context.on('CallExpression', function * (node) {
		const argument = getDescriptorArgument(node, context);
		if (!argument) {
			return;
		}

		if (!argument.isMap) {
			yield * getDescriptorProblems(argument.node, context, checkedDescriptors);
			return;
		}

		const object = getObjectExpression(argument.node, true, context);
		const properties = object && getEffectiveProperties(object, true, context);
		if (!properties) {
			return;
		}

		for (const property of properties.values()) {
			if (property.kind === 'init') {
				yield * getDescriptorProblems(property.value, context, checkedDescriptors);
			}
		}
	});
};

/**
@type {ESLint.Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'problem',
		docs: {
			description: 'Disallow invalid property descriptors.',
			recommended: 'unopinionated',
		},
		hasSuggestions: true,
		schema: [],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
