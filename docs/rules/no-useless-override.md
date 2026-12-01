# no-useless-override

📝 Disallow useless overrides of class methods.

💼 This rule is enabled in the following [configs](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config): ✅ `recommended`, ☑️ `unopinionated`.

🔧 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Remove methods that return `super.sameMethod(...args)` with every argument forwarded. See also [`no-useless-constructor`](https://eslint.org/docs/latest/rules/no-useless-constructor).

## Examples

```js
// ❌
class Foo extends Bar {
	doThing(...args) {
		return super.doThing(...args);
	}
}

// ✅
class Foo extends Bar {} // Inherits `doThing` from `Bar`.
```

```js
class Bar {
	render(...args) {
		console.log(...args);
	}
}

// ❌ The override returns the same result as the inherited method.
class Foo extends Bar {
	render(...args) {
		return super.render(...args);
	}
}

// ✅ The override adds behavior.
class Foo extends Bar {
	render(...args) {
		this.prepare();
		super.render(...args);
	}
}
```

```js
// ✅ Not a plain passthrough; arguments are changed.
class Foo extends Bar {
	doThing(a) {
		return super.doThing(a, true);
	}
}
```

## Limitations

Use one rest parameter. Positional parameters can add `undefined` for omitted arguments or discard extra arguments.

The rule skips accessors, generators, decorated methods, instance `constructor` methods, and static `name` and `length` methods.

The rule requires `return` and skips `async` methods, which create a new promise and turn a synchronous throw into a rejection.

Computed keys must be known and side-effect-free. An unknown computed method in the same class can block removal.

TypeScript requires [type information](https://typescript-eslint.io/getting-started/typed-linting) to confirm a public inherited method with matching rest and return types. The rule skips accessibility modifiers, generics, explicit return types, overloads, and explicit type arguments on the `super` call.
