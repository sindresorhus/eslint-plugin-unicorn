import {execFileSync} from 'node:child_process';
import module from 'node:module';
import test from 'node:test';

// eslint-disable-next-line node-test/no-skip-test -- Module loading hooks were added after the minimum supported Node.js version.
test('rule tests load only the requested rule and language plugins', {skip: !module.registerHooks && 'Module loading hooks require Node.js 22.15 or later'}, t => {
	const script = `
		import {registerHooks} from 'node:module';

		const loadedModules = new Set();
		registerHooks({
			load(url, context, nextLoad) {
				loadedModules.add(url);
				return nextLoad(url, context);
			},
		});

		const {getTester, languages} = await import('./test/utils/test.js');
		const {rule} = getTester(import.meta, 'prefer-node-protocol');
		const ruleDirectory = new URL('./rules/', import.meta.url).href;
		const ruleFiles = [...loadedModules]
			.filter(url => url.startsWith(ruleDirectory))
			.map(url => url.slice(ruleDirectory.length))
			.filter(filename => !filename.includes('/'));
		const hasPlugin = name => [...loadedModules].some(url => url.includes('/node_modules/' + name + '/'));
		const htmlBefore = hasPlugin('@html-eslint/eslint-plugin');
		const {html} = languages.html.plugins;
		console.log(JSON.stringify({
			ruleFiles,
			hasFix: rule.meta.fixable === 'code',
			htmlBefore,
			htmlAfter: Boolean(html.languages.html) && hasPlugin('@html-eslint/eslint-plugin'),
			hasYaml: hasPlugin('eslint-plugin-yml'),
		}));
	`;
	const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
		cwd: new URL('../../', import.meta.url),
		encoding: 'utf8',
	});
	t.assert.deepStrictEqual(JSON.parse(output.split('\n', 1)[0]), {
		ruleFiles: ['prefer-node-protocol.js'],
		hasFix: true,
		htmlBefore: false,
		htmlAfter: true,
		hasYaml: false,
	});
});
