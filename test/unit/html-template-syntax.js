import test from 'node:test';
import {getHtmlTemplateDelimiters} from '../../rules/shared/html-template-syntax.js';

test('reads opening delimiters from both HTML template syntax formats', t => {
	t.assert.deepStrictEqual(getHtmlTemplateDelimiters(), []);
	t.assert.deepStrictEqual(getHtmlTemplateDelimiters({'[[': ']]', '{{': '}}'}), ['[[', '{{']);
	t.assert.deepStrictEqual(getHtmlTemplateDelimiters([
		{open: '[[', close: ']]', isComment: true},
		{open: '{{', close: '}}'},
	]), ['[[', '{{']);
});
