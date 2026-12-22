import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

const FORBID_EXPRESSION_OPTIONS = [{allowExpressionStatement: false}];

test.snapshot({
	valid: [
		'const buffer = Buffer.from("foobar"); const reversed = buffer.reverse();',
		{
			code: 'function reverse(bytes: Buffer) { return bytes.reverse(); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'function reverse(bytes?: Buffer) { return bytes?.reverse(); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'interface Buffer extends Uint8Array { toString(encoding?: string): string; } declare function readFile(): Promise<Buffer>; const chunk = await readFile(); const hex = chunk.reverse().toString("hex");',
			filename: 'file.ts',
			languageOptions: {parser: typescriptEslintParser, parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
		},
		// Known non-array receiver (type information)
		{
			code: 'function f(foo: Set<number>) { foo.reverse(); }',
			languageOptions: {parser: parsers.typescript},
		},
		'reversed =[...array].toReversed()',
		'reversed =array.toReversed()',
		'reversed =[...array].reverse',
		'reversed =[...array].reverse?.()',
		'array.reverse()',
		'array.reverse?.()',
		'array?.reverse()',
		'if (true) array.reverse()',
		'reversed = array.reverse(extraArgument)',
		// A lone array hole is not a spread element
		'[,].reverse()',
		'[, ,].reverse()',
	],
	invalid: [
		'reversed = [...array].reverse()',
		'reversed = [...array]?.reverse()',
		'reversed = array.reverse()',
		'reversed = array?.reverse()',
		{
			code: 'array.reverse()',
			options: FORBID_EXPRESSION_OPTIONS,
		},
		{
			code: 'array?.reverse()',
			options: FORBID_EXPRESSION_OPTIONS,
		},
		// Don't care about `allowExpression`
		{
			code: '[...array].reverse()',
			options: FORBID_EXPRESSION_OPTIONS,
		},
		'reversed = [...(0, array)].reverse()',
		// Spread argument is a low-precedence expression and needs parentheses when unwrapped
		'reversed = [...a + b].reverse()',
		'reversed = [...a ? b : c].reverse()',
		'reversed = [...(a + b)].reverse()',
		'reversed = [...new Set(array)].reverse()',
		// The unwrap is not offered when a comment inside the array literal would be lost
		'reversed = [...a/* keep */].reverse()',
		'reversed = [/* keep */ ...a].reverse()',
		// A comment inside the argument is kept by the unwrap
		'reversed = [...a /* keep */ .b].reverse()',
		'[...array,].reverse()',
		'const reversed = new Uint8Array(2).reverse();',
	],
});
