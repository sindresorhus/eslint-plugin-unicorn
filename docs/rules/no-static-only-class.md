# no-static-only-class

📝 Disallow classes that only have static members.

💼 This rule is enabled in the following [configs](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config): ✅ `recommended`, ☑️ `unopinionated`.

🔧 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

A class with only static members could just be an object instead.

Using an object avoids implying that instances or a prototype are meaningful when the class has no instance behavior.

Autofix requires distinct, known static member names. References to the class, including static `this`, must only read declared members or call static methods. Exports and overloads are report-only.

## Examples

```js
// ❌
class X {
	static foo = false;
	static bar() {};
}

// ✅
const X = {
	foo: false,
	bar() {},
};
```

```js
// ✅
class X {
	static foo = false;
	static bar() {}

	constructor() {}
}
```

```js
// ✅
class X {
	static foo = false;
	static bar() {}

	unicorn() {}
}
```

```js
// ✅
class X {
	static #foo = false;
	static bar() {}
}
```
