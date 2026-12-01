import {isSemicolonToken} from '@eslint-community/eslint-utils';
import {canBeDirective, isDirective, isFunction} from '../ast/index.js';
import {getPreviousNode} from '../utils/get-sibling-node.js';
import needsSemicolon from '../utils/needs-semicolon.js';

const isWhitespaceOnly = text => /^\s*$/.test(text);

const isErasedTypeScriptStatement = statement =>
	statement.type === 'TSTypeAliasDeclaration'
	|| statement.type === 'TSInterfaceDeclaration'
	|| statement.type === 'TSDeclareFunction'
	|| statement.declare === true
	|| statement.declaration?.declare === true
	|| statement.importKind === 'type'
	|| statement.exportKind === 'type';

function couldExposeDirective(firstStatement, lastStatement, context) {
	const {sourceCode} = context;
	const {parent} = lastStatement;
	if (parent.type !== 'Program' && !(parent.type === 'BlockStatement' && isFunction(parent.parent))) {
		return false;
	}

	// Outside TypeScript, a directive has to start with a bare string token.
	const nextToken = sourceCode.getTokenAfter(lastStatement);
	if (!nextToken || (nextToken.type !== 'String' && !sourceCode.parserServices?.esTreeNodeToTSNodeMap)) {
		return false;
	}

	const {body} = parent;
	const lastIndex = body.indexOf(lastStatement);
	// At the top level, an erased TypeScript statement cannot separate a directive from the emitted prologue.
	// In functions, also preserve the source boundary: a new "use strict" directive can make the parameters invalid.
	if (
		parent.type === 'Program'
		&& isErasedTypeScriptStatement(firstStatement)
		&& body.slice(body.indexOf(firstStatement), lastIndex + 1).every(statement => isErasedTypeScriptStatement(statement))
	) {
		return false;
	}

	// Other fixes can remove earlier statements in the same pass and expose a new directive.
	for (let index = lastIndex + 1; index < body.length; index++) {
		const statement = body[index];
		if (!isErasedTypeScriptStatement(statement)) {
			return !isDirective(statement) && canBeDirective(statement, context);
		}
	}

	return false;
}

// Test both boundaries so the edit is safe even if other fixes remove nearby statements in the same pass.
export function getStatementSeparator(firstStatement, context, lastStatement = firstStatement) {
	const tokenBefore = context.sourceCode.getTokenBefore(firstStatement);
	const terminatesPreviousStatement = needsSemicolon(tokenBefore, context);
	if (!couldExposeDirective(firstStatement, lastStatement, context)) {
		return terminatesPreviousStatement ? ';' : '';
	}

	// An ASI-terminated statement can absorb the separator, even if TypeScript later erases it.
	const previousStatement = getPreviousNode(firstStatement, context);
	if (terminatesPreviousStatement || (previousStatement && !isSemicolonToken(tokenBefore) && isErasedTypeScriptStatement(previousStatement))) {
		return ';;';
	}

	return ';';
}

/**
Remove a statement, or an array of consecutive statements (first to last), along with the surrounding whitespace, while preserving comments. When the preceding expression needs a boundary, replace only the statements with the necessary semicolons.

@param {import('estree').Statement | import('estree').Statement[]} statements - A statement, or an array of consecutive statements. Everything from the first to the last statement is removed, including comments between them.
@param {import('eslint').Rule.RuleContext} context
@param {import('eslint').Rule.RuleFixer} fixer
@param {boolean} [preserveSemiColon] - Keep the semicolon of the last statement.
@returns {import('eslint').Rule.Fix}
*/
export default function removeStatement(statements, context, fixer, preserveSemiColon = false) {
	const {sourceCode} = context;
	const {lines} = sourceCode;
	const [firstStatement, lastStatement] = Array.isArray(statements) ? [statements[0], statements.at(-1)] : [statements, statements];

	// Removing statements can expose the preceding expression to a following continuation. Preserve the boundary independently of other fixes removing surrounding statements.
	const separator = getStatementSeparator(firstStatement, context, lastStatement);
	if (separator) {
		return fixer.replaceTextRange([sourceCode.getRange(firstStatement)[0], sourceCode.getRange(lastStatement)[1]], separator);
	}

	let endToken = lastStatement;

	if (preserveSemiColon) {
		const [penultimateToken, lastToken] = sourceCode.getLastTokens(lastStatement, 2);

		if (isSemicolonToken(lastToken)) {
			endToken = penultimateToken;
		}
	}

	const startLocation = sourceCode.getLoc(firstStatement).start;
	const endLocation = sourceCode.getLoc(endToken).end;

	const textBefore = lines[startLocation.line - 1].slice(0, startLocation.column);
	const textAfter = lines[endLocation.line - 1].slice(endLocation.column);

	let [start] = sourceCode.getRange(firstStatement);
	let [, end] = sourceCode.getRange(endToken);

	if (isWhitespaceOnly(textBefore) && isWhitespaceOnly(textAfter)) {
		end += textAfter.length;

		// A line terminator can be a two-character `\r\n`, so it has to be measured instead of assumed
		const {text} = sourceCode;

		// Absorb the own line, including its indentation
		start = sourceCode.getIndexFromLoc({line: startLocation.line, column: 0});

		if (start === 0) {
			// On the first line there is no preceding line terminator to absorb, so take the trailing one instead, unless it is the end of the file.
			end += text.startsWith('\r\n', end) ? 2 : Math.min(1, text.length - end);
		} else {
			// And the line terminator before it, a line always starts right after one
			start -= text.startsWith('\r\n', start - 2) ? 2 : 1;
		}
	}

	return fixer.removeRange([start, end]);
}
