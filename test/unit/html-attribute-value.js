import test from 'node:test';
import {Linter} from 'eslint';
import {getRawHtmlAttributeValue, unquotedHtmlAttributeTokenPattern} from '../../rules/shared/html-attribute-value.js';
import languages from '../utils/languages.js';

test('reads static HTML attributes and preserves their source ranges', t => {
	const code = '<a quoted="a&amp;b\r\nc" bare=assets/image.png></a>\n<a empty="" boolean dynamic="[[value]]" malformed=value`suffix></a>';
	const values = new Map();
	const linter = new Linter();
	const {language, plugins} = languages.html;
	const messages = linter.verify(code, {
		language,
		languageOptions: {templateEngineSyntax: {'[[': ']]'}},
		plugins: {
			...plugins,
			test: {
				rules: {
					inspect: {
						create: context => ({
							Attribute(node) {
								values.set(node.key.value, getRawHtmlAttributeValue(node, context));
								if (node.key.value === 'malformed') {
									values.set('whole-token', getRawHtmlAttributeValue(node, context, unquotedHtmlAttributeTokenPattern));
								}
							},
						}),
					},
				},
			},
		},
		rules: {'test/inspect': 'error'},
	});

	t.assert.deepStrictEqual(messages, []);
	t.assert.deepStrictEqual([...values].map(([name, result]) => [name, result?.value]), [
		['quoted', 'a&amp;b\r\nc'],
		['bare', 'assets/image.png'],
		['empty', ''],
		['boolean', undefined],
		['dynamic', undefined],
		['malformed', 'value'],
		['whole-token', 'value`suffix'],
	]);
	for (const result of values.values()) {
		if (result) {
			t.assert.strictEqual(code.slice(...result.valueRange), result.value);
		}
	}
});
