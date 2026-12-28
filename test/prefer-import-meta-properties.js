import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test({
	valid: [
		outdent`
			import {fileURLToPath} from 'node:url';
			const assets = fileURLToPath(new URL('.', import.meta.url)) + 'assets';
		`,
		outdent`
			import {fileURLToPath} from 'url';
			const dirname = fileURLToPath(new URL('./', import.meta.url));
		`,
		outdent`
			import {dirname} from 'node:path';
			import {fileURLToPath} from 'node:url';
			const parentDirectory = dirname(fileURLToPath(new URL('.', import.meta.url)));
		`,
		'process.getBuiltinModule(`node:url`).fileURLToPath(new URL(`.\\u002f`, import.meta.url))',
		'process.getBuiltinModule(`node:url`).fileURLToPath(new URL(tag`./`, import.meta.url))',
		'process.getBuiltinModule(`node:${name}`).fileURLToPath(import.meta.url)', // eslint-disable-line no-template-curly-in-string
		outdent`
			import {fileURLToPath} from 'node:url';
			const filename = fileURLToPath(import.meta.url, {windows: true});
		`,
		outdent`
			import path from 'node:path';
			const dirname = path.win32.dirname(import.meta.filename);
		`,
		outdent`
			import {win32 as path} from 'node:path';
			const dirname = path.dirname(import.meta.filename);
		`,
		{
			code: 'import type {default as pathFromTypes} from "node:path"; const dirname = pathFromTypes.dirname(import.meta.filename);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'import {type fileURLToPath as convertFromTypes} from "node:url"; const filename = convertFromTypes(import.meta.url);',
			languageOptions: {parser: parsers.typescript},
		},
		outdent`
			import url from 'node:url';
			const filename = url[(getName(), 'fileURLToPath')](import.meta.url);
		`,
		outdent`
			import {fileURLToPath} from 'node:url';
			const filename = fileURLToPath(import.meta[(getName(), 'url')]);
		`,
		outdent`
			import {fileURLToPath} from 'node:url';
			const filename = fileURLToPath(new URL(import.meta.url, getBaseUrl()));
		`,
	],
	invalid: [
		{
			code: 'process.getBuiltinModule(`node:url`).fileURLToPath(import.meta.url)',
			output: 'import.meta.filename',
			errors: 1,
		},
		{
			code: 'import {fileURLToPath} from "node:url"; function filename() {return(fileURLToPath)(import.meta.url);}',
			output: 'import {fileURLToPath} from "node:url"; function filename() {return import.meta.filename;}',
			errors: 1,
		},
		{
			code: 'import {dirname} from "node:path"; const result = dirname(import.meta.filename)instanceof String;',
			output: 'import {dirname} from "node:path"; const result = import.meta.dirname instanceof String;',
			errors: 1,
		},
		{
			code: 'import {fileURLToPath} from "node:url"; delete fileURLToPath(import.meta.url);',
			errors: 1,
		},
		{
			code: 'import {fileURLToPath} from "node:url"; delete fileURLToPath(import.meta.url).metadata;',
			output: 'import {fileURLToPath} from "node:url"; delete import.meta.filename.metadata;',
			errors: 1,
		},
		{
			code: 'import {dirname} from "node:path"; const filename = import.meta.filename; delete (dirname(filename) as string);',
			errors: 1,
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'import {fileURLToPath} from "node:url"; const filename = fileURLToPath(import.meta.url)as string;',
			output: 'import {fileURLToPath} from "node:url"; const filename = import.meta.filename as string;',
			errors: 1,
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'import {fileURLToPath} from "node:url"; const filename = fileURLToPath(import.meta["url"]);',
			output: 'import {fileURLToPath} from "node:url"; const filename = import.meta.filename;',
			errors: 1,
		},
		{
			code: 'const {[`fileURLToPath`]: convert} = process["getBuiltinModule"]("node:url"); const filename = convert(import.meta.url);',
			output: 'const {[`fileURLToPath`]: convert} = process["getBuiltinModule"]("node:url"); const filename = import.meta.filename;',
			errors: 1,
		},
		{
			code: 'import {"fileURLToPath" as convert} from "node:url"; const filename = convert(import.meta.url);',
			output: 'import {"fileURLToPath" as convert} from "node:url"; const filename = import.meta.filename;',
			errors: 1,
		},
		{
			code: outdent`
				import {default as path} from 'node:path';
				import {"default" as url} from 'node:url';
				const directory = path.dirname(url.fileURLToPath(import.meta.url));
			`,
			output: outdent`
				import {default as path} from 'node:path';
				import {"default" as url} from 'node:url';
				const directory = import.meta.dirname;
			`,
			errors: 1,
		},
	],
});

test.snapshot({
	valid: [
		'const __dirname = import.meta.dirname;',
		'const __filename = import.meta.filename;',
		outdent`
			import path from "path";
			const dirUrl = path.dirname(import.meta.url);
		`,
		'const url = import.meta.url;',
		'const dirname = new URL(".", import.meta.url).pathname;',
		'const filename = new URL(import.meta.url).pathname;',
		// `fileURLToPath` is not imported
		'const filename = fileURLToPath(import.meta.url);',
		// `path` is not imported
		'const dirname = path.dirname(import.meta.filename);',
		outdent`
			import path from "path";
			// URL pathnames can contain percent escapes and use forward slashes even on Windows.
			const notDirname = path.dirname(new URL(import.meta.url).pathname);
		`,
		outdent`
			// path is not initialized
			let path;
			const dirname = path.dirname(import.meta.filename);
		`,
		outdent`
			// path is unknown property
			const { path } = process.getBuiltinModule("node:path");
			const dirname = path.dirname(import.meta.filename);
		`,
		outdent`
			const { dirname } = process.getBuiltinModule("node:path");
			// dirname()() is unknown
			const x = dirname(x)(import.meta.filename);
		`,
		outdent`
			// path is unknown
			const path = new X();
			const dirname = path.dirname(import.meta.filename);
		`,
		outdent`
			// path is unknown
			const path = path;
			const dirname = path.dirname(import.meta.filename);
		`,
		outdent`
			// path is unknown
			const [path] = process.getBuiltinModule("node:path");
			const dirname = path.dirname(import.meta.filename);
		`,
		outdent`
			import path from "path";
			const dirname = path?.dirname(import.meta.filename);
		`,
		outdent`
			import path from "path";
			const dirname = path[dirname](import.meta.filename);
		`,
		outdent`
			import path from "path";
			const dirname = path.dirname?.(import.meta.filename);
		`,
		outdent`
			const { [fileURLToPath]: fileURLToPath } = process.getBuiltinModule("node:url");
			const filename = fileURLToPath(import.meta.url);
		`,
		outdent`
			import {fileURLToPath} from "node:url";
			class Foo {
				constructor() {
					const filename = fileURLToPath(new.target.url)
				}
			}
		`,
		outdent`
			import {fileURLToPath} from "node:url";
			const filename = fileURLToPath(import.meta?.url)
		`,
		// `fileURLToPath` is not imported from `url`
		outdent`
			import {fileURLToPath} from "./url.js";
			const filename = fileURLToPath(import.meta.url);
		`,
		// The URL may refer to a different file or directory.
		outdent`
			import {fileURLToPath} from "node:url";
			const dirname = fileURLToPath(new URL(reference, import.meta.url));
		`,

		'if (import.meta.main) { main(); }',
		'if (import.meta.main ?? process.argv[1] === import.meta.filename) { main(); }',
		'if (import.meta.main || process.argv[1] === import.meta.filename) { main(); }',
		'if (process.argv[1] === import.meta.filename || import.meta.main) { main(); }',
		'if (force || import.meta.main || process.argv[1] === import.meta.filename) { main(); }',
		'if (import.meta.main || (process.argv[1] && process.argv[1] === import.meta.filename)) { main(); }',
		'if (!import.meta.main && process.argv[1] !== import.meta.filename) { imported(); }',
		'if (import.meta.main === undefined && process.argv[1] === import.meta.filename) { main(); }',
		'if (import.meta.main || (process.argv[1] && Boolean(process.argv[1] === import.meta.filename))) { main(); }',
		'const isMain = import.meta.main ?? process.argv[1] === import.meta.filename;',
		'const isMain = import.meta.main ?? Boolean(process.argv[1] && import.meta.filename === process.argv[1]);',
		'const isMain = typeof import.meta.main === "boolean" ? import.meta.main : Boolean(process.argv[1] && import.meta.filename === process.argv[1]);',
		outdent`
			function isMain() {
				if (typeof import.meta.main === 'boolean') {
					return import.meta.main;
				}

				return process.argv[1] === import.meta.filename;
			}
		`,
		{
			code: 'if ((import.meta as ImportMeta & {main?: boolean}).main || process.argv[1] === import.meta.filename) { main(); }',
			languageOptions: {parser: parsers.typescript},
		},
		'const filename = anotherFile; if (process.argv[1] === filename) { main(); }',
		'function run(argv) { if (argv[1] === import.meta.filename) { main(); } }',
		'function run(process) { return process.argv[1] === import.meta.filename; }',
		'import process from "./process.js"; if (process.argv[1] === import.meta.filename) { main(); }',
		{
			code: 'import type process from "node:process"; if (import.meta.filename === process.argv[1]) { main(); }',
			languageOptions: {parser: parsers.typescript},
		},
		'import {argv} from "./process.js"; if (argv[1] === import.meta.filename) { main(); }',
		'if (import.meta.url === `file://${process.argv[1]}?worker`) { main(); }', // eslint-disable-line no-template-curly-in-string
		'if (import.meta.url === `file://${process.argv[2]}`) { main(); }', // eslint-disable-line no-template-curly-in-string
		'if (import.meta.url === "file:///" + process.argv[1]) { main(); }',
		'import {resolve} from "./path.js"; if (import.meta.url === "file://" + resolve(process.argv[1])) { main(); }',
		'if (import.meta.url === new URL("file://" + process.argv[1], base).href) { main(); }',
		'if (import.meta.url === new URL("file://" + process.argv[2]).href) { main(); }',
		'if (import.meta.url === new URL("file://" + process.argv[1])) { main(); }',
		'if (new URL(".", import.meta.url).pathname === process.argv[1]) { main(); }',
		'import path from "node:path"; if (path.resolve(process.argv[1], "index.js") === import.meta.filename) { main(); }',
		'import {pathToFileURL} from "node:url"; if (import.meta.url === pathToFileURL(process.argv[1]).toString(options)) { main(); }',
		'if (process.argv[1] == import.meta.filename) { main(); }',
		'if (process.argv[0] === import.meta.filename) { main(); }',
		'if (process.argv[index] === import.meta.filename) { main(); }',
		'if (other.argv[1] === import.meta.filename) { main(); }',
		'if (process.argv?.[1] === import.meta.filename) { main(); }',
		'if (process.argv[1] === import.meta.url) { main(); }',
		'if (process.argv[1] === fileURLToPath(import.meta.url)) { main(); }',
		'import {pathToFileURL} from "./url.js"; if (import.meta.url === pathToFileURL(process.argv[1]).href) { main(); }',
		'import {pathToFileURL} from "node:url"; if (import.meta.url === pathToFileURL(resolve(process.argv[1])).href) { main(); }',
		'import {pathToFileURL} from "node:url"; if (import.meta.url === pathToFileURL(process.argv[1]).pathname) { main(); }',
		'import {pathToFileURL} from "node:url"; if (import.meta.url === pathToFileURL(process.argv[1], options).href) { main(); }',
		'import {pathToFileURL} from "node:url"; const matches = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;',
		'import {pathToFileURL} from "node:url"; if (import.meta.main || import.meta.url === pathToFileURL(process.argv[1] ?? "").href) { main(); }',
		'import {pathToFileURL} from "node:url"; if (import.meta.url === pathToFileURL(process.argv[1] || fallback).href) { main(); }',
		'import {pathToFileURL} from "node:url"; if (import.meta.url === pathToFileURL(process.argv[1] ?? "index.js").href) { main(); }',
		'import {realpathSync} from "./fs.js"; if (import.meta.filename === realpathSync(process.argv[1])) { main(); }',
		'import fs from "node:fs"; if (import.meta.filename === fs.realpathSync(process.argv[1], "buffer")) { main(); }',
		'let script = process.argv[1]; script = other; if (script === import.meta.filename) { main(); }',
		'const script = process.argv[1]; function run(script) { return script === import.meta.filename; }',
		'import {pathToFileURL} from "node:url"; let entry = pathToFileURL(process.argv[1]).href; entry = other; if (import.meta.url === entry) { main(); }',
		'import {resolve} from "node:path"; const entry = resolve(process.argv[2]); if (entry === import.meta.filename) { main(); }',
	],
	invalid: [
		outdent`
			import path from "path";
			import { fileURLToPath } from "url";
			const dirname = path.dirname(fileURLToPath(import.meta.url));
		`,
		outdent`
			import path from "path";
			const dirname = path.dirname(import.meta.filename);
		`,
		outdent`
			import {dirname} from 'node:path';
			import {fileURLToPath} from 'node:url';
			const directory = dirname(fileURLToPath(new URL(import.meta.url)));
		`,
		'import path from "node:path"; const directory = path[`dirname`](import.meta["filename"]);',
		outdent`
			import { fileURLToPath } from "url";
			const filename = fileURLToPath(import.meta.url);
		`,
		outdent`
			import { fileURLToPath } from "url";
			const filename = fileURLToPath(new URL(import.meta.url));
		`,
		outdent`
			import path from "node:path";
			import { fileURLToPath } from "node:url";
			const dirname = path.dirname(fileURLToPath(import.meta.url));
		`,
		outdent`
			import { fileURLToPath } from "node:url";
			const filename = fileURLToPath(import.meta.url);
		`,
		outdent`
			import * as path from "node:path";
			import url from "node:url";
			const dirname = path.dirname(url.fileURLToPath(import.meta.url));
		`,
		outdent`
			import url from "node:url";
			const filename = url.fileURLToPath(import.meta.url);
		`,
		outdent`
			import path from "node:path";
			import { fileURLToPath } from "node:url";
			const __filename = fileURLToPath(import.meta.url);
			const __dirname = path.dirname(__filename);
		`,
		outdent`
			import path from "node:path";
			const __filename = import.meta.filename;
			const __dirname = path.dirname(__filename);
		`,
		outdent`
			const path = process.getBuiltinModule("node:path");
			const { fileURLToPath } = process.getBuiltinModule("node:url");
			const filename = fileURLToPath(import.meta.url);
			const dirname = path.dirname(filename);
		`,
		outdent`
			const { fileURLToPath: renamed } = process.getBuiltinModule("node:url");
			const filename = renamed(import.meta.url);
		`,
		outdent`
			import { fileURLToPath as renamed } from "node:url";
			const filename = renamed(import.meta.url);
		`,
		outdent`
			const path = process.getBuiltinModule("path");
			const { fileURLToPath } = process.getBuiltinModule("url");
			const filename = fileURLToPath(import.meta.url);
			const dirname = path.dirname(filename);
		`,
		outdent`
			const filename = process.getBuiltinModule("node:url").fileURLToPath(import.meta.url);
			const dirname = process.getBuiltinModule("node:path").dirname(filename);
		`,

		// A comment inside the call is preserved by not fixing
		outdent`
			import {fileURLToPath} from 'node:url';
			const filename = fileURLToPath(/* comment */ import.meta.url);
		`,
		outdent`
			import {dirname} from 'node:path';
			const directory = dirname(import.meta.filename /* comment */);
		`,

		outdent`
			import {fileURLToPath} from 'node:url';
			if (process.argv[1] === fileURLToPath(import.meta.url)) {
				main();
			}
		`,
		outdent`
			import {resolve} from 'node:path';
			import {pathToFileURL} from 'node:url';
			if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
				main();
			}
		`,
		outdent`
			import process from 'node:process';
			import {pathToFileURL} from 'node:url';
			if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && enabled) {
				main();
			}
		`,
		'if (import.meta.filename === process.argv[1]) { main(); }',
		'import url from "url"; if (enabled && url.pathToFileURL(process.argv[1]).href === import.meta.url) { main(); }',
		'import {fileURLToPath as convert} from "url"; if (convert(new URL(import.meta.url)) === process.argv[1]) { main(); }',
		'if (process.argv[1] && /* keep */ import.meta.filename === process.argv[1]) { main(); }',
		{
			code: outdent`
				import {resolve as absolute} from 'path';
				import * as url from 'node:url';
				if (process.argv[\`1\`] && url.pathToFileURL(absolute(process.argv['1']))['href'] === import.meta[\`url\`]) {
					main();
				}
			`,
			languageOptions: {parser: parsers.typescript},
		},
		'const isMain = process.argv[1] === import.meta.filename;',
		'import {fileURLToPath} from "node:url"; if (process.argv[1] !== fileURLToPath(import.meta.url)) { throw new Error(); }',
		'if (process.argv[1] && import.meta.filename !== process.argv[1]) { imported(); }',
		'import path from "node:path"; if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) { main(); }',
		'import {pathToFileURL} from "node:url"; if (import.meta.url === pathToFileURL(process.argv[1]).toString()) { main(); }',
		'if (import.meta.url === `file://${process.argv[1]}`) { main(); }', // eslint-disable-line no-template-curly-in-string
		'if ("file://" + process.argv[1] === import.meta.url) { main(); }',
		'if (new URL(import.meta.url).pathname === process.argv[1]) { main(); }',
		'const filename = import.meta.filename; if (filename === process.argv[1]) { main(); }',
		'import {argv as argumentsList} from "node:process"; if (argumentsList[1] === import.meta.filename) { main(); }',
		{
			code: 'import {pathToFileURL} from "url"; if (import.meta.url === pathToFileURL(process.argv[1]!).href) { main(); }',
			languageOptions: {parser: parsers.typescript},
		},
		'import {pathToFileURL} from "node:url"; if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) { main(); }',
		'import {resolve} from "node:path"; if (import.meta.filename === resolve(process.argv[1] || ``)) { main(); }',
		'import {realpathSync} from "node:fs"; import {fileURLToPath} from "node:url"; if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) { main(); }',
		'import {pathToFileURL} from "url"; const script = process.argv[1]; if (script && import.meta.url === pathToFileURL(script).href) { main(); }',
		'function isMain() {return(process.argv[1]) === import.meta.filename;}',
		'const isMain = () => import.meta.filename === process.argv[1];',
		'const {argv} = process; if (argv[1] === import.meta.filename || force) { main(); }',
		'const script = process.argv[1] ?? ""; if (script === import.meta.filename) { main(); }',
		{
			code: 'import {pathToFileURL} from "node:url"; const script = process.argv[1]; if (import.meta.url === pathToFileURL(script!).href) { main(); }',
			languageOptions: {parser: parsers.typescript},
		},
		outdent`
			import {dirname} from 'node:path';
			import {fileURLToPath} from 'node:url';
			const filename = fileURLToPath(import.meta.url);
			const directory = dirname(filename);
			if (options.main && filename === process.argv[1]) {
				main();
			}
		`,
		'import {resolve} from "node:path"; if (import.meta.url === `file://${resolve(process.argv[1])}`) { main(); }', // eslint-disable-line no-template-curly-in-string
		'import path from "node:path"; if (process.argv[1] && import.meta.url === new URL("file://" + path.resolve(process.argv[1])).href) { main(); }',
		'function isMain() { return new URL("file://" + process.argv[1]).toString() === import.meta.url; }',
		'import {resolve} from "node:path"; const entry = resolve(process.argv[1]); if (entry === import.meta.filename) { main(); }',
		'import {pathToFileURL} from "node:url"; const entry = pathToFileURL(process.argv[1]).href; if (import.meta.url === entry) { main(); }',
		outdent`
			import {resolve} from 'node:path';
			import {pathToFileURL} from 'node:url';
			const entry = resolve(process.argv[1]);
			if (import.meta.url === pathToFileURL(entry).href) {
				main();
			}
		`,
		'function isMain() { const status = () => import.meta.main; return import.meta.filename === process.argv[1]; }',
	],
});
