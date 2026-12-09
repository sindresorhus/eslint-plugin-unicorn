import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import module from 'node:module';
import test from 'node:test';
import sourcePlugin from '../../index.js';
import * as rawRules from '../../rules/index.js';
import toEslintRule from '../../rules/rule/to-eslint-rule.js';

await import('../../scripts/build-distribution.js');
const {default: plugin} = await import('../../dist/index.js');

test('the rule index exports every rule file', t => {
	const ruleNames = fs.readdirSync(new URL('../../rules/', import.meta.url), {withFileTypes: true})
		.filter(file => file.isFile() && file.name.endsWith('.js') && file.name !== 'index.js')
		.map(file => file.name.slice(0, -3));
	t.assert.deepStrictEqual(new Set(Object.keys(rawRules)), new Set(ruleNames));
});

// eslint-disable-next-line node-test/no-skip-test -- Module loading hooks were added after the minimum supported Node.js version.
test('importing the plugin and validating presets leaves unused rule implementations unloaded', {skip: !module.registerHooks && 'Module loading hooks require Node.js 22.15 or later'}, t => {
	const script = `
		import assert from 'node:assert/strict';
		import {registerHooks, createRequire} from 'node:module';

		const ruleDirectory = new URL('./rules/', import.meta.url).href;
		const adapterUrl = new URL('rule/to-eslint-create.js', ruleDirectory).href;
		const vueAdapterUrl = adapterUrl + '?vue';
		const vueWrapperUrl = new URL('utils/rule.js', ruleDirectory).href;
		const loadedRules = [];
		const loadedModules = new Set();
		registerHooks({
			resolve(specifier, context, nextResolve) {
				const result = nextResolve(specifier, context);
				// Simulate a loader that evaluates the Vue wrapper's adapter separately.
				if (result.url === adapterUrl && context.parentURL === vueWrapperUrl) {
					return {...result, url: vueAdapterUrl};
				}
				return result;
			},
			load(url, context, nextLoad) {
				loadedModules.add(url);
				if (url.startsWith(ruleDirectory) && !url.slice(ruleDirectory.length).includes('/') && !url.endsWith('/index.js')) {
					loadedRules.push(url.slice(ruleDirectory.length));
				}

				return nextLoad(url, context);
			},
		});

		const require = createRequire(import.meta.url);
		const plugin = require('eslint-plugin-unicorn').default;
		const {ESLint, Linter} = require('eslint');
		const eslint = new ESLint({overrideConfigFile: true, overrideConfig: plugin.configs.recommended});
		await eslint.calculateConfigForFile('fixture.js');
		const eagerRules = ['expiring-todo-comments.js', 'id-match.js', 'logical-assignment-operators.js', 'operator-assignment.js'];
		assert.deepEqual(loadedRules.toSorted(), eagerRules.toSorted());

		const linter = new Linter();
		const config = {plugins: {unicorn: plugin}, rules: {'unicorn/prefer-node-protocol': 'error'}};
		for (const filename of ['first.js', 'second.js']) {
			const result = linter.verifyAndFix('import fs from "fs";', config, {filename});
			assert.equal(result.output, 'import fs from "node:fs";');
			assert.deepEqual(result.messages, []);
		}

		const identifierConfig = {plugins: {unicorn: plugin}, rules: {'unicorn/id-match': ['error', '^[a-z]+$']}};
		const messages = linter.verify('let fooBar;', identifierConfig);
		assert.equal(messages.length, 1);
		assert.equal(messages[0].ruleId, 'unicorn/id-match');
		for (const filename of ['utils/index.js', 'shared/css-identifiers.js', 'shared/html-identifiers.js']) {
			assert.equal(loadedModules.has(new URL(filename, ruleDirectory).href), false, filename + ' should remain unloaded');
		}
		assert.equal([...loadedModules].some(url => url.includes('/node_modules/@eslint/css-tree/')), false);

		const vueResult = linter.verifyAndFix('<template><div>{{ list.indexOf(value) !== -1 }}</div></template>', {
			files: ['**/*.vue'],
			languageOptions: {parser: require('vue-eslint-parser')},
			plugins: {unicorn: plugin},
			rules: {'unicorn/prefer-includes': 'error'},
		}, {filename: 'fixture.vue'});
		assert.equal(vueResult.output, '<template><div>{{ list.includes(value) }}</div></template>');
		assert.deepEqual(vueResult.messages, []);
		assert.equal(loadedModules.has(adapterUrl), true);
		assert.equal(loadedModules.has(vueAdapterUrl), true);

		console.log(JSON.stringify(loadedRules.toSorted()));
	`;
	const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {cwd: new URL('../../', import.meta.url), encoding: 'utf8'});
	const expectedRules = [
		'expiring-todo-comments.js',
		'id-match.js',
		'logical-assignment-operators.js',
		'operator-assignment.js',
		'prefer-includes.js',
		'prefer-node-protocol.js',
	].toSorted((first, second) => first.localeCompare(second));
	t.assert.deepStrictEqual(JSON.parse(output), expectedRules);
});

test('published rule metadata matches the source', async t => {
	await Promise.all(Object.keys(rawRules).map(async ruleName => {
		const {default: rule} = await import(new URL(`../../rules/${ruleName}.js`, import.meta.url));
		t.assert.deepStrictEqual(plugin.rules[ruleName].meta, toEslintRule(ruleName, rule).meta, ruleName);
	}));
});

test('published presets match the source and reference the published plugin', t => {
	t.assert.deepStrictEqual(Object.keys(plugin.rules), Object.keys(sourcePlugin.rules));
	t.assert.deepStrictEqual(Object.keys(plugin.configs), Object.keys(sourcePlugin.configs));
	for (const [name, config] of Object.entries(plugin.configs)) {
		const {plugins, ...settings} = config;
		const {plugins: sourcePlugins, ...sourceSettings} = sourcePlugin.configs[name];
		t.assert.deepStrictEqual(settings, sourceSettings, name);
		t.assert.strictEqual(plugins.unicorn, plugin, name);
	}
});
