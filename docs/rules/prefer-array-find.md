# prefer-array-find

📝 Prefer `.find(…)` and `.findLast(…)` over the first or last element from `.filter(…)`.

💼 This rule is enabled in the following [configs](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config): ✅ `recommended`, ☑️ `unopinionated`.

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

[`Array#find()`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/find) and [`Array#findLast()`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/findLast) breaks the loop as soon as it finds a match and doesn't create a new array.

This rule is fixable when the callback is an inline function without side effects, unless default values are used in declaration or assignment. When the callback is a reference or has side effects, the replacement is a suggestion instead, because `.filter()` calls the callback for every element in ascending order, while `.find()` and `.findLast()` stop at a match.

## Examples

```js
// ❌
const item = array.filter(x => isUnicorn(x))[0];

// ❌
const item = array.filter(x => isUnicorn(x)).shift();

// ❌
const [item] = array.filter(x => isUnicorn(x));

// ✅
const item = array.find(x => isUnicorn(x));
```

```js
// ❌
const item = array.filter(x => isUnicorn(x)).at(-1);

// ❌
const item = array.filter(x => isUnicorn(x)).pop();

// ❌
const item = array.filter(x => isUnicorn(x)).slice(-1)[0];

// ✅
const item = array.findLast(x => isUnicorn(x));
```

## Options

Type: `object`

### checkFromLast

Type: `boolean`\
Default: `true`

Pass `checkFromLast: false` to disable check cases searching from last.

```js
/* eslint unicorn/prefer-array-find: ["error", {"checkFromLast": false}] */

// ✅
const item = array.filter(x => isUnicorn(x)).at(-1);

// ✅
const item = array.filter(x => isUnicorn(x)).pop();
```

## Caveats

A destructuring default (`const [foo = bar] = array.filter(baz)`) is reported but not fixed or suggested. A destructuring default only applies to `undefined`, while `??` also applies to `null` and `||` to every falsy value, so no replacement operator preserves the found element.

The rule checks destructuring assignments only when their result, the full filtered array, is unused.
