# no-manually-wrapped-comments

📝 Disallow manually wrapped comments.

🚫 Disabled by default.

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

This rule reports comments that look manually wrapped. End separate comments with `.`, `!`, `?`, `:`, or an emoji-like symbol. Use blank lines between paragraphs in block comments.

For standalone `//` or `#` comments next to code, the rule autofixes clear prose and suggests joins for less certain matches and simple parenthetical asides. Nearby comments, extra indentation, and Markdown hard breaks can prevent a join.

Joins that start or end on a line covered by `eslint-disable-line` or `eslint-disable-next-line` are suggestions. In files with recognized coverage directives, CSpell enable or disable directives, or Vim modelines, all joins are suggestions.

This rule also supports CSS comments when linting with [`@eslint/css`](https://github.com/eslint/css), JSONC and JSON5 comments when linting with [`@eslint/json`](https://github.com/eslint/json), SOML `#` and block comments when linting with [`eslint-soml`](https://github.com/soml-lang/eslint-soml), TOML `#` comments when linting with [`eslint-plugin-toml`](https://github.com/ota-meshi/eslint-plugin-toml), and YAML `#` comments when linting with [`eslint-plugin-yml`](https://github.com/ota-meshi/eslint-plugin-yml).

The rule skips the following comment patterns.

- Tooling directives, for example `eslint-*`, `stylelint-disable`, `@ts-check`, `prettier-ignore`, `deno-lint-ignore`, `dprint-ignore`, `noinspection …`, `c8 ignore`, `cspell:disable`, and `spell-checker:`.
- All-caps annotations, for example `MARK:`, `TODO:`, `TODO(owner):`, `FIXME:`, and `NOTE:`.
- Machine-readable [SPDX](https://spdx.dev/learn/handling-license-info/) tags, for example `SPDX-License-Identifier`.
- Copyright headers, for example `© 2026 …` and `Copyright 2026 …`. A block comment that contains a copyright, SPDX, or `@license` line is treated as a license header and ignored entirely.
- Editor hints, for example `vim: …`, `-*- … -*-`, `language=HTML`, `region`, and `<editor-fold …>`.
- Hashbangs (`#!`), esbuild legal notices (`//!`), and cloud-init headers (`#cloud-config`).
- List items, separators, URLs, and code-like comments.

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

// Keep the previous result (when available) until
// the request completes.
display(previousResult);

// ✅
// Keep the previous result (when available) until the request completes.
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

Code samples and ASCII diagrams can resemble prose and may be reported.
