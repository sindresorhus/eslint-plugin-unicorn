# prefer-https

📝 Prefer HTTPS over HTTP.

💼🚫 This rule is enabled in the following [configs](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config): ✅ `recommended`, 🎨 `recommended-css`, 🌐 `recommended-html`, 🧩 `recommended-json`, 📚 `recommended-markdown`, 💎 `recommended-soml`, 🛠️ `recommended-toml`, 📋 `recommended-yaml`. This rule is _disabled_ in the ☑️ `unopinionated` [config](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config).

🔧 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Using HTTPS avoids sending URLs to public resources over an insecure protocol.

This rule checks source text, including strings, template literals, JSX, comments, and non-JavaScript files when they are linted with ESLint language plugins such as [`@eslint/css`](https://github.com/eslint/css), [`@eslint/json`](https://github.com/eslint/json), [`@eslint/markdown`](https://github.com/eslint/markdown), and [`html-eslint`](https://html-eslint.org).

URLs without a public-looking top-level domain are ignored. For example, `http://localhost`, `http://example`, and `http://127.0.0.1` are allowed. Reserved non-public top-level domains are ignored too: `.example`, `.internal`, `.invalid`, `.local`, `.localdomain`, `.localhost`, `.onion`, and `.test`.

Some well-known XML identifiers and the JSON Schema meta-schema identifiers (like `http://json-schema.org/draft-07/schema#`) are also ignored because rewriting them to `https:` would change their meaning.

The fix drops an unambiguous HTTP port `80` to use the HTTPS default. It preserves other or ambiguous ports. See [RFC 9110, section 4.2](https://www.rfc-editor.org/rfc/rfc9110.html#section-4.2).

## Options

### ignore

Type: `Array<string | RegExp>`\
Default: `[]`

Specify URLs or regular expressions to ignore. Strings must start with `http://` and match the complete recognized URL exactly. Regular expressions match the same text, so use `^` and `$` for a full match. They are tested from `lastIndex = 0`, without carrying state between URLs.

```js
'unicorn/prefer-https': [
	'error',
	{
		ignore: [
			'http://example.com/identifier/value',
			/^http:\/\/schemas\.example\.com\//v,
		],
	},
]
```

## Examples

```js
// ❌
const url = 'http://sindresorhus.com';

// ✅
const url = 'https://sindresorhus.com';
```

```js
// ❌
// See http://sindresorhus.com

// ✅
// See https://sindresorhus.com
```

```jsx
// ❌
const element = <a href="http://sindresorhus.com">http://sindresorhus.com</a>;

// ✅
const element = <a href="https://sindresorhus.com">https://sindresorhus.com</a>;
```
