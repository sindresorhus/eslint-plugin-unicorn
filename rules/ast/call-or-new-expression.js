import matchesNameConstraint from './matches-name-constraint.js';
import matchesBooleanOption from './matches-boolean-option.js';

const callExpressionTypes = ['CallExpression'];
const newExpressionTypes = ['NewExpression'];
const callOrNewExpressionTypes = ['CallExpression', 'NewExpression'];

/**
@typedef {Extract<import('./ast-node.js').AstNode, {type: 'CallExpression' | 'NewExpression'}> & {optional?: boolean}} CallNode
*/

/**
@typedef {{
	name?: string,
	names?: string[],
	argumentsLength?: number,
	minimumArguments?: number,
	maximumArguments?: number,
	allowSpreadElement?: boolean,
	optional?: boolean,
}} CallOptions
*/

/**
@typedef {CallOptions | string | string[]} CallOrNewExpressionCheckOptions
*/

/**
@typedef {(Omit<CallOptions, 'optional'> & {optional?: never}) | string | string[]} NewExpressionCheckOptions
*/

/**
@type {CallOptions}
*/
const noOptions = {};

/**
@param {unknown} value
@param {CallOrNewExpressionCheckOptions | undefined} options
@param {string[]} types
*/
function matchesCallExpression(value, options, types) {
	const node = /** @type {CallNode | undefined} */ (value);
	if (!node || !types.includes(node.type)) {
		return false;
	}

	if (typeof options === 'string') {
		options = {names: [options]};
	} else if (Array.isArray(options)) {
		options = {names: options};
	}

	const {
		name,
		names,
		argumentsLength,
		minimumArguments = 0,
		maximumArguments = Infinity,
		allowSpreadElement = false,
		optional,
	} = options ?? noOptions;

	if (!matchesBooleanOption(node.optional, optional)) {
		return false;
	}

	if (typeof argumentsLength === 'number' && node.arguments.length !== argumentsLength) {
		return false;
	}

	if (minimumArguments !== 0 && node.arguments.length < minimumArguments) {
		return false;
	}

	if (Number.isFinite(maximumArguments) && node.arguments.length > maximumArguments) {
		return false;
	}

	if (!allowSpreadElement) {
		const maximumArgumentsLength = Number.isFinite(maximumArguments) ? maximumArguments : argumentsLength;
		if (
			typeof maximumArgumentsLength === 'number'
			&& node.arguments.some((node, index) =>
				node.type === 'SpreadElement'
				&& index < maximumArgumentsLength)
		) {
			return false;
		}
	}

	return matchesNameConstraint(node.callee, name, names);
}

/**
@param {unknown} node
@param {CallOrNewExpressionCheckOptions} [options]
@returns {boolean}
*/
export const isCallExpression = (node, options) => matchesCallExpression(node, options, callExpressionTypes);

/**
@param {unknown} node
@param {NewExpressionCheckOptions} [options]
@returns {boolean}
*/
export const isNewExpression = (node, options) => {
	if (typeof (/** @type {CallOptions | undefined} */ (options)?.optional) === 'boolean') {
		throw new TypeError('Cannot check node.optional in `isNewExpression`.');
	}

	return matchesCallExpression(node, options, newExpressionTypes);
};

/**
@param {unknown} node
@param {CallOrNewExpressionCheckOptions} [options]
@returns {boolean}
*/
export const isCallOrNewExpression = (node, options) => matchesCallExpression(node, options, callOrNewExpressionTypes);
