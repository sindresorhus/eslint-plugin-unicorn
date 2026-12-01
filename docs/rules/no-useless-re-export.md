# no-useless-re-export

📝 Disallow redundant re-exports.

💼 This rule is enabled in the following [configs](https://github.com/sindresorhus/eslint-plugin-unicorn#recommended-config): ✅ `recommended`, ☑️ `unopinionated`.

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

This rule reports named exports that are already covered by an `export *` from the same module.

Removing redundant re-exports keeps module API declarations smaller and avoids implying a special export when the wildcard already exposes it.

The rule compares specifier values and import attributes without resolving paths. It skips files with distinct wildcard requests, where named re-exports can resolve conflicts.

The rule preserves dependency order. In TypeScript, it checks value re-exports only next to the matching value wildcard to account for import elision and CommonJS emit.

Importing a binding and exporting it locally is the concern of [`prefer-export-from`](./prefer-export-from.md). This rule checks only direct `export … from` declarations.

## Examples

```js
// ❌
export * from './foo.js';
export {foo} from './foo.js';

// ✅
export * from './foo.js';
```

```js
// ✅
export * from './foo.js';
export {foo as bar} from './foo.js';
export {default} from './foo.js';
```

## Related rules

The following patterns are intentionally not reported because another rule handles them:

[`no-useless-rename`](https://eslint.org/docs/latest/rules/no-useless-rename):

```js
export {foo as foo} from './foo.js';
```

[`prefer-export-from`](./prefer-export-from.md):

```js
import {foo} from './foo.js';
export {foo};
```

[`no-duplicate-imports`](https://eslint.org/docs/latest/rules/no-duplicate-imports) with `includeExports: true`:

```js
export * from './foo.js';
export * from './foo.js';
```
