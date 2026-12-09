# no-caught-error-message-rewrite

📝 Disallow rewriting the message of a caught error before rethrowing it.

🚫 Disabled by default.

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Use `new Error(message, {cause: error})` to add context and preserve the original error. The rule is opt-in because rewriting `message` can add context while preserving the thrown error’s identity, type, and fields such as `code`.

The rule flags the last direct `message` assignment before rethrowing an unreassigned catch variable in its handler. It scans one block or switch case and stops at direct exits. At the rethrow, it falls back to single-assignment branches of the immediately preceding `if`.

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
