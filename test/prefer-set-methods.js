import {test as nodeTest} from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import {transpileModule, ScriptTarget} from 'typescript';
import outdent from 'outdent';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

test.typescript({
	valid: [],
	invalid: [
		'const first = new Set([1]); const second = new Set([2]); const values = new Set<number | string>([...first, ...second]); values.add("x");',
		'function combine(first: Set<number>, second: ReadonlySet<number>) { return new Set<number | string>([...first, ...second]); }',
	].map(code => ({code, errors: [{messageId: 'prefer-set-methods/union'}]})),
});

const typescript = code => ({
	code,
	languageOptions: {
		parser: parsers.typescript,
	},
});

const typeAware = code => ({
	code,
	filename: 'file.ts',
	languageOptions: {
		parser: typescriptEslintParser,
		parserOptions: {
			projectService: {
				allowDefaultProject: ['*.ts'],
			},
		},
	},
});

test.snapshot({
	valid: [
		'new Set([...a, ...b]);',
		'const a = []; const b = []; new Set([...a, ...b]);',
		'const a = new Set(); const b = []; new Set([...a, ...b]);',
		'const a = new Set(); const b = new Set(); new Set([first, ...a, ...b]);',
		'const a = new Set(); const b = new Set(); new Set([, ...a, ...b]);',
		'const a = new Set(); const b = new Set(); new Set([...a, item, ...b]);',
		'const Set = class {}; const a = new Set(); const b = new Set(); new Set([...a, ...b]);',
		'new Foo([...a, ...b]);',
		'const a = new Set(); const b = new Set(); Array.from(a).filter(value => b.has(value));',
		'const a = new Set(); const b = new Set(); foo([...a].filter(value => b.has(value)));',
		'const a = new Set(); const b = new Set(); new Foo([...a].filter(value => b.has(value)));',
		'const a = new Set(); const b = new Set(); [...a].filter(value => b.has(value)).map(fn);',
		'const a = new Set(); const b = new Set(); [...a].filter(async value => b.has(value));',
		'const a = new Set(); const b = new Set(); [...a].filter(value => b.has(value) && value);',
		'const a = new Set(); const b = new Set(); [...a].filter(value => { return b.has(value); });',
		'const a = new Set(); const b = new Set(); [...a].filter(({value}) => b.has(value));',
		'const a = new Set(); const b = new Set(); [...a].filter((...value) => b.has(value));',
		'const a = new Set(); const b = new Set(); [...a].filter(value => b?.has(value));',
		'const a = new Set(); const b = new Set(); [...a].filter(value => b["has"](value));',
		'const a = new Set(); const b = new Set(); [...a].filter(value => other.has(value));',
		'const a = new Set(); const b = new Set(); Array.from(a).filter(value => !b.has(value));',
		'const a = new Set(); const b = new Set(); foo([...a].filter(value => !b.has(value)));',
		'const a = new Set(); const b = new Set(); new Foo([...a].filter(value => !b.has(value)));',
		'const a = new Set(); const b = new Set(); [...a].filter(value => !b.has(value)).map(fn);',
		'const a = new Set(); const b = new Set(); [...a].filter(value => !(b.has(value)) && other);',
		'const a = new Set(); const b = new Set(); [...a].filter(value => !b?.has(value));',
		'const a = new Set(); const b = new Set(); [...a].filter(value => !b["has"](value));',
		'const a = new Set(); const b = []; [...a].filter(value => !b.has(value));',
		'const a = []; const b = new Set(); [...a].filter(value => !b.has(value));',
		typescript('function foo(a: Set<string>, b: string[]) { new Set([...a, ...b]); }'),
		typescript('function foo(values: Set<Set<string>>) { return [...values].filter((value: Set<string>) => value.has(value)); }'),
		typescript('function foo(a: Set<string>, b: Set<string>) { return ([...a].filter(value => b.has(value)) as string[]); }'),
		typescript('function foo(a: Set<string>, b: Set<string>) { return ([...a].filter(value => b.has(value)) satisfies string[]); }'),
		typescript('function foo(a: Set<string>, b: Set<string>) { return ([...a].filter(value => b.has(value)) as string[]).map(fn); }'),
		typescript('function foo(a: Set<string>, b: Set<string>) { return ([...a].filter(value => b.has(value))!).map(fn); }'),
		typescript('function foo(a: Set<string>, b: Set<string>) { return (([...a].filter(value => b.has(value)) as string[])!).map(fn); }'),
		typescript('function foo(a: Set<string>, b: Set<string>) { return foo(([...a].filter(value => b.has(value)) as string[])!); }'),
		typescript('type Set<T> = T[]; function foo(a: Set<string>, b: Set<string>) { new Set([...a, ...b]); }'),
		typescript('function foo() { type Set<T> = T[]; const a: Set<string> = []; const b: Set<string> = []; new Set([...a, ...b]); }'),
		typeAware('import {Set} from "immutable"; declare const a: Set<string>; declare const b: Set<string>; new Set([...a, ...b]);'),
		typeAware('interface Set<T> { has(value: T): boolean } declare const a: Set<string>; declare const b: Set<string>; new Set([...a, ...b]);'),
		typeAware('declare const a: unknown; declare const b: Set<string>; new Set([...a, ...b]);'),
		typescript('function foo(a: Set<string>, b: Set<string>) { new Set([...a, ...((a.clear(), b) as Set<string>)]); }'),
		typeAware('declare const a: Set<string>; declare function getSetThatMutatesA(): Set<string>; new Set([...a, ...getSetThatMutatesA()]);'),
		typeAware('declare function getSet(): Set<string>; declare const b: Set<string>; new Set([...getSet(), ...b]);'),
		'const a = new Set(); new Set([...a, ...new Set((a.clear(), []))]);',
		typeAware('declare const a: Set<string>; declare function getOtherSet(): Set<string>; [...a].filter(value => getOtherSet().has(value));'),
		typeAware('declare const a: Set<string>; declare function getOtherSet(): Set<string>; [...a].filter(value => !getOtherSet().has(value));'),
	],
	invalid: [
		'const a = new Set(); const b = new Set(); new Set([...a, ...b]);',
		'const a = new Set(); const b = new Set(); const c = new Set(); new Set([...a, ...b, ...c]);',
		'const a = new Set(); const b = new Set(); const c = new Set(); new Set([...(condition ? a : b), ...c]);',
		'const a = new Set(); const c = new Set(); new Set([...(condition ? a : a), ...c]);',
		outdent`
			const a = new Set();
			const b = new Set();
			const c = new Set();
			foo
			new Set([...(condition ? a : b), ...c]);
		`,
		'new Set([...(new Set()), ...(new Set())]);',
		typescript('function foo(a: Set<string>, b: Set<string>) { new Set([...a, ...b]); }'),
		typescript('function foo(a: ReadonlySet<string>, b: ReadonlySet<string>) { new Set([...a, ...b]); }'),
		typescript('function foo(a: Set<string>, b: Set<string>) { new Set([...(a satisfies Set<string>), ...(b as Set<string>)]); }'),
		typeAware('type Items = Set<string>; declare const a: Items; declare const b: Set<string>; new Set([...a, ...b]);'),
		'const a = new Set(); const b = new Set(); [...a].filter(value => b.has(value));',
		'const a = new Set(); const b = new Set(); new Set([...a].filter(value => b.has(value)));',
		typescript('function foo(a: Set<string>, b: Set<string>) { return new Set(([...a].filter(value => b.has(value)) as string[])); }'),
		typescript('function foo(a: Set<string>, b: Set<string>) { return new Set((([...a].filter(value => b.has(value)) as string[])!)); }'),
		'const a = new Set(); const b = new Set(); [...a].filter(value => !b.has(value));',
		'const a = new Set(); const b = new Set(); new Set([...a].filter(value => !b.has(value)));',
		typescript('function foo(a: Set<string>, b: Set<string>) { return [...a].filter(value => !b.has(value)); }'),
		typescript('function foo(a: ReadonlySet<string>, b: ReadonlySet<string>) { return [...a].filter(value => !b.has(value)); }'),
		typeAware('type Items = Set<string>; declare const a: Items; declare const b: Set<string>; [...a].filter(value => !b.has(value));'),
		typescript('function foo(a: Set<string>, b: Set<string>) { return new Set(([...a].filter(value => !b.has(value)) as string[])); }'),
		typescript('function foo(a: Set<string>, b: Set<string>) { return new Set((([...a].filter(value => !b.has(value)) as string[])!)); }'),
		outdent`
			const a = new Set();
			const b = new Set();
			const c = new Set();
			foo
			new Set([...(condition ? a : b)].filter(value => !c.has(value)));
		`,
		outdent`
			const a = new Set();
			const b = new Set();
			const c = new Set();
			foo
			new Set([...(condition ? a : b)].filter(value => c.has(value)));
		`,
		'const a = new Set(); const c = new Set(); new Set([...(condition ? a : a)].filter(value => c.has(value)));',
		typescript('function foo(a: Set<string>, b: Set<string>) { return [...a].filter(value => b.has(value)); }'),
		typescript('function foo(a: ReadonlySet<string>, b: ReadonlySet<string>) { return [...a].filter(value => b.has(value)); }'),
		typeAware('type Items = Set<string>; declare const a: Items; declare const b: Set<string>; [...a].filter(value => b.has(value));'),
		outdent`
			const a = new Set();
			const b = new Set();
			const intersection = [...a]
				.filter(value => b.has(value));
		`,
		'const a = new Set(); const b = new Set(); new Set([/* keep */ ...a, ...b]);',
		'const a = new Set(); const b = new Set(); new Set(/* keep */ [...a].filter(value => b.has(value)));',
		'const a = new Set(); const b = new Set(); [...a].filter(value => b.has(/* keep */ value));',
		'const a = new Set(); const b = new Set(); [...a].filter(value => !b.has(/* keep */ value));',
	],
});

for (const method of ['every', 'some']) {
	test.snapshot({
		valid: [
			`[...a].${method}(value => b.has(value));`,
			`[...a].${method}(value => !b.has(value));`,
			`const a = []; const b = new Set(); [...a].${method}(value => b.has(value));`,
			`const a = new Set(); const b = new Map(); [...a].${method}(value => b.has(value));`,
			...[
				`Array.from(a).${method}(value => b.has(value))`,
				`[...a, ...b].${method}(value => b.has(value))`,
				`[...a].${method}(async value => b.has(value))`,
				`[...a].${method}(value => { return b.has(value); })`,
				`[...a].${method}((value, index) => b.has(value))`,
				`[...a].${method}(({value}) => b.has(value))`,
				`[...a].${method}(value => b.has(other))`,
				`[...a].${method}(value => b.has(value) && value)`,
				`[...a].${method}(value => b.has(value), b)`,
				`[...a].${method}?.(value => b.has(value))`,
				`[...a]?.${method}(value => b.has(value))`,
				`[...a]['${method}'](value => b.has(value))`,
				`[...a].${method}(value => b?.has(value))`,
				`[...a].${method}(value => b.has?.(value))`,
				`[...a].${method}(value => b['has'](value))`,
				`[...a].${method}(value => b.has(value, other))`,
				`[...a].${method}(value => (value ? b : a).has(value))`,
			].map(code => `const a = new Set(); const b = new Set(); ${code};`),
			typescript(`function foo(a: Set<Set<string>>) { return [...a].${method}((value: Set<string>) => value.has(value)); }`),
			typeAware(`declare const a: Set<string>; declare function getOtherSet(): Set<string>; [...a].${method}(value => getOtherSet().has(value));`),
			typeAware(`declare const a: Set<string>; declare function getOtherSet(): Set<string>; [...a].${method}(value => !getOtherSet().has(value));`),
		],
		invalid: [
			...[
				`[...a].${method}(value => b.has(value))`,
				`[...a].${method}(value => !b.has(value))`,
				`foo([...a].${method}(value => b.has(value)))`,
				`new Foo([...a].${method}(value => b.has(value)))`,
				`[...a].${method}(value => b.has(value)).toString()`,
				`[...a].${method}(value => b.has(value)) ** 2`,
				`![...a].${method}(value => b.has(value))`,
				`[...a].${method}(value => b.has(value)) && other`,
				`([...(a)].${method}(value => (b).has(value)))`,
				`function foo() { return[...a].${method}(value => b.has(value)); }`,
				`[...(condition ? a : b)].${method}(value => b.has(value))`,
			].map(code => `const a = new Set(); const b = new Set(); ${code};`),
			typescript(`function foo(a: Set<string>, b: Set<string>) { return [...a].${method}(value => b.has(value)); }`),
			typescript(`function foo(a: ReadonlySet<string>, b: ReadonlySet<string>) { return [...a].${method}(value => b.has(value)); }`),
			typescript(`function foo(a: ReadonlySet<string>, b: ReadonlySet<string>) { return [...a].${method}(value => !b.has(value)); }`),
			typescript(`function foo(a: Set<string>, b: Set<string>) { return [...(a as Set<string>)].${method}(value => (b satisfies Set<string>).has(value)); }`),
			typescript(`function foo(a: Set<string>, b: Set<string>) { return [...a!].${method}(value => b!.has(value))!; }`),
			typeAware(`type Items = Set<string>; declare const a: Items; declare const b: Set<string>; [...a].${method}(value => b.has(value));`),
			`const a = new Set(); const b = new Set(); [...a].${method}(value => b.has(/* keep */ value));`,
		],
	});
}

for (const method of ['intersection', 'difference']) {
	test.snapshot({
		valid: [
			`a.${method}(b).size === 0;`,
			`a.${method}(b).size > 0;`,
			`const a = new Set(); const b = []; a.${method}(b).size === 0;`,
			...[
				`a.${method}(b).size == 0`,
				`a.${method}(b).size < 0`,
				`0 > a.${method}(b).size`,
				`a.${method}(b).size > 1`,
				`1 < a.${method}(b).size`,
				`a.${method}(b).size === 1`,
				`a.${method}(b).size === 0n`,
				`a.${method}(b).size === '0'`,
				`a.${method}(b).length === 0`,
				`a.${method}(b)['size'] === 0`,
				`a['${method}'](b).size === 0`,
				`a?.${method}(b).size === 0`,
				`a.${method}?.(b).size === 0`,
				`a.${method}(b)?.size === 0`,
				`a.${method}(b, other).size === 0`,
				`a.${method}(...b).size === 0`,
			].map(code => `const a = new Set(); const b = new Set(); ${code};`),
		],
		invalid: [
			...['===', '!=='].flatMap(operator => [
				`a.${method}(b).size ${operator} 0`,
				`0 ${operator} a.${method}(b).size`,
			]).map(code => `const a = new Set(); const b = new Set(); ${code};`),
			...[
				`a.${method}(b).size > 0`,
				`0 < a.${method}(b).size`,
			].map(code => `const a = new Set(); const b = new Set(); ${code};`),
			`const a = new Set(); const b = new Set(); foo((a.${method}(b).size) === (0));`,
			`const a = new Set(); const b = new Set(); (a.${method}(b).size !== 0).toString();`,
			`const a = new Set(); const b = new Set(); !(a.${method}(b).size === 0);`,
			typescript(`function foo(a: ReadonlySet<string>, b: ReadonlySet<string>) { return a.${method}(b).size === 0; }`),
			typescript(`function foo(a: Set<string>, b: Set<string>) { return (a as Set<string>).${method}(b!).size !== 0; }`),
			typeAware(`type Items = Set<string>; declare const a: Items; declare const b: Set<string>; a.${method}(b).size === 0;`),
			outdent`
				const a = new Set();
				const b = new Set();
				foo
				0 === (condition ? a : b).${method}(b).size;
			`,
			`const a = new Set(); const b = new Set(); a.${method}(b).size /* keep */ === 0;`,
		],
	});
}

test.snapshot({
	valid: [],
	invalid: [
		'const a = new Set(); const b = new Set(); [...a].some(value => b.has(value))();',
		'const a = new Set(); const b = new Set(); [...a].some(value => b.has(value))`template`;',
	],
});

for (const negation of ['', '!']) {
	const method = negation ? 'difference' : 'intersection';
	test({
		valid: [
			`const a = new Set(); const b = new Set(); [...a].filter(value => ${negation}(value ? b : a).has(value));`,
			`const a = new Set(); const b = new Set(); new Set([...a].filter(value => ${negation}(value ? b : a).has(value)));`,
		],
		invalid: ['return', 'throw', 'yield'].map(keyword => ({
			code: `const a = new Set(); const b = new Set(); function* foo() { ${keyword}[...a].filter(value => ${negation}b.has(value)); }`,
			errors: [
				{
					messageId: `prefer-set-methods/${method}`,
					suggestions: [
						{
							messageId: `prefer-set-methods/${method}-suggestion`,
							output: `const a = new Set(); const b = new Set(); function* foo() { ${keyword} a.${method}(b); }`,
						},
					],
				},
			],
		})),
	});
}

for (const method of ['filter', 'every', 'some']) {
	test.snapshot({
		valid: [],
		invalid: [
			`const a = new Set(); const b = new Set(); const c = new Set(); [...a].${method}(value => (condition ? b : c).has(value));`,
			typescript(`function foo(a: Set<string>, b: Set<string>) { return [...a].${method}(<T extends string>(value: T) => b.has(value)); }`),
			{
				code: `const a = new Set(); const b = new Set(); const element = <div>{[...a].${method}(value => b.has(value))}</div>;`,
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
}

// `!expr` is not a `LeftHandSideExpression`, so it cannot be a `superClass`
test({
	valid: [],
	invalid: [
		{
			code: 'const a = new Set([1, 2, 3]); const b = new Set([2, 3, 4]); class X extends [...a].some(x => b.has(x)) {}',
			output: 'const a = new Set([1, 2, 3]); const b = new Set([2, 3, 4]); class X extends (!a.isDisjointFrom(b)) {}',
			errors: 1,
		},
		{
			code: 'const a = new Set([1, 2, 3]); const b = new Set([2, 3, 4]); const Y = class extends [...a].some(x => !b.has(x)) {};',
			output: 'const a = new Set([1, 2, 3]); const b = new Set([2, 3, 4]); const Y = class extends (!a.isSubsetOf(b)) {};',
			errors: 1,
		},
		// A place where the bare `!` is already fine
		{
			code: 'const a = new Set([1, 2, 3]); const b = new Set([2, 3, 4]); const y = ![...a].some(x => b.has(x));',
			output: 'const a = new Set([1, 2, 3]); const b = new Set([2, 3, 4]); const y = !!a.isDisjointFrom(b);',
			errors: 1,
		},
	],
});

// Type assertions must not hide an exponentiation parent from the negation guard.
test({
	valid: [],
	invalid: [
		...[
			['[...a].some(value => b.has(value)) as any ** 2', '(!a.isDisjointFrom(b)) as any ** 2'],
			['[...a].some(value => b.has(value)) satisfies boolean as any ** 2', '(!a.isDisjointFrom(b)) satisfies boolean as any ** 2'],
			['<boolean>[...a].some(value => b.has(value))', '<boolean>!a.isDisjointFrom(b)'],
			['[...a].some(value => b.has(value))! as any ** 2', '(!a.isDisjointFrom(b))! as any ** 2'],
		].map(([expression, output]) => ({
			code: `const a = new Set([1]); const b = new Set([1]); ${expression};`,
			languageOptions: {parser: parsers.typescript},
			output: `const a = new Set([1]); const b = new Set([1]); ${output};`,
			errors: 1,
		})),
	],
});

// Preserve existing grouping and add it only for an actual surrounding operator.
test({
	valid: [],
	invalid: [
		['[...a].some(value => b.has(value)) as boolean', '!a.isDisjointFrom(b) as boolean'],
		['[...a].some(value => b.has(value)) satisfies boolean', '!a.isDisjointFrom(b) satisfies boolean'],
		['[...a].some(value => b.has(value))!', '!a.isDisjointFrom(b)!'],
		['[...a].some(value => b.has(value))!.toString()', '(!a.isDisjointFrom(b))!.toString()'],
		['([...a].some(value => b.has(value)) as any) ** 2', '((!a.isDisjointFrom(b)) as any) ** 2'],
		['([...a].some(value => b.has(value))!) as any ** 2', '(!a.isDisjointFrom(b)!) as any ** 2'],
	].map(([expression, output]) => ({
		code: `const a = new Set([1]); const b = new Set([1]); ${expression};`,
		output: `const a = new Set([1]); const b = new Set([1]); ${output};`,
		languageOptions: {parser: parsers.typescript},
		errors: 1,
	})),
});

test({
	valid: [],
	invalid: [{
		...typeAware('const b = new Set([1]); [...{value: new Set([1])}.value].every(value => b.has(value));'),
		output: 'const b = new Set([1]); ({value: new Set([1])}.value).isSubsetOf(b);',
		errors: 1,
	}],
});

test({
	valid: [],
	invalid: ['', 'const value = '].map(prefix => ({
		...typeAware(`const b = new Set([1]); ${prefix}new Set([...{value: new Set([1])}.value].filter(value => b.has(value)));`),
		errors: [{
			messageId: 'prefer-set-methods/intersection',
			suggestions: [{
				messageId: 'prefer-set-methods/intersection-suggestion',
				output: `const b = new Set([1]); ${prefix}${prefix ? '{value: new Set([1])}.value' : '({value: new Set([1])}.value)'}.intersection(b);`,
			}],
		}],
	})),
});

test({
	valid: [],
	invalid: [
		['new new Set([...new Set(), ...new Set()]).constructor([42]);', 'new (new Set().union(new Set())).constructor([42]);'],
		['new (new Set([...new Set(), ...new Set()])).constructor([42]);', 'new (new Set().union(new Set())).constructor([42]);'],
		['const result = new Set([...new Set(), ...new Set()]);', 'const result = new Set().union(new Set());'],
	].map(([code, output]) => ({code, output, errors: 1})),
});

test({
	valid: [],
	invalid: [
		['second.has(value)', 'intersection'],
		['!second.has(value)', 'difference'],
	].map(([predicate, operation]) => ({
		code: `const first = new Set([1]); const second = new Set([1]); new new Set([...first].filter(value => ${predicate})).constructor([42]);`,
		errors: [{
			messageId: `prefer-set-methods/${operation}`, suggestions: [{
				messageId: `prefer-set-methods/${operation}-suggestion`,
				output: `const first = new Set([1]); const second = new Set([1]); new (first.${operation}(second)).constructor([42]);`,
			}],
		}],
	})),
});

test({
	valid: [],
	invalid: [{
		code: 'new new Set([...new Set(), ...new Set()])!.constructor([42]);',
		output: 'new (new Set().union(new Set()))!.constructor([42]);',
		languageOptions: {parser: parsers.typescript},
		errors: 1,
	}, {
		code: 'const first = new Set([1]); const second = new Set([1]); new (new Set([...first].filter(value => second.has(value))) as Set<number>).constructor([42]);',
		languageOptions: {parser: parsers.typescript},
		errors: [{
			messageId: 'prefer-set-methods/intersection', suggestions: [{
				messageId: 'prefer-set-methods/intersection-suggestion',
				output: 'const first = new Set([1]); const second = new Set([1]); new (first.intersection(second) as Set<number>).constructor([42]);',
			}],
		}],
	}],
});

nodeTest('Set operation replacements preserve the actual Set constructor', t => {
	const linter = new Linter();
	const config = {
		languageOptions: {parser: typescriptEslintParser},
		plugins: {unicorn: {rules: {'prefer-set-methods': rule}}},
		rules: {'unicorn/prefer-set-methods': 'error'},
	};
	const execute = source => {
		const {outputText, diagnostics} = transpileModule(source, {compilerOptions: {target: ScriptTarget.ESNext}, reportDiagnostics: true});
		t.assert.deepStrictEqual(diagnostics, []);
		return runInNewContext(outputText);
	};

	for (const code of [
		'new new Set([...new Set(), ...new Set()]).constructor([42]).has(42);',
		'new new Set([...new Set(), ...new Set()])!.constructor([42]).has(42);',
		...['', '!'].map(negation => `const first = new Set([1]); const second = new Set([1]); new new Set([...first].filter(value => ${negation}second.has(value))).constructor([42]).has(42);`),
	]) {
		const {fixed, output, messages} = linter.verifyAndFix(code, config);
		let corrected = output;
		if (!fixed) {
			t.assert.strictEqual(messages.length, 1);
			t.assert.strictEqual(messages[0].suggestions.length, 1);
			const {fix} = messages[0].suggestions[0];
			corrected = code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1]);
		}

		t.assert.deepStrictEqual(linter.verify(corrected, config), []);
		t.assert.strictEqual(execute(code), true);
		t.assert.strictEqual(execute(corrected), execute(code));
	}
});
