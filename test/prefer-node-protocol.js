import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test.snapshot({
	valid: [
		'import unicorn from "unicorn";',
		'import fs from "./fs";',
		'import fs from "unknown-builtin-module";',
		'import fs from "node:fs";',
		outdent`
			async function foo() {
				const fs = await import(fs);
			}
		`,
		outdent`
			async function foo() {
				const fs = await import(0);
			}
		`,
		'import "punycode";', // Deprecated
		'import "node:punycode";', // Deprecated
		'import "punycode/";',
		'import "fs/";',
		// `test` is not a builtin module, `node:test` is
		'import "test";',
		'import "node:test";',
		// https://bun.sh/docs/runtime/bun-apis
		'import "bun";',
		'import "bun:jsc";',
		'import "bun:sqlite";',
	],
	invalid: [
		'import fs from "fs";',
		'export {promises} from "fs";',
		'export * from "fs";',
		'export * as ns from "fs";',
		outdent`
			async function foo() {
				const fs = await import('fs');
			}
		`,
		'import fs from "fs/promises";',
		'export {default} from "fs/promises";',
		outdent`
			async function foo() {
				const fs = await import('fs/promises');
			}
		`,
		'import {promises} from "fs";',
		'export {default as promises} from "fs";',
		'import {promises} from \'fs\';',
		outdent`
			async function foo() {
				const fs = await import("fs/promises");
			}
		`,
		outdent`
			async function foo() {
				const fs = await import(/* escaped */"\\u{66}s/promises");
			}
		`,
		'import "buffer";',
		'import "child_process";',
		'import "timers/promises";',
	],
});

// `require`
test.snapshot({
	valid: [
		'const fs = require("node:fs");',
		'const fs = require("node:fs/promises");',
		'const fs = require(fs);',
		'const fs = notRequire("fs");',
		'const fs = foo.require("fs");',
		'const fs = require.resolve("fs");',
		'const fs = require?.("fs");',
		'const fs = require("fs", extra);',
		'const fs = require();',
		'const fs = require(...["fs"]);',
		'const fs = require("unicorn");',
	],
	invalid: [
		'const {promises} = require("fs")',
		'const fs = require(\'fs/promises\')',
	],
});

test.snapshot({
	valid: [
		'require(`node:fs`);',
		'require(``);',
		'require(`fs${name}`);', // eslint-disable-line no-template-curly-in-string
		'require(tag`fs`);',
		'import(`node:fs`);',
		'import(`fs${name}`);', // eslint-disable-line no-template-curly-in-string
		'import(tag`fs`);',
		'process.getBuiltinModule(`node:fs`);',
		'process.getBuiltinModule(`fs${name}`);', // eslint-disable-line no-template-curly-in-string
		'process.getBuiltinModule(tag`fs`);',
	],
	invalid: [
		'require(`fs`);',
		'require(/* comment */ (`fs/promises`));',
		'import(`fs`);',
		'process.getBuiltinModule(`fs`);',
		'require(`\\u{66}s`);',
		{
			code: 'const fs = require(`fs`) as unknown;',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const fs = await import(`fs`);',
			languageOptions: {parser: parsers.typescript},
		},
	],
});

// `process.getBuiltinModule`
test.snapshot({
	valid: [
		'const fs = process.getBuiltinModule("node:fs")',
		'const fs = process.getBuiltinModule?.("fs")',
		'const fs = process?.getBuiltinModule("fs")',
		'const fs = process.notGetBuiltinModule("fs")',
		'const fs = notProcess.getBuiltinModule("fs")',
		'const fs = process.getBuiltinModule("fs", extra)',
		'const fs = process.getBuiltinModule(...["fs"])',
		'const fs = process.getBuiltinModule()',
		'const fs = process.getBuiltinModule("unicorn")',
		// Not checking this to avoid false positive
		outdent`
			import {getBuiltinModule} from 'node:process';
			const fs = getBuiltinModule("fs");
		`,
	],
	invalid: [
		'const fs = process.getBuiltinModule("fs")',
	],
});

test.typescript({
	valid: [
		'const fs = require("node:fs") as "fs";',
		'type fs = typeof import("node:fs");',
		'type fs = typeof SomeType<"fs">;',
		'type fs = typeof fs;',
		'import fs = require("node:fs");',
		'import custom = require("./custom.js");',
	],
	invalid: [
		{
			code: 'import fs = require("fs");',
			output: 'import fs = require("node:fs");',
			errors: [{messageId: 'prefer-node-protocol'}],
		},
		{
			code: 'const fs = require("fs") as typeof import("fs");',
			output: 'const fs = require("node:fs") as typeof import("node:fs");',
			errors: 2,
		},
		{
			code: 'type fs = import("fs");',
			output: 'type fs = import("node:fs");',
			errors: 1,
		},
		{
			code: 'type fs = import("fs").fs<"fs">',
			output: 'type fs = import("node:fs").fs<"fs">',
			errors: 1,
		},
		{
			code: 'const fs = someFunc() as SomeType<typeof import("fs")>;',
			output: 'const fs = someFunc() as SomeType<typeof import("node:fs")>;',
			errors: 1,
		},
	],
});
