# no-caught-error-message-rewrite

📝 Disallow rewriting the message of a caught error before rethrowing it.

🚫 Disabled by default.

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Overwriting a caught error’s `message` can hide the original failure. To add context, throw a new error and pass the caught error as its `cause`. The original error keeps its message, stack trace, and other properties.

This rule reports the nearest direct assignment to `message` before a `throw` of the same catch parameter in the same block or switch case. When looking back from the `throw`, it stops at a direct `return`, `throw`, `break`, or `continue`. The check follows statement order, so an intervening operation can change the message at runtime.

If the search reaches the start of the block or switch case without a match, the rule also checks an `if` immediately before the `throw`. It reports each branch whose only statement assigns `message` on the same catch parameter.

The rule recognizes bracket keys that can be resolved without looking up variables, such as `error['message']`. The catch parameter must be a single identifier with no reassignment, and the `throw` must be within the catch handler’s execution scope.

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
