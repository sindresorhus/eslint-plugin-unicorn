import fs from 'node:fs';
import createPlugin from '../create-plugin.js';

const deprecatedRules = createPlugin({}).rules;

export const resolveProjectFile = file => new URL(`../${file}`, import.meta.url);

export const getRuleFiles = ruleId => ({
	documentation: `docs/rules/${ruleId}.md`,
	source: `rules/${ruleId}.js`,
	test: `test/${ruleId}.js`,
	snapshot: `test/snapshots/${ruleId}.js.snapshot`,
});

export const isValidRuleId = ruleId => typeof ruleId === 'string' && /^[a-z][\d\-a-z]*$/.test(ruleId);

export const isReservedRuleId = ruleId => ruleId === 'index' || Object.hasOwn(deprecatedRules, ruleId);

export function assertRuleIdAvailable(ruleId) {
	if (isReservedRuleId(ruleId)) {
		throw new Error(`“${ruleId}” is a reserved rule name.`);
	}

	for (const file of Object.values(getRuleFiles(ruleId))) {
		if (fs.lstatSync(resolveProjectFile(file), {throwIfNoEntry: false})) {
			throw new Error(`“${file}” already exists.`);
		}
	}
}
