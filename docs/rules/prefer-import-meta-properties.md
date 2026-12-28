# prefer-import-meta-properties

📝 Prefer `import.meta.dirname`, `import.meta.filename`, and `import.meta.main` over legacy techniques.

🚫 Disabled by default.

🔧💡 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix) and manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->
<!-- Do not manually modify this header. Run: `npm run fix:eslint-docs` -->

Node.js 20.11 introduced [`import.meta.dirname`](https://nodejs.org/api/esm.html#importmetadirname) and [`import.meta.filename`](https://nodejs.org/api/esm.html#importmetafilename) for ES modules loaded from a `file:` URL.

`import.meta.filename` is equivalent to `fileURLToPath(import.meta.url)`, and `import.meta.dirname` is equivalent to `path.dirname(import.meta.filename)`.

The rule allows `fileURLToPath(new URL('.', import.meta.url))` and the equivalent `'./'` form because both return paths with a trailing separator. If path normalization is acceptable, `path.join(import.meta.dirname, './')` also returns a path with the native trailing separator.

Node.js 22.18 and 24.2 introduced [`import.meta.main`](https://nodejs.org/api/esm.html#importmetamain) to check whether the current module is the entry point.

The rule detects strict comparisons (`===` and `!==`) between the module’s path or URL and `process.argv[1]` when you use the comparison as a condition, initialize a variable with it, or return it directly. It offers an editor suggestion because the result can change when you run a script through a symlink.

To preserve fallbacks for older runtimes, the rule skips entry point comparisons when the same function or top-level statement already uses `import.meta.main`.

## Examples

```js
import {fileURLToPath} from 'node:url';

// ❌
const filename = fileURLToPath(import.meta.url);

// ✅
const filename = import.meta.filename;
```

```js
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// ❌
const dirname = path.dirname(fileURLToPath(import.meta.url));

// ✅
const dirname = import.meta.dirname;
```

```js
// ❌
const isMain = import.meta.filename === process.argv[1];

// ✅
const isMain = import.meta.main;
```

```js
import {fileURLToPath} from 'node:url';

// ❌
if (process.argv[1] === fileURLToPath(import.meta.url)) {
	main();
}

// ✅
if (import.meta.main) {
	main();
}
```

```js
import {pathToFileURL} from 'node:url';

// ❌
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main();
}

// ✅
if (import.meta.main) {
	main();
}
```
