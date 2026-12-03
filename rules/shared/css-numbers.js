import {tokenize, tokenTypes} from '@eslint/css-tree';

const numericTokenTypes = new Set([tokenTypes.Number, tokenTypes.Dimension, tokenTypes.Percentage]);
const mergingTokenTypes = new Set([...numericTokenTypes, tokenTypes.Ident, tokenTypes.Hash, tokenTypes.AtKeyword]);
const mergingDelimiters = new Set(['.', '#', '@']);
const numericNodeTypes = new Set(['Number', 'Dimension', 'Percentage']);
const scans = new WeakMap();

function scanCssNumbers(node, {sourceCode}) {
	const text = sourceCode.getText(node);
	const [offset] = sourceCode.getRange(node);
	const numbers = new Map();
	const tokens = [];
	tokenize(text, (type, start, end) => {
		tokens.push({type, start, end});
	});
	for (const [index, {type, start, end}] of tokens.entries()) {
		if (!numericTokenTypes.has(type)) {
			continue;
		}

		const [raw] = text.slice(start, end).match(/^[+\-]?(?:\d*\.\d+|\d+)(?:e[+\-]?\d+)?/iv);
		const previous = tokens[index - 1];
		const next = tokens[index + 1];
		const hasMergingNeighbor = (previous?.end === start && (
			mergingTokenTypes.has(previous.type)
			|| (previous.type === tokenTypes.Delim && mergingDelimiters.has(text.slice(previous.start, previous.end)))
		))
		|| (next?.start === end && mergingTokenTypes.has(next.type));
		numbers.set(offset + start, {
			end: offset + end,
			number: {raw, numberRange: [offset + start, offset + start + raw.length], hasMergingNeighbor},
		});
	}

	return numbers;
}

// Read numeric tokens, including custom property values, without touching strings, URLs, comments, or units.
export default function getCssNumbers(node, context) {
	const {sourceCode} = context;
	const scanNode = node.type === 'Raw' ? node : sourceCode.getParent(node) ?? node;
	let numbers = scans.get(scanNode);
	if (!numbers) {
		// Sibling number nodes need the same tokenization to see adjoining tokens.
		numbers = scanCssNumbers(scanNode, context);
		scans.set(scanNode, numbers);
	}

	const [start, end] = sourceCode.getRange(node);
	if (numericNodeTypes.has(node.type)) {
		const token = numbers.get(start);
		return token && token.end <= end ? [token.number] : [];
	}

	return numbers.values()
		.filter(({number, end: tokenEnd}) => number.numberRange[0] >= start && tokenEnd <= end)
		.map(({number}) => number)
		.toArray();
}
