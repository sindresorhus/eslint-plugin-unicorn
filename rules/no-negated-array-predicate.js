import {
	checkVueTemplate,
	getConciseArrowBodyText,
	getFunctionReturnExpression,
	getNegatedExpressionText,
	getParenthesizedRange,
	getParenthesizedText,
	getTokenStore,
	getUnparenthesizedKeywordArgumentParent,
	hasBooleanType,
	hasExplicitCallbackType,
	hasJavaScriptTypeAnnotations,
	hasJSDocumentExpressionType,
	hasTypeArguments,
	isInVueTemplateStatement,
	isKnownNonIndexedCollection,
	isOnSameLine,
	isParenthesized,
	isTypeScriptFileOrComponent,
	isTypeScriptSource,
	needsSemicolon,
	shouldAddParenthesesToExpressionStart,
	unwrapTypeScriptExpression,
	withTypeInformation,
} from './utils/index.js';
import {
	addParenthesesToReturnOrThrowExpression,
	fixSpaceAroundKeyword,
} from './fix/index.js';
import {isFunction, isMethodCall, isReturnOrThrowStatement} from './ast/index.js';

const MESSAGE_ID = 'no-negated-array-predicate';
const SUGGESTION_ID = 'swap-array-predicate';
const messages = {
	[MESSAGE_ID]: 'Prefer `Array#{{replacement}}()` with a negated predicate over negating `Array#{{method}}()`.',
	[SUGGESTION_ID]: 'Use `Array#{{replacement}}()` with a negated predicate.',
};

const replacementMethod = new Map([
	['every', 'some'],
	['some', 'every'],
]);
const methods = replacementMethod.keys().toArray();

const isNegatedExpression = node => node.type === 'UnaryExpression' && node.operator === '!' && node.prefix;

function getReplacementPredicate(node, context) {
	if (isNegatedExpression(node)) {
		return {
			replacedRange: context.sourceCode.getRange(node),
			text: node.parent.type === 'ArrowFunctionExpression'
				? getConciseArrowBodyText(node.argument, context)
				: getParenthesizedText(node.argument, context),
		};
	}

	return {
		replacedRange: getParenthesizedRange(node, context),
		text: getNegatedExpressionText(node, context),
	};
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {sourceCode} = context;
	const isTypeScript = isTypeScriptFileOrComponent(context) || isTypeScriptSource(sourceCode.ast, context);

	// TypeScript can infer exported types from JavaScript even when `checkJs` is off.
	const needsTypeReview = isTypeScript || Boolean(sourceCode.parserServices?.program) || hasJavaScriptTypeAnnotations(context);

	function getEdit(call, unaryExpression, returnedExpression) {
		// Both rewrites preserve the runtime result for plain JavaScript arrays.
		if (!needsTypeReview) {
			return 'fix';
		}

		// Fall back to a suggestion when we cannot resolve a boolean overload.
		return withTypeInformation(call, context, ({checker, type}) => {
			// Array methods accept non-boolean results such as `void` that TypeScript rejects when negated.
			if (!hasBooleanType(returnedExpression, context)) {
				return 'keep';
			}

			if (type !== checker.getBooleanType()) {
				return;
			}

			// Removing `!` exposes the operand's type. Use the TypeScript node to include JSDoc casts on parentheses.
			const {esTreeNodeToTSNodeMap} = sourceCode.parserServices;
			const {operand} = esTreeNodeToTSNodeMap.get(unaryExpression);
			if (checker.getTypeAtLocation(operand) !== type) {
				return 'keep';
			}

			// `some()` never narrows the array, but negating its callback can introduce a predicate in `every()`.
			// The checker only sees the original callback, so leave this change to the user.
			if (call.callee.property.name === 'some') {
				return 'suggest';
			}

			// Check the method signature because `Uint8Array#every()`, for example, ignores the callback's type predicate.
			const signature = checker.getResolvedSignature(esTreeNodeToTSNodeMap.get(call));
			if (!signature) {
				return;
			}

			// Skip the report when replacing `every()` with `some()` would discard the narrowing.
			return checker.getTypePredicateOfSignature(signature) ? 'keep' : 'fix';
		}) ?? 'suggest';
	}

	context.on('UnaryExpression', unaryExpression => {
		if (!isNegatedExpression(unaryExpression)) {
			return;
		}

		// `!foo.every(…)!` puts the `!` inside the non-null assertion
		const callExpression = unwrapTypeScriptExpression(unaryExpression.argument);

		if (!isMethodCall(callExpression, {
			methods,
			minimumArguments: 1,
			maximumArguments: 2,
			optionalCall: false,
			optionalMember: false,
		})) {
			return;
		}

		if (hasTypeArguments(callExpression)) {
			return;
		}

		const [callback] = callExpression.arguments;
		if (
			!isFunction(callback)
			|| callback.async
			|| callback.generator
			|| callback.typeParameters
			|| hasExplicitCallbackType(callback, context, isTypeScript)
		) {
			return;
		}

		const returnedExpression = getFunctionReturnExpression(callback);
		if (
			!returnedExpression
			|| (!isTypeScript && hasJSDocumentExpressionType(returnedExpression, context))
			// Resolve the receiver type only after checking the callback.
			|| isKnownNonIndexedCollection(callExpression.callee.object, context)
		) {
			return;
		}

		const tokenStore = getTokenStore(context, unaryExpression);
		const bangToken = tokenStore.getFirstToken(unaryExpression);
		const tokenAfterBang = tokenStore.getTokenAfter(bangToken);
		const keywordParent = getUnparenthesizedKeywordArgumentParent(unaryExpression, context);
		const needsParentheses = !isParenthesized(unaryExpression.argument, context)
			&& shouldAddParenthesesToExpressionStart(unaryExpression.argument, context, unaryExpression);
		if (
			keywordParent?.type === 'YieldExpression'
			&& !isOnSameLine(bangToken, tokenAfterBang, context)
		) {
			return;
		}

		const edit = getEdit(callExpression, unaryExpression, returnedExpression);
		if (edit === 'keep') {
			return;
		}

		const methodNode = callExpression.callee.property;
		const method = methodNode.name;
		const replacement = replacementMethod.get(method);
		const {replacedRange: replacementPredicateRange, text: replacementPredicateText} = getReplacementPredicate(returnedExpression, context);

		const fix = function * (fixer, {abort}) {
			// Vue.js template statements and comments are unavailable to the source-text helpers, including comments inside surrounding parentheses.
			const predicateNode = tokenStore === sourceCode ? returnedExpression : callback;
			const [predicateStart, predicateEnd] = replacementPredicateRange;
			if (
				isInVueTemplateStatement(unaryExpression, context)
				|| tokenStore.getTokensBetween(bangToken, tokenAfterBang, {includeComments: true}).length > 0
				|| tokenStore.getCommentsInside(predicateNode).some(comment => {
					const [commentStart, commentEnd] = sourceCode.getRange(comment);
					return commentStart >= predicateStart && commentEnd <= predicateEnd;
				})
			) {
				return abort();
			}

			const needsReturnOrThrowParentheses = (
				isReturnOrThrowStatement(keywordParent)
				&& !isOnSameLine(bangToken, tokenAfterBang, context)
			);

			yield fixer.remove(bangToken);
			yield fixer.replaceText(methodNode, replacement);
			yield fixer.replaceTextRange(replacementPredicateRange, replacementPredicateText);

			if (isNegatedExpression(returnedExpression)) {
				yield fixSpaceAroundKeyword(fixer, returnedExpression, context);
			}

			if (needsParentheses) {
				yield fixer.insertTextBefore(unaryExpression.argument, '(');
				yield fixer.insertTextAfter(unaryExpression.argument, ')');
			}

			if (
				tokenStore === sourceCode
				&& !needsReturnOrThrowParentheses
			) {
				yield fixSpaceAroundKeyword(fixer, unaryExpression, context);
			}

			if (needsReturnOrThrowParentheses) {
				yield addParenthesesToReturnOrThrowExpression(fixer, keywordParent, context);
				return;
			}

			if (tokenStore === sourceCode) {
				const tokenBefore = sourceCode.getTokenBefore(unaryExpression);
				if (needsSemicolon(tokenBefore, context, needsParentheses ? '(' : tokenAfterBang.value)) {
					yield fixer.insertTextBefore(unaryExpression, ';');
				}
			}
		};

		return {
			node: methodNode,
			messageId: MESSAGE_ID,
			data: {
				method,
				replacement,
			},
			...(edit === 'suggest' ? {suggest: [{messageId: SUGGESTION_ID, fix}]} : {fix}),
		};
	});
};

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create: checkVueTemplate(create),
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Disallow negated array predicate calls.',
			recommended: 'unopinionated',
		},
		fixable: 'code',
		hasSuggestions: true,
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
