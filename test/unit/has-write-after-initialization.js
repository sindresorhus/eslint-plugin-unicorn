import test from 'node:test';
import {Linter} from 'eslint';
import {hasWriteAfterInitialization} from '../../rules/utils/index.js';
import {typescriptEslintParser} from '../../scripts/parsers.js';

test('distinguishes declaration initialization from writes to existing bindings', t => {
	const code = 'const stable = 1; let assigned; assigned = 2; let updated = 3; updated++; let nested = 4; function update(parameter = 5) { nested = parameter; }';
	for (const languageOptions of [{}, {parser: typescriptEslintParser}]) {
		const linter = new Linter();
		t.assert.deepStrictEqual(linter.verify(code, {languageOptions}), []);
		const {scopes} = linter.getSourceCode().scopeManager;
		const moduleVariables = scopes.find(scope => scope.type === 'module').set;
		const functionVariables = scopes.find(scope => scope.type === 'function').set;

		t.assert.strictEqual(hasWriteAfterInitialization(moduleVariables.get('stable')), false);
		t.assert.strictEqual(hasWriteAfterInitialization(moduleVariables.get('assigned')), true);
		t.assert.strictEqual(hasWriteAfterInitialization(moduleVariables.get('updated')), true);
		t.assert.strictEqual(hasWriteAfterInitialization(moduleVariables.get('nested')), true);
		t.assert.strictEqual(hasWriteAfterInitialization(functionVariables.get('parameter')), false);
		t.assert.strictEqual(hasWriteAfterInitialization(null), false);
		t.assert.strictEqual(hasWriteAfterInitialization(undefined), false);
	}
});
