# prefer-default-parameters

📝 Prefer default parameters and destructuring defaults over reassignment and fallback expressions.

💼 This rule is enabled in the following [configs](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config): ✅ `recommended`, ☑️ `unopinionated`.

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

This rule prefers default parameters and destructuring defaults over fallback expressions and parameter reassignments, including `||=` and `??=`.

With type information and `strictNullChecks`, the rule can automatically fix a single fallback read or an initial parameter assignment followed by one read in the same function. The rule assumes that values match their declared types. Without type information or strict null checks, it only offers suggestions.

The rule offers suggestions for cases such as unconstrained generics, repeated reads, destructuring a union, required parameters, and parameters followed by a rest tuple with required elements. It also avoids automatic fixes that could turn an inferred boolean return type into a type predicate. Adding a default to a plain parameter can change `function.length`, including when the rule fixes it automatically.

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

Fallbacks can be literals, including signed numbers, negative BigInts, template literals without expressions, and nested arrays and objects of literals. TypeScript `as const` assertions are supported. Fallbacks can also refer to an earlier binding in the same destructuring pattern, a parameter of the current or an enclosing function, or an earlier `const`. The same binding must be visible at the declaration and the read.

Every fallback read must use the same operator (`??` or `||`) and fallback, and neither binding may be reassigned. Quoted and template strings are compared by decoded value.

Array, object, and regular expression literals require a single fallback read that runs at most once per initialization. For example, a static field runs once per class definition, while an instance field can run many times. A default could share one instance across those reads. Parameters initialized by reassignment can still be read multiple times.

For plain parameters, the rule also accepts `this` and property paths on `this`, an earlier parameter, or a constant. Examples include `this.size`, `options?.theme.size`, and `formats["none"]`. The read must happen immediately when the function body starts. Examples include the first argument of a direct call, the first substitution in an untagged template literal, the receiver in `(items ?? options.items).map(render)`, and the initializer of a `for` loop.

The rule skips property reads when a dynamic key, guard, earlier statement, or later parameter initializer could affect the result. In constructors, it also skips reads from `this` and property reads that could move ahead of instance field initializers.

Plain parameters can precede optional, defaulted, or rest parameters. Local destructuring declarations must use `const` or `let` and must not be exported. The rule skips scopes with direct `eval()` calls because they can access a binding by name.

TypeScript annotations are preserved. With type information, including JavaScript with JSDoc, the rule skips incompatible type changes, defaults that depend on narrowing, and bindings or fallbacks of type `any` or `unknown`. For example, it skips edits that would restore a union member removed by TypeScript or widen a destructured `unique symbol` to `symbol`. Bindings whose type or generic constraint includes `null` are skipped unless the fallback's declared type is exactly `null`.

Logical OR fallbacks are skipped when the binding's type or generic constraint admits arbitrary numbers, including `NaN`. Other types that admit `false`, `0`, `''`, or `0n` are skipped unless the fallback's declared type is exactly the same falsy type. For example, `text || ''` preserves an empty string, while `text || 'default'` replaces it.

The rule skips plain TypeScript setter parameters. It still checks destructured bindings in setters.

Code relying on [non-strict `arguments` aliasing](https://eslint.org/docs/latest/rules/no-param-reassign) is unsupported. Parameter defaults break that connection.

## Options

### checkFallbackExpressions

Type: `boolean`\
Default: `true`

Whether to check `||` and `??` fallback reads of parameters and destructured variables. The rule always checks parameter reassignments, including assignments to destructured parameters.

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
function render({items} = {}) {
	items ??= [];
	return items.map(draw);
}

// ✅
function render({items = []} = {}) {
	return items.map(draw);
}
```

```js
// ❌
function render(options) {
	options ??= {size: 16};
	return draw(options);
}

// ✅
function render(options = {size: 16}) {
	return draw(options);
}
```

```js
// ❌
const fn = (options, size) => resize(size ?? options.size);

// ✅
const fn = (options, size = options.size) => resize(size);
```

```js
// ❌
function fail(message) {
	throw new Error(message ?? this.defaultMessage);
}

// ✅
function fail(message = this.defaultMessage) {
	throw new Error(message);
}
```

```js
// ❌
const configure = fallback => size => size ?? fallback;

// ✅
const configure = fallback => (size = fallback) => size;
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
