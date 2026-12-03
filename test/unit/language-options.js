import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {mergeLanguageOptions, normalizeLanguageOptions} from '../utils/language-options.js';
import parsers from '../utils/parsers.js';

test('a case-level TypeScript parser keeps the configured project', t => {
	const directory = new URL('../fixtures/no-null/', import.meta.url);
	const {parser, parserOptions} = mergeLanguageOptions(
		{parserOptions: {project: ['tsconfig.json'], tsconfigRootDir: fileURLToPath(directory)}},
		normalizeLanguageOptions({parser: parsers.typescript}),
	);
	const {services} = parser.parseForESLint('export const value = 1;', {
		...parserOptions,
		filePath: fileURLToPath(new URL('index.ts', directory)),
	});
	t.assert.strictEqual(services.program?.getCompilerOptions().strict, true);
});
