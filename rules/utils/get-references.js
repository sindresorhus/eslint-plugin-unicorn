import getScopes from './get-scopes.js';

const getReferences = scope => [...new Set(getScopes(scope).flatMap(({references}) => references))];

const referenceRangesByScope = new WeakMap();

function getReferenceRanges(scope, {sourceCode}) {
	let ranges = referenceRangesByScope.get(scope);
	if (!ranges) {
		// Scope managers can record reads and writes out of source order.
		ranges = scope.references.map(reference => {
			const [start, end] = sourceCode.getRange(reference.identifier);
			return {reference, start, end};
		}).toSorted((first, second) => first.start - second.start);
		referenceRangesByScope.set(scope, ranges);
	}

	return ranges;
}

function getFirstReferenceIndex(ranges, start) {
	let lower = 0;
	let upper = ranges.length;
	while (lower < upper) {
		const middle = Math.floor((lower + upper) / 2);
		if (ranges[middle].start < start) {
			lower = middle + 1;
		} else {
			upper = middle;
		}
	}

	return lower;
}

/**
Get the references whose identifier is inside `node`.

Only the scopes that overlap `node` are visited, instead of every scope below the scope of `node`, which for top-level code is the whole file.

@param {import('estree').Node} node
@param {import('eslint').Rule.RuleContext} context
@returns {import('eslint').Scope.Reference[]}
*/
export function getReferencesInside(node, context) {
	const {sourceCode} = context;
	const [start, end] = sourceCode.getRange(node);
	const references = [];

	// Appending while walking by index visits every overlapping descendant scope without recursion.
	const scopes = [sourceCode.getScope(node)];
	for (let index = 0; index < scopes.length; index++) {
		const scope = scopes[index];
		const ranges = getReferenceRanges(scope, context);
		for (let referenceIndex = getFirstReferenceIndex(ranges, start); referenceIndex < ranges.length && ranges[referenceIndex].start <= end; referenceIndex++) {
			const {reference, end: referenceEnd} = ranges[referenceIndex];
			if (referenceEnd <= end) {
				references.push(reference);
			}
		}

		for (const childScope of scope.childScopes) {
			const [blockStart, blockEnd] = sourceCode.getRange(childScope.block);
			if (blockStart < end && blockEnd > start) {
				scopes.push(childScope);
			}
		}
	}

	return references;
}

export default getReferences;
