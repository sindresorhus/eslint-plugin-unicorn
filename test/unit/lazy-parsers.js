import {createRequire} from 'node:module';
import test from 'node:test';

const loadModule = createRequire(import.meta.url);

test('parser packages load only when needed', async t => {
	const parsers = await import('../../scripts/parsers.js');
	const fixtures = [
		['typescriptEslintParser', '@typescript-eslint/parser', 'const value: number = 1;'],
		['vueEslintParser', 'vue-eslint-parser', '<template>{{ value }}</template>'],
		['htmlEslintParser', '@html-eslint/parser', '<p>text</p>'],
		['svelteEslintParser', 'svelte-eslint-parser', '<p>{value}</p>'],
	];

	for (const [, packageName] of fixtures) {
		t.assert.ok(!Object.hasOwn(loadModule.cache, loadModule.resolve(packageName)), packageName);
	}

	for (const [exportName, packageName, code] of fixtures) {
		const parser = parsers[exportName];
		const {ast} = parser.parseForESLint(code, {range: true, loc: true, ecmaVersion: 'latest'});
		t.assert.strictEqual(ast.type, 'Program');
		t.assert.ok(parser.meta?.name);
		t.assert.ok(Object.hasOwn(loadModule.cache, loadModule.resolve(packageName)));
	}
});
