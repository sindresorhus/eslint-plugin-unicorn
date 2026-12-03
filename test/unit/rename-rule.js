import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {
	getRenamableRules,
	replaceRuleId,
} from '../../scripts/rename-rule.js';

test('only source rules with hyphens are offered for renaming', t => {
	const renamableRules = getRenamableRules();
	t.assert.strictEqual(renamableRules.includes('indent'), false);
	t.assert.strictEqual(renamableRules.includes('prefer-array-flat'), true);
	t.assert.strictEqual(renamableRules.includes('prefer-path2d'), true);
	t.assert.strictEqual(renamableRules.includes('no-unused-array-method-return'), false);
});

test('renames against live files and regenerates the index in order', async t => {
	const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'unicorn-rename-rule-'));
	t.after(() => fs.rm(directory, {recursive: true, force: true}));
	const root = pathToFileURL(`${directory}/`);
	const resolve = file => new URL(file, root);
	await Promise.all(['rules/', 'docs/rules/', 'test/snapshots/', 'scripts/', 'configs/'].map(directory => fs.mkdir(resolve(directory), {recursive: true})));
	const packageDirectory = fileURLToPath(new URL('../../node_modules/', import.meta.url));
	await fs.symlink(packageDirectory, resolve('node_modules'), 'junction');

	const pluginUrl = new URL('../../create-plugin.js', import.meta.url).href;
	const files = {
		'package.json': '{"type":"module"}',
		'create-plugin.js': `export {default} from ${JSON.stringify(pluginUrl)};`,
		'configs/core-rule-replacements.js': 'export default {\n\t\'example-rule\': \'example-rule\',\n\t\'unchanged-rule\': \'unchanged-rule\',\n};\n',
		'eslint.config.js': 'export {default} from "./rules/example-rule.js";',
		'eslint.dogfooding.config.js': 'export default ["unicorn/example-rule", "rules/example-rule.js"];',
		'readme.md': '| [alpha-rule](docs/rules/alpha-rule.md) | Alpha |\n| [example-rule](docs/rules/example-rule.md) | Example |\n',
		'rules/alpha-rule.js': 'export default "alpha-rule";',
		'rules/example-rule.js': 'export default "example-rule";',
		'docs/rules/example-rule.md': '# example-rule',
		'test/example-rule.js': 'import rule from "../rules/example-rule.js";',
		'test/snapshots/example-rule.js.snapshot': 'example-rule',
		'test/colliding-rule.js': 'collision',
	};
	await Promise.all([
		...Object.entries(files).map(([file, content]) => fs.writeFile(resolve(file), content)),
		...['rename-rule.js', 'rule-files.js', 'rules-index.js'].map(file => fs.copyFile(new URL(`../../scripts/${file}`, import.meta.url), resolve(`scripts/${file}`))),
	]);

	const {renameRule} = await import(resolve('scripts/rename-rule.js'));
	for (const [destination, message] of [
		['index', /reserved rule name/u],
		['no-unused-array-method-return', /reserved rule name/u],
		['colliding-rule', /already exists/u],
		['../escape', /Invalid rule name/u],
	]) {
		// eslint-disable-next-line no-await-in-loop
		await t.assert.rejects(renameRule('example-rule', destination), {message});
	}

	const unchangedFiles = await Promise.all(Object.keys(files).map(file => fs.readFile(resolve(file), 'utf8')));
	t.assert.deepStrictEqual(unchangedFiles, Object.values(files));
	await renameRule('example-rule', 'first-rule');
	await renameRule('first-rule', 'another-rule2');
	await t.assert.rejects(renameRule('first-rule', 'missing-rule'), {message: 'Invalid rule name.'});
	t.assert.strictEqual(await fs.readFile(resolve('rules/index.js'), 'utf8'), [
		'// Generated file, DO NOT edit',
		'',
		'export {default as \'alpha-rule\'} from \'./alpha-rule.js\';',
		'export {default as \'another-rule2\'} from \'./another-rule2.js\';',
		'',
	].join('\n'));
	t.assert.strictEqual(await fs.readFile(resolve('test/another-rule2.js'), 'utf8'), 'import rule from "../rules/another-rule2.js";');
	t.assert.strictEqual(await fs.readFile(resolve('docs/rules/another-rule2.md'), 'utf8'), '# another-rule2');
	t.assert.strictEqual(await fs.readFile(resolve('test/snapshots/another-rule2.js.snapshot'), 'utf8'), 'another-rule2');
	const {default: configuredRule} = await import(resolve('eslint.config.js'));
	t.assert.strictEqual(configuredRule, 'another-rule2');
	const {default: dogfoodingConfig} = await import(resolve('eslint.dogfooding.config.js'));
	t.assert.deepStrictEqual(dogfoodingConfig, ['unicorn/another-rule2', 'rules/another-rule2.js']);
	const {default: coreRuleReplacements} = await import(resolve('configs/core-rule-replacements.js'));
	t.assert.deepStrictEqual(coreRuleReplacements, {'example-rule': 'another-rule2', 'unchanged-rule': 'unchanged-rule'});
	t.assert.match(await fs.readFile(resolve('readme.md'), 'utf8'), /docs\/rules\/another-rule2\.md/u);
});

test('replaceRuleId only rewrites complete rule IDs', t => {
	const input = [
		'const MESSAGE_ID = \'prefer-array-flat\';',
		'\'unicorn/prefer-array-flat\'',
		'./docs/rules/prefer-array-flat.md',
		'prefer-array-flat-map',
		'no-prefer-array-flat',
	].join('\n');

	t.assert.strictEqual(
		replaceRuleId(input, 'prefer-array-flat', 'renamed-rule'),
		[
			'const MESSAGE_ID = \'renamed-rule\';',
			'\'unicorn/renamed-rule\'',
			'./docs/rules/renamed-rule.md',
			'prefer-array-flat-map',
			'no-prefer-array-flat',
		].join('\n'),
	);
});
