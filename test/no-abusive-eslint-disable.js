import test from 'node:test';
import {Linter} from 'eslint';
import css from '@eslint/css';
import markdown from '@eslint/markdown';
import toml from 'eslint-plugin-toml';
import outdent from 'outdent';
import unicorn from '../index.js';
import {getTester, languages} from './utils/test.js';

const {test: ruleTest} = getTester(import.meta);

ruleTest({
	testerOptions: {
		plugins: Object.fromEntries([
			['plugin-name', 'rule-name'],
			['@scope/plugin', 'rule-name'],
			['@scope', 'rule-name'],
		].map(([pluginName, ruleName]) => [pluginName, {rules: {[ruleName]: {}}}])),
	},
	valid: [
		'eval();',
		'eval(); // eslint-disable-line no-eval',
		'eval(); // eslint-disable-line no-eval, no-console',
		'eval(); //eslint-disable-line no-eval',
		'eval(); //     eslint-disable-line no-eval',
		'eval(); //\teslint-disable-line no-eval',
		'eval(); /* eslint-disable-line no-eval */',
		'eval(); // eslint-disable-line plugin-name/rule-name',
		'eval(); // eslint-disable-line @scope/plugin/rule-name',
		'eval(); // eslint-disable-line no-eval, @scope/plugin/rule-name',
		'eval(); // eslint-disable-line @scope/rule-name',
		'eval(); // eslint-disable-line no-eval, @scope/rule-name',
		'eval(); // eslint-line-disable',
		'eval(); // some comment',
		'/* eslint-disable no-eval */',
		// Add `rule-to-test/` to `no-abusive-eslint-disable`
		// Because `RuleTester` add this prefix
		// https://github.com/eslint/eslint/blob/ecd0ede7fd2ccbb4c0daf0e4732e97ea0f49db1b/lib/rule-tester/rule-tester.js#L554
		outdent`
			/* eslint-disable rule-to-test/no-abusive-eslint-disable */
			eval(); // eslint-disable-line
		`,
		outdent`
			foo();
			// eslint-disable-line no-eval
			eval();
		`,
		outdent`
			foo();
			/* eslint-disable no-eval */
			eval();
		`,
		outdent`
			foo();
			/* eslint-disable-next-line no-eval */
			eval();
		`,
		outdent`
			foo();
			/* eslint-enable */
		`,
		outdent`
			foo();
			/* eslint-enable no-eval */
		`,
		outdent`
			foo();
			/* eslint no-unused-vars: error */
		`,
		outdent`
			/* global foo */
			foo();
		`,
		outdent`
			// eslint-disables: This file is a polyfill, it is meant to abstract away rules
			const x = ''
		`,
	],
	invalid: [],
});

ruleTest.snapshot({
	valid: [],
	invalid: [
		'eval(); // eslint-disable-line',
		outdent`
			foo();
			eval(); // eslint-disable-line
		`,
		'/* eslint-disable */',
		outdent`
			// Test
			/* eslint-disable */
			eval();
		`,
		outdent`
			foo();
			/* eslint-disable */
			eval();
		`,
		outdent`
			foo();
				/* eslint-disable-next-line */
					eval();
		`,
		outdent`
			// eslint-disable-next-line
			eval();
		`,
		outdent`
			// eslint-disable-next-line -- reason
			eval();
		`,
		outdent`
			// eslint-disable-next-line no-eval
			eval();
			// eslint-disable-next-line
			eval();
		`,
	],
});

ruleTest.snapshot({
	valid: [
		'# eslint-disable rule-to-test/no-abusive-eslint-disable\nvalue: 1',
		'/* eslint-disable rule-to-test/no-abusive-eslint-disable */\nvalue: 1',
		'# eslint-disable-next-line rule-to-test/no-abusive-eslint-disable\nvalue: 1',
		'value: 1 /* eslint-disable-line rule-to-test/no-abusive-eslint-disable */',
		'value: "# eslint-disable"',
		'value: "/* eslint-disable */"',
	].map(code => ({code, language: languages.soml})),
	invalid: [
		'# eslint-disable\nvalue: 1',
		'/* eslint-disable */\nvalue: 1',
		'# eslint-disable-next-line -- reason\nvalue: 1',
		'value: 1 /* eslint-disable-line */',
	].map(code => ({code, language: languages.soml})),
});

test('reports abusive `eslint-disable` in non-JavaScript files', t => {
	const linter = new Linter({configType: 'flat'});

	const languageCases = [
		{
			language: 'toml/toml', plugin: toml, filename: 'a.toml', abusive: '# eslint-disable\na = 1', scoped: '# eslint-disable unicorn/prefer-https\nurl = "https://example.com"',
		},
		{
			language: 'css/css', plugin: css, filename: 'a.css', abusive: '/* eslint-disable */\n.a { color: red; }', scoped: '/* eslint-disable css/no-empty-blocks */\n.a {}',
		},
		{
			language: 'markdown/gfm', plugin: markdown, filename: 'a.md', abusive: '<!-- eslint-disable -->\n# Title', scoped: '<!-- eslint-disable markdown/no-empty-links -->\n[]()',
		},
	];

	for (const {language, plugin, filename, abusive, scoped} of languageCases) {
		const pluginName = language.split('/', 1)[0];
		const config = {
			files: ['**'],
			language,
			plugins: {[pluginName]: plugin, unicorn},
			rules: {'unicorn/no-abusive-eslint-disable': 'error'},
		};

		t.assert.deepStrictEqual(
			linter.verify(abusive, config, {filename}).filter(({ruleId}) => ruleId === 'unicorn/no-abusive-eslint-disable').map(({message}) => message),
			['Specify the rules you want to disable.'],
			`reports a bare eslint-disable in ${language}`,
		);

		t.assert.deepStrictEqual(
			linter.verify(scoped, config, {filename}).filter(({ruleId}) => ruleId === 'unicorn/no-abusive-eslint-disable').map(({message}) => message),
			[],
			`allows a scoped eslint-disable in ${language}`,
		);
	}
});

ruleTest({
	valid: [
		'/* eslint-disable , "no-eval", */\neval();',
		'eval(); // eslint-disable-line "", no-eval,',
	],
	invalid: [
		{code: '/* eslint-disable , */\neval();'},
		{code: '// eslint-disable-next-line "", \'\' -- Reason\neval();'},
		{code: 'eval(); // eslint-disable-line \'\''},
		{code: '# eslint-disable ,,\nvalue = 1', ...languages.toml},
		{code: '<!-- eslint-disable "" -->\n# Title', ...languages.markdown},
	].map(testCase => ({...testCase, errors: [{messageId: 'no-abusive-eslint-disable'}]})),
});
