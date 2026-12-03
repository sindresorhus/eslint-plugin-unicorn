import fs from 'node:fs';

const rulesDirectory = new URL('../rules/', import.meta.url);

export function getSourceRuleIds() {
	return fs.readdirSync(rulesDirectory, {withFileTypes: true})
		.filter(file => file.isFile() && file.name.endsWith('.js') && file.name !== 'index.js')
		.map(file => file.name)
		.toSorted((first, second) => first.localeCompare(second))
		.map(file => file.slice(0, -'.js'.length));
}

export function writeRulesIndex() {
	const content = getSourceRuleIds().map(ruleId => {
		const exportName = ruleId.includes('-') ? `'${ruleId}'` : ruleId;
		return `export {default as ${exportName}} from './${ruleId}.js';`;
	}).join('\n');

	fs.writeFileSync(new URL('index.js', rulesDirectory), '// Generated file, DO NOT edit\n\n' + content + '\n');
}
