# prefer-single-conditional-spread

📝 Prefer a single object spread for opposite conditions.

💼🚫 This rule is enabled in the ✅ `recommended` [config](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config). This rule is _disabled_ in the ☑️ `unopinionated` [config](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config).

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Combine adjacent object spreads with opposite conditions into one ternary to evaluate the condition once.

## Examples

```js
// ❌
const style = {
	...(isDragging && {opacity: 0.5}),
	...(!isDragging && {cursor: 'grab'}),
};

// ✅
const style = {
	...(isDragging ? {opacity: 0.5} : {cursor: 'grab'}),
};
```

The rule recognizes `===` and `!==`, plus `==` and `!=` with `null` or `undefined`. Literals and `undefined` can appear on either side. Ternary fallbacks can be `{}`, `null`, or `undefined`.

```js
// ❌
const options = {
	...(theme !== 'dark' ? lightOptions : {}),
	...(theme === 'dark' ? darkOptions : {}),
};

// ✅
const options = {
	...(theme === 'dark' ? darkOptions : lightOptions),
};
```

The rule treats `value`, `Boolean(value)`, and `!!value` as equivalent conditions. Extra checks stay in their own branch.

```js
// ❌
const query = {
	...(user.id && {id: user.id}),
	...(!user.id && user.email && {email: user.email}),
};

// ✅
const query = {
	...(user.id ? {id: user.id} : user.email && {email: user.email}),
};
```

A shared leading guard stays outside the ternary.

```js
// ❌
const options = {
	...(active && local && localOptions),
	...(active && !local && remoteOptions),
};

// ✅
const options = {
	...(active && (local ? localOptions : remoteOptions)),
};
```

The rule skips groups of three or more consecutive spreads with the same leading test. It also avoids nesting ternaries more than one level deep.

The rule suggests a fix when the condition or first branch may have side effects. In TypeScript and type-checked JavaScript, it only suggests fixes because merging can change inferred types even with identical keys.

## Related rules

- [`consistent-conditional-object-spread`](./consistent-conditional-object-spread.md) controls the style of a single conditional spread.
- [`prefer-minimal-ternary`](./prefer-minimal-ternary.md) and [`no-useless-spread`](./no-useless-spread.md) can simplify the result when only one property value differs.
