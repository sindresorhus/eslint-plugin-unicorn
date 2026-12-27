import {getPromisedType} from './is-promise-type.js';
import {isNullishType, isTypeParameterType, isUnknownType} from './types.js';

/**
@import {CompilerType} from './types.js';
@import {TypeChecker} from 'typescript';
@typedef {'boolean' | 'non-boolean' | 'unknown'} BooleanState
*/

const boolean = 'boolean';
const nonBoolean = 'non-boolean';
const unknown = 'unknown';

/**
@param {readonly BooleanState[]} states
@returns {BooleanState}
*/
function combineBooleanStates(states) {
	if (
		states.length === 0
		|| states.includes(unknown)
	) {
		return unknown;
	}

	return states.every(state => state === boolean) ? boolean : nonBoolean;
}

/**
Classify a compiler type, keeping the active recursion path local to this query.

@param {CompilerType} type
@param {TypeChecker} checker
@param {{functionTypesAreBoolean?: boolean}} [options]
@returns {BooleanState}
*/
function getTypeBooleanState(type, checker, {functionTypesAreBoolean = true} = {}) {
	const activeTypes = new Set();

	/**
	@param {CompilerType} type
	@param {boolean} inspectFunctionReturns
	@returns {BooleanState}
	*/
	function classify(type, inspectFunctionReturns) {
		if (isUnknownType(type) || type.intrinsicName === 'never' || activeTypes.has(type)) {
			return unknown;
		}

		activeTypes.add(type);
		try {
			if (isTypeParameterType(type)) {
				const constraint = type.getConstraint();
				return constraint ? classify(constraint, inspectFunctionReturns) : unknown;
			}

			const nonNullableType = checker.getNonNullableType(type);
			if (nonNullableType !== type) {
				return classify(nonNullableType, inspectFunctionReturns);
			}

			if (type.isUnion()) {
				return combineBooleanStates(type.types
					.filter(type => !isNullishType(type))
					.map(type => classify(type, inspectFunctionReturns)));
			}

			const signatures = type.getCallSignatures();
			if (signatures.length > 0) {
				return inspectFunctionReturns
					? combineBooleanStates(signatures.map(signature => classify(signature.getReturnType(), false)))
					: nonBoolean;
			}

			const constraint = checker.getBaseConstraintOfType(type);
			if (constraint && constraint !== type) {
				return classify(constraint, inspectFunctionReturns);
			}

			if (type.getProperties().length === 0) {
				return unknown;
			}

			const typeString = checker.typeToString(checker.getWidenedType(checker.getBaseTypeOfLiteralType(type)));
			return typeString === boolean ? boolean : nonBoolean;
		} finally {
			activeTypes.delete(type);
		}
	}

	return classify(type, functionTypesAreBoolean);
}

/**
@param {CompilerType} type
@param {TypeChecker} checker
@returns {BooleanState}
*/
function getPromisedTypeBooleanState(type, checker) {
	const promisedType = getPromisedType(type, checker);
	return promisedType ? getTypeBooleanState(promisedType, checker, {functionTypesAreBoolean: false}) : unknown;
}

export {combineBooleanStates, getPromisedTypeBooleanState, getTypeBooleanState};
