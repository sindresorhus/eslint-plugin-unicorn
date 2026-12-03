import path from 'node:path';
import typescript from 'typescript';
import parsers from './parsers.js';

export default function checkedJavaScript(code) {
	const filename = path.resolve('checked.js').replaceAll('\\', '/');
	const options = {
		allowJs: true,
		checkJs: true,
		noEmit: true,
		noLib: true,
		types: [],
	};
	const host = typescript.createCompilerHost(options);
	const {readFile} = host;
	host.readFile = file => file === filename ? code : readFile(file);
	const program = typescript.createProgram([filename], options, host);

	return {code, filename, languageOptions: {parser: parsers.typescript, parserOptions: {programs: [program]}}};
}
