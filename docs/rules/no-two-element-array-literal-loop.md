# no-two-element-array-literal-loop

📝 Disallow `for…of` loops over two-element array literals with a single expression statement.

🚫 Disabled by default.

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Writing two operations directly can make the values or property names easier to see.

This rule reports synchronous `for…of` loops over array literals with exactly two explicit elements when the body is a single expression statement, with or without braces.

The rule allows `using` and `await using` in the loop header because each iteration manages its own resource lifetime.

This rule is opt-in because a two-element loop can intentionally group values that share one operation. For example, a loop can run the same test assertions for two inputs without duplicating the test body.

When rewriting a reported loop, evaluate both element expressions before the first operation. Preserve any assignments to existing variables or properties made by the loop header.

## Examples

```js
// ❌
for (const type of ['pointerup', 'pointercancel']) {
	document.addEventListener(type, stop, {signal});
}

// ✅
document.addEventListener('pointerup', stop, {signal});
document.addEventListener('pointercancel', stop, {signal});
```

```js
// ❌
for (const key of ['width', 'height']) {
	delete options[key];
}

// ✅
delete options.width;
delete options.height;
```
