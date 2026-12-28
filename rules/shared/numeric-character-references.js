import {linebreakPattern} from '../utils/index.js';

// Espree reads at most ten characters after the ampersand, including the semicolon.
// That leaves room for `#` and eight decimal digits, or `#x` and seven hexadecimal digits.
const jsxNumericCharacterReferencePattern = /&#(?:x[\dA-Fa-f]{1,7}|\d{1,8});/gv;

function getNumericCharacterReferenceCodePoint(reference) {
	const digits = reference.slice(2, -1);
	return /^x/iv.test(digits) ? Number.parseInt(digits.slice(1), 16) : Number(digits);
}

export {jsxNumericCharacterReferencePattern, getNumericCharacterReferenceCodePoint};

/**
Get the decoded value of JSX text or a quoted attribute when JSX transforms agree on it.
*/
export function getJsxStringValue(value, context) {
	// JSX transforms can normalize tabs and line breaks in quoted values.
	if (value.value.includes('\t') || linebreakPattern.test(value.value)) {
		return;
	}

	const raw = context.sourceCode.getText(value);
	// Limit numeric references to BMP scalar values that Espree can read without truncation.
	const rawWithoutSupportedNumericReferences = raw.replaceAll(
		jsxNumericCharacterReferencePattern,
		reference => {
			const codePoint = getNumericCharacterReferenceCodePoint(reference);
			return codePoint <= 0xFF_FF && String.fromCodePoint(codePoint).isWellFormed() ? ' ' : reference;
		},
	);
	if (
		rawWithoutSupportedNumericReferences.includes('&#')
		// Some parsers look up inherited names such as `toString` as if they were entities.
		|| raw.matchAll(/&(\w+);/gv).some(([, name]) => Object.hasOwn(Object.prototype, name))
	) {
		return;
	}

	return value.value;
}
