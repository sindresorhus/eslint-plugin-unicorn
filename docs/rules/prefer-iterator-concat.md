# prefer-iterator-concat

📝 Prefer `Iterator.concat(…)` over temporary spread arrays.

🚫 Disabled by default.

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->

Prefer `Iterator.concat(…)` over temporary spread arrays.

`Iterator.concat()` creates one iterator from multiple iterables. In places that accept an iterable, this avoids materializing a temporary array.

## Examples

```js
// ❌
const set = new Set([...foo, ...bar]);

// ✅
const set = new Set(Iterator.concat(foo, bar));
```

```js
// ❌
for (const item of [...foo, ...bar]);

// ✅
for (const item of Iterator.concat(foo, bar));
```

This rule only reports temporary arrays made entirely from spreads. Mixed arrays are intentionally ignored.

```js
// ✅
new Set([first, ...rest]);
```

`Iterator.concat()` consumes inputs lazily. The rule autofixes `Set` and typed array constructors, `Array.from()`, and `TypedArray.from()` without a mapper if inputs are known arrays, typed arrays, or sets and later arguments are side-effect-free. It assumes built-in iterators are unmodified. Other conversions are suggestions.

The rule skips known strings and unions containing strings. Check that unknown inputs cannot be strings before applying a suggestion.

```js
// ✅
const letters = new Set([...'abc', ...'xyz']);
```
