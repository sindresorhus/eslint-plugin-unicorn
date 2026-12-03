import isDirectEvalCall from '../ast/is-direct-eval-call.js';

/**
Track constructs that can invalidate lexical reference analysis for the file. Query the returned predicate at Program exit.

@param {import('eslint').Rule.RuleContext} context
@returns {() => boolean}
*/
export default function trackDynamicScope(context) {
	let hasDynamicScope = false;
	context.on('WithStatement', () => {
		hasDynamicScope = true;
	});
	context.on('FunctionDeclaration', node => {
		const scope = context.sourceCode.getScope(node.parent);
		// Non-strict block declarations can have outer aliases missing from scope references.
		if (!scope.isStrict && scope !== scope.variableScope) {
			hasDynamicScope = true;
		}
	});
	context.on('CallExpression', node => {
		if (isDirectEvalCall(node)) {
			hasDynamicScope = true;
		}
	});

	return () => hasDynamicScope;
}
