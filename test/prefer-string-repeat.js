import {test as nodeTest} from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import outdent from 'outdent';
import checkedJavaScript from './utils/checked-javascript.js';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

test({
	valid: [],
	invalid: [{
		...checkedJavaScript('export const prefix = "    ";'),
		errors: [{
			messageId: 'prefer-string-repeat',
			suggestions: [{messageId: 'replace', output: 'export const prefix = \' \'.repeat(4);'}],
		}],
	}],
});

test.typescript({
	valid: [],
	invalid: [
		['const prefix = "    "; const literal: "    " = prefix;', 'const prefix = \' \'.repeat(4); const literal: "    " = prefix;'],
		['declare function input(value: "    "): void; input("    ");', 'declare function input(value: "    "): void; input(\' \'.repeat(4));'],
	].map(([code, output]) => ({
		code,
		filename: 'file.ts',
		errors: [{messageId: 'prefer-string-repeat', suggestions: [{messageId: 'replace', output}]}],
	})),
});

test.snapshot({
	valid: [
		'const string = " ";',
		'const string = "  ";',
		'const string = "a";',
		'const string = "aaa";',
		'const string = "unicorn unicorn unicorn";',
		String.raw`const string = " \t ";`,
		String.raw`const string = " \n ";`,
		String.raw`const string = "\r\n\r\n\r\n";`,
		'const string = " ".repeat(3);',
		'const string = `  `;',
		'const string = tag`   `;',
		outdent`
			const string = \`  \${value}\`;
		`,
		'const object = {"   ": value};',
		'"   ";',
		'expect(foo).toMatchInlineSnapshot("   ");',
		'expect(foo).toMatchInlineSnapshot(`   `);',
	],
	invalid: [
		'const string = "   ";',
		'const string = "    ";',
		String.raw`const string = "\t\t\t";`,
		String.raw`const string = "\n\n\n";`,
		String.raw`const string = "\r\r\r";`,
		String.raw`const string = "\v\v\v";`,
		String.raw`const string = "\f\f\f";`,
		String.raw`const string = "\u00A0\u00A0\u00A0";`,
		String.raw`const string = "\u2003\u2003\u2003";`,
		String.raw`const string = "\uFEFF\uFEFF\uFEFF";`,
		'const string = `   `;',
		outdent`
			const string = \`\\t\\t\\t\`;
		`,
		'function foo() {return"   "}',
		'foo(); "   ";',
		'const object = {["   "]: value};',
	],
});

test.snapshot({
	valid: [
		{
			code: 'const string = "   "; // minimumRepetitions: 4',
			options: [{minimumRepetitions: 4}],
		},
	],
	invalid: [
		{
			code: 'const string = "  "; // minimumRepetitions: 2',
			options: [{minimumRepetitions: 2}],
		},
		{
			code: 'const string = "    "; // minimumRepetitions: 4',
			options: [{minimumRepetitions: 4}],
		},
	],
});

test.snapshot({
	testerOptions: {
		languageOptions: {parser: parsers.typescript},
	},
	valid: [
		'import "   ";',
		'export {} from "   ";',
		'export * from "   ";',
		'import "module" with {"   ": "value"};',
		'export {} from "module" with {"   ": "value"};',
		'import "module" with {key: "   "};',
		'export {} from "module" with {key: "   "};',
		'import {"   " as string} from "module";',
		'export {"   " as string} from "module";',
		'export {string as "   "} from "module";',
		'export * as "   " from "module";',
		'enum Enum {"   " = 1}',
		'enum Enum {Key = "   "}',
		'module "   " {}',
		'import type Type = require("   ");',
		'type Type = "   ";',
		'type Type = `   `;',
		'type Type = import("   ");',
		'type Type = import(`   `);',
		'abstract class Class { abstract "   " }',
		'abstract class Class { abstract "   "() }',
		'abstract class Class { abstract [`   `](): void }',
		'abstract class Class { abstract accessor "   " }',
		'abstract class Class { abstract accessor [`   `]: string }',
		'interface Interface { "   " }',
		'interface Interface { "   "(): void }',
		'interface Interface { [`   `](): void }',
		'interface Interface { readonly [`   `]: string }',
		'type Type = { "   "(): void }',
		'type Type = { [`   `](): void }',
		'class Class { "   " = 1 }',
		'class Class { "   "() {} }',
		'class Class { accessor "   " = 1 }',
		'enum OtherEnum {Key = `   `}',
	],
	invalid: [
		'class Class { ["   "] = 1 }',
		'class Class { ["   "]() {} }',
		'class Class { accessor ["   "] = 1 }',
	],
});

test.typescript({
	valid: [
		'const value = "   " satisfies "   ";',
		'const value = "   "! satisfies "   ";',
		'const value = {prefix: "   "!} satisfies {prefix: "   "};',
		'const value = {prefix: "   "} satisfies {prefix: "   "};',
		'const value = [`   `] satisfies ["   "];',
		'const value = "   " as const;',
		'const value = <const>`   `;',
		'const value = (("   ")) as const;',
		'const prefixes = ["   "] as const; const [prefix] = prefixes; const literal: "   " = prefix;',
		'const options = {prefix: `   `} as const; const literal: "   " = options.prefix;',
		'const options = <const>[{prefixes: ["   "]}]; const literal: "   " = options[0].prefixes[0];',
		'const prefixes = [...["   "]] as const; const literal: "   " = prefixes[0];',
		'const options = {["   "]: 1} as const;',
	],
	invalid: [
		['declare function read(value: string): string; const options = [read("   ")] as const;', 'declare function read(value: string): string; const options = [read(\' \'.repeat(3))] as const;'],
		['const options = {...{prefix: "   "}} as const;', 'const options = {...{prefix: \' \'.repeat(3)}} as const;'],
	].map(([code, output]) => ({code, errors: [{messageId: 'prefer-string-repeat', suggestions: [{messageId: 'replace', output}]}]})),
});

test.snapshot({
	valid: [
		{
			code: '<Component attribute="   " />',
			languageOptions: {
				parserOptions: {
					ecmaFeatures: {
						jsx: true,
					},
				},
			},
		},
	],
	invalid: [
		{
			code: '<Component attribute={"   "} />',
			languageOptions: {
				parserOptions: {
					ecmaFeatures: {
						jsx: true,
					},
				},
			},
		},
	],
});

test({
	valid: [],
	invalid: [
		{
			code: outdent`
				function foo() {
					return'   ';
				}
			`,
			output: outdent`
				function foo() {
					return ' '.repeat(3);
				}
			`,
			errors: [{messageId: 'prefer-string-repeat'}],
		},
	],
});

test({
	valid: [],
	invalid: [
		{code: 'new "   ".constructor("text").valueOf();', output: 'new (\' \'.repeat(3)).constructor("text").valueOf();', errors: 1},
		{code: 'new `   `.constructor("text").valueOf();', output: 'new (\' \'.repeat(3)).constructor("text").valueOf();', errors: 1},
		{code: 'new ("   ").constructor("text").valueOf();', output: 'new (\' \'.repeat(3)).constructor("text").valueOf();', errors: 1},
		{code: 'new "   " /* keep */ .constructor("text").valueOf();', output: 'new (\' \'.repeat(3)) /* keep */ .constructor("text").valueOf();', errors: 1},
		{code: '"   ".length;', output: '\' \'.repeat(3).length;', errors: 1},
	],
});

nodeTest('repeated whitespace fixes preserve constructor receivers', t => {
	const linter = new Linter();
	const config = {plugins: {unicorn: {rules: {'prefer-string-repeat': rule}}}, rules: {'unicorn/prefer-string-repeat': 'error'}};
	for (const code of ['new "   ".constructor("text").valueOf();', 'new `   `.constructor("text").valueOf();', 'new ("   ").constructor("text").valueOf();']) {
		const {output, messages, fixed} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(output), runInNewContext(code));
	}
});

nodeTest('repeated whitespace fixes preserve long strings and Unicode whitespace', t => {
	const linter = new Linter();
	const config = {plugins: {unicorn: {rules: {'prefer-string-repeat': rule}}}, rules: {'unicorn/prefer-string-repeat': 'error'}};
	for (const [value, shouldFix] of [
		[' '.repeat(4096), true],
		['\u2028'.repeat(4), true],
		['\u2029'.repeat(4), true],
		[' '.repeat(4096) + '😀', false],
		['😀'.repeat(3), false],
	]) {
		const code = `const value = ${JSON.stringify(value)}; value;`;
		const {fixed, messages, output} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(fixed, shouldFix);
		t.assert.deepStrictEqual(messages, []);
		t.assert.strictEqual(runInNewContext(output), value);
	}
});
