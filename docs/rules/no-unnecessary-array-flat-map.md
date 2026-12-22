# no-unnecessary-array-flat-map

📝 Disallow unnecessary use of `Array#flatMap()`.

💼🚫 This rule is enabled in the ✅ `recommended` [config](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config). This rule is _disabled_ in the ☑️ `unopinionated` [config](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config).

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

[`Array#flatMap()`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/flatMap) flattens callback results by one level. Replacing `.flatMap(value => [item])` with `.map(value => item)` preserves each item, including arrays. Conditional returns like `condition ? [item] : []` can use `.filter()` or `.filter().map()`.

The rule suggests replacing `.flatMap()` only for simple arrow callbacks. For `array?.flatMap(…)`, it keeps the call and checks for unnecessary array wrappers. It skips optional calls like `array.flatMap?.(…)`.

The rule removes `[item]` wrappers from inline returns, including conditional and block-body returns, when syntax or types show that `item` cannot be an array. This includes collections created with `new Map()`, `new Set()`, `new WeakMap()`, or `new WeakSet()`. A TypeScript object type alone is insufficient because an array can have extra properties and methods.

The rule skips async callbacks, generators, callbacks with explicit return types, and JSDoc-typed return expressions. It also skips callbacks that reference their own name because a recursive call may need the array.

Iterator `flatMap()` requires an iterator or an iterable object. The rule skips known iterators and checks for iterator methods like `.next()` and `.toArray()`. It may miss iterators created through aliases or custom functions.

The rule skips receivers with a known incompatible type, including one in a union. With TypeScript type information, it uses the narrowed receiver type and skips `flatMap()` signatures declared outside the standard library.

In TypeScript, including Vue and Svelte scripts, the rule normally keeps conditional `flatMap()` calls to preserve narrowing and offers wrapper removal as a suggestion. The same applies to JavaScript with `@ts-check`, recognized JSDoc types, or a parser that provides a TypeScript program with `checkJs` enabled.

In TypeScript files with type information, the rule can suggest `.filter()` or `.filter().map()` when the callback returns its parameter or a direct property that the condition does not test. The condition can combine direct property checks with `!`, `&&`, or `||` and compare properties with literals or `undefined`. These suggestions require an inferred callback parameter type and no explicit type arguments. The rule skips unions, intersections, and type parameters.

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
declare const numbers: number[] | undefined;

// ❌
numbers?.flatMap(value => value > 1 ? [value * 2] : []);

// ✅
numbers?.flatMap(value => value > 1 ? value * 2 : []);
```

```ts
declare const items: Array<{active: boolean; email?: string; id: number}>;

// ❌
items.flatMap(item => item.active && item.email ? [item.id] : []);

// ✅
items.filter(item => item.active && item.email).map(item => item.id);

// ✅ The condition narrows `item.email` to a string.
items.flatMap(item => item.active && item.email ? item.email : []);
```

## Related rules

- [unicorn/prefer-array-flat-map](./prefer-array-flat-map.md)
