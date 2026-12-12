import {isClassMethodFunction, isIdentifierNamed, isNonArrowFunction} from '../ast/index.js';

/**
Get the class member or function with an explicit TypeScript `this` parameter that binds `this`. Arrow functions inherit the enclosing binding.

@param {import('estree').ThisExpression} node
*/
export default function getClassOrExplicitThisBinding(node) {
	for (let child = node; child.parent; child = child.parent) {
		const {parent} = child;
		if (isNonArrowFunction(parent)) {
			const hasBinding = isClassMethodFunction(parent) || parent.params.some(parameter => isIdentifierNamed(parameter, 'this'));
			return hasBinding ? parent : undefined;
		}

		const isField = parent.type === 'PropertyDefinition' || parent.type === 'AccessorProperty';
		if (parent.type === 'StaticBlock' || (isField && parent.value === child)) {
			return parent;
		}
	}
}
