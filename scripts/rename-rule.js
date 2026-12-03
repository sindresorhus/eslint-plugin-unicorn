#!/usr/bin/env node
import fs, {promises as fsAsync} from 'node:fs';
import process from 'node:process';
import {pathToFileURL} from 'node:url';
import enquirer from 'enquirer';
import spawn from 'nano-spawn';
import {
	assertRuleIdAvailable,
	getRuleFiles,
	isReservedRuleId,
	isValidRuleId,
	resolveProjectFile,
} from './rule-files.js';
import {getSourceRuleIds, writeRulesIndex} from './rules-index.js';

const getRenamableRules = () => getSourceRuleIds().filter(ruleId => ruleId.includes('-'));
const coreRuleReplacementsFile = 'configs/core-rule-replacements.js';

async function renameFile(source, target) {
	source = resolveProjectFile(source);
	target = resolveProjectFile(target);

	if (fs.existsSync(source)) {
		await fsAsync.rename(source, target);
	}
}

function replaceRuleId(text, from, to) {
	const pattern = new RegExp(String.raw`(?<![\w-])${from}(?![\w-])`, 'gu');
	return text.replaceAll(pattern, () => to);
}

async function renameRule(from, to) {
	if (!isValidRuleId(from) || !isValidRuleId(to) || !getSourceRuleIds().includes(from)) {
		throw new Error('Invalid rule name.');
	}

	if (!from.includes('-')) {
		throw new Error('Rules without hyphens must be renamed manually to avoid changing unrelated code.');
	}

	if (from === to) {
		return;
	}

	assertRuleIdAvailable(to);
	const targets = getRuleFiles(to);
	for (const [kind, source] of Object.entries(getRuleFiles(from))) {
		// eslint-disable-next-line no-await-in-loop
		await renameFile(source, targets[kind]);
	}

	const files = [
		'readme.md',
		'index.js',
		'create-plugin.js',
		coreRuleReplacementsFile,
		'eslint.config.js',
		'eslint.dogfooding.config.js',
		'scripts/build-distribution.js',
		'test/unit/lazy-rules.js',
		...Object.values(targets),
	];

	for (const filePath of files) {
		const file = resolveProjectFile(filePath);

		if (!fs.existsSync(file)) {
			continue;
		}

		// eslint-disable-next-line no-await-in-loop
		const text = await fsAsync.readFile(file, 'utf8');
		// Core rule IDs are external. Only rename their Unicorn replacements.
		const replacement = filePath === coreRuleReplacementsFile
			? text.replaceAll(`: '${from}',`, () => `: '${to}',`)
			: replaceRuleId(text, from, to);
		// eslint-disable-next-line no-await-in-loop
		await fsAsync.writeFile(file, replacement);
	}

	writeRulesIndex();
}

const run = async () => {
	const ruleSelector = new enquirer.AutoComplete({
		message: 'Select the rule you want to rename:',
		limit: 10,
		choices: getRenamableRules(),
	});
	const originalRuleId = await ruleSelector.run();

	const ruleNamePrompt = new enquirer.Input({
		message: 'New name:',
		initial: originalRuleId,
		validate: ruleId => isValidRuleId(ruleId) || 'Invalid rule name.',
	});
	const ruleId = await ruleNamePrompt.run();

	if (!ruleId || originalRuleId === ruleId) {
		return;
	}

	if (getSourceRuleIds().includes(ruleId) || isReservedRuleId(ruleId)) {
		console.log(`${ruleId} already exists.`);
		return;
	}

	await renameRule(originalRuleId, ruleId);
	/**
	@satisfies {import('nano-spawn').Options}
	*/
	const spawnOptions = {cwd: resolveProjectFile(''), stdio: 'inherit'};
	await spawn('npm', ['run', 'fix:eslint-docs'], spawnOptions);
	await spawn('npm', ['run', 'fix:non-js-languages'], spawnOptions);
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	await run();
}

// Exported for unit tests.
// eslint-disable-next-line unicorn/no-exports-in-scripts
export {
	getRenamableRules,
	renameRule,
	replaceRuleId,
};
