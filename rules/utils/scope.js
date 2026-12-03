/**
@import {Scope} from 'eslint';
*/

const isDefinitionBeforeReference = (definition, referenceNode, context) =>
	context.sourceCode.getRange(definition.name)[0] <= context.sourceCode.getRange(referenceNode)[0];

function isUnassignedParameter(variable) {
	const definition = variable?.defs.length === 1 ? variable.defs[0] : undefined;
	// In strict mode, `arguments` does not alias parameters.
	return definition?.type === 'Parameter'
		&& definition.node.params?.includes(definition.name) === true
		&& variable.references.every(reference => !reference.isWrite());
}

/**
Check whether a binding is written outside its declaration or parameter initialization.

@param {{references: readonly (Pick<Scope.Reference, 'isWrite'> & {init?: boolean | undefined})[]} | null | undefined} variable
@returns {boolean}
*/
function hasWriteAfterInitialization(variable) {
	return variable?.references.some(reference => !reference.init && reference.isWrite()) ?? false;
}

const referencesByScope = new WeakMap();

function getReferenceIndex(scope) {
	let references = referencesByScope.get(scope);
	if (!references) {
		references = new Map();
		// A file can contain many calls in one scope. Index that scope once after ESLint resolves its references.
		for (const reference of scope.references) {
			const {identifier} = reference;
			if (!references.has(identifier)) {
				references.set(identifier, reference);
			}
		}

		referencesByScope.set(scope, references);
	}

	return references;
}

// Some references, such as switch discriminants, are recorded in a parent scope.
const getIdentifierReference = (identifier, scope) => {
	while (scope) {
		const reference = getReferenceIndex(scope).get(identifier);
		if (reference) {
			return reference;
		}

		scope = scope.upper;
	}
};

export {
	getIdentifierReference,
	hasWriteAfterInitialization,
	isDefinitionBeforeReference,
	isUnassignedParameter,
};
