# no-manually-wrapped-comments

📝 Disallow manually wrapped comments.

🚫 Disabled by default.

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

This rule reports consecutive line comments and lines within block comments that look like one manually wrapped sentence. End intentionally separate comments with sentence punctuation, `:`, or an emoji-like symbol, or separate paragraphs inside a block comment with a blank line.

The rule offers an editor suggestion for a group of standalone `//` or `#` comments next to code. A comment at the start of either neighboring line, or a block comment that continues onto the preceding line, prevents the suggestion. Joining lines can affect tooling that counts source lines, such as coverage directives. The first comment must contain whitespace within its text, since a single word or symbol can be a tooling marker. Each continuation must start with a lowercase word followed by another word. The suggestion skips extra indentation after the comment marker and Markdown hard line breaks.

This rule also supports CSS comments when linting with [`@eslint/css`](https://github.com/eslint/css), JSONC and JSON5 comments when linting with [`@eslint/json`](https://github.com/eslint/json), SOML `#` and block comments when linting with [`eslint-soml`](https://github.com/soml-lang/eslint-soml), TOML `#` comments when linting with [`eslint-plugin-toml`](https://github.com/ota-meshi/eslint-plugin-toml), and YAML `#` comments when linting with [`eslint-plugin-yml`](https://github.com/ota-meshi/eslint-plugin-yml).

The rule skips the following comment patterns.

- Tooling directives, for example `eslint-*`, `stylelint-disable`, `@ts-check`, `prettier-ignore`, `deno-lint-ignore`, `dprint-ignore`, `noinspection …`, `c8 ignore`, `cspell:disable`, and `spell-checker:`.
- All-caps annotations, for example `MARK:`, `TODO:`, `TODO(owner):`, `FIXME:`, and `NOTE:`.
- Machine-readable [SPDX](https://spdx.dev/learn/handling-license-info/) tags, for example `SPDX-License-Identifier`.
- Copyright headers, for example `© 2026 …` and `Copyright 2026 …`. A block comment that contains a copyright, SPDX, or `@license` line is treated as a license header and ignored entirely.
- Editor hints, for example `vim: …`, `-*- … -*-`, `language=HTML`, `region`, and `<editor-fold …>`.
- Lines that start with exact markers, for example a hashbang (`#!`), an esbuild legal notice (`//!`), or a cloud-init header (`#cloud-config`).
- List items, separators, URLs, and comments containing code characters.

## Examples

```js
// ❌
// This is a long comment but
// I don't like long lines

// ✅
// This is a long comment but I don't like long lines
```

```js
// ✅
// This is a long comment.
// I don't like long lines.
```

```js
// ❌

// Keep the previous result
// until the request completes.
display(previousResult);

// ✅
// Keep the previous result until the request completes.
display(previousResult);
```

```js
// ❌
/**
 * This is a long comment but
 * I don't like long lines
 */

// ✅
/**
 * This is a long comment but I don't like long lines
 */
```

```js
// ✅
/**
 * This is a long comment.
 *
 * I don't like long lines
 */
```

```css
/* ❌ */
/* This is a long comment but
   I don't like long lines */

/* ✅ */
/* This is a long comment but I don't like long lines */
```

Code samples and ASCII diagrams without code characters can resemble prose and may be reported.
