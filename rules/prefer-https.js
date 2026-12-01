import {isRegExp} from 'node:util/types';
import {getStaticStringValue} from './ast/index.js';
import {
	getOutermostTypeScriptExpression,
	matchesAnyRegExp,
	onRoot,
	toLocation,
	unwrapTypeScriptExpression,
} from './utils/index.js';

const MESSAGE_ID = 'prefer-https';
const messages = {
	[MESSAGE_ID]: 'Prefer HTTPS over HTTP.',
};

const URL_PATTERN = /(?<![\w+\-.])(?<protocol>https?):\/\/(?<authority>[^\s!"#'(),/;<>?\\\]`{}]+)[^\s!"'(),;<>\\\]`{}]*/giu;
const USERINFO_CONTINUATION = /(?:[\w!$&'()*+,\-.:;=~]|%[\da-f]{2})*@/iuy;

// These URIs are opaque identifiers defined to use the `http:` scheme. They are not network requests and must not be rewritten.
const IGNORED_IDENTIFIER_URIS = new Set([
	// W3C markup / DOM
	'http://www.w3.org/2000/svg',
	'http://www.w3.org/1999/xhtml',
	'http://www.w3.org/1999/xlink',
	'http://www.w3.org/2000/xmlns/',
	'http://www.w3.org/XML/1998/namespace',
	'http://www.w3.org/1998/Math/MathML',
	'http://www.w3.org/2001/XInclude',
	'http://www.w3.org/2005/07/scxml',
	// W3C XSL / Schema
	'http://www.w3.org/1999/XSL/Transform',
	'http://www.w3.org/1999/XSL/Format',
	'http://www.w3.org/2001/XMLSchema',
	'http://www.w3.org/2001/XMLSchema-instance',
	// XPath / XQuery
	'http://www.w3.org/2005/xpath-functions',
	'http://www.w3.org/2005/xqt-errors',
	// XML security transforms
	'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
	'http://www.w3.org/TR/2001/REC-xml-c14n-20010315#WithComments',
	'http://www.w3.org/TR/1999/REC-xpath-19991116',
	'http://www.w3.org/TR/1999/REC-xslt-19991116',
	// SOAP / WSDL
	'http://schemas.xmlsoap.org/soap/envelope/',
	'http://schemas.xmlsoap.org/soap/encoding/',
	'http://schemas.xmlsoap.org/wsdl/',
	'http://www.w3.org/2003/05/soap-envelope',
	'http://www.w3.org/2003/05/soap-encoding',
	// Atom / RSS / Dublin Core
	'http://www.w3.org/2005/Atom',
	'http://purl.org/rss/1.0/',
	'http://purl.org/dc/elements/1.1/',
	'http://purl.org/dc/terms/',
	// Build tools
	'http://schemas.microsoft.com/developer/msbuild/2003',
	// Sitemap
	'http://www.sitemaps.org/schemas/sitemap/0.9',
]);
const IGNORED_URI_PATTERNS = [
	// XML security
	/^http:\/\/www\.w3\.org\/\d{4}\/(?:\d{2}\/)?(?:xmldsig(?:-more|\d+)?|xmlenc\d*|xml-exc-c14n|decrypt)#/v,
	/^http:\/\/www\.w3\.org\/\d{4}\/(?:\d{2}\/)?(?:xmldsig-filter\d+|xml-c14n\d+)(?:#.*)?$/v,
	// Vocabulary terms
	/^http:\/\/www\.w3\.org\/(?:1999\/02\/22-rdf-syntax-ns|2000\/01\/rdf-schema|2001\/XMLSchema|2002\/07\/owl|2004\/02\/skos\/core|2005\/xqt-errors|ns\/(?:dcat|prov|shacl))#.*$/v,
	/^http:\/\/www\.w3\.org\/2005\/xpath-functions(?:#.*|\/(?:array|map|math)(?:#.*)?)$/v,
	/^http:\/\/purl\.org\/(?:rss\/1\.0|dc\/(?:elements\/1\.1|terms))\/[\w\-]+$/v,
	// Android resources
	/^http:\/\/schemas\.android\.com\/(?:apk\/(?:res\/(?:android|[A-Za-z]\w*(?:\.[A-Za-z]\w*)+)|res-auto)|aapt|tools)$/v,
	// Build and framework identifiers
	/^http:\/\/maven\.apache\.org\/(?:EXTENSIONS|METADATA|POM|SETTINGS|TOOLCHAINS)\/\d+(?:\.\d+)+$/v,
	/^http:\/\/www\.springframework\.org\/schema\/[\w\-]+(?:\/[\w\-]+)*$/v,
	// JSON Schema meta-schemas for draft-03 to draft-07, which validators look up by their exact `$id`. Draft 2019-09 and later use `https://json-schema.org/draft/…/schema` as the `$id`, so an `http:` URL for those drafts is wrong, and it is intentionally still reported.
	/^http:\/\/json-schema\.org\/(?:draft-0[3-7]\/)?(?:hyper-schema|links|schema)#?$/v,
];

function getHostname(authority) {
	try {
		const url = new URL(`http://${authority}`);
		return url.hostname;
	} catch {}
}

// Reserved suffixes that never resolve on the public internet, like `localhost`. The hostname from `URL` is already lowercase.
const nonPublicSuffixes = new Set([
	'example',
	'internal',
	'invalid',
	'local',
	'localdomain',
	'localhost',
	'onion',
	'test',
]);

function hasPublicTld(hostname) {
	let hostnameEnd = hostname.length;
	while (hostname[hostnameEnd - 1] === '.') {
		hostnameEnd -= 1;
	}

	const lastDotIndex = hostname.lastIndexOf('.', hostnameEnd - 1);
	const tld = hostname.slice(lastDotIndex + 1, hostnameEnd);

	return lastDotIndex !== -1
		&& /[a-z]/iu.test(tld)
		&& !nonPublicSuffixes.has(tld);
}

function shouldReport(authority) {
	const hostname = getHostname(authority);

	return Boolean(hostname && hasPublicTld(hostname));
}

// The inner negative lookbehind prevents matching names ending in "xmlns" (e.g. notxmlns, $xmlns, or data-xmlns).
// Common XML NCNames include Unicode name characters, hyphens, and dots (e.g. xmlns:xsl-fo). Quotes may be escaped in host-language strings.
const XML_NAMESPACE_PREFIX = /(?<=(?<![\p{ID_Continue}\p{Join_Control}#$\-.:])xmlns(?::[\p{ID_Continue}\p{Join_Control}\-.]+)?\s*=\s*(?:\\?["'])?)/ivy;

function isXmlNamespaceValue(text, matchIndex) {
	// Start at the URL so no prefix length limit or scan of preceding source is needed.
	XML_NAMESPACE_PREFIX.lastIndex = matchIndex;
	return XML_NAMESPACE_PREFIX.test(text);
}

function canContinuePort(sourceCode, end) {
	const nextCharacter = sourceCode.text[end];
	const isQuote = /["'`]/u.test(nextCharacter ?? '');
	const node = isQuote ? sourceCode.getNodeByRangeIndex?.(end - 1) : undefined;
	const closesNode = node && sourceCode.getRange(node)[1] === end + 1;

	// RFC 3986 user information can contain punctuation the source scanner uses as a boundary.
	USERINFO_CONTINUATION.lastIndex = end;
	if (!closesNode && USERINFO_CONTINUATION.test(sourceCode.text)) {
		return true;
	}

	// An interpolation, escape, tab, or line break can continue the port in source code.
	if (/[\t\n\r\\{]/u.test(nextCharacter ?? '')) {
		return true;
	}

	if (!isQuote) {
		return false;
	}

	const expression = node?.type === 'TemplateElement' ? node.parent : node;
	const fragment = expression && getOutermostTypeScriptExpression(expression);
	const parent = fragment?.parent;
	// The raw scanner cannot see a port that continues in another operand.
	if (parent?.type !== 'BinaryExpression' || parent.operator !== '+') {
		return false;
	}

	const suffix = parent.left === fragment ? getStaticStringValue(unwrapTypeScriptExpression(parent.right)) : undefined;
	return !['/', '?', '#'].includes(suffix?.[0]);
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const ignoredUrls = new Set();
	const ignoredUrlPatterns = [];

	for (const value of context.options[0].ignore) {
		if (isRegExp(value)) {
			ignoredUrlPatterns.push(value);
			continue;
		}

		if (!value.startsWith('http://')) {
			throw new TypeError('String values in the `ignore` option must start with `http://`.');
		}

		ignoredUrls.add(value);
	}

	onRoot(context, node => {
		const {sourceCode} = context;
		const {text} = sourceCode;

		for (const match of text.matchAll(URL_PATTERN)) {
			// The scanner is case-insensitive to consume complete URLs, but only lowercase `http://` is reported.
			if (match.groups.protocol !== 'http') {
				continue;
			}

			const start = match.index;
			const url = match[0];

			if (
				IGNORED_IDENTIFIER_URIS.has(url)
				|| matchesAnyRegExp(url, IGNORED_URI_PATTERNS)
				|| ignoredUrls.has(url)
				|| matchesAnyRegExp(url, ignoredUrlPatterns)
				|| isXmlNamespaceValue(text, start)
				|| !shouldReport(match.groups.authority)
			) {
				continue;
			}

			const {authority} = match.groups;
			const end = start + 'http://'.length + authority.length;

			context.report({
				node,
				loc: toLocation([start, end], context),
				messageId: MESSAGE_ID,
				fix(fixer) {
					// An explicit HTTP default port is equivalent to an omitted port.
					const httpsAuthority = authority.replace(/:0*80$/u, '');
					return authority === httpsAuthority || canContinuePort(sourceCode, end)
						? fixer.replaceTextRange([start, start + 4], 'https')
						: fixer.replaceTextRange([start, end], `https://${httpsAuthority}`);
				},
			});
		}
	});
};

const schema = [
	{
		type: 'object',
		additionalProperties: false,
		properties: {
			ignore: {
				type: 'array',
				items: {
					type: ['string', 'object'],
					additionalProperties: true,
				},
				uniqueItems: true,
				description: 'Exact URLs and regular expressions to ignore.',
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
			description: 'Prefer HTTPS over HTTP.',
			recommended: true,
		},
		fixable: 'code',
		schema,
		defaultOptions: [{ignore: []}],
		messages,
		languages: [
			'*',
		],
	},
};

export default config;
