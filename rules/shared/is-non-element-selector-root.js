import {isIdentifierNamed, isMemberExpression, isMethodCall} from '../ast/index.js';
import {unwrapChainAndTypeScriptExpression} from '../utils/index.js';

// Prefixing a selector with `:scope` can make a working query match nothing on a `ShadowRoot` or `DocumentFragment`. Matching is already limited to that subtree. A `contentDocument`, an `ownerDocument`, and the result of `parseFromString()` are documents, like `document`, and `getRootNode()` returns a document or shadow root for a connected element.
export default function isNonElementSelectorRoot(node) {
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
