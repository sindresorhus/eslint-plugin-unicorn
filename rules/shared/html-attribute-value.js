/**
@import {TextSourceCode} from '@eslint/core';
@import {Attribute, AttributeValue, Range} from '@html-eslint/types';
*/

export const unquotedHtmlAttributeTokenPattern = /^[^\t\n\f\r >]+/u;
const unquotedHtmlAttributeValuePattern = /^[^\t\n\f\r "'<>`]+/u;

/**
Read a static HTML attribute value and its original source range, excluding quotes.

@param {Pick<Attribute, 'value' | 'startWrapper'>} attribute
@param {{sourceCode: Pick<TextSourceCode, 'text' | 'getRange'>}} context
@param {RegExp} [unquotedValuePattern] - An anchored pattern that matches the unquoted value.
@returns {{node: AttributeValue, value: string, valueRange: Range} | undefined}
*/
export function getRawHtmlAttributeValue({value: node, startWrapper}, {sourceCode}, unquotedValuePattern = unquotedHtmlAttributeValuePattern) {
	if (!node || node.parts.length > 0) {
		return;
	}

	const valueRange = sourceCode.getRange(node);
	if (startWrapper) {
		return {node, value: node.value, valueRange};
	}

	// The HTML parser can stop an unquoted value at a slash. Read the complete token from the source.
	const [start] = valueRange;
	const value = sourceCode.text.slice(start).match(unquotedValuePattern)?.[0];
	if (value !== undefined) {
		return {node, value, valueRange: [start, start + value.length]};
	}
}
