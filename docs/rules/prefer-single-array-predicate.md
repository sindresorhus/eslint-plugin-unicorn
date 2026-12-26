# prefer-single-array-predicate

📝 Prefer a single `Array#some()` or `Array#every()` with a combined predicate.

💼 This rule is enabled in the following [configs](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config): ✅ `recommended`, ☑️ `unopinionated`.

💡 This rule is manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->

Combine adjacent [`Array#some()`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/some) or [`Array#every()`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/every) calls to check the same array in one pass.

The rule checks inline arrow functions and renames parameters when safe. With TypeScript type information, it skips `every()` calls that narrow the array type.

The rule only offers suggestions because merging can change evaluation order.

## Examples

```js
// ❌ - Can iterate over the array twice
const hasErrors = messages.some(m => m.type === 'error') || messages.some(m => m.severity === 'critical');

// ✅ - Single iteration with combined predicate
const hasErrors = messages.some(m => m.type === 'error' || m.severity === 'critical');
```

```js
// ❌ - Can iterate over the array twice
const allValid = items.every(item => item.valid) && items.every(item => item.complete);

// ✅ - Single iteration
const allValid = items.every(item => item.valid && item.complete);
```

```js
// ❌ - Multiple same-method calls
const hasMissingValue = values.some(value => value === null) || values.some(value => value === undefined);

// ✅ - Combine into one check
const hasMissingValue = values.some(value => value === null || value === undefined);
```

```js
// ❌
const isAllowed = isOpen && !users.some(user => user.banned) && !users.some(member => member.suspended);

// ✅
const isAllowed = isOpen && !users.some(user => user.banned || user.suspended);
```

```js
// ✅ - Different methods or unrelated conditions
array.some(x => x > 5) && array.every(x => x < 100); // OK - different methods
array.some(x => x > 5) || someOtherCondition || array.some(x => x < 0); // OK - separated by another condition
```
