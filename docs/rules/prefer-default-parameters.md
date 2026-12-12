# prefer-default-parameters

📝 Prefer default parameters and destructuring defaults over reassignment and fallback expressions.

💼 This rule is enabled in the following [configs](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config): ✅ `recommended`, ☑️ `unopinionated`.

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

The rule detects fallback expressions, parameter reassignments (including `??=` and `||=`), and `undefined` checks using strict equality or `typeof`.

> [!IMPORTANT]
> Suggestions can change behavior. Defaults only handle `undefined`, while `??` also handles `null` and `||` handles all falsy values. We recommend [moving away from `null`](https://github.com/sindresorhus/meta/discussions/7).

## Autofix

With type information and `strictNullChecks`, the rule can autofix a single fallback read or an initial assignment followed by one read in the same function. Fixes assume accurate types and can change `function.length`.

Autofixes must preserve falsy values. For optional booleans, `enabled || false` preserves `false`. For numbers, `count || 0` turns `-0` into `0`.

```ts
// ❌
const format = (name: string, label?: string) => label ?? name;

// ✅
const format = (name: string, label: string = name) => label;
```

## Suggestions

The suggestion changes the result when `versionRange` is empty.

```js
// Before.
function install(packages) {
	return packages.map(({name, versionRange}) => `${name}@${versionRange || 'latest'}`);
}

console.log(install([{name: 'eslint', versionRange: ''}]));
// ['eslint@latest']
```

```js
// After.
function install(packages) {
	return packages.map(({name, versionRange = 'latest'}) => `${name}@${versionRange}`);
}

console.log(install([{name: 'eslint', versionRange: ''}]));
// ['eslint@']
```

## Supported fallbacks

- Literals and built-in numeric constants. Array, object, and regular expression literals must be evaluated at most once per binding. Plain parameters exclude [non-empty object literals](no-object-as-default-parameter.md).
- Module-level function declarations, earlier parameters and `const` bindings, and earlier names in the same destructuring pattern.
- Immediate reads of imports, `this`, and properties like `options?.size`, `Chart.size`, or `Mode.View` in plain parameters and top-level object parameter bindings.

Fallback reads must use the same operator and fallback, with no reassignment of either binding. The rule skips conditions like `if (isAdmin || isOwner)` and scopes with direct `eval()`.

Only optional, defaulted, or rest parameters may follow a default parameter. Local destructuring requires an unexported `const` or `let`. [Non-strict `arguments` aliasing](https://eslint.org/docs/latest/rules/no-param-reassign) is unsupported.

A fallback assignment must be the parameter’s first use. With the TypeScript parser, the rule skips plain setter parameters and parameters reassigned later. It only moves `this` when a class or an explicit `this` parameter supplies its type.

With type information, the rule skips incompatible types, `any`, `unknown`, and defaults that depend on narrowing. Suggestions can affect narrowing.

## Options

### checkFallbackExpressions

Type: `boolean`\
Default: `true`

Whether to check `||`, `??`, and ternaries like `value === undefined ? 1 : value`. The rule always checks parameter reassignments.

The following examples pass with `checkFallbackExpressions: false`.

```js
// ✅
const fn = a => a || 3;

// ✅
const fn = ({a}) => a ?? 3;

// ✅
const [a] = arr;
console.log(a || 3);
```

## Examples

```js
// ❌
const fn = a => a ?? 3;

// ✅
const fn = (a = 3) => a;
```

```js
// ❌
const fn = a => a ?? `foo`;

// ✅
const fn = (a = `foo`) => a;
```

```js
// ❌
const fn = ({items}) => process(items ?? []);

// ✅
const fn = ({items = []}) => process(items);
```

```js
// ❌
const fn = (options, size) => resize(size ?? options.size);

// ✅
const fn = (options, size = options.size) => resize(size);
```

```js
// ❌
const [a] = arr;
console.log(a ?? 3);

// ✅
const [a = 3] = arr;
console.log(a);
```

```js
// ❌
function abc(foo) {
	foo = foo || 'bar';
}

// ✅
function abc(foo = 'bar') {}
```

```js
// ❌
function abc(foo) {
	const bar = foo || 'bar';
}

// ✅
function abc(foo = 'bar') {
	const bar = foo;
}
```

```js
// ✅
function abc(foo) {
	foo = foo || bar();
}
```

```js
// ❌
const fn = (name, repo) => repo ?? name;

// ✅
const fn = (name, repo = name) => repo;
```

```js
// ❌
const fn = ({name, repo}) => repo ?? name;

// ✅
const fn = ({name, repo = name}) => repo;
```

```js
// ❌
const [first, second] = array;
console.log(second ?? first);

// ✅
const [first, second = first] = array;
console.log(second);
```

```js
// ❌
function abc(foo, bar) {
	bar = bar || foo;
}

// ✅
function abc(foo, bar = foo) {}
```
