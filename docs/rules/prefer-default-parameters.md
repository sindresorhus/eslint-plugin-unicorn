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

In TypeScript files with type information and `strictNullChecks`, the rule can autofix a single fallback read or an initial parameter assignment followed by one read in the same function. An unrelated call such as `super()` can precede the assignment. Autofixes apply to the following declarations.

- Explicitly typed optional parameters. For contextually typed callbacks, the rule only offers a suggestion because removing `?` can change the inferred type of a generic call.
- Destructured parameters with explicit or contextual types. When TypeScript infers the type from a default, the rule only offers a suggestion because adding a default to a property could make it optional.
- Local `const` and `let` destructuring declarations with a type annotation or a source whose type is independent of the pattern. Without an annotation, the rule checks both branches of expressions like `options ?? defaults`, `input?.items || []`, and `archived ? history : active`. It also checks calls inside `await` and requires explicit type arguments for every generic type parameter.

Destructuring fixes support statically named properties and ordinary arrays, including nested patterns. Both `[value]` and `{0: value}` require a uniform element type. The rule only suggests changes for tuples because `.shift()` can change the type at a given index, and for object unions because a default on a discriminant can prevent narrowing.

The fix assumes accurate types that exclude `null` and normally include `undefined`. Array elements and dictionary entries can be missing even when their types omit `undefined`, as with `noUncheckedIndexedAccess` off. In that case, the rule accepts a literal or an earlier plain parameter as the default for destructured properties and elements of type `string`, `number`, `boolean`, `bigint`, or unions of these types and their literals.

For `||` and `||=`, the rule also checks that the fallback preserves other falsy values. It can autofix `enabled || false` for an optional boolean. It cannot autofix `count || 0` because a default would preserve `-0` where `||` returns `0`.

The rule recognizes arrays, tuples, symbols, functions, and constructors as truthy. It also recognizes template literal types with fixed text, such as `` `id-${string}` ``. For generic parameters, every type allowed by the constraint must pass the same checks.

```ts
// ❌
const format = (name: string, label?: string) => label ?? name;

// ✅
const format = (name: string, label: string = name) => label;
```

```ts
// ❌
const format = ({label}: {label?: string}) => label ?? 'none';

// ✅
const format = ({label = 'none'}: {label?: string}) => label;
```

```ts
declare const items: {label?: string}[];

// ❌
items.map(({label}) => label ?? 'none');

// ✅
items.map(({label = 'none'}) => label);
```

```ts
// ❌
function getCount({count}: {count?: number} = {}) {
	count ??= 1;
	return count;
}

// ✅
function getCount({count = 1}: {count?: number} = {}) {
	return count;
}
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

Fallbacks may be literals, untagged template literals without expressions, or earlier bindings in the same parameter list or destructuring pattern. The rule recognizes signed numbers, negative BigInts, and literal values with TypeScript `as const` assertions.

Every fallback read must use the same operator (`??` or `||`) and fallback value. Neither binding may be reassigned. The rule compares quoted and template strings by decoded value. It only accepts regular expression literals in parameter reassignments.

An assignment must be the first use of the parameter. In TypeScript, the rule skips parameters with later writes because a default can make a later assignment of `undefined` invalid.

The rule skips plain parameters followed by a required parameter. It only offers suggestions for required plain TypeScript parameters and parameters before a rest tuple with required elements because a default can change the function signature.

Local destructuring declarations must use `const` or `let` and must not be exported. Computed property names must resolve to constants for an autofix. The rule skips destructuring defaults that would widen a `unique symbol` to `symbol`.

The rule skips bindings in scopes with direct `eval()` calls because those calls can read or change the bindings. Suggestions preserve binding order, names, and local declarations.

TypeScript annotations are preserved. With type information, including JavaScript with JSDoc, the rule skips incompatible fallback types, defaults that depend on narrowing, and bindings or fallbacks typed as `any` or `unknown`. Bindings whose type or generic constraint includes `null` are skipped unless the fallback's declaration type is exactly `null`.

Logical OR fallbacks are skipped when the binding's type or generic constraint admits arbitrary numbers, including `NaN`. For types that admit `false`, `0`, `''`, or `0n`, the fallback must be a literal or a plain parameter of exactly the same falsy type. A destructured fallback could be missing.

Nullability checks require TypeScript's `strictNullChecks` option. Unconstrained generics are checked on a best-effort basis. Without type information, review types before applying suggestions. TypeScript setter parameters are skipped, except destructured bindings.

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
