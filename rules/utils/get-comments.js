/**
Get all comments in the file, regardless of language. JavaScript/TypeScript expose them via `sourceCode.getAllComments()`, while non-JavaScript languages (for example CSS via `@eslint/css`) expose them on `sourceCode.comments`. Some plugins like `@html-eslint` have `getAllComments()` but it returns `[]` — in that case we fall back to `sourceCode.comments`.

@param {import('eslint').Rule.RuleContext} context
@returns {Array<object>}
*/
export default function getComments(context) {
	const {sourceCode} = context;
	const fromGetAllComments = sourceCode.getAllComments?.();
	if (fromGetAllComments?.length) {
		return fromGetAllComments;
	}

	return sourceCode.comments ?? [];
}

/**
Get the raw source range of a comment.

`@eslint/json` block comment ranges count CRLF as one character, so derive multiline `BlockComment` ranges from locations when the language supports index conversion.

@param {import('eslint').Rule.RuleContext} context
@param {object} comment
@returns {[number, number]}
*/
export function getCommentRange(context, comment) {
	const {sourceCode} = context;
	if (comment.type === 'BlockComment' && typeof sourceCode.getIndexFromLoc === 'function') {
		const {start, end} = sourceCode.getLoc(comment);
		if (start.line !== end.line) {
			return [sourceCode.getIndexFromLoc(start), sourceCode.getIndexFromLoc(end)];
		}
	}

	return sourceCode.getRange(comment);
}

function * getHtmlCommentParts(text) {
	for (let start = text.indexOf('<!--'); start !== -1; start = text.indexOf('<!--', start)) {
		const close = text.indexOf('-->', start + 4);
		const end = close === -1 ? text.length : close + 3;
		yield {start, end, content: text.slice(start + 4, close === -1 ? end : close)};
		start = end;
	}
}

/**
Get the HTML comments (`<!-- … -->`) in a Markdown file (`@eslint/markdown`), which does not expose comments. Only the HTML nodes of the Markdown AST are searched, so text that looks like a comment inside inline code or a code block is ignored.

Each comment is a `Block` comment. The `value` excludes Markdown container prefixes, while `rawValue`, `range`, and `loc` refer to the source text. An unclosed comment runs to the end of its HTML node. For other languages, it returns an empty array.

@param {import('eslint').Rule.RuleContext} context
@returns {Array<{type: 'Block', value: string, rawValue: string, range: [number, number], loc: import('eslint').AST.SourceLocation}>}
*/
export function getMarkdownHtmlComments(context) {
	const {sourceCode} = context;
	const comments = [];

	const collectComments = node => {
		if (node.type === 'html' && typeof node.position?.start?.offset === 'number') {
			const nodeStart = node.position.start.offset;
			// Markdown node values drop line prefixes inside lists and blockquotes.
			const rawText = sourceCode.getText(node);
			const logicalComments = node.value === rawText ? undefined : getHtmlCommentParts(node.value);

			for (const {start, end, content: rawValue} of getHtmlCommentParts(rawText)) {
				const range = [nodeStart + start, nodeStart + end];

				comments.push({
					type: 'Block',
					value: logicalComments?.next().value?.content ?? rawValue,
					rawValue,
					range,
					loc: {
						start: sourceCode.getLocFromIndex(range[0]),
						end: sourceCode.getLocFromIndex(range[1]),
					},
				});
			}
		}

		for (const child of node.children ?? []) {
			collectComments(child);
		}
	};

	if (sourceCode.ast?.type === 'root') {
		collectComments(sourceCode.ast);
	}

	return comments;
}
