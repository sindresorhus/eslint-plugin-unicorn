# prefer-single-conditional-spread

📝 Prefer a single object spread for opposite conditions.

💼🚫 This rule is enabled in the ✅ `recommended` [config](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config). This rule is _disabled_ in the ☑️ `unopinionated` [config](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config).

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Combine adjacent object spreads with opposite conditions. A single ternary makes the choice explicit and evaluates the condition once.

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

The rule also recognizes `===` and `!==` comparisons, loose equality checks against `null` or `undefined`, and ternaries with an empty object, `null`, or `undefined` as the fallback. A literal or `undefined` can appear on either side of the comparison.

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

The rule treats `Boolean(value)` and `!!value` like `value` in a condition. Additional conditions stay in the branch where they apply.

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

When both spreads start with the same guard and end with opposite tests, the guard stays outside the ternary.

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

The rule skips groups of three or more consecutive spreads with the same leading test. It never moves a spread past another property. It also skips merges that could nest ternaries more than one level deep.

The rule offers a suggestion when the condition or first branch may have side effects. It also uses suggestions in TypeScript and type-checked JavaScript because merging can change inferred types, even when both branches have the same keys.

## Related rules

- [`consistent-conditional-object-spread`](./consistent-conditional-object-spread.md) controls the style of a single conditional spread.
- [`prefer-minimal-ternary`](./prefer-minimal-ternary.md) and [`no-useless-spread`](./no-useless-spread.md) can simplify the result when only one property value differs.
