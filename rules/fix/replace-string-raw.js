// Replace `StringLiteral` or `TemplateLiteral` node with raw text
const replaceStringRaw = (node, raw, context, fixer) =>
	fixer.replaceTextRange(
		// Ignore quotes and backticks
		[
			context.sourceCode.getRange(node)[0] + 1,
			context.sourceCode.getRange(node)[1] - 1,
		],
		raw,
	);

export function replaceJsxAttributeValue(node, value, context, fixer) {
	// JSX attribute strings don't support backslash escapes, so encode the delimiter
	// quote as an HTML entity (which JSX decodes) instead of escaping it.
	const [quote] = node.raw;
	const entity = quote === '"' ? '&quot;' : '&#39;';
	// Encode ampersands first so the parser doesn't decode entity-like text in the replacement.
	const raw = value.replaceAll('&', '&amp;').replaceAll(quote, () => entity);
	return replaceStringRaw(node, raw, context, fixer);
}

export default replaceStringRaw;
