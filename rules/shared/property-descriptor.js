import {findVariable, getPropertyName} from '@eslint-community/eslint-utils';
import {isMethodCall} from '../ast/index.js';
import {getOutermostTypeScriptExpression, getStaticValueForControlFlow, unwrapTypeScriptExpression} from '../utils/index.js';

const primitiveExpressionTypes = new Set(['BinaryExpression', 'TemplateLiteral', 'UnaryExpression', 'UpdateExpression']);

const isPrimitive = value => value === null || !['object', 'function'].includes(typeof value);

function getPropertyKey(node, context) {
	if (!node.computed) {
		return getPropertyName(node) ?? undefined;
	}

	const key = node.type === 'MemberExpression' ? node.property : node.key;
	const staticValue = getStaticValueForControlFlow(key, context);
	if (!staticValue || !isPrimitive(staticValue.value)) {
		return;
	}

	return typeof staticValue.value === 'symbol' ? staticValue.value : String(staticValue.value);
}

export function getDescriptorArgument(node, context) {
	if (!isMethodCall(node, {
		objects: ['Object', 'Reflect'],
		optionalCall: false,
		optionalMember: false,
	})) {
		return;
	}

	const method = getPropertyKey(node.callee, context);
	const isMap = node.callee.object.name === 'Object' && ['defineProperties', 'create'].includes(method);
	if (method !== 'defineProperty' && !isMap) {
		return;
	}

	const argumentIndex = isMap ? 1 : 2;
	if (
		node.arguments.length <= argumentIndex
		|| node.arguments.slice(0, argumentIndex + 1).some(argument => argument.type === 'SpreadElement')
	) {
		return;
	}

	return {node: node.arguments[argumentIndex], isMap};
}

function getObjectVariable(node, context) {
	if (node.type !== 'Identifier') {
		return;
	}

	const variable = findVariable(context.sourceCode.getScope(node), node);
	const definition = variable?.defs.length === 1 ? variable.defs[0] : undefined;
	if (
		definition?.type !== 'Variable'
		|| definition.parent.kind !== 'const'
		|| definition.node.id !== definition.name
		|| definition.parent.parent.type === 'ExportNamedDeclaration'
		|| unwrapTypeScriptExpression(definition.node.init)?.type !== 'ObjectExpression'
	) {
		return;
	}

	return variable;
}

function isSafeMapObject(node, context) {
	node = getOutermostTypeScriptExpression(node);
	const argument = getDescriptorArgument(node.parent, context);
	if (argument?.isMap && argument.node === node) {
		return true;
	}

	const declaration = node.parent;
	if (declaration.type !== 'VariableDeclarator' || declaration.init !== node) {
		return false;
	}

	const variable = getObjectVariable(declaration.id, context);
	return Boolean(variable && isSafeObjectVariable(variable, true, context));
}

function isSafeObjectUse(node, isMap, context) {
	node = getOutermostTypeScriptExpression(node);
	const argument = getDescriptorArgument(node.parent, context);
	if (argument?.isMap === isMap && argument.node === node) {
		return true;
	}

	const property = node.parent;
	return !isMap
		&& property.type === 'Property'
		&& property.kind === 'init'
		&& property.value === node
		&& property.parent.type === 'ObjectExpression'
		&& isSafeMapObject(property.parent, context);
}

// Only descriptor/map consumption is allowed. Member reads, aliases, exports, and arbitrary arguments could expose the object to mutation.
function isSafeObjectVariable(variable, isMap, context) {
	return variable.references.some(reference => reference.isRead())
		&& variable.references.every(reference => reference.init
			|| (reference.isReadOnly() && isSafeObjectUse(reference.identifier, isMap, context)));
}

export function getObjectExpression(node, isMap, context) {
	node = unwrapTypeScriptExpression(node);
	if (node.type === 'ObjectExpression') {
		return node;
	}

	const variable = getObjectVariable(node, context);
	if (
		!variable
		|| context.sourceCode.getRange(variable.defs[0].node)[1] > context.sourceCode.getRange(node)[0]
		|| !isSafeObjectVariable(variable, isMap, context)
	) {
		return;
	}

	return unwrapTypeScriptExpression(variable.defs[0].node.init);
}

export function getEffectiveProperties(node, isMap, context) {
	const properties = new Map();
	for (const property of node.properties) {
		if (property.type !== 'Property') {
			return;
		}

		const key = getPropertyKey(property, context);
		if (key === undefined) {
			return;
		}

		// This syntax sets the prototype rather than defining an own property. Map prototypes do not contribute descriptor entries.
		if (key === '__proto__' && !property.computed && !property.shorthand && !property.method && property.kind === 'init') {
			const value = unwrapTypeScriptExpression(property.value);
			if (!isMap && !(value.type === 'Literal' && value.value === null)) {
				return;
			}

			continue;
		}

		properties.set(key, property);
	}

	return properties;
}

export function isNonObjectDescriptor(node, context) {
	node = unwrapTypeScriptExpression(node);
	if (primitiveExpressionTypes.has(node.type) || (node.type === 'Literal' && !node.regex)) {
		return true;
	}

	const staticValue = getStaticValueForControlFlow(node, context);
	return Boolean(staticValue && isPrimitive(staticValue.value));
}

function isNonCallableAccessor(node, context) {
	node = unwrapTypeScriptExpression(node);
	if (node.type === 'UnaryExpression' && node.operator === 'void') {
		return false;
	}

	if (['Literal', 'ArrayExpression', 'ObjectExpression'].includes(node.type) || primitiveExpressionTypes.has(node.type)) {
		return true;
	}

	const staticValue = getStaticValueForControlFlow(node, context);
	return Boolean(staticValue && staticValue.value !== undefined && typeof staticValue.value !== 'function');
}

export const hasIncompatibleDescriptorFields = properties =>
	(properties.has('get') || properties.has('set')) && (properties.has('value') || properties.has('writable'));

export const isNonCallableAccessorProperty = (name, property, context) =>
	['get', 'set'].includes(name) && property.kind === 'init' && isNonCallableAccessor(property.value, context);
