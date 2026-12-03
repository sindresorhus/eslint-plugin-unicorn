import matchesNameConstraint, {hasNameConstraint} from './matches-name-constraint.js';
import matchesBooleanOption from './matches-boolean-option.js';

/**
@typedef {{
	property?: string,
	properties?: string[],
	object?: string,
	objects?: string[],
	optional?: boolean,
	computed?: boolean,
}} MemberOptions
*/

/**
@type {MemberOptions}
*/
const noOptions = {};

/**
@param {unknown} value
@param {MemberOptions | string | string[]} [options]
@returns {boolean}
*/
export default function isMemberExpression(value, options) {
	const node = /** @type {import('./ast-node.js').AstNode | undefined} */ (value);
	if (node?.type !== 'MemberExpression') {
		return false;
	}

	if (typeof options === 'string') {
		options = {properties: [options]};
	} else if (Array.isArray(options)) {
		options = {properties: options};
	}

	let {
		property,
		properties,
		object,
		objects,
		optional,
		computed,
	} = options ?? noOptions;

	if (!matchesBooleanOption(node.optional, optional)) {
		return false;
	}

	if (hasNameConstraint(property, properties)) {
		if (!matchesNameConstraint(node.property, property, properties)) {
			return false;
		}

		computed ??= false;
	}

	if (!matchesBooleanOption(node.computed, computed)) {
		return false;
	}

	return matchesNameConstraint(node.object, object, objects);
}
