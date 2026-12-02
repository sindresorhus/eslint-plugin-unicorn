import {getPropertyName} from '@eslint-community/eslint-utils';

/**
Check for object literal syntax that sets the prototype instead of defining an own property.

@param {import('estree').Property | import('estree').SpreadElement} property
*/
export default function isPrototypeSetterProperty(property) {
	return property.type === 'Property'
		&& !property.computed
		&& !property.shorthand
		&& !property.method
		&& property.kind === 'init'
		&& getPropertyName(property) === '__proto__';
}
