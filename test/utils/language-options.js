import * as espree from 'espree';
import globals from 'globals';

const DEFAULT_LANGUAGE_OPTIONS = {
	// `languageOptions` seems to have no effect when `parser` is `undefined`.
	parser: espree,
	globals: {
		...globals.builtin,
		...globals.node,
		...globals.browser,
	},
};

function cleanLanguageOptions(languageOptions) {
	if (!languageOptions.parser) {
		delete languageOptions.parser;
	}

	if (!languageOptions.parserOptions) {
		delete languageOptions.parserOptions;
	}

	return languageOptions;
}

function normalizeLanguageOptions(languageOptions = {}) {
	const {parser, parserOptions} = languageOptions;

	const {
		implementation: parserImplementation = parser,
		mergeParserOptions,
	} = parser ?? {};

	return cleanLanguageOptions({
		...languageOptions,
		parser: parserImplementation,
		parserOptions: mergeParserOptions?.(parserOptions) ?? parserOptions,
	});
}

function mergeLanguageOptions(languageOptionsA = {}, languageOptionsB = {}) {
	return normalizeLanguageOptions({
		...languageOptionsA,
		...languageOptionsB,
		parser: languageOptionsB.parser ?? languageOptionsA.parser,
		globals: {
			...languageOptionsA.globals,
			...languageOptionsB.globals,
		},
		parserOptions: {
			...languageOptionsA.parserOptions,
			...languageOptionsB.parserOptions,
		},
	});
}

export {DEFAULT_LANGUAGE_OPTIONS, normalizeLanguageOptions, mergeLanguageOptions};
