import test from 'node:test';
import {Linter} from 'eslint';
import rule from '../../scripts/internal-rules/prefer-context-on.js';

const ruleId = 'internal/prefer-context-on';
const config = {
	plugins: {internal: {rules: {'prefer-context-on': rule}}},
	rules: {[ruleId]: 'error'},
};

test('reports a returned visitor without editing an unbraced branch', t => {
	const code = 'function create(context) { if (flag) return {Program: listener}; }';
	const result = new Linter().verifyAndFix(code, config);
	t.assert.strictEqual(result.output, code);
	t.assert.strictEqual(result.fixed, false);
	t.assert.deepStrictEqual(result.messages.map(message => message.ruleId), [ruleId]);
});

test('reports async visitor functions without changing them', t => {
	const code = 'const create = context => ({async Program() { await visit(); }});';
	const result = new Linter().verifyAndFix(code, config);
	t.assert.strictEqual(result.output, code);
	t.assert.strictEqual(result.fixed, false);
	t.assert.deepStrictEqual(result.messages.map(message => message.ruleId), [ruleId]);
});

test('only autofixes visitor objects that it can migrate completely', t => {
	const linter = new Linter();
	for (const code of [
		'const create = context => ({Identifier: onIdentifier, ...otherVisitors});',
		'const create = context => ({Identifier: onIdentifier, Program});',
		'function create(context) { return {Identifier: onIdentifier, ...otherVisitors}; }',
		'const create = context => ({[selector]: listener});',
		'const create = context => ({Program: first, "Program": second});',
		'const create = renamedContext => ({Program: listener});',
		'const create = context => ({get Identifier() { return listener; }});',
	]) {
		const result = linter.verifyAndFix(code, config);
		t.assert.strictEqual(result.output, code);
		t.assert.strictEqual(result.fixed, false);
		t.assert.deepStrictEqual(result.messages.map(message => message.ruleId), [ruleId]);
	}

	const result = linter.verifyAndFix('const create = context => ({Identifier: onIdentifier});', config);
	t.assert.strictEqual(result.fixed, true);
	t.assert.match(result.output, /context\.on\('Identifier', +onIdentifier\);/u);
	t.assert.deepStrictEqual(result.messages, []);
});

test('withholds all fixes when one return cannot be migrated', t => {
	const code = 'function create(context) { if (flag) { return {Program: listener}; } return otherVisitors; }';
	const result = new Linter().verifyAndFix(code, config);
	t.assert.strictEqual(result.output, code);
	t.assert.strictEqual(result.fixed, false);
	t.assert.deepStrictEqual(result.messages.map(message => message.ruleId), [ruleId, ruleId]);
});

test('migrates all supported returns in one fix and leaves nested returns alone', t => {
	const code = 'function create(context) { if (flag) { return {Program() { return value; }}; } return {Identifier: listener}; }';
	const messages = new Linter().verify(code, config);
	t.assert.deepStrictEqual(messages.map(message => Boolean(message.fix)), [true, false]);
	t.assert.match(messages[0].fix.text, /context\.on\('Program',\s*function\(\) \{ return value; \}\);/u);
	t.assert.match(messages[0].fix.text, /context\.on\('Identifier',\s*listener\);/u);
});

test('keeps comments around and inside listener expressions when migrating a visitor', t => {
	const code = [
		'const create = context => ({',
		'\t/** Leading listener documentation. */',
		'\tIdentifier: /* Keep before expression. */ (/* Keep inside parentheses. */ listener),',
		'\tProgram: // Keep the visitor after this comment ending in */',
		'\t\tprogramListener,',
		'\t// Keep after listener.',
		'});',
	].join('\n');
	const result = new Linter().verifyAndFix(code, config);
	t.assert.strictEqual(result.fixed, true);
	t.assert.deepStrictEqual(result.messages, []);
	for (const comment of ['/** Leading listener documentation. */', '/* Keep before expression. */', '/* Keep inside parentheses. */', '// Keep after listener.']) {
		t.assert.ok(result.output.includes(comment), `Missing ${comment}`);
	}

	t.assert.match(result.output, /context\.on\('Identifier', .*\(\/\* Keep inside parentheses\. \*\/ listener\)\);/su);
	t.assert.match(result.output, /ending in \*\/\s*\n\s*context\.on\('Program',\s*programListener\);/u);
});

test('migrates parenthesized visitor objects without dropping surrounding comments', t => {
	const linter = new Linter();
	for (const code of [
		'function create(context) { return ((/* before */ {Program: listener} /* after */)); }',
		'const create = context => ((/* before */ {Program: listener} /* after */));',
	]) {
		const result = linter.verifyAndFix(code, config);
		t.assert.strictEqual(result.fixed, true);
		t.assert.deepStrictEqual(result.messages, []);
		t.assert.match(result.output, /context\.on\('Program', +listener\);/u);
		t.assert.ok(result.output.includes('/* before */'));
		t.assert.ok(result.output.includes('/* after */'));
	}
});
