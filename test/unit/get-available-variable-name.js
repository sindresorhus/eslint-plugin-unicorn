import test from 'node:test';
import {getAvailableVariableName} from '../../rules/utils/index.js';

test('checks unresolved names once across repeated lookups in the same scope', t => {
	const names = Array.from({length: 100}, (_, index) => `isReady${index}`);
	let identifierReads = 0;
	const through = names.map(name => ({
		get identifier() {
			identifierReads++;
			return {name};
		},
	}));
	const scope = {set: new Map(), through};

	for (const name of names) {
		t.assert.strictEqual(getAvailableVariableName(name, [scope]), `${name}_`);
	}

	t.assert.ok(identifierReads <= 2 * through.length, `Read ${identifierReads} identifiers.`);
});

test('avoids unresolved names in each given scope', t => {
	const first = {set: new Map(), through: [{identifier: {name: 'isReady'}}]};
	const second = {set: new Map(), through: [{identifier: {name: 'isReady_'}}]};

	t.assert.strictEqual(getAvailableVariableName('isReady', [first, second]), 'isReady__');
	t.assert.strictEqual(getAvailableVariableName('isReady', [second]), 'isReady');
});
