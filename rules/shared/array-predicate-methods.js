import {getStaticStringValue, isMethodCall} from '../ast/index.js';

export const arrayMethodsWithTypePredicates = new Set([
	'every',
	'filter',
	'find',
	'findLast',
]);

export const arrayPredicateMethods = new Set([
	...arrayMethodsWithTypePredicates,
	'findIndex',
	'findLastIndex',
	'some',
]);

// Check the method signature because `Uint8Array#every()`, for example, ignores the callback's type predicate.
// Return `undefined` when TypeScript cannot resolve the overload.
export function getArrayPredicateNarrowing(call, context, checker) {
	const {esTreeNodeToTSNodeMap} = context.sourceCode.parserServices;
	const signature = checker.getResolvedSignature(esTreeNodeToTSNodeMap.get(call));
	return signature && Boolean(checker.getTypePredicateOfSignature(signature));
}

export function getArrayPredicateMethod(callback) {
	const call = callback?.parent;
	if (!isMethodCall(call) || call.arguments[0] !== callback) {
		return;
	}

	const {computed, property} = call.callee;
	const method = !computed && property.type === 'Identifier' ? property.name : getStaticStringValue(property);
	if (arrayPredicateMethods.has(method)) {
		return method;
	}
}
