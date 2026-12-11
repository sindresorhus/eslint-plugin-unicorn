# no-unnecessary-array-flat-map

📝 Disallow unnecessary use of `Array#flatMap()`.

💼🚫 This rule is enabled in the ✅ `recommended` [config](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config). This rule is _disabled_ in the ☑️ `unopinionated` [config](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config).

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

[`Array#flatMap()`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/flatMap) flattens one level of the arrays returned by the callback. Replacing `.flatMap(value => [item])` with `.map(value => item)` preserves each item, including arrays. For `condition ? [item] : []`, `.filter()` or `.filter().map()` can express the same operation.

Method replacements only check simple arrow callbacks.

The rule also removes `[item]` wrappers from inline callbacks, including conditional and block-body returns, when syntax, primitive TypeScript annotations, or optional type information establish that `item` is not an array. It skips async callbacks, generators, callbacks with explicit return types, and return expressions with JSDoc type annotations.

Iterator `flatMap()` requires iterable results. The rule skips known iterators, including iterator branches of conditional and short-circuit expressions. It also skips possible iterator factories such as `source[method]()` and unknown receivers in helper chains followed by `.toArray()`.

The rule skips receivers that can be a custom collection or another known incompatible type. With TypeScript type information, it uses the narrowed receiver type and skips calls with `flatMap()` signatures declared outside TypeScript’s standard library.

In TypeScript files and TypeScript script blocks in Vue and Svelte, the rule leaves conditional callbacks as `flatMap()` calls to preserve type narrowing. It offers wrapper removal as a suggestion because it can change inferred types. For JavaScript, the rule applies this policy if it detects `@ts-check` or a recognized JSDoc type annotation in the file, or if the parser exposes a TypeScript program with `checkJs` enabled. Direct one-item callbacks like `value => [value.id]` are still reported.

## Examples

```js
// ❌
const ids = array.flatMap(value => [value.id]);

// ✅
const ids = array.map(value => value.id);
```

```js
// ❌
const ids = array.filter(value => value.active).flatMap(value => [value.id]);

// ✅
const ids = array.filter(value => value.active).map(value => value.id);
```

```js
// ❌
const active = array.flatMap(value => value.active ? [value] : []);

// ✅
const active = array.filter(value => value.active);
```

```js
// ❌
const ids = array.flatMap(value => value.active ? [value.id] : []);

// ✅
const ids = array.filter(value => value.active).map(value => value.id);
```

```js
// ✅
const descendants = array.flatMap(value => value.children);
```

```js
// ✅
const values = array.flatMap(value => [value, value * 2]);
```

```js
// ❌
const values = array.flatMap(() => Math.random() ? [1] : [2, 3]);

// ✅
const values = array.flatMap(() => Math.random() ? 1 : [2, 3]);
```

```ts
declare const value: string;

// ❌
array.flatMap(() => condition ? [value] : []);

// ✅
array.flatMap(() => condition ? value : []);
```

## Related rules

- [unicorn/prefer-array-flat-map](./prefer-array-flat-map.md)
