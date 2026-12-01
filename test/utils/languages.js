import {createRequire} from 'node:module';

const loadModule = createRequire(import.meta.url);

function createLanguage(name, language, packageName) {
	const [pluginName] = language.split('/', 1);
	let plugins;
	return {
		name,
		language,
		get plugins() {
			if (!plugins) {
				const pluginModule = loadModule(packageName);
				plugins = {[pluginName]: pluginModule.default ?? pluginModule};
			}

			return plugins;
		},
	};
}

const languages = Object.fromEntries([
	createLanguage('css', 'css/css', '@eslint/css'),
	createLanguage('html', 'html/html', '@html-eslint/eslint-plugin'),
	createLanguage('json', 'json/json', '@eslint/json'),
	createLanguage('jsonc', 'json/jsonc', '@eslint/json'),
	createLanguage('json5', 'json/json5', '@eslint/json'),
	createLanguage('markdown', 'markdown/commonmark', '@eslint/markdown'),
	createLanguage('soml', 'soml/soml', 'eslint-soml'),
	createLanguage('toml', 'toml/toml', 'eslint-plugin-toml'),
	createLanguage('yaml', 'yml/yaml', 'eslint-plugin-yml'),
].map(language => [language.name, language]));

export default languages;
