# no-two-element-array-literal-loop

📝 Disallow `for…of` loops over two-element array literals with a single expression statement.

🚫 Disabled by default.

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Reports synchronous `for…of` loops over array literals with exactly two explicit elements when the body is one expression statement, with or without braces. Loops with `using` or `await using` are allowed because they dispose resources after each iteration.

This rule is opt-in. A two-item loop can intentionally share one operation, such as testing two inputs with the same assertions.

When rewriting, evaluate both elements before the first operation and preserve assignments made by the loop header.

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
