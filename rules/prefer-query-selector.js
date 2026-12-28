import {
	getParenthesizedRange,
	hasCommentInRange,
	isLeftHandSide,
	isNodeValueNotDomNode,
	unwrapTypeScriptExpression,
} from './utils/index.js';
import {
	getStaticStringValue,
	isMethodCall,
	isStringLiteral,
	isNullLiteral,
} from './ast/index.js';
import {removeMemberExpressionProperty, removeMethodCall} from './fix/index.js';

const MESSAGE_ID = 'prefer-query-selector';
const messages = {
	[MESSAGE_ID]: 'Prefer `.{{replacement}}()` over `.{{method}}()`.',
};

const schema = [
	{
		type: 'object',
		additionalProperties: false,
		properties: {
			allowWithVariables: {
				type: 'boolean',
				description: 'Allow using the old APIs when called with non-literal arguments (variables, expressions, etc.).',
			},
		},
	},
];

const disallowedIdentifierNames = new Map([
	['getElementById', 'querySelector'],
	['getElementsByClassName', 'querySelectorAll'],
	['getElementsByTagName', 'querySelectorAll'],
	['getElementsByName', 'querySelectorAll'],
]);

// These selectors have no combinators, so matching cannot depend on ancestors outside the query root. Adding `:scope` can break queries on shadow roots and document fragments or exclude the document element. See #4130.
function getSelector(identifierName, value, quote) {
	switch (identifierName) {
		case 'getElementById': {
			return `#${value}`;
		}

		case 'getElementsByClassName': {
			return value.match(/\S+/gv).map(className => `.${className}`).join('');
		}

		case 'getElementsByName': {
			// Use the opposite quote for strings. Either quote works inside a template literal.
			const attributeQuote = quote === '\'' ? '"' : '\'';
			return `[name=${attributeQuote}${value}${attributeQuote}]`;
		}

		// The validated tag name or `*` in `getElementsByTagName` is already a selector.
		// No default
	}
}

const isNonLiteralArgument = node => {
	node = unwrapTypeScriptExpression(node);

	return !isNullLiteral(node)
		&& !isStringLiteral(node)
		&& node.type !== 'BinaryExpression'
		&& !(node.type === 'TemplateLiteral' && node.expressions.length === 0)
		&& !(node.type === 'TemplateLiteral' && node.quasis.some(quasi => quasi.value.cooked?.trim()));
};

const stringNeedsEscaping = (value, raw) =>
	/[\n\r"'\\\u{2028}\u{2029}]/u.test(value)
	|| raw.includes('\\')
	|| /[\n\r\u{2028}\u{2029}]/u.test(raw);

// `getElementsByName` wraps the value in a `[name=…]` CSS selector. Quotes, line terminators, and
// raw escapes can break the generated code or change CSS string escaping, so they can't be fixed.
const nameValueNeedsEscaping = node => {
	if (node.type === 'Literal' && typeof node.value === 'string') {
		return stringNeedsEscaping(node.value, node.raw);
	}

	if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
		return node.quasis.some(quasi => stringNeedsEscaping(quasi.value.cooked, quasi.value.raw));
	}

	return false;
};

const selectorArgumentMethods = new Set(['getElementById', 'getElementsByClassName', 'getElementsByTagName']);
const simpleCssIdentifierPattern = /^-?[A-Z_a-z][\w-]*$/u;

const isSimpleCssIdentifier = value => simpleCssIdentifierPattern.test(value);

const canUseSelectorArgument = (node, identifierName) => {
	if (!selectorArgumentMethods.has(identifierName)) {
		return true;
	}

	const value = getStaticStringValue(node);

	if (value === undefined) {
		return true;
	}

	if (identifierName === 'getElementById') {
		return isSimpleCssIdentifier(value);
	}

	if (identifierName === 'getElementsByTagName') {
		return value === '*' || isSimpleCssIdentifier(value);
	}

	return value.match(/\S+/gv)?.every(className => isSimpleCssIdentifier(className)) ?? false;
};

const canBeFixed = (node, identifierName) => {
	const unwrappedNode = unwrapTypeScriptExpression(node);

	return canUseSelectorArgument(unwrappedNode, identifierName)
		&& !(identifierName === 'getElementsByName' && nameValueNeedsEscaping(unwrappedNode))
		&& (isNullLiteral(unwrappedNode) || Boolean(getStaticStringValue(unwrappedNode)?.trim()));
};

const isZeroLiteral = node => node.type === 'Literal' && node.value === 0;

const hasCommentsInAccess = (node, callExpression, context) => hasCommentInRange(context, [
	getParenthesizedRange(callExpression, context)[1],
	context.sourceCode.getRange(node)[1],
]);

const getFirstElementAccess = (node, context) => {
	if (
		node.parent.type === 'MemberExpression'
		&& node.parent.object === node
		&& node.parent.computed
		&& !node.parent.optional
		&& isZeroLiteral(node.parent.property)
		&& !isLeftHandSide(node.parent)
		&& !hasCommentsInAccess(node.parent, node, context)
	) {
		return node.parent;
	}

	if (
		node.parent.type === 'MemberExpression'
		&& node.parent.object === node
		&& isMethodCall(node.parent.parent, {
			methods: ['at', 'item'],
			argumentsLength: 1,
			optionalCall: false,
			optionalMember: false,
		})
		&& isZeroLiteral(node.parent.parent.arguments[0])
		&& !isLeftHandSide(node.parent.parent)
		&& !hasCommentsInAccess(node.parent.parent, node, context)
	) {
		return node.parent.parent;
	}
};

const removeFirstElementAccess = (fixer, node, context) => node.type === 'MemberExpression'
	? removeMemberExpressionProperty(fixer, node, context)
	: removeMethodCall(fixer, node, context);

const fix = ({node, identifierName, preferredSelector, firstElementAccess, context}) => {
	const argument = unwrapTypeScriptExpression(node.arguments[0]);

	return function * (fixer) {
		yield fixer.replaceText(node.callee.property, preferredSelector);

		const value = getStaticStringValue(argument);
		if (value !== undefined) {
			const quote = context.sourceCode.getText(argument)[0];
			const selector = getSelector(identifierName, value, quote);
			if (selector !== undefined) {
				yield fixer.replaceText(argument, `${quote}${selector}${quote}`);
			}
		}

		if (firstElementAccess) {
			yield removeFirstElementAccess(fixer, firstElementAccess, context);
		}
	};
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {allowWithVariables} = context.options[0];

	context.on('CallExpression', node => {
		if (
			!isMethodCall(node, {
				methods: ['getElementById', 'getElementsByClassName', 'getElementsByTagName', 'getElementsByName'],
				argumentsLength: 1,
				optionalCall: false,
				optionalMember: false,
			})
			|| isNodeValueNotDomNode(node.callee.object)
		) {
			return;
		}

		const method = node.callee.property.name;

		if (
			allowWithVariables
			&& (method === 'getElementById' || method === 'getElementsByClassName')
			&& isNonLiteralArgument(node.arguments[0])
		) {
			return;
		}

		let preferredSelector = disallowedIdentifierNames.get(method);
		const firstElementAccess = preferredSelector === 'querySelectorAll'
			&& getFirstElementAccess(node, context);
		if (firstElementAccess) {
			preferredSelector = 'querySelector';
		}

		const problem = {
			node: node.callee.property,
			messageId: MESSAGE_ID,
			data: {
				replacement: preferredSelector,
				method,
			},
		};

		if (canBeFixed(node.arguments[0], method)) {
			problem.fix = fix({
				node,
				identifierName: method,
				preferredSelector,
				firstElementAccess,
				context,
			});
		}

		return problem;
	});
};

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Prefer `.querySelector()` and `.querySelectorAll()` over older DOM query methods.',
			recommended: true,
		},
		fixable: 'code',
		schema,
		defaultOptions: [{allowWithVariables: false}],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
