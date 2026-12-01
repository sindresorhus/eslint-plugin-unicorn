import {findVariable} from '@eslint-community/eslint-utils';
import {replaceStringRaw} from './fix/index.js';
import {
	getStaticStringValue,
	isCallExpression,
	isIdentifierNamed,
	isMemberExpression,
	isMethodCall,
	isNewExpression,
} from './ast/index.js';
import {
	getConstVariableInitializer,
	getOutermostTypeScriptExpression,
	getStaticPropertyName,
	isGlobalIdentifier,
	isHtmlRcdataNode,
	isNodeMatchesNameOrPath,
	isRuntimeImportSpecifier,
	unwrapChainAndTypeScriptExpression,
	unwrapTypeScriptExpression,
} from './utils/index.js';

const MESSAGE_ID_ERROR = 'text-encoding-identifier/error';
const MESSAGE_ID_SUGGESTION = 'text-encoding-identifier/suggestion';
const messages = {
	[MESSAGE_ID_ERROR]: 'Prefer `{{replacement}}` over `{{value}}`.',
	[MESSAGE_ID_SUGGESTION]: 'Replace `{{value}}` with `{{replacement}}`.',
};

const getReplacement = (encoding, withDash) => {
	switch (encoding.toLowerCase()) {
		// eslint-disable-next-line unicorn/text-encoding-identifier-case
		case 'utf-8':
		case 'utf8': {
			// eslint-disable-next-line unicorn/text-encoding-identifier-case
			return withDash ? 'utf-8' : 'utf8';
		}

		case 'ascii': {
			return 'ascii';
		}
		// No default
	}
};

const isModuleSpecifierCall = (call, context) => {
	const callee = unwrapChainAndTypeScriptExpression(call.callee);
	if (callee.type !== 'MemberExpression') {
		return isIdentifierNamed(callee, 'require') && call.arguments.length === 1;
	}

	const object = unwrapChainAndTypeScriptExpression(callee.object);
	switch (getStaticPropertyName(callee, context)) {
		case 'require': {
			return isIdentifierNamed(object, 'module');
		}

		case 'resolve': {
			return isIdentifierNamed(object, 'require') || isNodeMatchesNameOrPath(object, 'import.meta');
		}

		case 'paths': {
			return object.type === 'MemberExpression'
				&& isIdentifierNamed(unwrapChainAndTypeScriptExpression(object.object), 'require')
				&& getStaticPropertyName(object, context) === 'resolve';
		}

		default: {
			return false;
		}
	}
};

// A module specifier is a package name, never a character encoding.
const isModuleSpecifier = (node, context) => {
	const specifier = getOutermostTypeScriptExpression(node);
	const {parent} = specifier;
	if (
		['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(parent.type)
		&& parent.source === specifier
	) {
		return true;
	}

	if (
		(parent.type === 'TSExternalModuleReference' && parent.expression === specifier)
		|| (parent.type === 'TSImportType' && parent.source === specifier)
		|| (parent.type === 'TSModuleDeclaration' && parent.id === specifier)
	) {
		return true;
	}

	// Module loading and resolution calls.
	return (
		(parent.type === 'ImportExpression' && parent.source === specifier)
		|| (parent.type === 'CallExpression' && parent.arguments[0] === specifier && isModuleSpecifierCall(parent, context))
	);
};

const fsSources = new Set(['fs', 'node:fs', 'fs/promises', 'node:fs/promises']);

const getFsModuleReceiver = node => {
	node = unwrapTypeScriptExpression(node);
	return isMemberExpression(node, {property: 'promises', optional: false}) ? unwrapTypeScriptExpression(node.object) : node;
};

const isFsRequire = (node, context) =>
	isCallExpression(node, {name: 'require', argumentsLength: 1, optional: false})
	&& isGlobalIdentifier(node.callee, context)
	&& fsSources.has(getStaticStringValue(node.arguments[0]));

function isFsImport({type, node, parent}) {
	if (type !== 'ImportBinding' || !isRuntimeImportSpecifier(node)) {
		return false;
	}

	if (node.type === 'TSImportEqualsDeclaration') {
		const {moduleReference} = node;
		return moduleReference.type === 'TSExternalModuleReference' && fsSources.has(moduleReference.expression.value);
	}

	return parent.type === 'ImportDeclaration'
		&& fsSources.has(parent.source.value)
		&& (node.type !== 'ImportSpecifier' || isIdentifierNamed(node.imported, 'promises'));
}

const isFsModule = (node, context) => {
	const receiver = getFsModuleReceiver(node);
	if (receiver.type !== 'Identifier') {
		return isFsRequire(receiver, context);
	}

	const variable = findVariable(context.sourceCode.getScope(receiver), receiver);
	if (!variable?.defs.length) {
		return receiver.name === 'fs';
	}

	return variable.defs.some(definition => isFsImport(definition))
		|| isFsRequire(getFsModuleReceiver(getConstVariableInitializer(receiver, context)), context);
};

// `fs.{readFile,readFileSync}()`
const isFsReadFileEncoding = (node, context) =>
	isMethodCall(node.parent, {
		methods: ['readFile', 'readFileSync'],
		optionalCall: false,
		optionalMember: false,
	})
	&& node.parent.arguments[1] === node
	&& node.parent.arguments[0].type !== 'SpreadElement'
	&& isFsModule(node.parent.callee.object, context);

const isJsxElementAttributes = (node, {element, attributes}) =>
	node.parent.type === 'JSXAttribute'
	&& node.parent.value === node
	&& node.parent.name.type === 'JSXIdentifier'
	&& attributes.includes(node.parent.name.name.toLowerCase())
	&& node.parent.parent.type === 'JSXOpeningElement'
	&& node.parent.parent.attributes.includes(node.parent)
	&& node.parent.parent.name.type === 'JSXIdentifier'
	&& node.parent.parent.name.name.toLowerCase() === element;

const shouldEnforceDash = node =>
	isJsxElementAttributes(node, {element: 'meta', attributes: ['charset']})
	|| isJsxElementAttributes(node, {element: 'form', attributes: ['acceptCharset', 'accept-charset'].map(attribute => attribute.toLowerCase())})
	|| (isNewExpression(node.parent, {name: 'TextDecoder'}) && node.parent.arguments[0] === node);

const getStringLiteralValue = node => {
	if (node.type === 'Literal') {
		if (typeof node.value !== 'string') {
			return;
		}

		return node.raw.slice(1, -1);
	}

	if (
		node.type === 'TemplateLiteral'
		&& node.parent.type !== 'TaggedTemplateExpression'
		&& node.expressions.length === 0
		&& node.quasis.length === 1
	) {
		return node.quasis[0].value.raw;
	}
};

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const options = context.options[0];

	context.on(['Literal', 'TemplateLiteral'], node => {
		const value = getStringLiteralValue(node);
		if (!value || isModuleSpecifier(node, context)) {
			return;
		}

		const withDash = options.withDash || shouldEnforceDash(node);

		const replacement = getReplacement(value, withDash);
		if (!replacement || replacement === value) {
			return;
		}

		/**
		@param {import('eslint').Rule.RuleFixer} fixer
		*/
		const fix = fixer => replaceStringRaw(node, replacement, context, fixer);

		const problem = {
			node,
			messageId: MESSAGE_ID_ERROR,
			data: {
				value,
				replacement,
			},
		};

		if (isFsReadFileEncoding(node, context)) {
			problem.fix = fix;
			return problem;
		}

		problem.suggest = [
			{
				messageId: MESSAGE_ID_SUGGESTION,
				fix,
			},
		];

		return problem;
	});

	// CSS @charset rule, e.g. `@charset "UTF-8";`
	// Note: `@eslint/css` AST nodes don't have parent references, so we listen on `Atrule`.
	context.on('Atrule', node => {
		if (node.name?.toLowerCase() !== 'charset') {
			return;
		}

		const stringNode = node.prelude?.children?.[0];
		if (!stringNode || stringNode.type !== 'String') {
			return;
		}

		const {value} = stringNode;
		// CSS @charset always uses the dash form per the CSS spec
		const replacement = getReplacement(value, true);
		if (!replacement || replacement === value) {
			return;
		}

		return {
			node: stringNode,
			messageId: MESSAGE_ID_ERROR,
			data: {value, replacement},
			suggest: [
				{
					messageId: MESSAGE_ID_SUGGESTION,
					fix: fixer => replaceStringRaw(stringNode, replacement, context, fixer),
				},
			],
		};
	});

	// HTML <meta charset="..."> and <form accept-charset="...">
	// Listens on Tag nodes from @html-eslint — AttributeValue.range excludes the surrounding quotes.
	context.on('Tag', node => {
		if (isHtmlRcdataNode(node)) {
			return;
		}

		const tagName = node.name?.toLowerCase();

		let attributeName;
		if (tagName === 'meta') {
			attributeName = 'charset';
		} else if (tagName === 'form') {
			attributeName = 'accept-charset';
		} else {
			return;
		}

		const attribute = node.attributes?.find(({type, key}) => type === 'Attribute' && key?.value?.toLowerCase() === attributeName);
		if (!attribute?.value) {
			return;
		}

		const {value} = attribute.value;
		// HTML charset attributes always use the dash form
		const replacement = getReplacement(value, true);
		if (!replacement || replacement === value) {
			return;
		}

		const [start, end] = context.sourceCode.getRange(attribute.value);
		return {
			node: attribute.value,
			messageId: MESSAGE_ID_ERROR,
			data: {value, replacement},
			suggest: [
				{
					messageId: MESSAGE_ID_SUGGESTION,
					fix: fixer => fixer.replaceTextRange([start, end], replacement),
				},
			],
		};
	});
};

const schema = [
	{
		type: 'object',
		additionalProperties: false,
		properties: {
			withDash: {
				type: 'boolean',
				description: 'Whether to prefer identifiers with a dash, like `utf-8` instead of `utf8`.',
			},
		},
	},
];

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Enforce consistent case for text encoding identifiers.',
			recommended: 'unopinionated',
		},
		fixable: 'code',
		hasSuggestions: true,
		schema,
		defaultOptions: [{
			withDash: false,
		}],
		messages,
		languages: [
			'js/js',
			'css/css',
			'html/html',
		],
	},
};

export default config;
