import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test({
	valid: [
		{
			code: 'function collect(values?: Iterable<object>) { return new WeakSet((/* keep */ values) ?? []); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'declare const values: Set<object> | object[] | null; new WeakSet(values ?? []);',
			filename: 'file.ts',
			languageOptions: {parser: parsers.typescript, parserOptions: {projectService: {allowDefaultProject: ['file.ts']}}},
		},
		'/** @param {Iterable<object>} [values] */\nexport function collect(values) { return new WeakSet(values ?? []); }',
	],
	invalid: [
		{
			code: 'function collect(values?: readonly object[]) { return new WeakSet(values ?? []); }',
			output: 'function collect(values?: readonly object[]) { return new WeakSet(values); }',
			languageOptions: {parser: parsers.typescript},
			errors: 1,
		},
	],
});

test({
	valid: [
		'new Set(`${value}`);', // eslint-disable-line no-template-curly-in-string
		'new Set(tag``);',
	],
	invalid: ['WeakSet', 'WeakMap'].map(name => ({
		code: `new ${name}(\`\`);`,
		output: `new ${name}();`,
		errors: 1,
	})),
});

// Useless value
test.snapshot({
	valid: [
		'new Set()',
		'new Set',
		'new Set(foo)',
		'new Set(foo || [])',
		'new Set(foo && [])',
		'new Not_Set([])',
		'Set([])',
		'new Set([], extraArgument)',
		'new Set(...([]))',
		'new Set([""])',
		'new Set("not-empty")',
		'new Set(0)',
		'new ([])(Set)',
		// Not checking
		'new globalThis.Set([])',
	],
	invalid: [
		'new Set([])',
		'new Set("")',
		'new Set(undefined)',
		'new Set(null)',
		'new WeakSet([])',
		'new Map([])',
		'new WeakMap([])',
		'new Set( (([])) )',
		'new Set([],)',
		'new Set( (([])), )',
	],
});

// Fallbacks
test.snapshot({
	valid: [
		'new Set(foo || [])',
		'new Set(foo && [])',
		'new Not_Set(foo ?? [])',
		'Set(foo ?? [])',
		'new Set(foo ?? [], extraArgument)',
		'new Set(...(foo ?? []))',
		'new Set(foo ?? [""])',
		'new Set(foo ?? "not-empty")',
		'new Set(foo ?? 0)',
		'new (foo ?? [])(Set)',
		// Not checking
		'new globalThis.Set(foo ?? [])',
	],
	invalid: [
		'new Set(foo ?? [])',
		'new Set(foo ?? "")',
		'new Set(foo ?? undefined)',
		'new Set(foo ?? null)',
		'new WeakSet(foo ?? [])',
		'new Map(foo ?? [])',
		'new WeakMap(foo ?? [])',
		'new Set( ((foo ?? [])) )',
		'new Set( (( foo )) ?? [] )',
		'new Set( foo ?? (( [] )) )',
		'new Set( (await foo) ?? [] )',
		'new Set( (0, foo) ?? [] )',
		'new Set( (( (0, foo) ?? [] )) )',
		// Who cares?
		'new Set(document.all ?? [])',
		// Both sides are useless
		'new Set([] ?? "")',
		'new Set( (( (( "" )) ?? (( [] )) )) )',
		'new Set(foo ?? bar ?? [])',
		// Comments
		'new Set([/**/])',
		'new Set(a ?? /* keep */ null)',
		'new Set(a /* keep */ ?? null)',
		'new Set(a ?? // keep\n\t\tnull)',
		'new Set( (/* keep */([])) )',
		'new Set([] /* keep */,)',
		'new Set( (( /* keep */ [] )) )',
		'new Set(/* keep */ a ?? null)',
		'new Set(a ?? null /* keep */)',
	],
});

test({
	valid: [],
	invalid: [
		{code: 'new Set(``);', output: 'new Set();', errors: 1},
		{code: 'new Map(value ?? ``);', output: 'new Map(value);', errors: 1},
		{code: 'new Set((/* keep */ items) ?? []);', output: 'new Set((/* keep */ items));', errors: 1},
		{code: 'new Map(entries ?? [/* keep */]);', errors: [{messageId: 'no-useless-collection-argument/error', suggestions: 0}]},
	],
});
