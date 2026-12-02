import isSameReference from './is-same-reference.js';
import getStaticValueIfNoSideEffects from './get-static-value.js';

export const isComparableStaticValue = value =>
	value === null
	|| (
		typeof value !== 'object'
		&& typeof value !== 'function'
	);

const undefinedStaticValueResult = {value: undefined};

const getComparableStaticElementValueResult = (element, context) => {
	if (!element) {
		return undefinedStaticValueResult;
	}

	const result = getStaticValueIfNoSideEffects(element, context);

	if (!result || !isComparableStaticValue(result.value)) {
		return;
	}

	return result;
};

const getDuplicateArrayElements = (elements, context) => {
	const staticValues = new Set();
	const staticReferences = [];
	const unknownReferences = [];
	const duplicateElements = [];

	for (const element of elements) {
		if (element?.type === 'SpreadElement') {
			continue;
		}

		const result = getComparableStaticElementValueResult(element, context);
		let isDuplicate = result !== undefined && staticValues.has(result.value);
		if (result) {
			staticValues.add(result.value);
		}

		// For known values, only fall back to reference comparison against unknown values.
		if (element && element.type !== 'Literal') {
			const hasMatch = references => references.some(previous => isSameReference(previous, element));
			isDuplicate ||= hasMatch(unknownReferences) || (!result && hasMatch(staticReferences));
			(result ? staticReferences : unknownReferences).push(element);
		}

		if (isDuplicate) {
			duplicateElements.push(element);
		}
	}

	return duplicateElements;
};

export default getDuplicateArrayElements;
