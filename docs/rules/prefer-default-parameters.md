# prefer-default-parameters

📝 Prefer default parameters and destructuring defaults over reassignment and fallback expressions.

💼 This rule is enabled in the following [configs](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config): ✅ `recommended`, ☑️ `unopinionated`.

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

The rule checks fallback expressions, reassignments like `value ??= 1` and `value ||= 1`, and strict `undefined` checks, including `value === void 0` and `typeof value === 'undefined'`.

With type information and `strictNullChecks`, the rule can autofix a single fallback read or an initial reassignment followed by one read. Fixes assume values match their declared types and can change `function.length`.

> [!IMPORTANT]
> Defaults only handle `undefined`. The `??` operator also handles `null`, and `||` handles all falsy values. Suggestions can therefore change behavior. Disable the rule if these distinctions matter. We recommend [moving away from `null`](https://github.com/sindresorhus/meta/discussions/7).

An empty `versionRange` produces different output after the suggestion.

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

Fallbacks can be literals, built-in numeric constants, module-level function declarations, earlier parameters, earlier `const` bindings, or earlier names in the same destructuring pattern. Names must resolve to the same binding at the declaration and the read.

The rule skips non-empty object literals on plain parameters to avoid conflicts with [`no-object-as-default-parameter`](no-object-as-default-parameter.md).

Fallback reads must use the same operator and fallback, and neither binding may be reassigned. The rule skips `||` conditions like `if (isAdmin || isOwner)`. It only moves array, object, and regular expression literals evaluated at most once per binding.

Plain parameters and top-level properties of destructured object parameters also support immediate reads of imports, `this`, and properties like `options?.size` when later bindings are simple. Only optional, defaulted, or rest parameters may follow a default parameter.

Local destructuring declarations must use `const` or `let` and must not be exported. The rule skips scopes with direct `eval()`.

With the TypeScript parser, the rule skips plain setter parameters and parameters with later writes. It only moves `this` when a class or an explicit `this` parameter supplies its type.

With type information, the rule skips incompatible types, `any`, `unknown`, and defaults that depend on narrowing. With `strictNullChecks`, it skips `??` and `||` fallbacks that could replace `null` with another value. For `||`, it avoids autofixes that could change a falsy value, including `NaN` or `-0`. Suggestions can still affect TypeScript narrowing.

Code relying on [non-strict `arguments` aliasing](https://eslint.org/docs/latest/rules/no-param-reassign) is unsupported.

## Options

### checkFallbackExpressions

Type: `boolean`\
Default: `true`

Whether to check fallback reads using `||`, `??`, or a ternary like `value === undefined ? 1 : value`. Parameter reassignments are always checked.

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
const fn = ({a}) => a ?? 3;

// ✅
const fn = ({a = 3}) => a;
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
