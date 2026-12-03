/**
Check whether a statement declares a resource with `using` or `await using`.

@param {import('../ast/ast-node.js').AstNode | null | undefined} node
*/
export const isUsingDeclaration = node =>
	node?.type === 'VariableDeclaration' && (node.kind === 'using' || node.kind === 'await using');

/**
Check whether a statement declares a resource disposed with an implicit `await`.

@param {import('../ast/ast-node.js').AstNode | null | undefined} node
*/
export const isAwaitUsingDeclaration = node => node?.type === 'VariableDeclaration' && node.kind === 'await using';

/**
Check whether a statement list directly declares a resource that is disposed when leaving the scope.

@param {readonly import('../ast/ast-node.js').AstNode[]} statements
*/
export const hasUsingDeclaration = statements => statements.some(statement => isUsingDeclaration(statement));
