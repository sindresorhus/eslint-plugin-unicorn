import {isClassMethodFunction, isIdentifierNamed, isNonArrowFunction} from '../ast/index.js';

/**
Check whether `this` comes from a class or an explicit TypeScript `this` parameter. Arrow functions inherit the enclosing binding.

@param {import('estree').ThisExpression} node
*/
export default function hasClassOrExplicitThisBinding(node) {
	for (let child = node; child.parent; child = child.parent) {
		const {parent} = child;
		if (isNonArrowFunction(parent)) {
			return isClassMethodFunction(parent) || parent.params.some(parameter => isIdentifierNamed(parameter, 'this'));
		}

		const isField = parent.type === 'PropertyDefinition' || parent.type === 'AccessorProperty';
		if (parent.type === 'StaticBlock' || (isField && parent.value === child)) {
			return true;
		}
	}

	return false;
}
