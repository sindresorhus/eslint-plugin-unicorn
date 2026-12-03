import {getStaticStringValue, isCallExpression} from '../ast/index.js';

/**
Check for an import declaration that names one of the given modules.

@param {import('../ast/ast-node.js').AstNode} node
@param {ReadonlySet<string>} moduleNames
*/
export const isImportOf = (node, moduleNames) => node.type === 'ImportDeclaration' && typeof node.source.value === 'string' && moduleNames.has(node.source.value);

/**
Check for a plain `require()` call that names one of the given modules.

@param {import('../ast/ast-node.js').AstNode} node
@param {ReadonlySet<string>} moduleNames
*/
export function isRequireOf(node, moduleNames) {
	if (!isCallExpression(node, {name: 'require', argumentsLength: 1, optional: false})) {
		return false;
	}

	const call = /** @type {import('../ast/ast-node.js').CallExpression} */ (node);
	const name = getStaticStringValue(call.arguments[0]);
	return name !== undefined && moduleNames.has(name);
}
