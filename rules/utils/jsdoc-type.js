import {findVariable, isOpeningParenToken as isOpeningParenthesisToken} from '@eslint-community/eslint-utils';
import {isFunction} from '../ast/index.js';
import {isEslintDisableOrEnableDirective} from './eslint-directive.js';
import {getParentheses} from './parentheses/parentheses.js';
import {parseJSDocumentType} from './parse-jsdoc-type.js';
import {hasTypeScriptTypeAssertion, isTypeScriptExpressionWrapper} from './unwrap-typescript-expression.js';
import {
	getJSDocumentDelimitedEnd,
	getJSDocumentTags,
	skipJSDocumentTemplateWhitespace,
} from './jsdoc.js';

const sourceCodeCaches = new WeakMap();
const parameterTags = new Set(['param', 'arg', 'argument']);
const returnTags = new Set(['return', 'returns']);
// TypeScript recognizes tags after prose on the same line and permits an unbraced type expression.
// An escaped tag name can also supply an expression type.
const expressionTypeTagPattern = /(?:^|[\s*])@(?:(?:type|satisfies)(?![\p{ID_Continue}\p{Join_Control}$\-\\])|[\p{ID_Continue}\p{Join_Control}$]*\\u)/v;
const parameterNamePattern = /^[\p{ID_Start}$_][\p{ID_Continue}$\u{200C}\u{200D}]*/v;
const propertyTypes = new Set(['Property', 'PropertyDefinition', 'AccessorProperty']);
const exportTypes = new Set(['ExportNamedDeclaration', 'ExportDefaultDeclaration']);
const isJSDocumentComment = comment => comment.type === 'Block' && comment.value.startsWith('*');

function getSourceCodeCache({sourceCode}) {
	let cache = sourceCodeCaches.get(sourceCode);
	if (!cache) {
		cache = {
			comments: new WeakMap(),
			hasComments: sourceCode.getAllComments().some(comment => isJSDocumentComment(comment)),
		};
		sourceCodeCaches.set(sourceCode, cache);
	}

	return cache;
}

/**
Check whether this source file has any JSDoc comments before resolving annotations or following aliases.
*/
function hasJSDocumentComments(context) {
	return getSourceCodeCache(context).hasComments;
}

/**
Cache context-independent annotation lookups, including misses, for the lifetime of their source file.
*/
function memoizeJSDocumentLookup(lookup) {
	const caches = new WeakMap();
	return (node, context) => {
		if (!node || !hasJSDocumentComments(context)) {
			return;
		}

		const {sourceCode} = context;
		let cache = caches.get(sourceCode);
		if (!cache) {
			cache = new WeakMap();
			caches.set(sourceCode, cache);
		}

		if (!cache.has(node)) {
			cache.set(node, lookup(node, context));
		}

		return cache.get(node);
	};
}

/**
Parse a braced type expression and locate its end without JSDoc line decorations.
*/
function parseTagType(text, start, end) {
	if (text[start] !== '{') {
		return;
	}

	const typeEnd = getJSDocumentDelimitedEnd(text, start, end, '{');
	if (typeEnd === undefined) {
		return;
	}

	return {
		type: parseJSDocumentType(text.slice(start + 1, typeEnd - 1).replaceAll(/\r?\n[^\S\n]*\*?/gv, '\n')),
		end: typeEnd,
	};
}

/**
Parse a supported tag while preserving the source range of a parameter name.
*/
function parseTag(text, {tag, end}, offset) {
	const isParameter = parameterTags.has(tag.name);
	if (!isParameter && tag.name !== 'type' && !returnTags.has(tag.name)) {
		return;
	}

	let start = skipJSDocumentTemplateWhitespace(text, tag.contentStart, end);
	let type;
	if (text[start] === '{') {
		const parsedType = parseTagType(text, start, end);
		if (!parsedType) {
			return {tag: tag.name};
		}

		type = parsedType.type;
		start = skipJSDocumentTemplateWhitespace(text, parsedType.end, end);
	} else if (!isParameter) {
		return {tag: tag.name};
	}

	let optional = false;
	let name;
	let nameRange;
	if (isParameter) {
		optional = text[start] === '[';
		const nameEnd = optional ? getJSDocumentDelimitedEnd(text, start, end, '[') : end;
		if (
			nameEnd === undefined
			|| (nameEnd < end && !/\s/v.test(text[nameEnd]))
		) {
			return;
		}

		if (optional) {
			start++;
		}

		const match = parameterNamePattern.exec(text.slice(start, nameEnd));
		if (!match) {
			return;
		}

		name = match[0];
		const afterName = start + name.length;
		const next = skipJSDocumentTemplateWhitespace(text, afterName, nameEnd);
		if (
			optional
				? ![']', '='].includes(text[next])
				: afterName < end && !/\s/v.test(text[afterName])
		) {
			return;
		}

		nameRange = [offset + start, offset + afterName];
		if (!type) {
			const typeStart = skipJSDocumentTemplateWhitespace(text, optional ? nameEnd : afterName, end);
			type = parseTagType(text, typeStart, end)?.type;
		}
	}

	return {
		tag: tag.name, name, type, optional, nameRange,
	};
}

/**
Get parsed type tags from a documentation comment, shared across rules for this source file.
*/
function getCommentTags(comment, context) {
	const {sourceCode} = context;
	const cache = getSourceCodeCache(context).comments;

	if (!cache.has(comment)) {
		const tags = getJSDocumentTags(comment.value);
		const parsedTags = tags.some(({tag}) => ['typedef', 'callback', 'overload'].includes(tag.name))
			? []
			: tags.map(({tag}, index) => parseTag(comment.value, {
				tag,
				end: tags[index + 1]?.lineStart ?? comment.value.length,
			}, sourceCode.getRange(comment)[0] + 2)).filter(Boolean);
		cache.set(comment, parsedTags);
	}

	return cache.get(comment);
}

/**
Find the closest directly attached documentation comment among a declaration and its wrappers.
*/
function getDocumentationTags(nodes, context) {
	for (const node of nodes) {
		const comment = context.sourceCode.getCommentsBefore(node)
			.findLast(comment => !isEslintDisableOrEnableDirective(context, comment));
		if (comment) {
			return isJSDocumentComment(comment)
				? getCommentTags(comment, context)
				: [];
		}
	}

	return [];
}

/**
Include a declaration's export wrapper when looking for its documentation.
*/
function withExport(node) {
	return exportTypes.has(node.parent?.type) ? [node, node.parent] : [node];
}

/**
Get an expression's documentation owners without searching enclosing functions or arbitrary expressions.
*/
function getExpressionOwners(node) {
	const owners = [node];
	while (isTypeScriptExpressionWrapper(node.parent) && node.parent.expression === node) {
		node = node.parent;
		owners.push(node);
	}

	const {parent} = node;
	if (parent?.type === 'VariableDeclarator' && parent.init === node) {
		return parent.parent.declarations.length === 1
			? [...owners, parent, ...withExport(parent.parent)]
			: [...owners, parent];
	}

	if (
		parent?.type === 'AssignmentExpression'
		&& parent.operator === '='
		&& parent.right === node
		&& parent.parent.type === 'ExpressionStatement'
	) {
		return [...owners, parent, parent.parent];
	}

	if ((propertyTypes.has(parent?.type) || parent?.type === 'MethodDefinition') && parent.value === node) {
		return [...owners, parent];
	}

	return exportTypes.has(parent?.type) ? [...owners, parent] : owners;
}

const hasLeadingJSDocumentComment = (node, context) =>
	context.sourceCode.getCommentsBefore(node).some(comment => isJSDocumentComment(comment));

const hasLeadingJSDocumentType = (node, context) => context.sourceCode.getCommentsBefore(node).some(comment =>
	isJSDocumentComment(comment) && expressionTypeTagPattern.test(comment.value));

/**
Check for JSDoc immediately before a grouping parenthesis, where it can annotate the expression.
*/
function hasJSDocumentExpressionComment(node, context) {
	return hasJSDocumentComments(context)
		&& getParentheses(node, context).some(token => isOpeningParenthesisToken(token) && hasLeadingJSDocumentComment(token, context));
}

/**
Check for a JSDoc type on the grouping parentheses of an expression.
*/
function hasJSDocumentTypeCast(node, context) {
	return hasJSDocumentComments(context)
		&& getParentheses(node, context).some(token => isOpeningParenthesisToken(token) && hasLeadingJSDocumentType(token, context));
}

/**
Check whether JSDoc supplies a type for the expression through its owners or grouping parentheses.
*/
function hasJSDocumentExpressionType(node, context) {
	if (!hasJSDocumentComments(context)) {
		return false;
	}

	return getExpressionOwners(node).some(owner => hasLeadingJSDocumentType(owner, context))
		|| hasJSDocumentTypeCast(node, context);
}

/**
Check for JSDoc attached to the function, its declaration, its parameters, its `return` statement, or parentheses around it.
*/
function hasFunctionJSDocumentComment(node, context) {
	if (!hasJSDocumentComments(context)) {
		return false;
	}

	const owners = getExpressionOwners(node);
	if (node.parent.type === 'ReturnStatement') {
		owners.push(node.parent);
	}

	return [...owners, ...node.params].some(owner => hasLeadingJSDocumentComment(owner, context))
		|| hasJSDocumentExpressionComment(node, context);
}

/**
Select one unambiguous applicable tag's type and parameter metadata.
*/
function getAnnotation(tags, predicate) {
	const matches = tags.filter(tag => predicate(tag));
	if (matches.length === 1) {
		const {type, optional, nameRange} = matches[0];
		return {type, optional, nameRange};
	}
}

/**
Get a simple parameter's inline or named documentation tag.
*/
const getParameterAnnotation = memoizeJSDocumentLookup((node, context) => {
	const {parent} = node;
	let parameter = parent?.type === 'AssignmentPattern' && parent.left === node ? parent : node;
	if (parameter.parent?.type === 'TSParameterProperty') {
		parameter = parameter.parent;
	}

	const functionNode = parameter.parent;
	if (!functionNode || !isFunction(functionNode) || !functionNode.params.includes(parameter)) {
		return;
	}

	const inline = getAnnotation(getDocumentationTags([node, parameter], context), tag => tag.tag === 'type');
	const named = getAnnotation(getDocumentationTags(getExpressionOwners(functionNode), context), tag => parameterTags.has(tag.tag) && tag.name === node.name);
	const annotation = inline?.type ? {...inline, nameRange: named?.nameRange} : named;
	if (!annotation) {
		return;
	}

	return {
		...annotation,
		type: annotation.type?.kind === 'optional' ? annotation.type.element : annotation.type,
		optional: Boolean(node.optional) || [inline, named].some(annotation => annotation?.optional || annotation?.type?.kind === 'optional'),
	};
});

/**
Get a parameter tag's name range even when its type is omitted or a native TypeScript annotation takes precedence for inference.
*/
function getJSDocumentParameterNameRange(node, context) {
	return getParameterAnnotation(node, context)?.nameRange;
}

/**
Get a directly documented binding or property type, resolving simple identifier references to their declaration.

TypeScript assertions take precedence when they wrap an initializer.
*/
const getJSDocumentTypeAnnotation = memoizeJSDocumentLookup((node, context) => {
	if (node.typeAnnotation) {
		return;
	}

	const {parent} = node;
	let owners;
	if (propertyTypes.has(node.type)) {
		if (hasTypeScriptTypeAssertion(node.value)) {
			return;
		}

		owners = [node];
	} else if (node.type === 'Identifier') {
		if (parent?.type === 'VariableDeclarator' && parent.id === node) {
			if (hasTypeScriptTypeAssertion(parent.init)) {
				return;
			}

			owners = parent.parent.declarations.length === 1
				? [node, parent, ...withExport(parent.parent)]
				: [node, parent];
		} else {
			const annotation = getParameterAnnotation(node, context);
			if (annotation?.type) {
				return annotation;
			}

			const variable = findVariable(context.sourceCode.getScope(node), node);
			const definition = variable?.defs.length === 1 ? variable.defs[0] : undefined;
			return definition?.name !== node && definition?.name
				? getJSDocumentTypeAnnotation(definition.name, context)
				: undefined;
		}
	} else {
		return;
	}

	const annotation = getAnnotation(getDocumentationTags(owners, context), tag => tag.tag === 'type');
	return annotation?.type ? annotation : undefined;
});

/**
Get the explicit return type documented on a function or its declaration.
*/
const getJSDocumentReturnType = memoizeJSDocumentLookup((node, context) => {
	if (node.returnType) {
		return;
	}

	const owners = getExpressionOwners(node);
	if (owners.some(owner => owner.type === 'VariableDeclarator'
		? owner.id.typeAnnotation
		: propertyTypes.has(owner.type) && owner.typeAnnotation)) {
		return;
	}

	const annotation = getAnnotation(getDocumentationTags(owners, context), tag =>
		returnTags.has(tag.tag) || (tag.tag === 'type' && node.parent?.kind === 'get' && node.parent.value === node));
	return annotation?.type ? annotation : undefined;
});

/**
Whether a callback has an explicit return type or a JSDoc type on the function itself.
*/
function hasExplicitCallbackType(callback, context, isTypeScript) {
	if (callback.returnType) {
		return true;
	}

	return !isTypeScript && (Boolean(getJSDocumentReturnType(callback, context)) || hasJSDocumentExpressionType(callback, context));
}

export {
	hasExplicitCallbackType,
	hasFunctionJSDocumentComment,
	hasJSDocumentComments,
	hasJSDocumentExpressionComment,
	hasJSDocumentExpressionType,
	hasJSDocumentTypeCast,
	hasLeadingJSDocumentComment,
	hasLeadingJSDocumentType,
	getJSDocumentParameterNameRange,
	getJSDocumentTypeAnnotation,
	getJSDocumentReturnType,
};
