const isTypeImportSpecifier = specifier =>
	specifier.importKind === 'type'
	|| specifier.parent.importKind === 'type';

const isRuntimeImportSpecifier = specifier =>
	!isTypeImportSpecifier(specifier);

/**
Check if a scope variable definition only exists at the type level, like a `type`/`interface` declaration or a type-only import (`import type {Foo} from 'foo'`, `import {type Foo} from 'foo'`).

@param {import('eslint').Scope.Definition} definition
@returns {boolean}
*/
const isTypeOnlyDefinition = definition =>
	definition.type === 'Type'
	|| (definition.type === 'ImportBinding' && isTypeImportSpecifier(definition.node));

const getAttributeName = key => key.type === 'Identifier' ? key.name : key.value;
const getModuleRequestPhase = node => node.phase ?? 'evaluation';

function isSameModuleRequest(first, second) {
	// Some parsers omit `attributes` when there are none.
	const {attributes: firstAttributes = []} = first;
	const {attributes: secondAttributes = []} = second;
	return first.source.value === second.source.value
		&& getModuleRequestPhase(first) === getModuleRequestPhase(second)
		&& firstAttributes.length === secondAttributes.length
		&& firstAttributes.every(({key, value}) => secondAttributes.some(attribute =>
			getAttributeName(key) === getAttributeName(attribute.key) && value.value === attribute.value.value,
		));
}

export {
	isRuntimeImportSpecifier,
	isTypeImportSpecifier,
	isTypeOnlyDefinition,
	getModuleRequestPhase,
	isSameModuleRequest,
};
