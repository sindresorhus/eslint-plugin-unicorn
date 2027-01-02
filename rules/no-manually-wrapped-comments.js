import reservedIdentifiers from 'reserved-identifiers';
import {
	getComments,
	getEslintDisableDirectives,
	isEslintDisableOrEnableDirective,
	linebreakPattern,
	normalizeComment,
	onRoot,
} from './utils/index.js';
import isToolingDirective, {cspellLineDirectivePattern, vimModelinePattern} from './shared/comment-directive.js';

const MESSAGE_ID = 'no-manually-wrapped-comments';
const SUGGESTION_ID = 'join-comment-lines';
const messages = {
	[MESSAGE_ID]: 'Avoid manually wrapping comments.',
	[SUGGESTION_ID]: 'Join the comment lines.',
};

// Trailing `:` marks a complete line (heading, label, list intro), not a wrapped sentence.
const sentenceEndPattern = /(?:[\p{Extended_Pictographic}!.:?]\p{Variation_Selector}?|\p{RGI_Emoji})$/v;
// Also treat partial directive prefixes and Emacs modelines without a closing `-*-` as non-prose.
const directivePrefixPattern = /^(?:[#\/@]|-\*-|eslint(?:$|\s|-)|globals?\b|exported\b|noinspection\b|yamllint(?:$|\s)|(?:c8|istanbul|v8)\s+ignore\b|(?:biome|deno|dprint|oxlint|prettier)-)/v;
const coverageDirectivePattern = /(?:node:coverage\s+(?:disable|enable)|(?:node:coverage|istanbul|[cv]8)\s+ignore\s+(?:next|start|stop))\b/v;
const lineSensitiveDirectivePatterns = [coverageDirectivePattern, cspellLineDirectivePattern, vimModelinePattern];
const protectedLineCommentPrefixPattern = /^(?:#!|\/\/!|#cloud-config)/v;
const annotationCommentPattern = /^[A-Z]{2,}(?:\([^\)]+\))?:/v;
const spdxCommentPattern = /^SPDX-/v;
const copyrightCommentPattern = /^(?:©|copyright\b)/iv;
const structuredCommentPattern = /^(?:language=\S+|(?:end)?region(?:$|\s)|<\/?editor-fold\b)/v;
const listCommentPattern = /^(?:[*+\-]\s|\d+(?:\.|\))\s)/v;
const separatorCommentPattern = /^[#*\-=_~]{3,}$/v;
const urlPattern = /\bhttps?:\/\/|www\./v;
const codeMarkers = ['`', '{', '}', '(', ')', '[', ']', '/*', '*/'];
// Require prose words on both sides of a words-only parenthetical.
const proseParentheticalPattern = /(?<!\p{Letter})(\p{Letter}+[\t ]+\p{Letter}+[\t ]+)\(\p{Letter}+(?:[\t ]+\p{Letter}+)+\)(?=,?[\t ]+\p{Letter})/v;
const proseOpeningPattern = /^\p{Uppercase_Letter}\p{Letter}+[\t ]+\p{Lowercase_Letter}/v;
const codeOperatorPattern = /^[\p{ID_Continue}$]+[\t ]+(?:as|in|instanceof|satisfies)\b/v;
const codeKeywords = new Set([...reservedIdentifiers(), 'asserts', 'infer', 'keyof', 'readonly', 'unique']);
const continuationPattern = /^\p{Lowercase_Letter}[\p{Decimal_Number}\p{Lowercase_Letter}\p{Mark}'\-’]*,?[\t ]+\p{Letter}/v;
const blockLineEndPattern = new RegExp(`${linebreakPattern.source}|$`, 'gv');
// CSS treats form feeds as line endings, and Unicode line and paragraph separators as regular characters.
const cssBlockLineEndPattern = /\r\n|[\n\f\r]|$/gv;

const getCommentText = comment => comment.value.trim();

const startsLikeCode = text => codeKeywords.has(text.split(/[\t ]/v, 1)[0]) || codeOperatorPattern.test(text);

// Some coverage tools recognize directives even without comment delimiters.
const isJoinedToolingDirective = text => isToolingDirective(text) || coverageDirectivePattern.test(text);

const endsWithSentencePunctuation = comment => sentenceEndPattern.test(getCommentText(comment));

const isIgnoredCommentText = text =>
	directivePrefixPattern.test(text)
	|| isToolingDirective(text)
	|| annotationCommentPattern.test(text)
	|| spdxCommentPattern.test(text)
	|| copyrightCommentPattern.test(text)
	|| structuredCommentPattern.test(text)
	|| listCommentPattern.test(text)
	|| separatorCommentPattern.test(text)
	|| urlPattern.test(text)
	|| codeMarkers.some(marker => text.includes(marker));

const isAtStartOfLine = (sourceCode, comment) => {
	const [start] = sourceCode.getRange(comment);
	const {start: {column}} = sourceCode.getLoc(comment);
	// Some language plugins use one-based columns.
	return sourceCode.text.slice(Math.max(0, start - column), start).trim() === '';
};

const isProseText = text => text.length > 0 && !isIgnoredCommentText(text);

const isLineCommentProseText = text => isProseText(
	/^\p{Uppercase_Letter}/v.test(text) ? text.replace(proseParentheticalPattern, '$1') : text,
);

const isStandaloneProseLineComment = (sourceCode, comment) => {
	const text = sourceCode.getText(comment);
	// Parsers can include source past a line break in the comment.
	const isLineComment = text.startsWith('#')
		? !/[\n\r]/v.test(text)
		: comment.type === 'Line' && !linebreakPattern.test(text);

	// Some parsers expose hashbangs as line comments. Other tooling also depends on exact markers.
	return isLineComment
		&& !protectedLineCommentPrefixPattern.test(text)
		&& isLineCommentProseText(getCommentText(comment))
		&& isAtStartOfLine(sourceCode, comment);
};

const isStandaloneMultilineBlockComment = (sourceCode, comment) => {
	const {start, end} = sourceCode.getLoc(comment);
	return comment.type === 'Block'
		&& start.line !== end.line
		&& isAtStartOfLine(sourceCode, comment);
};

const isConsecutiveComment = (sourceCode, firstComment, secondComment) => {
	const firstCommentLocation = sourceCode.getLoc(firstComment);
	const secondCommentLocation = sourceCode.getLoc(secondComment);

	if (
		firstCommentLocation.end.line + 1 !== secondCommentLocation.start.line
		|| firstCommentLocation.start.column !== secondCommentLocation.start.column
	) {
		return false;
	}

	const [, firstCommentEnd] = sourceCode.getRange(firstComment);
	const [secondCommentStart] = sourceCode.getRange(secondComment);
	// A parser can skip a line ending when counting lines even if it tokenizes the code after it.
	return sourceCode.text.slice(firstCommentEnd, secondCommentStart).trim() === '';
};

const isBlankLine = (sourceCode, line) => line < 1 || line > sourceCode.lines.length || sourceCode.lines[line - 1].trim() === '';

const getLineCommentPrefix = text => text.startsWith('#') ? '#' : '//';

const getLineCommentText = (sourceCode, comment, lineText) => {
	const trimmedLineText = lineText.trim();
	const prefix = getLineCommentPrefix(sourceCode.getText(comment));
	return trimmedLineText.startsWith(prefix) ? trimmedLineText.slice(prefix.length).trim() : undefined;
};

const isSeparatedBeforeCommentGroup = (sourceCode, comment) => {
	const {line} = sourceCode.getLoc(comment).start;

	if (isBlankLine(sourceCode, line - 1)) {
		return true;
	}

	const previousLineCommentText = getLineCommentText(sourceCode, comment, sourceCode.lines[line - 2]);
	return previousLineCommentText !== undefined && sentenceEndPattern.test(previousLineCommentText);
};

const isSeparatedAfterCommentGroup = (sourceCode, comment) => {
	const {line} = sourceCode.getLoc(comment).end;

	return isBlankLine(sourceCode, line + 1)
		|| (
			getLineCommentText(sourceCode, comment, sourceCode.lines[line]) !== undefined
			&& endsWithSentencePunctuation(comment)
		);
};

const isSeparatedCommentGroup = (sourceCode, comments) =>
	isSeparatedBeforeCommentGroup(sourceCode, comments[0])
	&& isSeparatedAfterCommentGroup(sourceCode, comments.at(-1));

const hasStandaloneCommentOnLine = (sourceCode, comments, lastCommentIndex, line) => {
	let firstComment;
	for (let index = lastCommentIndex; index >= 0 && index < comments.length; index--) {
		const comment = comments[index];
		const {start, end} = sourceCode.getLoc(comment);
		if (start.line > line || end.line < line) {
			break;
		}

		if (start.line < line) {
			return true;
		}

		firstComment = comment;
	}

	return firstComment !== undefined && isAtStartOfLine(sourceCode, firstComment);
};

const canJoinLineComments = (sourceCode, group, comments, firstCommentIndex) => {
	const [firstComment] = group;
	const {start} = sourceCode.getLoc(firstComment);
	const {end} = sourceCode.getLoc(group.at(-1));
	// A single token can be a tooling marker such as `highlight-end` or `---cut---`.
	return /\s/v.test(getCommentText(firstComment))
		&& !hasStandaloneCommentOnLine(sourceCode, comments, firstCommentIndex - 1, start.line - 1)
		&& !hasStandaloneCommentOnLine(sourceCode, comments, firstCommentIndex + group.length, end.line + 1)
		&& group.every(comment => {
			const rawComment = sourceCode.getText(comment);
			const prefix = getLineCommentPrefix(rawComment);
			const rawText = rawComment.slice(prefix.length);
			// Preserve explicit indentation and Markdown hard line breaks.
			return rawComment.startsWith(prefix)
				&& !/^(?:\t| [\t ])|(?: {2}|\\)$/v.test(rawText)
				&& !/=|;$/v.test(getCommentText(comment));
		});
};

const isWrappedCommentBoundary = (context, firstComment, secondComment) => {
	const {sourceCode} = context;

	return isStandaloneProseLineComment(sourceCode, firstComment)
		&& isStandaloneProseLineComment(sourceCode, secondComment)
		&& isConsecutiveComment(sourceCode, firstComment, secondComment)
		&& !endsWithSentencePunctuation(firstComment)
		&& !isEslintDisableOrEnableDirective(context, firstComment)
		&& !isEslintDisableOrEnableDirective(context, secondComment);
};

/**
Split a block comment into its lines, without the surrounding whitespace and the optional leading `*` of each line.

@returns {Array<{text: string, start: number, end: number}>}
*/
const getBlockCommentLines = (sourceCode, comment) => {
	const lines = [];
	const offset = sourceCode.getRange(comment)[0] + '/*'.length;
	const lineEndPattern = sourceCode.ast.type === 'StyleSheet' ? cssBlockLineEndPattern : blockLineEndPattern;
	let lineStart = 0;

	for (const {0: linebreak, index: lineEnd} of comment.value.matchAll(lineEndPattern)) {
		const line = comment.value.slice(lineStart, lineEnd);
		let content = line.trimStart();
		if (content.startsWith('*')) {
			content = content.slice(1).trimStart();
		}

		const text = content.trimEnd();
		const start = offset + lineEnd - content.length;
		lines.push({text, start, end: start + text.length});
		lineStart = lineEnd + linebreak.length;
	}

	return lines;
};

// The start and end of a block comment separate its content from the surrounding code, like a blank line does.
const isBlankLineOrCommentEdge = line => line === undefined || line.text === '';

// License headers are standard texts that should stay verbatim, including their wrapping.
const isLicenseLine = ({text}) => copyrightCommentPattern.test(text) || spdxCommentPattern.test(text) || text.startsWith('@license');

const getJoinEdit = (fix, canAutofix) => canAutofix ? {fix} : {suggest: [{messageId: SUGGESTION_ID, fix}]};

function * getBlockCommentProblems(context, comment, canAutofixBetweenLines) {
	const {sourceCode} = context;
	const lines = getBlockCommentLines(sourceCode, comment);

	if (lines.some(line => isLicenseLine(line))) {
		return;
	}

	for (let index = 0; index < lines.length; index++) {
		if (!isProseText(lines[index].text)) {
			continue;
		}

		const group = [lines[index]];

		while (
			index + group.length < lines.length
			&& !sentenceEndPattern.test(group.at(-1).text)
			&& isProseText(lines[index + group.length].text)
		) {
			group.push(lines[index + group.length]);
		}

		if (group.length === 1) {
			continue;
		}

		const previousLine = lines[index - 1];
		const nextLine = lines[index + group.length];
		index += group.length - 1;

		// Mirrors `isSeparatedCommentGroup` for line comments.
		const isSeparatedBefore = isBlankLineOrCommentEdge(previousLine) || sentenceEndPattern.test(previousLine.text);
		const isSeparatedAfter = isBlankLineOrCommentEdge(nextLine) || sentenceEndPattern.test(group.at(-1).text);

		if (!isSeparatedBefore || !isSeparatedAfter) {
			continue;
		}

		const text = group.map(line => line.text).join(' ');
		if (isJoinedToolingDirective(text)) {
			continue;
		}

		const range = [group[0].start, group.at(-1).end];
		const loc = {
			start: sourceCode.getLocFromIndex(range[0]),
			end: sourceCode.getLocFromIndex(range[1]),
		};

		yield {
			loc,
			messageId: MESSAGE_ID,
			...getJoinEdit(fixer => fixer.replaceTextRange(range, text), canAutofixBetweenLines(loc.start.line, loc.end.line)),
		};
	}
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {sourceCode} = context;

	onRoot(context, function * () {
		const comments = getComments(context).map(comment => normalizeComment(comment, context));
		// Coverage tools read raw source and can split lines differently from the parser.
		// CSpell can disable checks on a specific source line.
		// Vim only reads modelines near the start or end of the file.
		const hasLineSensitiveDirective = lineSensitiveDirectivePatterns.some(pattern => pattern.test(sourceCode.text));
		const eslintDisabledLines = new Set();
		for (const {type, node} of getEslintDisableDirectives(context)) {
			if (type === 'disable-line') {
				eslintDisabledLines.add(sourceCode.getLoc(node).start.line);
			} else if (type === 'disable-next-line') {
				eslintDisabledLines.add(sourceCode.getLoc(node).end.line + 1);
			}
		}

		const canAutofixBetweenLines = (startLine, endLine) => !hasLineSensitiveDirective
			&& !eslintDisabledLines.has(startLine)
			&& !eslintDisabledLines.has(endLine);

		for (let index = 0; index < comments.length; index++) {
			if (isStandaloneMultilineBlockComment(sourceCode, comments[index])) {
				yield * getBlockCommentProblems(context, comments[index], canAutofixBetweenLines);
				continue;
			}

			const group = [comments[index]];

			while (
				index + group.length < comments.length
				&& isWrappedCommentBoundary(context, group.at(-1), comments[index + group.length])
			) {
				group.push(comments[index + group.length]);
			}

			if (group.length === 1) {
				continue;
			}

			const firstCommentIndex = index;
			index += group.length - 1;

			const isSeparated = isSeparatedCommentGroup(sourceCode, group);
			if (!isSeparated && group.slice(1).some(comment => !continuationPattern.test(getCommentText(comment)))) {
				continue;
			}

			const text = group.map(comment => getCommentText(comment)).join(' ');
			const hasParenthetical = text.includes('(');
			if ((!isSeparated || hasParenthetical) && !canJoinLineComments(sourceCode, group, comments, firstCommentIndex)) {
				continue;
			}

			if (isJoinedToolingDirective(text)) {
				continue;
			}

			const [firstComment] = group;
			const lastComment = group.at(-1);
			const range = [sourceCode.getRange(firstComment)[0], sourceCode.getRange(lastComment)[1]];
			const replacement = `${getLineCommentPrefix(sourceCode.getText(firstComment))} ${text}`;
			// Parenthetical prose is only eligible for suggestions.
			const canAutofix = !hasParenthetical
				&& canAutofixBetweenLines(sourceCode.getLoc(firstComment).start.line, sourceCode.getLoc(lastComment).end.line)
				&& (isSeparated || (
					proseOpeningPattern.test(getCommentText(firstComment))
					&& group.every(comment => !startsLikeCode(getCommentText(comment)))
				));

			yield {
				node: firstComment,
				messageId: MESSAGE_ID,
				...getJoinEdit(fixer => fixer.replaceTextRange(range, replacement), canAutofix),
			};
		}
	});
};

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'layout',
		docs: {
			description: 'Disallow manually wrapped comments.',
			// TODO: Revisit in June 2027 and enable in the `recommended` preset if stable; opt-in until then because comment prose heuristics can be noisy.
			recommended: false,
		},
		fixable: 'whitespace',
		hasSuggestions: true,
		messages,
		languages: [
			'js/js',
			'css/css',
			'json/json',
			'json/jsonc',
			'json/json5',
			'toml/toml',
			'soml/soml',
			'yml/yaml',
		],
	},
};

export default config;
