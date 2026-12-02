# no-impossible-length-comparison

📝 Disallow impossible comparisons against `.length` or `.size`.

💼 This rule is enabled in the following [configs](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config): ✅ `recommended`, ☑️ `unopinionated`.

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Array and string `length` and built-in collection `size` are non-negative integers. Negative-bound comparisons, equality tests against fractions, and checks for at least zero have a constant result.

## Examples

```js
// ❌
if (array.length < 0) {}

// ❌
if (string.length === -1) {}

// ❌
if (set.size <= -1) {}

// ❌
if (array.length >= 0) {}
```

```js
// ✅
if (array.length === 0) {}

// ✅
if (array.length > 0) {}

// ✅
if (set.size >= 1) {}
```

This rule intentionally ignores obvious custom object shape checks such as `dimensions.width && dimensions.length < 0`, where `length` may be a domain-specific property instead of collection cardinality. For other intentional custom negative `length` or `size` properties, use an ESLint disable comment.
