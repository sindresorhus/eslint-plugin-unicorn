import test from 'node:test';
import {canRegExpMatchEmpty, getSingleRegExpValue, parseRegExp} from '../../rules/shared/regexp-ast.js';

test('parses supported features and declines unsupported syntax', t => {
	t.assert.strictEqual(parseRegExp(String.raw`\p{L}`, 'u')?.type, 'unicodePropertyEscape');
	t.assert.strictEqual(parseRegExp(String.raw`[\p{L}&&[a]]`, 'v')?.type, 'characterClass');
	t.assert.strictEqual(parseRegExp('(?<letter>a)', '')?.type, 'group');
	t.assert.strictEqual(parseRegExp('(?<=a)', '')?.type, 'group');
	t.assert.strictEqual(parseRegExp('(?i:a)', ''), undefined);
	t.assert.strictEqual(parseRegExp('(', ''), undefined);
});

test('identifies a single character without accepting a negated class', t => {
	const positiveClass = parseRegExp(String.raw`[\u0061]`, 'g');
	const negatedClass = parseRegExp('[^a]', 'g');
	t.assert.ok(positiveClass);
	t.assert.ok(negatedClass);
	t.assert.strictEqual(getSingleRegExpValue(positiveClass)?.codePoint, 97);
	t.assert.strictEqual(getSingleRegExpValue(negatedClass), undefined);
});

test('can treat every Unicode class string as a possible empty match', t => {
	const nonEmptyStrings = parseRegExp(String.raw`[\q{ab|cd}]`, 'v');
	t.assert.ok(nonEmptyStrings);
	t.assert.strictEqual(canRegExpMatchEmpty(nonEmptyStrings), false);
	t.assert.strictEqual(canRegExpMatchEmpty(nonEmptyStrings, {assumeClassStringsCanMatchEmpty: true}), true);
});
