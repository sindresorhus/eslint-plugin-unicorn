# prefer-native-coercion-functions

📝 Prefer using `String`, `Number`, `BigInt`, `Boolean`, and `Symbol` directly.

💼 This rule is enabled in the following [configs](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config): ✅ `recommended`, ☑️ `unopinionated`.

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

If a function is equivalent to [`String`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String), [`Number`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number), [`BigInt`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/BigInt), [`Boolean`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Boolean), or [`Symbol`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Symbol), you should use the built-in one directly. Wrapping the built-in in a function is moot.

The rule autofixes `String` and `Number` wrappers only when a direct call or known array method supplies an argument. Omitting it changes the result.

The rule allows coercion wrappers with attached JSDoc, an explicit TypeScript signature, or a return type assertion. It also keeps functions when a TypeScript expression wrapper applies to the function or an enclosing literal, or when JSDoc types an enclosing literal.

The rule keeps TypeScript return wrappers on narrowing array predicates. With type information, it also keeps callbacks when `Boolean` could select a custom overload.

## Examples

```js
// ❌
const toBoolean = value => Boolean(value);

// ✅
const toBoolean = Boolean;
```

```js
// ❌
function toNumber(value) {
	return Number(value);
}

if (toNumber(foo) === 1) {}

// ✅
if (Number(foo) === 1) {}
```

```js
// ❌
const hasTruthyValue = array.some(element => element);

// ✅
const hasTruthyValue = array.some(Boolean);
```

```js
// ✅
const toStringObject = value => new String(value);
```

```js
// ✅
const toObject = value => Object(value);
```

```ts
// ✅
const strings = mixedData.filter((value): value is string => value);
```

## Note

We don't check implicit coercion like:

```js
const toString = value => '' + value;
```

```js
const toNumber = value => +value;
```

```js
const toBoolean = value => !!value;
```

It is recommended to enable the built-in ESLint rule [`no-implicit-coercion`](https://eslint.org/docs/rules/no-implicit-coercion) for a better experience.
