import {findVariable} from '@eslint-community/eslint-utils';

/**
@import {AstNode} from '../ast/ast-node.js';
@import {SourceCode} from 'eslint';
*/

/**
@typedef {{type: string, node: AstNode, name: AstNode, parent?: AstNode | null | undefined}} ScopeDefinition
*/

/**
Get the declarator of a directly bound variable. A declaration kind can limit the lookup to `const`, `let`, or another kind.

@param {ScopeDefinition | undefined} definition
@param {Extract<AstNode, {type: 'VariableDeclaration'}>['kind']} [kind]
*/
function getVariableDeclarator(definition, kind) {
	if (
		definition?.type !== 'Variable'
		|| definition.node.type !== 'VariableDeclarator'
		|| definition.node.id !== definition.name
	) {
		return;
	}

	// `definition.kind` is undefined under `@typescript-eslint/parser`, but `definition.parent` is the `VariableDeclaration` under both parsers.
	if (kind !== undefined && (definition.parent?.type !== 'VariableDeclaration' || definition.parent.kind !== kind)) {
		return;
	}

	return definition.node;
}

/**
Get the initializer of a directly bound variable of the given declaration kind, if specified.

@param {ScopeDefinition | undefined} definition
@param {Extract<AstNode, {type: 'VariableDeclaration'}>['kind']} [kind]
*/
export function getVariableInitializerFromDefinition(definition, kind) {
	return getVariableDeclarator(definition, kind)?.init ?? undefined;
}

/**
Get the declarator of a `const` variable referenced by an identifier, including declarations without an initializer.

Destructured bindings (`const {foo} = bar`) return `undefined`, since the initializer is not the value of the binding.

@param {AstNode} node
@param {{sourceCode: Pick<SourceCode, 'getScope'>}} context
*/
export function getConstVariableDeclarator(node, context) {
	if (node.type !== 'Identifier') {
		return;
	}

	const variable = findVariable(context.sourceCode.getScope(node), node);
	if (!variable || variable.defs.length !== 1) {
		return;
	}

	return getVariableDeclarator(variable.defs[0], 'const');
}

/**
Get the initializer of a `const` variable referenced by an identifier, or `undefined` if no directly bound initializer is available.

@param {AstNode} node
@param {{sourceCode: Pick<SourceCode, 'getScope'>}} context
*/
export default function getConstVariableInitializer(node, context) {
	return getConstVariableDeclarator(node, context)?.init ?? undefined;
}
