import {findVariable} from '@eslint-community/eslint-utils';
import {isFunction} from '../ast/index.js';
import {getVariableInitializerFromDefinition} from './get-const-variable-initializer.js';
import {hasWriteAfterInitialization} from './scope.js';
import unwrapTypeScriptExpression from './unwrap-typescript-expression.js';

/**
Get the function or class from a named definition or a direct variable initializer.

@param {import('./get-const-variable-initializer.js').ScopeDefinition} definition
*/
export function getFunctionOrClassFromDefinition(definition) {
	// A declaration such as `let foo;` or `declare const foo` has no initializer.
	const node = definition.type === 'FunctionName' || definition.type === 'ClassName'
		? definition.node
		: unwrapTypeScriptExpression(getVariableInitializerFromDefinition(definition));
	if (node && (isFunction(node) || node.type === 'ClassDeclaration' || node.type === 'ClassExpression')) {
		return node;
	}
}

/**
Get a runtime function from a scope definition.

@param {import('./get-const-variable-initializer.js').ScopeDefinition} definition
*/
export function getFunctionFromDefinition(definition) {
	const node = getFunctionOrClassFromDefinition(definition);
	return node && isFunction(node) ? node : undefined;
}

/**
Get the function that an identifier refers to, when it is declared in the same file and never reassigned.

This is a `function` declaration, or a variable (not destructured) initialized with a function or arrow expression. TypeScript overloads resolve to their single implementation, and TypeScript wrappers around the initializer are unwrapped. Returns `undefined` for anything else, including ambiguous declarations and variables that are written after their declaration.

@param {import('estree').Node} node - The identifier. Any other node returns `undefined`.
@param {import('eslint').Rule.RuleContext} context

@example
```
const callback = (value, index) => value;
array.map(callback);
//        ^^^^^^^^ Returns the arrow function
```
*/
export default function getFunctionFromIdentifier(node, context) {
	if (node.type !== 'Identifier') {
		return;
	}

	const variable = findVariable(context.sourceCode.getScope(node), node);
	if (!variable || hasWriteAfterInitialization(variable)) {
		return;
	}

	// `declare function` and overload signatures have no body
	const definitions = variable.defs.filter(definition => definition.type !== 'FunctionName' || definition.node.body);
	if (definitions.length !== 1) {
		return;
	}

	return getFunctionFromDefinition(definitions[0]);
}
