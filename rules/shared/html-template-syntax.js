/**
@import {ParserOptions} from '@html-eslint/parser';
*/

export const defaultHtmlTemplateDelimiters = ['{{', '{%', '<%', '${'];

/**
Get the opening delimiters from either supported HTML template syntax format.

@param {unknown} [templateSyntax] - The value from ESLint's language options.
@returns {string[]}
*/
export function getHtmlTemplateDelimiters(templateSyntax) {
	const syntax = /** @type {ParserOptions['templateEngineSyntax']} */ (templateSyntax);
	return Array.isArray(syntax) ? syntax.map(({open}) => open) : Object.keys(syntax ?? {});
}
