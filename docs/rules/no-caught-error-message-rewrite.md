# no-caught-error-message-rewrite

📝 Disallow rewriting the message of a caught error before rethrowing it.

🚫 Disabled by default.

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Use `new Error(message, {cause: error})` to add context and preserve the original error.

The rule reports the last direct `message` assignment before rethrowing an unreassigned catch variable in the handler’s execution scope. It scans one block or switch case and stops at a direct `return`, `throw`, `break`, or `continue`. If it reaches the rethrow without a match, it checks branches of the immediately preceding `if` that consist of a single assignment.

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
