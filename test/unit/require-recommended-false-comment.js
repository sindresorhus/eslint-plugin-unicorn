import test from 'node:test';
import {Linter} from 'eslint';
import rule from '../../scripts/internal-rules/require-recommended-false-comment.js';

const ruleId = 'internal/require-recommended-false-comment';
const config = {
	plugins: {internal: {rules: {'require-recommended-false-comment': rule}}},
	rules: {[ruleId]: 'error'},
};

const verify = code => new Linter().verify(code, config).filter(message => message.ruleId).map(message => message.ruleId);
const wrap = recommended => `const config = {meta: {docs: {description: 'Foo.', ${recommended}}}};`;
const wrapMultiline = recommended => `const config = {\n\tmeta: {\n\t\tdocs: {\n\t\t\tdescription: 'Foo.',\n\t\t\t${recommended}\n\t\t},\n\t},\n};`;

test('reports `recommended: false` without a comment', t => {
	t.assert.deepStrictEqual(verify(wrap('recommended: false')), [ruleId]);
	t.assert.deepStrictEqual(verify(wrapMultiline('recommended: false,')), [ruleId]);
});

test('reports empty and directive comments', t => {
	t.assert.deepStrictEqual(verify(wrapMultiline('//\nrecommended: false,')), [ruleId]);
	t.assert.deepStrictEqual(verify(wrapMultiline('/* */\nrecommended: false,')), [ruleId]);
	t.assert.deepStrictEqual(verify(wrapMultiline('// eslint-disable-next-line no-unused-vars\nrecommended: false,')), [ruleId]);
});

test('accepts `recommended: false` with an explanatory comment', t => {
	t.assert.deepStrictEqual(verify(wrapMultiline('// Too opinionated.\nrecommended: false,')), []);
	t.assert.deepStrictEqual(verify(wrapMultiline('/* Too opinionated. */\nrecommended: false,')), []);
	t.assert.deepStrictEqual(verify(wrapMultiline('// Too opinionated.\n// See https://example.com.\nrecommended: false,')), []);
});

test('ignores other values and other locations', t => {
	t.assert.deepStrictEqual(verify(wrapMultiline('recommended: true,')), []);
	t.assert.deepStrictEqual(verify(wrapMultiline('recommended: \'unopinionated\',')), []);
	t.assert.deepStrictEqual(verify('const config = {recommended: false};'), []);
	t.assert.deepStrictEqual(verify('const config = {meta: {recommended: false}};'), []);
});
