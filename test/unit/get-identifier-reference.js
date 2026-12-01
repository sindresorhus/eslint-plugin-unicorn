import test from 'node:test';
import {getIdentifierReference} from '../../rules/utils/scope.js';

test('resolves many references in a scope without repeatedly scanning it', t => {
	const identifiers = Array.from({length: 100}, () => ({}));
	let identifierReads = 0;
	const references = identifiers.map(identifier => ({
		get identifier() {
			identifierReads++;
			return identifier;
		},
	}));
	const scope = {references: [], upper: {references}};

	for (const [index, identifier] of identifiers.entries()) {
		t.assert.strictEqual(getIdentifierReference(identifier, scope), references[index]);
	}

	t.assert.strictEqual(getIdentifierReference({}, scope), undefined);
	t.assert.ok(identifierReads <= 2 * references.length, `Read ${identifierReads} identifiers.`);
});

test('prefers the nearest scope and preserves the first reference in that scope', t => {
	const identifier = {};
	const reference = {identifier};
	const scope = {
		references: [reference, {identifier}],
		upper: {references: [{identifier}]},
	};

	t.assert.strictEqual(getIdentifierReference(identifier, scope), reference);
});
