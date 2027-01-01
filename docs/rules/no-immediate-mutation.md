# no-immediate-mutation

📝 Disallow immediate mutation after assignment and initialization immediately after declaration.

💼🚫 This rule is enabled in the ✅ `recommended` [config](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config). This rule is _disabled_ in the ☑️ `unopinionated` [config](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config).

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

The rule checks for mutations that can be included in the initial value.

- `.push()` or `.unshift()` immediately after an array literal.
- Property assignment or `Object.assign()` immediately after an object literal.
- `.add()` on a new `Set` or `WeakSet`, or `.set()` on a new `Map` or `WeakMap`. The collection must be created without an iterable or from an array literal.

## Examples

```js
// ❌
const array = [1, 2];
array.push(3, 4);

// ✅
const array = [1, 2, 3, 4];
```

```js
// ❌
const array = [3, 4];
array.unshift(1, 2);

// ✅
const array = [1, 2, 3, 4];
```

```js
// ❌
const object = {foo: 1};
object.bar = 2;

// ✅
const object = {foo: 1, bar: 2};
```

```js
// ❌
const object = {foo: 1};
Object.assign(object, {bar: 2});

// ✅
const object = {foo: 1, bar: 2};
```

```js
// ❌
const object = {foo: 1};
Object.assign(object, bar);

// ✅
const object = {foo: 1, ...bar};
```

```js
// ❌
const set = new Set([1, 2]);
set.add(3);

// ✅
const set = new Set([1, 2, 3]);
```

```js
// ❌
const weakSet = new WeakSet([foo, bar]);
weakSet.add(baz);

// ✅
const weakSet = new WeakSet([foo, bar, baz]);
```

```js
// ❌
const map = new Map([
	['foo', 1],
]);
map.set('bar', 2);

// ✅
const map = new Map([
	['foo', 1],
	['bar', 2],
]);
```

```js
// ❌
const weakMap = new WeakMap([
	[foo, 1],
]);
weakMap.set(bar, 2);

// ✅
const weakMap = new WeakMap([
	[foo, 1],
	[bar, 2],
]);
```

## Overwriting a property

The rule can replace a value in place to preserve property order.

```js
// ❌
const object = {foo: 1, bar: 2};
object.foo = 3;

// ✅
const object = {foo: 3, bar: 2};
```

Both keys must be plain names or literals, with no later spread or dynamic key in the original object. `Object.assign()` requires one source with one property.

- In JavaScript, the rule can replace a literal with another literal or an identifier.
- In TypeScript files or with the TypeScript parser, the declaration must be unannotated and both values must be literals of the same type (`string`, `number`, or `bigint`).

The rule offers no fix or suggestion for `__proto__` keys, getters, setters, or merges that would duplicate a known key or remove a comment.

## Consecutive initialization

Combine uninitialized `let` and `var` declarations with an immediately following assignment:

```js
// ❌
let foo;
foo = 1;

// ✅
let foo = 1;
```

Flat array destructuring also works for variables in the preceding declaration:

```js
// ❌
let r, g, b, foo;
[r, g, b] = RGB.map(c => c / 255);

// ✅
let foo;
let [r, g, b] = RGB.map(c => c / 255);
```

Direct assignments with simple initializers can be autofixed. JavaScript `var` initializations also support calls, `await` expressions, self-references, and flat array destructuring. Other `let` cases may offer suggestions because combining them can introduce a temporal dead zone. Edits preserve comments and TypeScript annotations.

Simple initializers include expressions such as `!enabled`, `value ?? fallback`, and `enabled ? first : second` when their operands are also simple.

Self-references in a direct function or arrow function initializer are supported because creating a function does not execute its body.

In TypeScript, variables without explicit type annotations receive suggestions instead of autofixes to preserve type inference.

Exports, partly initialized declarations, redeclarations, complex patterns, and self-references in other `let` initializers are ignored. `checkConditionals` does not affect this check. Without the TypeScript parser, autofixes can change `checkJs` inference.

## Options

Type: `object`

### checkCollections

Type: `boolean`\
Default: `true`

Whether to check mutations of `Map`, `Set`, `WeakMap`, and `WeakSet`, including when `checkConditionals` is enabled. Other checks are unaffected.

Keep this enabled for most code. Consider disabling it in performance-critical code where profiling shows meaningful overhead from temporary constructor arrays.

### checkConditionals

Type: `boolean`\
Default: `false`

Set to `true` to check mutations in an `if` statement, `&&` expression, or ternary expression immediately following initialization:

```js
{
	rules: {
		'unicorn/no-immediate-mutation': [
			'error',
			{
				checkConditionals: true,
			},
		],
	},
}
```

Each branch must contain one mutation, optionally enclosed in a block for `if` statements. When both branches are present, they must use the same mutation type and variable. Conditional `Object.assign()` supports one source.

```js
// ❌
const array = [1, 2];
if (enabled) {
	array.push(3, 4);
}

// ✅
const array = [1, 2, ...(enabled ? [3, 4] : [])];
```

Conditions and mutation inputs that reference the initialized variable are ignored. Nested conditionals, `else if`, multiple statements per branch, mixed mutations, `||`, and `??` are not supported.

Potential side effects in the condition or mutation inputs and `unshift()` on a nonempty array produce suggestions instead of automatic fixes. No fix or suggestion is offered when comments would move or disappear, for statically named `__proto__` keys in property assignments or `Object.assign()` object-literal sources, or when the object literal has a getter or setter.

In TypeScript files or with the TypeScript parser, conditional mutations are reported without fixes or suggestions because the spread can lose contextual typing. Unconditional mutations retain their existing behavior.
