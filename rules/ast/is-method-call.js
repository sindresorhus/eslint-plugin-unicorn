import isMemberExpression from './is-member-expression.js';
import matchesNameConstraint from './matches-name-constraint.js';
import {isCallExpression} from './call-or-new-expression.js';

/**
@typedef {(
	// `isCallExpression` options
	Pick<import('./call-or-new-expression.js').CallOptions, 'argumentsLength' | 'minimumArguments' | 'maximumArguments' | 'allowSpreadElement'>
	// `isMemberExpression` options
	& Pick<import('./is-member-expression.js').MemberOptions, 'object' | 'objects' | 'computed'>
	& {method?: string, methods?: string[], optionalCall?: boolean, optionalMember?: boolean}
)} MethodOptions
*/

/**
@type {MethodOptions}
*/
const noOptions = {};

/**
@param {unknown} value
@param {MethodOptions | string | string[]} [options]
@returns {boolean}
*/
export default function isMethodCall(value, options) {
	const node = /** @type {import('./ast-node.js').AstNode | undefined} */ (value);
	// This is the most used AST check in the plugin, bail out on the node shape before touching the options.
	if (node?.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') {
		return false;
	}

	if (typeof options === 'string') {
		options = {methods: [options]};
	} else if (Array.isArray(options)) {
		options = {methods: options};
	}

	options ??= noOptions;

	// Most callers filter on the method name and most call expressions have a different name, so reject on the name before building the detailed checks.
	if (!matchesNameConstraint(node.callee.property, options.method, options.methods)) {
		return false;
	}

	return (
		isCallExpression(node, {
			argumentsLength: options.argumentsLength,
			minimumArguments: options.minimumArguments,
			maximumArguments: options.maximumArguments,
			allowSpreadElement: options.allowSpreadElement,
			optional: options.optionalCall,
		})
		&& isMemberExpression(node.callee, {
			object: options.object,
			objects: options.objects,
			computed: options.computed,
			property: options.method,
			properties: options.methods,
			optional: options.optionalMember,
		})
	);
}
