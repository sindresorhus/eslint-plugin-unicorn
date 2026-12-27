import {isUnknownType, withTypeInformation} from './types.js';

/**
Check whether `node` has a known non-promise type when full TypeScript type information is available.
*/
export function isKnownNonPromise(node, context) {
	return withTypeInformation(node, context, ({type, checker}) => isPromiseType(type, checker) === false) ?? false;
}

/**
Return the fully awaited type of a promise or thenable, including nested promises.

@param {import('typescript').Type} type
@param {import('typescript').TypeChecker} checker
*/
export function getPromisedType(type, checker) {
	// Awaiting an unconstrained generic can produce `Awaited<T>` even when it has no `then` method.
	if (!checker.getPropertyOfType(type, 'then')) {
		return;
	}

	const awaitedType = checker.getAwaitedType(type);
	return awaitedType === type ? undefined : awaitedType;
}

// Best-effort check whether a TypeScript type is a promise. Returns `true`/`false` when known, `undefined` when indeterminate.
export default function isPromiseType(type, checker) {
	if (isUnknownType(type)) {
		return;
	}

	type = checker.getNonNullableType(type);

	if (type.isUnion()) {
		const results = type.types.map(type => isPromiseType(type, checker));

		if (results.every(Boolean)) {
			return true;
		}

		if (results.every(result => result === false)) {
			return false;
		}

		return;
	}

	return getPromisedType(type, checker) !== undefined;
}
