import {findVariable} from '@eslint-community/eslint-utils';
import {
	getStaticStringValue,
	isFunction,
	isLiteral,
	isMemberExpression,
	isCallExpression,
	isNewExpression,
	isMethodCall,
} from './ast/index.js';
import {fixSpaceAroundKeyword} from './fix/index.js';
import {
	containsNode,
	getCommentSafeProblem,
	getConstVariableInitializer,
	getOutermostTypeScriptExpression,
	getStringPrefixedExpression,
	isBooleanContext,
	isRuntimeImportSpecifier,
	unwrapTypeScriptExpression,
} from './utils/index.js';

const ERROR_DIRNAME = 'error/calculate-dirname';
const ERROR_FILENAME = 'error/calculate-filename';
const ERROR_MAIN = 'error/check-main';
const SUGGEST_MAIN = 'suggest/main';
const messages = {
	[ERROR_DIRNAME]: 'Do not construct dirname.',
	[ERROR_FILENAME]: 'Do not construct filename using `fileURLToPath()`.',
	[ERROR_MAIN]: 'Prefer `import.meta.main` to check whether the module is the entry point.',
	[SUGGEST_MAIN]: 'Replace the comparison with `{{replacement}}`.',
};

const isImportMeta = node =>
	node.type === 'MetaProperty'
	&& node.meta.name === 'import'
	&& node.property.name === 'meta';

const getPropertyName = (key, computed = false) => !computed && key.type === 'Identifier'
	? key.name
	: getStaticStringValue(key);

const isMemberNamed = (node, name) =>
	isMemberExpression(node, {optional: false})
	&& getPropertyName(node.property, node.computed) === name;

function isNodeBuiltinModuleProperty(node, moduleName, propertyName, sourceCode) {
	const visited = new Set();

	return isBuiltinModuleExpression(node, 'property');

	/**
	@param {import('estree').Expression} node
	*/
	function isBuiltinModuleExpression(node, checkKind) {
		if (node.type === 'MemberExpression') {
			return checkKind === 'property'
				&& isMemberNamed(node, propertyName)
				&& isBuiltinModuleExpression(node.object, 'module');
		}

		if (node.type === 'CallExpression') {
			if (checkKind !== 'module') {
				return false;
			}

			// `process.getBuiltinModule('x')`
			return (
				isMethodCall(node, {
					object: 'process',
					argumentsLength: 1,
					optionalMember: false,
					optionalCall: false,
				})
				&& getPropertyName(node.callee.property, node.callee.computed) === 'getBuiltinModule'
				&& isModuleLiteral(node.arguments[0])
			);
		}

		if (node.type !== 'Identifier') {
			return false;
		}

		if (visited.has(node)) {
			return false;
		}

		visited.add(node);

		const variable = findVariable(sourceCode.getScope(node), node);
		if (!variable?.defs.length) {
			return checkKind === 'module' && moduleName === 'process' && node.name === 'process';
		}

		return variable.defs.length === 1 && isBuiltinModuleDefinition(variable.defs[0], checkKind);
	}

	/**
	@param {import('eslint').Scope.Definition} define
	*/
	function isBuiltinModuleDefinition(define, checkKind) {
		if (define.type === 'ImportBinding') {
			if (!isModuleLiteral(define.parent.source) || !isRuntimeImportSpecifier(define.node)) {
				return false;
			}

			const specifier = define.node;
			if (specifier.type === 'ImportSpecifier') {
				const expectedName = checkKind === 'module' ? 'default' : propertyName;
				return getPropertyName(specifier.imported) === expectedName;
			}

			return checkKind === 'module'
				&& (specifier.type === 'ImportDefaultSpecifier' || specifier.type === 'ImportNamespaceSpecifier');
		}

		return define.type === 'Variable' && isBuiltinModulePattern(define.name, checkKind);
	}

	/**
	@param {import('estree').Identifier | import('estree').ObjectPattern} node
	*/
	function isBuiltinModulePattern(node, checkKind) {
		/**
		@type {{parent?: import('estree').Node}}
		*/
		const {parent} = node;
		if (parent.type === 'VariableDeclarator') {
			if (
				!parent.init
				|| parent.id !== node
				|| parent.parent.type !== 'VariableDeclaration'
				|| parent.parent.kind !== 'const'
			) {
				return false;
			}

			return isBuiltinModuleExpression(parent.init, checkKind);
		}

		if (parent.type === 'Property') {
			if (!(
				checkKind === 'property'
				&& parent.value === node
				&& getPropertyName(parent.key, parent.computed) === propertyName
			)) {
				return false;
			}

			// Check for ObjectPattern
			return isBuiltinModulePattern(parent.parent, 'module');
		}

		return false;
	}

	function isModuleLiteral(node) {
		const name = getStaticStringValue(node);
		return name === moduleName || name === `node:${moduleName}`;
	}
}

/**
@returns {node is import('estree').SimpleCallExpression}
*/
function isBuiltinCall(node, moduleName, functionName, sourceCode) {
	return isCallExpression(node, {optional: false, argumentsLength: 1})
		&& isNodeBuiltinModuleProperty(node.callee, moduleName, functionName, sourceCode);
}

/**
@returns {node is import('estree').SimpleCallExpression}
*/
function isPathResolutionCall(node, sourceCode) {
	return isBuiltinCall(node, 'path', 'resolve', sourceCode)
		|| isBuiltinCall(node, 'fs', 'realpathSync', sourceCode);
}

function unwrapEntryArgument(node) {
	node = unwrapTypeScriptExpression(node);
	if (node.type === 'LogicalExpression' && ['??', '||'].includes(node.operator) && getStaticStringValue(node.right) === '') {
		return unwrapTypeScriptExpression(node.left);
	}

	return node;
}

function isEntryArgument(node, context) {
	node = unwrapEntryArgument(node);
	const initializer = getConstVariableInitializer(node, context);
	if (initializer) {
		node = unwrapEntryArgument(initializer);
	}

	return isMemberExpression(node, {computed: true, optional: false})
		&& (isLiteral(node.property, 1) || getStaticStringValue(node.property) === '1')
		&& isNodeBuiltinModuleProperty(node.object, 'process', 'argv', context.sourceCode);
}

function isEntryPath(node, context) {
	node = getConstVariableInitializer(node, context) ?? node;
	const argument = isPathResolutionCall(node, context.sourceCode) ? node.arguments[0] : node;
	return isEntryArgument(argument, context);
}

function isFilePrefixedEntryPath(node, context) {
	const path = getStringPrefixedExpression(node, 'file://');
	return Boolean(path && isEntryPath(path, context));
}

function isEntryUrl(node, context) {
	node = getConstVariableInitializer(node, context) ?? node;
	let url;
	if (isMemberNamed(node, 'href')) {
		url = node.object;
	} else if (isMethodCall(node, {
		method: 'toString',
		argumentsLength: 0,
		optionalCall: false,
		optionalMember: false,
	})) {
		url = node.callee.object;
	} else {
		return isFilePrefixedEntryPath(node, context);
	}

	if (isNewExpression(url, {name: 'URL', argumentsLength: 1})) {
		return isFilePrefixedEntryPath(url.arguments[0], context);
	}

	return isBuiltinCall(url, 'url', 'pathToFileURL', context.sourceCode) && isEntryPath(url.arguments[0], context);
}

function isMainFallback(comparison, context) {
	// A helper can return `import.meta.main` before reaching the fallback comparison.
	let scope = comparison;
	while (scope.parent && scope.parent.type !== 'Program' && !isFunction(scope.parent)) {
		scope = scope.parent;
	}

	return containsNode(scope, context, node => isMemberNamed(node, 'main') && isImportMeta(unwrapTypeScriptExpression(node.object)), isFunction);
}

function getMainProblem(node, matchesEntry, context) {
	const comparison = node.parent;
	if (comparison.type !== 'BinaryExpression' || !['===', '!=='].includes(comparison.operator)) {
		return;
	}

	const {parent} = comparison;
	if (!['VariableDeclarator', 'ReturnStatement', 'ArrowFunctionExpression'].includes(parent.type) && !isBooleanContext(comparison, context)) {
		return;
	}

	const other = comparison.left === node ? comparison.right : comparison.left;

	// Keep compatibility fallbacks for runtimes without `import.meta.main`.
	if (!matchesEntry(other, context) || isMainFallback(comparison, context)) {
		return;
	}

	// Only a positive check can absorb the `process.argv[1] &&` guard. A missing argument must not make a negative check pass.
	const isNegative = comparison.operator === '!==';
	const replacement = isNegative ? '!import.meta.main' : 'import.meta.main';
	const hasGuard = parent.type === 'LogicalExpression'
		&& parent.operator === '&&'
		&& parent.right === comparison
		&& isEntryArgument(parent.left, context);
	const target = hasGuard && !isNegative ? parent : comparison;

	return getCommentSafeProblem(context, {
		node: target,
		messageId: ERROR_MAIN,
		suggest: [{
			messageId: SUGGEST_MAIN,
			data: {replacement},
			* fix(fixer) {
				yield fixer.replaceText(target, replacement);
				yield fixSpaceAroundKeyword(fixer, target, context);
			},
		}],
	});
}

function create(context) {
	const {sourceCode} = context;

	context.on('MetaProperty', function * (node) {
		if (!isImportMeta(node)) {
			return;
		}

		/**
		@type {import('estree').Node}
		*/
		const memberExpression = node.parent;
		if (!isMemberExpression(memberExpression, {optional: false})) {
			return;
		}

		const propertyName = getPropertyName(memberExpression.property, memberExpression.computed);
		if (propertyName === 'url') {
			// `url.fileURLToPath(import.meta.url)` or `url.fileURLToPath(new URL(import.meta.url))`
			// Directory URLs made with `new URL('.', import.meta.url)` or `new URL('./', import.meta.url)` convert to paths with a trailing separator.
			const {parent} = memberExpression;
			const argument = isNewExpression(parent, {name: 'URL', argumentsLength: 1}) && parent.arguments[0] === memberExpression
				? parent
				: memberExpression;
			const conversion = argument.parent;
			if (
				isBuiltinCall(conversion, 'url', 'fileURLToPath', sourceCode)
				&& conversion.arguments[0] === argument
			) {
				yield iterateProblemsFromFilename(conversion);
			} else if (argument === memberExpression) {
				yield getMainProblem(memberExpression, isEntryUrl, context);
			} else if (isMemberNamed(conversion, 'pathname') && conversion.object === argument) {
				yield getMainProblem(conversion, isEntryPath, context);
			}

			return;
		}

		if (propertyName === 'filename') {
			yield iterateProblemsFromFilename(memberExpression);
		}

		/**
		Reports legacy filename conversions, dirname calls, and entry point checks.
		@param {import('estree').SimpleCallExpression | import('estree').MemberExpression} node
		*/
		function * iterateProblemsFromFilename(node) {
			/**
			@type {{parent: import('estree').Node}}
			*/
			const {parent} = node;

			const usageProblem = getFilenameUsageProblem(node);
			if (usageProblem) {
				yield usageProblem;
				return;
			}

			if (node.type === 'CallExpression') {
				yield getProblem(node, 'filename');
			}

			if (
				parent.type !== 'VariableDeclarator'
				|| parent.init !== node
				|| parent.id.type !== 'Identifier'
				|| parent.parent.type !== 'VariableDeclaration'
				|| parent.parent.kind !== 'const'
			) {
				return;
			}

			/**
			@type {import('eslint').Scope.Variable}
			*/
			const variable = findVariable(sourceCode.getScope(parent.id), parent.id);

			for (const reference of variable.references) {
				if (reference.isReadOnly()) {
					// Report `path.dirname(identifier)` and entry point checks on the same binding.
					yield getFilenameUsageProblem(reference.identifier);
				}
			}
		}

		function getFilenameUsageProblem(node) {
			/**
			@type {{parent: import('estree').Node}}
			*/
			const {parent} = node;

			// `path.dirname(filename)`
			if (isBuiltinCall(parent, 'path', 'dirname', sourceCode) && parent.arguments[0] === node) {
				return getProblem(parent, 'dirname');
			}

			return getMainProblem(node, isEntryPath, context);
		}

		/**
		@param {import('estree').Node} node
		@param {'dirname' | 'filename'} name
		*/
		function getProblem(node, name) {
			return {
				node,
				messageId: name === 'dirname' ? ERROR_DIRNAME : ERROR_FILENAME,
				* fix(fixer, {abort}) {
					// The call is replaced as a whole, a comment inside it would be dropped
					if (sourceCode.getCommentsInside(node).length > 0) {
						return abort();
					}

					const {parent} = getOutermostTypeScriptExpression(node);
					if (parent.type === 'UnaryExpression' && parent.operator === 'delete') {
						// Replacing the call with a property access would delete that property.
						return abort();
					}

					yield fixer.replaceText(node, `import.meta.${name}`);
					yield fixSpaceAroundKeyword(fixer, node, context);
				},
			};
		}
	});
}

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Prefer `import.meta` properties over legacy techniques.',
			// Requires Node.js 20.11+ (`import.meta.{dirname,filename}`): https://github.com/sindresorhus/eslint-plugin-unicorn/pull/2607
			recommended: false,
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
