# no-useless-spread

📝 Disallow unnecessary spread.

💼 This rule is enabled in the following [configs](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config): ✅ `recommended`, ☑️ `unopinionated`.

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Removing unnecessary spread avoids redundant copying and conversion, and makes it clear when an array, object, or iterable can be used directly.

The rule allows snapshots in `for…of`, `for await…of`, and `yield*` because the loop body or generator caller can change the collection between values. It still checks for redundant copies of fresh arrays, such as `[...Object.entries(object)]`.

Removing an iterable-to-array conversion in a built-in call can change when entries are read. In `Promise.*()`, an iterator error becomes a rejection instead of a synchronous throw.

Spreading `array.copyWithin(…)` is a real copy because `copyWithin()` mutates and returns the original array.

Object literals containing `super` are ignored because flattening their methods can change which prototype `super` reads.

- Using spread syntax in the following cases is unnecessary:

  - Spread an array literal as elements of an array literal
  - Spread an array literal as arguments of a call or a `new` call
  - Spread an object literal as properties of an object literal
  - Use an object literal with only spread properties as an `Object.assign(…)` source argument
  - Spread an iterable as the only argument to a collection constructor that accepts a single iterable argument
  - Use spread syntax to clone an array created inline

- The following built-ins accept an iterable, so it's unnecessary to convert the iterable to an array:

  - `Map` constructor
  - `WeakMap` constructor
  - `Set` constructor
  - `WeakSet` constructor
  - `Array.from(…)`
  - `TypedArray.from(…)`
  - `Promise.{all,allSettled,any,race}(…)`
  - `Object.fromEntries(…)`

  A `TypedArray` constructor is not included, since it also accepts a primitive, an array-like, or an `ArrayBuffer`. For example, `new Uint8Array([...'ab'])` has a length of 2, but `new Uint8Array('ab')` has a length of 0.

## Examples

```js
// ❌
const array = [firstElement, ...[secondElement], thirdElement];

// ✅
const array = [firstElement, secondElement, thirdElement];
```

```js
// ❌
const object = {firstProperty, ...{secondProperty}, thirdProperty};

// ✅
const object = {firstProperty, secondProperty, thirdProperty};
```

```js
// ❌
foo(firstArgument, ...[secondArgument], thirdArgument);

// ✅
foo(firstArgument, secondArgument, thirdArgument);
```

```js
// ❌
const object = new Foo(firstArgument, ...[secondArgument], thirdArgument);

// ✅
const object = new Foo(firstArgument, secondArgument, thirdArgument);
```

```js
// ❌
Object.assign(target, {...source});

// 💡
Object.assign(target, source);
```

The `Object.assign(target, {...source})` case is intentionally suggested instead of autofixed because replacing the temporary object can change observable getter and setter timing.

```js
// ❌
const set = new Set([...iterable]);

// ✅
const set = new Set(iterable);
```

```js
// ❌
const set = new Set(...iterable);
```

The `new Set(...iterable)`, `new Map(...iterable)`, `new WeakSet(...iterable)`, and `new WeakMap(...iterable)` cases are intentionally not autofixed because the correct replacement depends on the iterable value. Pass the intended single iterable argument directly.

```js
// ❌
const results = await Promise.all([...iterable]);

// ✅
const results = await Promise.all(iterable);
```

```js
// ✅ Listeners added during dispatch should not receive this event.
for (const listener of [...listeners]) {
	listener(event);
}
```

```js
// ✅
const array = [...foo, bar];
```

```js
// ✅
const object = {...foo, bar};
```

```js
// ✅
foo(foo, ...bar);
```

```js
// ✅
const object = new Foo(...foo, bar);
```

## Options

### `checkConditionalPushSpreads`

Type: `boolean`\
Default: `false`

Whether to check standalone `push()` and `unshift()` calls on known arrays, including calls prefixed with `void`. The sole argument must spread a ternary between `[]` and a nonempty array literal without holes or spreads. Conditions with detectable side effects or JSX are skipped.

The editor suggests an `if` for statements on their own lines without leading or internal comments. The `if` skips the zero-argument call and moves method lookup after the condition.

```js
const items = [];
items.push(...(enabled ? [first, second] : []));
```

```js
// 💡
if (enabled) {
	items.push(first, second);
}
```

## Sparse arrays

This rule assumes dense arrays. Sparse arrays are unsupported: array spread turns empty slots into `undefined`, while methods like `Array#concat()` preserve them. Disable this rule where sparse arrays are intentional.
