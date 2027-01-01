import globals from 'globals';
import {isIdentifierNamed, isMemberExpression, isMethodCall} from '../ast/index.js';
import {unwrapChainAndTypeScriptExpression} from '../utils/index.js';
import {createTypeCheckers} from '../utils/type-helpers.js';

// Prefixing a selector with `:scope` can make a working query match nothing on a `ShadowRoot` or `DocumentFragment`. Matching is already limited to that subtree. A `contentDocument`, an `ownerDocument`, and the result of `parseFromString()` are documents, like `document`, and `getRootNode()` returns a document or shadow root for a connected element.
function isNonElementSelectorRootSyntax(node) {
	const root = unwrapChainAndTypeScriptExpression(node);

	return isIdentifierNamed(root, 'document')
		|| isMemberExpression(root, {objects: ['globalThis', 'window'], property: 'document'})
		|| isMemberExpression(root, ['shadowRoot', 'contentDocument', 'ownerDocument'])
		|| isMethodCall(root, [
			'attachShadow',
			'cloneContents',
			'createContextualFragment',
			'createDocumentFragment',
			'createShadowRoot',
			'extractContents',
			'getRootNode',
			'parseFromString',
		]);
}

const {isTarget: isDocumentOrFragment} = createTypeCheckers({
	targetTypeNames: new Set([
		'Document',
		'DocumentFragment',
		'HTMLDocument',
		'ShadowRoot',
		'XMLDocument',
	]),
	// Without a TypeScript program, an explicit element type still overrides a name like `shadowRoot`.
	nonTargetTypeNames: new Set(Object.keys(globals.browser).filter(name => name === 'Element' || /^(?:HTML|SVG|MathML)\w*Element$/.test(name))),
	treatMixedUnionAsNonTarget: true,
	allowNullishInMixedUnion: true,
	checkClassSyntax: true,
	preferTypeReferenceDefinitions: true,
	requireStableJSDocumentBindings: true,
	isTargetNode: isNonElementSelectorRootSyntax,
});

const {isTarget: isElementType} = createTypeCheckers({
	targetTypeNames: new Set(['Element']),
	treatMixedUnionAsTarget: true,
	useTypeInformationOnly: true,
});

export default function isNonElementSelectorRoot(node, context) {
	// A type guard can narrow a structural annotation to a document or fragment at the query site.
	if (isDocumentOrFragment(node, context, {useTypeInformationOnly: true})) {
		return true;
	}

	// An element type overrides a name like `shadowRoot`, but a broad type like `Node` from `getRootNode()` does not.
	return isDocumentOrFragment(node, context) && !isElementType(node, context);
}
