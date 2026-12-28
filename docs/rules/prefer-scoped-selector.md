# prefer-scoped-selector

📝 Prefer `:scope` when using element query selector methods.

💼🚫 This rule is enabled in the ✅ `recommended` [config](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config). This rule is _disabled_ in the ☑️ `unopinionated` [config](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config).

💡 This rule is manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

When calling `querySelector()` or `querySelectorAll()` on an element, use `:scope` to make selector matching explicit.

Without `:scope`, browser selector matching can consider ancestors outside the element and only filter the final matched element to the element subtree.

This only matters for selectors with a combinator (descendant `.outer .inner`, child `>`, or sibling `+`/`~`). A simple selector like `.a`, or a list of simple selectors like `.a, b`, is left alone because `:scope` would only add noise.

## Examples

```js
// ❌
element.querySelectorAll('.outer .inner');

// ✅
element.querySelectorAll(':scope .outer .inner');
```

```js
// ✅
element.querySelector('.a, b');
```

```js
// ✅
document.querySelectorAll('.outer .inner');
```

The rule skips queries on recognized shadow roots, document fragments, and documents. Adding `:scope` can prevent matches in a shadow root or document fragment. On an HTML document, `:scope` refers to the `<html>` element itself, so `:scope html body` would require a second `<html>` element inside it.

The rule recognizes the `shadowRoot`, `contentDocument`, and `ownerDocument` properties and the results of `attachShadow()`, `createShadowRoot()`, `createDocumentFragment()`, `createContextualFragment()`, `extractContents()`, `cloneContents()`, `parseFromString()`, and `getRootNode()`.

It follows local `const` bindings and uses JSDoc and TypeScript annotations. With typed linting, it also uses the type at the query site, for example to recognize a `<template>` element's `content` as a `DocumentFragment`.

```js
// ✅
element.shadowRoot.querySelectorAll('.outer .inner');
```

```js
// ✅
const root = host.attachShadow({mode: 'open'});
root.querySelector('.outer .inner');
```

## Limitations

The rule only checks selectors written as a string literal or a template literal without expressions. Dynamic selectors are ignored.

The rule assumes the receiver is an element if it cannot identify the root or if the type explicitly includes an element, as in `Element | ShadowRoot`. It still recognizes `node.getRootNode() as ParentNode` as a non-element root.

It does not look inside functional pseudo-classes like `:is()`, `:where()`, `:not()`, and `:has()`, so a branch counts as scoped as long as it contains `:scope` somewhere. For example, `:scope div:is(.a, div b)` is accepted even though `div b` is not scoped.
