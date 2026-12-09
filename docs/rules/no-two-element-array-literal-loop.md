# no-two-element-array-literal-loop

📝 Disallow `for…of` loops over two-element array literals with a single expression statement.

🚫 Disabled by default.

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Writing two operations directly can make the values or property names easier to see.

This rule reports synchronous `for…of` loops over array literals with exactly two explicit elements when the body is a single expression statement, with or without braces.

This rule is opt-in because a two-element loop can intentionally group values that share one operation. For example, a loop can run the same test assertions for two inputs without duplicating the test body.

When rewriting a reported loop, preserve the evaluation order. The original loop evaluates both element expressions before running the first operation.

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
