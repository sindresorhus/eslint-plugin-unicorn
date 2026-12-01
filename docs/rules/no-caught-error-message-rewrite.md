# no-caught-error-message-rewrite

📝 Disallow rewriting the message of a caught error before rethrowing it.

🚫 Disabled by default.

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Overwriting a caught error’s `message` can hide the original failure. To add context, throw a new error and pass the caught error as its `cause`. The original error keeps its message, stack trace, and other properties.

This rule checks a direct assignment to `message` immediately followed by a `throw` of the same catch parameter. It recognizes bracket keys that can be resolved without looking up variables, such as `error['message']`. Both statements must be in the same block or switch case within the catch handler’s execution scope. The catch parameter must be a single identifier with no reassignment.

The rule uses the parser’s scope analysis to detect reassignments. `@typescript-eslint/parser` can miss a reassignment when its target uses nested type assertions or `satisfies`. The rule can then report a message rewrite on the replacement value.

Wrapping creates a new error object. Callers that check the thrown error’s identity, type, or a property such as `code` may need to inspect `cause`.

## Examples

```js
// ❌
try {
	loadSettings();
} catch (error) {
	error.message = 'Could not load settings.';
	throw error;
}

// ✅
try {
	loadSettings();
} catch (error) {
	throw new Error('Could not load settings.', {cause: error});
}
```
