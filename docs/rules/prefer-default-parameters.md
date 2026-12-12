# prefer-default-parameters

📝 Prefer default parameters and destructuring defaults over reassignment and fallback expressions.

💼 This rule is enabled in the following [configs](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config): ✅ `recommended`, ☑️ `unopinionated`.

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

This rule prefers default parameters and destructuring defaults over fallback expressions and parameter reassignments, including `||=` and `??=`.

> [!IMPORTANT]
> Defaults only handle `undefined`. The `??` operator also handles `null`, and `||` handles all falsy values. Suggestions can therefore change behavior. Disable the rule if these distinctions matter. We recommend [moving away from `null`](https://github.com/sindresorhus/meta/discussions/7).

## Autofix

In TypeScript files with type information and `strictNullChecks`, the rule can autofix explicitly typed optional parameters, destructured parameters, and local destructuring declarations.

Autofixes require a single fallback read or an initial parameter assignment followed by one read in the same function. If a default could change a function signature or type inference, the rule may offer a suggestion instead.

For `||` and `||=`, the fallback must preserve other falsy values. The rule can autofix `enabled || false` for an optional boolean. It cannot autofix `count || 0` because `||` replaces `-0` with `0`.

```ts
// ❌
const format = (name: string, label?: string) => label ?? name;

// ✅
const format = (name: string, label: string = name) => label;
```

## Suggestions

For an empty `versionRange`, applying the `||` suggestion changes the output.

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

## What the rule checks

Fallbacks can be literals (including signed numbers and negative BigInts), untagged templates without substitutions, or earlier bindings in the same parameter list or destructuring pattern. Regular expressions are only allowed in reassignments.

- Every fallback read must use the same operator and value. Neither binding may be reassigned.
- A fallback assignment must be the parameter’s first use. In TypeScript, the rule skips parameters with later writes.
- The rule skips plain parameters in TypeScript setters or before a required parameter.
- Local destructuring declarations must use `const` or `let` and must not be exported.
- The rule skips scopes with direct `eval()` calls.

With type information, including JavaScript with JSDoc, the rule skips incompatible types, `any`, `unknown`, and defaults that depend on narrowing. With `strictNullChecks`, it skips types that include `null` unless the fallback has type `null`.

Parameter defaults can change `function.length` and break [non-strict `arguments` aliasing](https://eslint.org/docs/latest/rules/no-param-reassign). The rule assumes your code does not rely on either behavior.

## Options

### checkFallbackExpressions

Type: `boolean`\
Default: `true`

Whether to check `||` and `??` fallback reads of parameters and destructured variables. The rule always checks parameter reassignments.

With `checkFallbackExpressions: false`:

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
