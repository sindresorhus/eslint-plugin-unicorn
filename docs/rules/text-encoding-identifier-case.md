# text-encoding-identifier-case

📝 Enforce consistent case for text encoding identifiers.

💼 This rule is enabled in the following [configs](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config): ✅ `recommended`, 🎨 `recommended-css`, 🌐 `recommended-html`, ☑️ `unopinionated`.

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Consistent encoding spellings avoid visually different forms of the same encoding and make encoding intent easier to scan.

- Enforce `'utf8'` for [UTF-8](https://en.wikipedia.org/wiki/UTF-8) encoding.
- Enforce `'ascii'` for [ASCII](https://en.wikipedia.org/wiki/ASCII) encoding.

Autofix applies to `readFile()` and `readFileSync()` on recognized Node.js filesystem modules. Other receivers get suggestions.

Module specifiers, like `import utf8 from 'utf-8'` or `require('utf-8')`, are package names, so they are ignored.

When linting CSS files with [`@eslint/css`](https://github.com/eslint/css), this rule also checks `@charset` declarations and enforces the dash form (`utf-8`) as required by the CSS specification.

When linting HTML files with [`@html-eslint/eslint-plugin`](https://github.com/yeonjuan/html-eslint), this rule also checks `<meta charset>` and `<form accept-charset>` attributes.

## Examples

```js
// ❌
await fs.readFile(file, 'UTF-8');

// ✅
await fs.readFile(file, 'utf8');
```

```js
// ❌
await fs.readFile(file, 'ASCII');

// ✅
await fs.readFile(file, 'ascii');
```

```js
// ❌
const string = buffer.toString('utf-8');

// ✅
const string = buffer.toString('utf8');
```

## Options

Type: `object`

### withDash

Type: `boolean`\
Default: `false`

Use WHATWG standard encoding notation with dashes (e.g., ⁠`utf-8` instead of `⁠utf8`).

```js
// ❌
/* eslint unicorn/text-encoding-identifier-case: ["error", {"withDash": true}] */
await fs.readFile(file, 'utf8');
```

```js
// ✅
/* eslint unicorn/text-encoding-identifier-case: ["error", {"withDash": true}] */
await fs.readFile(file, 'utf-8');
```
