import path from 'node:path';
import nodeTest from 'node:test';
import {Linter} from 'eslint';
import outdent from 'outdent';
import typescript from 'typescript';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test, rule, ruleId} = getTester(import.meta);

test({
	valid: [
		'function fn(value, suffix = "!", required) { return value ?? "none"; }',
		'function fn(value, suffix = value, ...items) { value ??= 1; return items; }',
	],
	invalid: [
		{
			code: 'function fn(value, ...items) { return value ?? 1; }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(value = 1, ...items) { return value; }'}],
			}],
		},
		{
			code: 'function fn(value, suffix = "!") { value ??= "hello"; return value + suffix; }',
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'function fn(value = "hello", suffix = "!") { return value + suffix; }'}],
			}],
		},
	],
});

test({
	valid: [],
	invalid: [
		{
			code: 'items.map(value => value ?? 0);',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'items.map((value = 0) => value);'}],
			}],
		},
		{
			code: 'work()\nvalue => value ?? 1;',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'work()\n;(value = 1) => value;'}],
			}],
		},
		{
			code: 'work() // keep\r\nvalue => { value ??= 1; return value; }',
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'work() // keep\r\n;(value = 1) => { return value; }'}],
			}],
		},
		{
			code: 'async value => value ?? 1;',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'async (value = 1) => value;'}],
			}],
		},
		{
			code: 'const fn = (value => { value ??= 1; return value; });',
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'const fn = ((value = 1) => { return value; });'}],
			}],
		},
	],
});

test({
	valid: [],
	invalid: ['', ' // keep'].map(comment => ({
		code: `function foo(value) { object${comment}\nvalue ||= 1;\n[1].forEach(use); }`,
		errors: [{
			messageId: 'preferDefaultParameters',
			suggestions: [{
				messageId: 'preferDefaultParametersSuggest',
				output: `function foo(value = 1) { object${comment}\n;\n[1].forEach(use); }`,
			}],
		}],
	})),
});

const typeAwareLanguageOptions = {
	parser: typescriptEslintParser,
	parserOptions: {projectService: {allowDefaultProject: ['file.ts', 'file.tsx', 'file.js']}},
};

const typeAware = (code, filename = 'file.ts') => ({code, filename, languageOptions: typeAwareLanguageOptions});

test({
	valid: [
		typeAware('function fn(value?: number) { delete ((value ?? 1) as any); }'),
		{code: 'const fn = value => delete (value ?? 1)!;', languageOptions: {parser: parsers.typescript}},
	],
	invalid: [
		...['[0];', '(() => {})();', '`text`;'].map(statement => ({
			...typeAware(`function fn(value?: string) { const result = value ?? "none" as const // keep\n${statement} return result; }`),
			output: `function fn(value: string = "none" as const) { const result = value; // keep\n${statement} return result; }`,
		})),
		{
			...typeAware('function fn(value?: number) { return class { field = value ?? 1 as const\n["method"]() {} }; }'),
			output: 'function fn(value: number = 1 as const) { return class { field = value;\n["method"]() {} }; }',
		},
		{
			...typeAware('const fn = (value?: number) => value ?? 1 as const'),
			output: 'const fn = (value: number = 1 as const) => value',
		},
	].map(testCase => ({...testCase, errors: [{messageId: 'preferDefaultParameterOverFallback'}]})),
});

test({
	valid: [
		typeAware('const fn = (value?: boolean) => value || true as const;'),
		typeAware('const fn = (value?: number | null) => value ?? 1 as const;'),
		typeAware('const fn = (value?: readonly string[]) => value ?? [] as const;'),
		typeAware('const fn = (value?: string) => value ?? "none" as string;'),
		typeAware('const fn = (value?: number) => [value ?? 1 as const, value ?? 2 as const];'),
		typeAware('const fn = (fallback: string[] | false, value?: string[] | false) => value || fallback;'),
		typeAware('const fn = (fallback: symbol, value?: symbol | null) => value || fallback;'),
	],
	invalid: [
		{
			...typeAware('const fn = (value?: "on" | "off") => value ?? "on" as const;'),
			output: 'const fn = (value: "on" | "off" = "on" as const) => value;',
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		},
		{
			...typeAware('const fn = (value?: string) => value ?? `none` as const;'),
			output: 'const fn = (value: string = `none` as const) => value;',
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		},
		{
			...typeAware('const fn = ({count}: {count?: number}) => count ?? <const>+1;'),
			output: 'const fn = ({count = <const>+1}: {count?: number}) => count;',
			errors: [{messageId: 'preferDestructuringDefaultOverFallback'}],
		},
		{
			...typeAware('function fn(value?: bigint) { value ??= -1n as const; return value; }'),
			output: 'function fn(value: bigint = -1n as const) { return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(value?: RegExp) { value ??= /a/; return value; }'),
			output: 'function fn(value: RegExp = /a/) { return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('const fn = (value?: string) => value ?? "none" /* keep */ as const;'),
			errors: [{messageId: 'preferDefaultParameterOverFallback', suggestions: []}],
		},
		{
			...typeAware('const fn = (value?: number) => [value ?? +1 as const, value ?? 1];'),
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = (value: number = +1 as const) => [value, value];'}],
			}],
		},
	],
});

test({
	valid: [
		typeAware('function fn(value?: number) { type Size = number; "use strict"; return value ?? 1; }'),
		typeAware('function fn(value?: number) { const enum Size { Small } "use strict"; return value ?? 1; }'),
		typeAware('function fn(value?: number) { "first"; "use strict" as const; value ??= 1; return value; }'),
		typeAware(String.raw`function fn(value?: number) { "use\x20strict"; return value ?? 1; }`),
		typeAware('function fn(value?: number) { return [eval("value"), value ?? 1]; }'),
		typeAware('function fn(value?: number, copy = eval("value")) { value ??= 1; return [copy, value]; }'),
		typeAware('function fn(options: {value?: number}) { const {value} = options; return [() => eval("value"), value ?? 1]; }'),
	],
	invalid: [
		{
			...typeAware('function fn(value?: number) { return [eval?.("typeof value"), value ?? 1]; }'),
			output: 'function fn(value: number = 1) { return [eval?.("typeof value"), value]; }',
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		},
		{
			...typeAware('const fn = (value /* count */?: number) => value ?? 1;'),
			output: 'const fn = (value /* count */: number = 1) => value;',
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		},
		{
			...typeAware('function fn(value?: /* count */ number) { value ??= 1; return value; }'),
			output: 'function fn(value: /* count */ number = 1) { return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
	],
});

const destructuringDefaults = [
	{
		code: 'type Options = {label?: string}; function fn(options: Options | undefined, defaults: Options) { const {label} = options ?? defaults; return label ?? "none"; }',
		output: 'type Options = {label?: string}; function fn(options: Options | undefined, defaults: Options) { const {label = "none"} = options ?? defaults; return label; }',
	},
	{
		code: 'function fn(input: {items?: string[]}, defaults: string[]) { const [first] = input.items || defaults; return first ?? "none"; }',
		output: 'function fn(input: {items?: string[]}, defaults: string[]) { const [first = "none"] = input.items || defaults; return first; }',
	},
	{
		code: 'function fn(archived: boolean, active: string[], history: string[]) { const [first] = archived ? history : active; return first ?? "none"; }',
		output: 'function fn(archived: boolean, active: string[], history: string[]) { const [first = "none"] = archived ? history : active; return first; }',
	},
	{
		code: 'function fn(archived: boolean, active?: string[], history?: string[]) { const [first] = (archived ? history : active) ?? []; return first ?? "none"; }',
		output: 'function fn(archived: boolean, active?: string[], history?: string[]) { const [first = "none"] = (archived ? history : active) ?? []; return first; }',
	},
	{
		code: 'function fn([, label]: readonly (string | undefined)[]) { return label ?? "none"; }',
		output: 'function fn([, label = "none"]: readonly (string | undefined)[]) { return label; }',
	},
	{
		code: 'function fn({counts: [count] = []}: {counts?: (number | undefined)[]}) { return count ?? 0; }',
		output: 'function fn({counts: [count = 0] = []}: {counts?: (number | undefined)[]}) { return count; }',
	},
	{
		code: 'const fn = ({settings: {"custom-key": name}}: {settings: {"custom-key"?: string}}) => name ?? "none";',
		output: 'const fn = ({settings: {"custom-key": name = "none"}}: {settings: {"custom-key"?: string}}) => name;',
	},
	{
		code: 'const fn = ({settings: {label} = {}}: {settings?: {label?: string}}) => label ?? "none";',
		output: 'const fn = ({settings: {label = "none"} = {}}: {settings?: {label?: string}}) => label;',
	},
	{
		code: 'function fn(options: {settings?: {label?: string}}) { const {settings: {label} = {}} = options; return label ?? "none"; }',
		output: 'function fn(options: {settings?: {label?: string}}) { const {settings: {label = "none"} = {}} = options; return label; }',
	},
	{
		code: 'function fn(defaults: {count: number}, [{count} = defaults]: {count: number}[]) { return count ?? 0; }',
		output: 'function fn(defaults: {count: number}, [{count = 0} = defaults]: {count: number}[]) { return count; }',
	},
	{
		code: 'function fn(items: {label?: string}[]) { return items.map(({label}) => label ?? "none"); }',
		output: 'function fn(items: {label?: string}[]) { return items.map(({label = "none"}) => label); }',
	},
	{
		code: 'function fn(items: {active: boolean; label?: string}[]) { for (const {label} of items.filter(item => item.active)) { return label ?? "none"; } }',
		output: 'function fn(items: {active: boolean; label?: string}[]) { for (const {label = "none"} of items.filter(item => item.active)) { return label; } }',
	},
	{
		code: 'function fn(items: {options: {enabled?: boolean}}[]) { return items.filter(({options: {enabled}}) => enabled ?? true); }',
		output: 'function fn(items: {options: {enabled?: boolean}}[]) { return items.filter(({options: {enabled = true}}) => enabled); }',
	},
	{
		code: 'function fn(rows: (string | undefined)[][]) { return rows.map(([label]) => label || ""); }',
		output: 'function fn(rows: (string | undefined)[][]) { return rows.map(([label = ""]) => label); }',
	},
	{
		code: 'const fn = (({name, label}) => label ?? name) satisfies (item: {name: string; label: string | undefined}) => string;',
		output: 'const fn = (({name, label = name}) => label) satisfies (item: {name: string; label: string | undefined}) => string;',
	},
	{
		code: 'function fn(names: string[]) { const [first] = names; return first ?? "none"; }',
		output: 'function fn(names: string[]) { const [first = "none"] = names; return first; }',
	},
	{
		code: 'function fn([first, second]: string[]) { return second ?? first; }',
		output: 'function fn([first, second = first]: string[]) { return second; }',
	},
	{
		code: 'function fn({name, label}: {name?: string; label?: string}) { return label ?? name; }',
		output: 'function fn({name, label = name}: {name?: string; label?: string}) { return label; }',
	},
	{
		code: 'function fn(colors: Record<string, "red" | "green">) { const {primary, accent} = colors; return accent || primary; }',
		output: 'function fn(colors: Record<string, "red" | "green">) { const {primary, accent = primary} = colors; return accent; }',
	},
	{
		code: 'function fn(names: string[]) { const [first = "none", second] = names; return second ?? first; }',
		output: 'function fn(names: string[]) { const [first = "none", second = first] = names; return second; }',
	},
	{
		code: 'function fn({fallback = false, enabled}: Record<string, false>) { return enabled || fallback; }',
		output: 'function fn({fallback = false, enabled = fallback}: Record<string, false>) { return enabled; }',
	},
	{
		code: 'function fn(fallback: string, [label]: string[]) { return label ?? fallback; }',
		output: 'function fn(fallback: string, [label = fallback]: string[]) { return label; }',
	},
	{
		code: 'function fn(fallback: false, {enabled}: Record<string, boolean>) { return enabled || fallback; }',
		output: 'function fn(fallback: false, {enabled = fallback}: Record<string, boolean>) { return enabled; }',
	},
	{
		code: 'function fn(text: string) { const [, label] = text.split(","); return label ?? "none"; }',
		output: 'function fn(text: string) { const [, label = "none"] = text.split(","); return label; }',
	},
	{
		code: 'function fn(options?: {message?: string}) { const {message} = options ?? {}; return () => message ?? "Aborted"; }',
		output: 'function fn(options?: {message?: string}) { const {message = "Aborted"} = options ?? {}; return () => message; }',
	},
	{
		code: 'function fn(input?: {items: string[]}) { const [first, ...rest] = input?.items || []; return [first ?? "none", rest] as const; }',
		output: 'function fn(input?: {items: string[]}) { const [first = "none", ...rest] = input?.items || []; return [first, rest] as const; }',
	},
	{
		code: 'function fn(text?: string) { const [first] = text?.split(",") ?? []; return first ?? "none"; }',
		output: 'function fn(text?: string) { const [first = "none"] = text?.split(",") ?? []; return first; }',
	},
	{
		code: 'async function fn(client: {read(): Promise<{encoded?: boolean}>}) { const {encoded} = await client.read(); return encoded ?? false; }',
		output: 'async function fn(client: {read(): Promise<{encoded?: boolean}>}) { const {encoded = false} = await client.read(); return encoded; }',
	},
	{
		code: 'declare module "settings" { export const enabled: boolean | undefined; } async function fn() { const {enabled} = await import("settings"); return enabled ?? false; }',
		output: 'declare module "settings" { export const enabled: boolean | undefined; } async function fn() { const {enabled = false} = await import("settings"); return enabled; }',
	},
	{
		code: 'async function fn(read: <T>() => Promise<T>) { const {label} = await read<{label?: string}>(); return label ?? "none"; }',
		output: 'async function fn(read: <T>() => Promise<T>) { const {label = "none"} = await read<{label?: string}>(); return label; }',
	},
	{
		code: 'function fn(read: <T>() => T) { const {label} = (read<{label?: string}>)(); return label ?? "none"; }',
		output: 'function fn(read: <T>() => T) { const {label = "none"} = (read<{label?: string}>)(); return label; }',
	},
	{
		code: 'function fn(read: <Key, Value = number>(key: Key) => Value[]) { const [count] = read<string>("items"); return count ?? 0; }',
		output: 'function fn(read: <Key, Value = number>(key: Key) => Value[]) { const [count = 0] = read<string>("items"); return count; }',
	},
	{
		code: 'function fn(items: (string | undefined)[]) { const [label] = Array.from<string | undefined>(items); return label ?? "none"; }',
		output: 'function fn(items: (string | undefined)[]) { const [label = "none"] = Array.from<string | undefined>(items); return label; }',
	},
	{
		code: 'function fn(Options: new () => {label?: string}) { const {label} = new Options(); return label ?? "none"; }',
		output: 'function fn(Options: new () => {label?: string}) { const {label = "none"} = new Options(); return label; }',
	},
	{
		code: 'function fn(flag: boolean, Box: new <T>(value: T) => {value: T}) { const {value} = new Box<number | undefined>(flag ? 1 : undefined); return value ?? 0; }',
		output: 'function fn(flag: boolean, Box: new <T>(value: T) => {value: T}) { const {value = 0} = new Box<number | undefined>(flag ? 1 : undefined); return value; }',
	},
	{
		code: 'class Item { label?: string; format() { const {label} = this; return label ?? "none"; } }',
		output: 'class Item { label?: string; format() { const {label = "none"} = this; return label; } }',
	},
	{
		code: 'function fn({0: label}: readonly string[]) { return label || ""; }',
		output: 'function fn({0: label = ""}: readonly string[]) { return label; }',
	},
	{
		code: 'function fn(counts: Record<string, number>) { const {total} = counts; return total ?? 0; }',
		output: 'function fn(counts: Record<string, number>) { const {total = 0} = counts; return total; }',
	},
	{
		code: 'function fn(response: {status: number}) { const {status} = response; return status ?? 0; }',
		output: 'function fn(response: {status: number}) { const {status = 0} = response; return status; }',
	},
	{
		code: 'type Format = "" | "json" | "text"; function fn(response: {responseType: Format}) { const {responseType} = response; return responseType ?? ""; }',
		output: 'type Format = "" | "json" | "text"; function fn(response: {responseType: Format}) { const {responseType = ""} = response; return responseType; }',
	},
	{
		code: 'function fn(modes: Record<string, "light" | "dark">) { const {theme} = modes; return theme || "light"; }',
		output: 'function fn(modes: Record<string, "light" | "dark">) { const {theme = "light"} = modes; return theme; }',
	},
	{
		code: 'function fn([bit]: (0 | 1)[]) { return bit ?? 0; }',
		output: 'function fn([bit = 0]: (0 | 1)[]) { return bit; }',
	},
	{
		code: 'function fn(input: {options: {label: string}}) { const {label} = input.options; return label || ""; }',
		output: 'function fn(input: {options: {label: string}}) { const {label = ""} = input.options; return label; }',
	},
	{
		code: 'function fn(flag: boolean) { const {count}: {count: number | undefined} = {count: flag ? 1 : undefined}; return count ?? 0; }',
		output: 'function fn(flag: boolean) { const {count = 0}: {count: number | undefined} = {count: flag ? 1 : undefined}; return count; }',
	},
	{
		code: 'function fn(read: <T>() => T) { const {label} = read() as {label?: string}; return label ?? "none"; }',
		output: 'function fn(read: <T>() => T) { const {label = "none"} = read() as {label?: string}; return label; }',
	},
	{
		code: 'function fn(read: <T>() => T) { const {label} = (read() as {label?: string} | undefined)!; return label ?? "none"; }',
		output: 'function fn(read: <T>() => T) { const {label = "none"} = (read() as {label?: string} | undefined)!; return label; }',
	},
	{
		code: 'function fn(read?: () => {label?: string}) { const {label} = read!(); return label ?? "none"; }',
		output: 'function fn(read?: () => {label?: string}) { const {label = "none"} = read!(); return label; }',
	},
	{
		code: 'function fn(read: <T>() => T) { const {label} = (read as () => {label?: string})(); return label ?? "none"; }',
		output: 'function fn(read: <T>() => T) { const {label = "none"} = (read as () => {label?: string})(); return label; }',
	},
	{
		code: 'function fn(flag: boolean) { const {count} = <{count: number | undefined}>{count: flag ? 1 : undefined}; return count ?? 0; }',
		output: 'function fn(flag: boolean) { const {count = 0} = <{count: number | undefined}>{count: flag ? 1 : undefined}; return count; }',
	},
	{
		code: 'function fn(defaults: {label: string | undefined}, {label} = defaults) { return label ?? "none"; }',
		output: 'function fn(defaults: {label: string | undefined}, {label = "none"} = defaults) { return label; }',
	},
	{
		code: 'function fn(defaults: {label?: string}, {settings: {label} = defaults} = {}) { return label ?? "none"; }',
		output: 'function fn(defaults: {label?: string}, {settings: {label = "none"} = defaults} = {}) { return label; }',
	},
	{
		code: 'function fn({enabled}: Record<string, boolean>) { return enabled ?? true; }',
		output: 'function fn({enabled = true}: Record<string, boolean>) { return enabled; }',
	},
];

test({
	valid: [
		typeAware('function fn(names: (string | null)[]) { const [first] = names; return first ?? "none"; }'),
		typeAware('function fn([mode]: ("light" | "dark" | null)[]) { return mode ?? "light"; }'),
		typeAware('function fn([mode]: ("" | "light")[]) { return mode || "light"; }'),
		typeAware('function fn(fallback: string, [label]: string[]) { return label || fallback; }'),
		typeAware('function fn(fallback: string, [label]: string[]) { fallback = "changed"; return label ?? fallback; }'),
		typeAware('function fn({total}: Record<string, number | null>) { return total ?? 0; }'),
		typeAware('function fn([count]: number[]) { return count || 0; }'),
		typeAware('function fn(input: {count?: number}) { let {count} = input; count = undefined; return count ?? 0; }'),
		typeAware('function fn(items: {label?: string | null}[]) { return items.map(({label}) => label ?? "none"); }'),
		typeAware('function fn(input: {name: string; label?: string}) { let {name, label} = input; name = "changed"; return label ?? name; }'),
	],
	invalid: [
		...destructuringDefaults.map(({code, output}) => ({...typeAware(code), output})),
		{
			...typeAware('function Label({text}: {text?: string}) { return <span>{text ?? "none"}</span>; }', 'file.tsx'),
			output: 'function Label({text = "none"}: {text?: string}) { return <span>{text}</span>; }',
		},
		{
			...typeAware('const fn = ({label}: {label?: string}) => label ?? "none";'),
			output: 'const fn = ({label = "none"}: {label?: string}) => label;',
		},
		{
			...typeAware('function fn(fallback: string[], {items}: {items?: string[]}) { return items || fallback; }'),
			output: 'function fn(fallback: string[], {items = fallback}: {items?: string[]}) { return items; }',
		},
		{
			...typeAware('export {}; declare const options: {phase?: "request" | "connect"}; const {phase: timeoutPhase} = options; use(timeoutPhase ?? `request`);'),
			output: 'export {}; declare const options: {phase?: "request" | "connect"}; const {phase: timeoutPhase = `request`} = options; use(timeoutPhase);',
		},
		{
			...typeAware('function fn({count}: {count?: number} = {}) { return(count)??-1; }'),
			output: 'function fn({count = -1}: {count?: number} = {}) { return count; }',
		},
		{
			...typeAware('const fn = ({enabled}: {enabled?: boolean}) => enabled ?? false;'),
			output: 'const fn = ({enabled = false}: {enabled?: boolean}) => enabled;',
		},
		{
			...typeAware('function fn(options: {count?: number}) { const {count} = options; return count ?? 0; }'),
			output: 'function fn(options: {count?: number}) { const {count = 0} = options; return count; }',
		},
		{
			...typeAware('export {}; let {count}: {count?: number} = {}; use(count ?? 0);'),
			output: 'export {}; let {count = 0}: {count?: number} = {}; use(count);',
		},
		{
			...typeAware('function fn(input: {count?: number; index: number}) { let {count, index} = input; index++; return [count ?? 0, index]; }'),
			output: 'function fn(input: {count?: number; index: number}) { let {count = 0, index} = input; index++; return [count, index]; }',
		},
		{
			...typeAware('function fn({0: value}: (number | undefined)[]) { return value ?? 1; }'),
			output: 'function fn({0: value = 1}: (number | undefined)[]) { return value; }',
		},
		{
			...typeAware('function fn(input: (boolean | undefined)[]) { const [enabled] = input; return enabled || false; }'),
			output: 'function fn(input: (boolean | undefined)[]) { const [enabled = false] = input; return enabled; }',
		},
		{
			...typeAware('function fn(options: Record<string, number | undefined>) { const {["retry" + "Count"]: count} = options; return count ?? 3; }'),
			output: 'function fn(options: Record<string, number | undefined>) { const {["retry" + "Count"]: count = 3} = options; return count; }',
		},
		{
			...typeAware('const key = "count"; function fn(options: {count?: number}) { const {[key]: count} = options; return count ?? 3; }'),
			output: 'const key = "count"; function fn(options: {count?: number}) { const {[key]: count = 3} = options; return count; }',
		},
		{
			...typeAware('export {}; declare const options: {nested: {count?: number}}; const {nested: {[`count`]: count}} = options; use(count ?? 1);'),
			output: 'export {}; declare const options: {nested: {count?: number}}; const {nested: {[`count`]: count = 1}} = options; use(count);',
		},
	].map(testCase => ({...testCase, errors: [{messageId: 'preferDestructuringDefaultOverFallback'}]})),
});

const discriminatedInput = 'type Input = {enabled: true; payload: string} | {enabled?: false; payload: number};';

test({
	valid: [],
	invalid: [
		{
			code: 'function fn({enabled, payload}: Input) { if (enabled ?? false) { return 0; } return payload.toFixed(); }',
			output: 'function fn({enabled = false, payload}: Input) { if (enabled) { return 0; } return payload.toFixed(); }',
		},
		{
			code: 'function fn(input: Input) { const {enabled} = input; if (enabled || false) { return 0; } return input.payload; }',
			output: 'function fn(input: Input) { const {enabled = false} = input; if (enabled) { return 0; } return input.payload; }',
		},
		{
			code: 'function fn<T extends Input>({enabled, payload}: T) { if (enabled ?? false) { return 0; } return payload; }',
			output: 'function fn<T extends Input>({enabled = false, payload}: T) { if (enabled) { return 0; } return payload; }',
		},
	].map(({code, output}) => ({
		...typeAware(`${discriminatedInput} ${code}`),
		errors: [{
			messageId: 'preferDestructuringDefaultOverFallback',
			suggestions: [{messageId: 'moveDefaultToDeclaration', output: `${discriminatedInput} ${output}`}],
		}],
	})),
});

test({
	valid: [],
	invalid: [
		{code: 'const fn = ({label} = {label: "a" as string | undefined}) => label ?? "b";', output: 'const fn = ({label = "b"} = {label: "a" as string | undefined}) => label;'},
		{code: 'function fn() { const {count} = {count: 1}; return count ?? 0; }', output: 'function fn() { const {count = 0} = {count: 1}; return count; }'},
		{
			code: 'function fn(flag: boolean) { const {count} = {count: flag ? 1 : undefined} as const; return count ?? 1; }',
			output: 'function fn(flag: boolean) { const {count = 1} = {count: flag ? 1 : undefined} as const; return count; }',
		},
		{
			code: 'function fn(flag: boolean) { const {count} = {count: flag ? 1 : undefined} satisfies {count: number | undefined}; return count ?? 0; }',
			output: 'function fn(flag: boolean) { const {count = 0} = {count: flag ? 1 : undefined} satisfies {count: number | undefined}; return count; }',
		},
		{
			code: 'function fn(flag: boolean) { const {count} = {count: flag ? 1 : undefined}; return count ?? 0; }',
			output: 'function fn(flag: boolean) { const {count = 0} = {count: flag ? 1 : undefined}; return count; }',
		},
		{
			code: 'function fn(flag: boolean) { const [count] = flag ? [1, undefined] : []; return count ?? 0; }',
			output: 'function fn(flag: boolean) { const [count = 0] = flag ? [1, undefined] : []; return count; }',
		},
		{
			code: 'function fn(values?: number[]) { const [value] = values ?? Array.of(1); return value ?? 0; }',
			output: 'function fn(values?: number[]) { const [value = 0] = values ?? Array.of(1); return value; }',
		},
		{
			code: 'function fn(flag: boolean) { const [count] = Array.of(flag ? 1 : undefined); return count ?? 0; }',
			output: 'function fn(flag: boolean) { const [count = 0] = Array.of(flag ? 1 : undefined); return count; }',
		},
		{
			code: 'function fn(flag: boolean, Box: new <T>(value: T) => {value: T}) { const {value} = new Box(flag ? 1 : undefined); return value ?? 0; }',
			output: 'function fn(flag: boolean, Box: new <T>(value: T) => {value: T}) { const {value = 0} = new Box(flag ? 1 : undefined); return value; }',
		},
		{
			code: 'function fn(flag: boolean, list: (item: unknown) => unknown[]) { const [count] = (list as typeof Array.of)(flag ? 1 : undefined); return count ?? 0; }',
			output: 'function fn(flag: boolean, list: (item: unknown) => unknown[]) { const [count = 0] = (list as typeof Array.of)(flag ? 1 : undefined); return count; }',
		},
		{
			code: 'function fn(flag: boolean) { const {count} = (() => ({count: flag ? 1 : undefined}))(); return count ?? 0; }',
			output: 'function fn(flag: boolean) { const {count = 0} = (() => ({count: flag ? 1 : undefined}))(); return count; }',
		},
		{
			code: 'async function fn(flag: boolean) { const {count} = await Promise.resolve({count: flag ? 1 : undefined}); return count ?? 0; }',
			output: 'async function fn(flag: boolean) { const {count = 0} = await Promise.resolve({count: flag ? 1 : undefined}); return count; }',
		},
		{
			code: 'function fn(flag: boolean, list?: typeof Array.of) { const [count] = list?.(flag ? 1 : undefined) ?? []; return count ?? 0; }',
			output: 'function fn(flag: boolean, list?: typeof Array.of) { const [count = 0] = list?.(flag ? 1 : undefined) ?? []; return count; }',
		},
		{
			code: 'function fn(flag: boolean) { const {count} = (flag ? {count: 1} : undefined) ?? {}; return count ?? 0; }',
			output: 'function fn(flag: boolean) { const {count = 0} = (flag ? {count: 1} : undefined) ?? {}; return count; }',
		},
		{
			code: 'type Base = {id: number}; type Detail = {id: number; name: string}; function fn(items: (string | Base | Detail)[]) { const [item] = items; return item ?? ""; }',
			output: 'type Base = {id: number}; type Detail = {id: number; name: string}; function fn(items: (string | Base | Detail)[]) { const [item = ""] = items; return item; }',
		},
		{code: 'const fn = ({value}: {value?: 0 | 1}) => value || 0;', output: 'const fn = ({value = 0}: {value?: 0 | 1}) => value;'},
		{code: 'function fn([bit]: (0 | 1)[]) { return bit || 0; }', output: 'function fn([bit = 0]: (0 | 1)[]) { return bit; }'},
		{code: 'enum Mode { Off, On } function fn([mode]: Mode[]) { return mode ?? 0; }', output: 'enum Mode { Off, On } function fn([mode = 0]: Mode[]) { return mode; }'},
		{code: 'const fn = ({"0": value}: [number?]) => value ?? 1;', output: 'const fn = ({"0": value = 1}: [number?]) => value;'},
		{code: 'const key = 0; const fn = ({[key]: value}: [number?]) => value ?? 1;', output: 'const key = 0; const fn = ({[key]: value = 1}: [number?]) => value;'},
		{
			code: 'function fn(key: number, {[key]: value}: (number | undefined)[]) { return value ?? 1; }',
			output: 'function fn(key: number, {[key]: value = 1}: (number | undefined)[]) { return value; }',
		},
		{
			code: 'declare const key: string; const fn = ({[key]: value}: Record<string, number | undefined>) => value ?? 1;',
			output: 'declare const key: string; const fn = ({[key]: value = 1}: Record<string, number | undefined>) => value;',
		},
		{code: 'const fn = ({mode}: {mode?: "a" | "b"}) => (mode ?? "a") === "a" ? 0 : mode ?? "a";', output: 'const fn = ({mode = "a"}: {mode?: "a" | "b"}) => (mode) === "a" ? 0 : mode;'},
		{
			code: 'export {}; declare const pair: [number | undefined, number | null]; pair.shift(); const [count] = pair; use(count ?? 0);',
			output: 'export {}; declare const pair: [number | undefined, number | null]; pair.shift(); const [count = 0] = pair; use(count);',
		},
		{code: 'const {count}: {count?: number} = {}; use(count ?? 0);', output: 'const {count = 0}: {count?: number} = {}; use(count);'},
		{code: 'let {count}: {count?: number} = {}; use(count ?? 0);', output: 'let {count = 0}: {count?: number} = {}; use(count);'},
		{code: 'function fn([count]: Iterable<number | undefined>) { return count ?? 0; }', output: 'function fn([count = 0]: Iterable<number | undefined>) { return count; }'},
		{code: 'function fn([{count}]: [{count?: number}]) { return count ?? 0; }', output: 'function fn([{count = 0}]: [{count?: number}]) { return count; }'},
		{code: 'const fn = <T>({fallback, value}: {fallback: T; value?: T}) => value ?? fallback;', output: 'const fn = <T>({fallback, value = fallback}: {fallback: T; value?: T}) => value;'},
		{code: 'const fn = ({count}: {count?: number}) => count ?? /* keep */ 0;'},
	].map(({code, output}) => ({
		...typeAware(code),
		errors: [{
			messageId: 'preferDestructuringDefaultOverFallback',
			suggestions: output ? [{messageId: 'moveDefaultToDeclaration', output}] : [],
		}],
	})),
});

// Use a project so the parser reads the edited source when RuleTester checks suggestion syntax.
const withoutStrictNullChecks = {
	filename: 'test/fixtures/prefer-path2d/dummy.ts',
	languageOptions: {parser: parsers.typescript, parserOptions: {project: 'test/fixtures/prefer-path2d/tsconfig.json'}},
};

test({
	valid: [],
	invalid: [
		{languageOptions: {parser: parsers.typescript}},
		withoutStrictNullChecks,
	].map(options => ({
		...options,
		code: 'function fn({count}: {count?: number}) { return(count)??0; }',
		errors: [{
			messageId: 'preferDestructuringDefaultOverFallback',
			suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn({count = 0}: {count?: number}) { return count; }'}],
		}],
	})),
});

const nullableEnd = 'function fn({start, end}: {start?: number; end?: number | null}) { end ??= start; return end; } fn({start: 10, end: null});';

test({
	valid: [typeAware(nullableEnd)],
	invalid: [{
		...withoutStrictNullChecks,
		code: nullableEnd,
		errors: [{
			messageId: 'preferDestructuringDefaultOverReassignment',
			suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn({start, end = start}: {start?: number; end?: number | null}) { return end; } fn({start: 10, end: null});'}],
		}],
	}, {
		...withoutStrictNullChecks,
		code: 'function fn([first]: string[]) { return first ?? "none"; } fn([null]);',
		errors: [{
			messageId: 'preferDestructuringDefaultOverFallback',
			suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn([first = "none"]: string[]) { return first; } fn([null]);'}],
		}],
	}, {
		...withoutStrictNullChecks,
		code: 'function fn(fallback: undefined, value?: undefined) { return value ?? fallback; } fn(undefined, null);',
		errors: [{
			messageId: 'preferDefaultParameterOverFallback',
			suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(fallback: undefined, value: undefined = fallback) { return value; } fn(undefined, null);'}],
		}],
	}],
});

const incompatibleResultCases = [
	'function fn([{count} = {count: 1}]: {count: number}[]) { return count ?? 0; }',
	'function fn({settings: {count} = {count: 1}}: Record<string, {count: number}>) { count ??= 0; return count; }',
	'function fn(items: {count: number}[]) { const [{count} = {count: 1}]: {count: number}[] = items; return count ?? 0; }',
	'const fn = ({settings: {label} = {label: "a" as string | undefined}} = {}) => label ?? "b";',
	'function fn(flag: boolean) { const {settings: {count} = {count: flag ? 1 : undefined}} = {}; return count ?? 0; }',
	'function fn(name: number | undefined, repo: number | undefined): number { if (typeof name === "number") { return repo ?? name; } return 0; }',
	'const fn: (name?: number, repo?: number) => number = (name, repo) => typeof name === "number" ? repo ?? name : 0;',
	'function read(fallback: {readonly size: number}, options?: {size: number}) { return options ?? fallback; }',
	'function run(fallback: (value: number, label?: string) => void, callback?: (value: number) => void) { (callback ?? fallback)(1, "label"); }',
	'type Base = {size: number}; type Detail = {size: number; label: string}; function read(fallback: Base, value?: Base | Detail | string) { return value ?? fallback; }',
	...[
		'function run(fallback: General, receiver?: General | Special) { (receiver || fallback).handle("cat"); }',
		'function run(fallback: General, receiver?: General | Special) { receiver = receiver ?? fallback; receiver.handle("cat"); }',
		'function run({fallback, receiver}: {fallback: General; receiver?: General | Special}) { (receiver ?? fallback).handle("cat"); }',
	].map(code => `type General = {handle(value: string): void}; type Special = {tag: string; handle(value: "dog"): void}; ${code}`),
	'declare const key: unique symbol; function fn(fallback: typeof key, {token}: {token?: typeof key}): typeof key { return token ?? fallback; }',
	'function fn(name: string, repo?: string | null): string { return repo ?? name; }',
	'function fn(repo?: string | null): string { return repo ?? "default"; }',
	'function fn(name: true, repo?: boolean): true { return repo || name; }',
	'function fn(repo?: boolean): true { return repo || true; }',
	'const fn: (name: string, repo?: string | null) => string = (name, repo) => repo ?? name;',
	'function fn({name, repo}: {name: string; repo?: string | null}): string { return repo ?? name; }',
	'function fn(name: string, repo?: string | null): string { repo ??= name; return repo; }',
	'function fn(name: true, repo?: boolean): true { repo ||= name; return repo; }',
	'function fn(name: string, repo?: string | null): string { repo = repo ?? name; return repo; }',
];

const nullableFallbackCases = [
	'const fn = (a: unknown, b: unknown) => b ?? a;',
	'const fn = (a: unknown, b: unknown) => b || a;',
	'function fn(name: string | null, repo?: string | null): string | null { return repo ?? name; }',
	'function fn(name: string | null, repo?: string | null) { return repo || name; }',
	'function fn(fallback: null | undefined, repo: string | null | undefined) { return repo ?? fallback; }',
	'function fn(fallback: string | null, repo?: string | null) { if (fallback === null) { return repo ?? fallback; } return ""; }',
	'const fn: (name: unknown, repo: unknown) => unknown = (name, repo) => repo ?? name;',
	'const fn = ({name, repo}: {name: string | null; repo?: string | null}) => repo ?? name;',
	'const fn = ([name, repo]: [unknown, unknown]) => repo || name;',
	'declare function consume(value: unknown): void; declare const options: {fallback: string | null; repo?: string | null}; const {fallback, repo} = options; consume(repo ?? fallback);',
	'declare function consume(value: unknown): void; declare const options: [unknown, unknown]; const [fallback, repo] = options; consume(repo || fallback);',
	'function fn(name: unknown, repo: unknown) { repo ??= name; return repo; }',
	'function fn(name: unknown, repo: unknown) { repo ||= name; return repo; }',
	'function fn(name: string | null, repo?: string | null) { repo = repo ?? name; return repo; }',
	'function fn(name: string | null, repo?: string | null) { repo = repo || name; return repo; }',
	'function fn<Value extends string | null>(name: Value, repo?: Value) { return repo ?? name; }',
	'function fn<Value extends object | null>({name, repo}: {name: Value; repo?: Value}) { return repo || name; }',
	'function fn<Value extends string | null>(name: Value, repo?: Value) { repo ??= name; return repo; }',
	'function fn<Value extends unknown>(name: Value | null, repo?: Value | null) { return repo ?? name; }',
];

const anyTypeCases = [
	'function fn(repo) { return repo ?? 3; } fn("text");',
	'function fn(repo) { repo ??= 3; return repo; } fn("text");',
	'function fn(repo) { repo = repo || 3; return repo; } fn("text");',
	'function fn(name: any, repo?: string) { return repo ?? name; } const value: number = fn(3);',
	'function fn(name: any, repo?: string) { return repo || name; } const value: number = fn(3);',
	'function fn(name: any, repo?: string) { repo ||= name; return repo; }',
	'function fn(repo: any) { return repo ?? 3; }',
	'const fn: (repo: any) => any = repo => repo ?? 3;',
	'function fn({name, repo}: {name: any; repo?: string}) { return repo ?? name; }',
	'declare function consume(value: unknown): void; declare const options: any; const {repo} = options; consume(repo ?? 3);',
];

test({
	valid: [
		...anyTypeCases.map(code => typeAware(code)),
		typeAware('function fn(repo) { return repo ?? 3; } fn("text");', 'file.js'),
		typeAware('/** @param {*} [repo] */\nfunction fn(repo) { return repo ?? 3; }', 'file.js'),
	],
	invalid: [],
});

test({
	valid: incompatibleResultCases.map(code => typeAware(code)),
	invalid: [],
});

const falsyPrimitiveCases = [
	{type: 'number', fallback: '1'},
	{type: 'string', fallback: '"fallback"'},
	{type: 'bigint', fallback: '1n'},
].flatMap(({type, fallback}) => [
	`const fn = (value?: ${type}) => value || ${fallback};`,
	`const fn = ({value}: {value?: ${type}}) => value || ${fallback};`,
	`declare const options: [${type}?]; const [value] = options; console.log(value || ${fallback});`,
	`function fn(value?: ${type}) { value ||= ${fallback}; return value; }`,
	`function fn(value?: ${type}) { value = value || ${fallback}; return value; }`,
	`function fn<Value extends ${type}>(fallback: Value, value?: Value) { return value || fallback; }`,
	`function fn<Value extends ${type}>(fallback: Value, value?: Value) { value ||= fallback; return value; }`,
]);

const falsyLiteralCases = [
	{type: 'boolean', fallbackType: 'boolean'},
	{type: '0 | 1 | 2', fallbackType: '0 | 2'},
	{type: '"" | "other" | "value"', fallbackType: '"" | "other"'},
	{type: '0n | 1n | 2n', fallbackType: '0n | 2n'},
].flatMap(({type, fallbackType}) => [
	`function fn(fallback: ${fallbackType}, value?: ${type}) { return value || fallback; }`,
	`function fn(fallback: ${fallbackType}, value?: ${type}) { value ||= fallback; return value; }`,
	`function fn(fallback: ${fallbackType}, value?: ${type}) { value = value || fallback; return value; }`,
]);

const nonNullishTypeCases = ['{}', 'NonNullable<unknown>'].flatMap(type => [
	`function fn(fallback: ${type}, value?: ${type}) { return value || fallback; }`,
	`function fn(fallback: ${type}, value?: ${type}) { value ||= fallback; return value; }`,
	`function fn(fallback: ${type}, value?: ${type}) { value = value || fallback; return value; }`,
	`const fn = ({fallback, value}: {fallback: ${type}; value?: ${type}}) => value || fallback;`,
]);

const numericStructuralTypeCases = ['Number', '{valueOf(): number}'].flatMap(type => [
	`const fn = (value?: ${type}) => value || 0;`,
	`function fn(value?: ${type}) { value ||= 0; return value; }`,
	`function fn(value?: ${type}) { value = value || 0; return value; }`,
]);

test({
	valid: [
		...falsyPrimitiveCases.map(code => typeAware(code)),
		...falsyLiteralCases.map(code => typeAware(code)),
		...nonNullishTypeCases.map(code => typeAware(code)),
		...numericStructuralTypeCases.map(code => typeAware(code)),
		typeAware('function fn({fallback, flag}: Record<string, false>) { return flag || fallback; }'),
		typeAware('function fn({fallback, flag}: {fallback?: boolean; flag?: boolean}) { return flag || fallback; }'),
		typeAware('function fn([fallback]: false[], flag?: boolean) { return flag || fallback; }'),
		typeAware('function fn([initial]: false[], fallback = initial, flag?: boolean) { return flag || fallback; }'),
		typeAware('function fn({fallback}: Record<string, "">, label?: string) { label ||= fallback; return label; }'),
		typeAware('const fn = ({value}: {value?: Number}) => value || 0;'),
		typeAware('const fn: (value?: Number) => Number = value => value || 0;'),
		typeAware('enum Value { One = 1, Two = 2 } function fn(fallback: Value, value?: Value) { return value || fallback; }'),
		typeAware('enum Mode { Off = "", On = "on" } function fn(fallback: Mode, value?: Mode) { return value || fallback; }'),
		typeAware('enum Mode { Off = "", On = "on" } function fn(fallback: Mode, value?: Mode) { value ||= fallback; return value; }'),
		typeAware('function fn<Value extends {}>(fallback: Value, value?: Value) { return value || fallback; }'),
		typeAware('function fn(fallback: {toString(): string}, value?: {toString(): string}) { return value || fallback; }'),
		typeAware('/** @param {{}} name\n * @param {{}} [value] */\nfunction fn(name, value) { return value || name; }', 'file.js'),
		typeAware('function fn<Value extends boolean>(fallback: Value, value?: Value) { return value || fallback; }'),
		typeAware('function fn<Value extends 0 | 1>(fallback: Value, value?: Value) { return value || fallback; }'),
		typeAware('function fn<Value extends readonly string[] | null>(fallback: Value, value?: Value) { return value || fallback; }'),
		typeAware('const fn = ({fallback, value}: {fallback: boolean; value?: boolean}) => value || fallback;'),
		typeAware('/** @param {boolean} name\n * @param {boolean} [value] */\nfunction fn(name, value) { return value || name; }', 'file.js'),
		typeAware('const fn = (value?: number | null) => value || null;'),
		typeAware('const fn = (value?: number | string) => value || 1;'),
		typeAware('function fn<Value extends number | string>(fallback: Value, value?: Value) { return value || fallback; }'),
		typeAware('const fn: (value?: number) => number = value => value || 1;'),
		typeAware('function fn(name: string, repo?: string) { repo ||= name; return repo; }'),
		typeAware('declare const options: {fallback: null; repo?: string | null}; const {fallback, repo} = options; console.log(repo || fallback);'),
		typeAware('const fn = (value?: 0 | 1) => value || 1;'),
		typeAware('const fn = (value?: "" | "fallback") => value || "fallback";'),
		typeAware('const fn = (value?: 0n | 1n) => value || 1n;'),
		...['number', 'string', 'bigint'].map(type => typeAware(`/** @param {${type}} name\n * @param {${type}} [value] */\nfunction fn(name, value) { return value || name; }`, 'file.js')),
	],
	invalid: [
		{type: 'number', fallback: '1', literalType: '1 | 2'},
		{type: 'string', fallback: '"fallback"', literalType: '"fallback" | "other"'},
		{type: 'bigint', fallback: '1n', literalType: '1n | 2n'},
	].flatMap(({type, fallback, literalType}) => [
		{code: `const fn = (value?: ${type}) => value ?? ${fallback};`, output: `const fn = (value: ${type} = ${fallback}) => value;`},
		{code: `const fn = (value?: ${literalType}) => value || ${fallback};`, output: `const fn = (value: ${literalType} = ${fallback}) => value;`},
	]).map(({code, output}) => ({
		...typeAware(code),
		output,
		errors: [{messageId: 'preferDefaultParameterOverFallback'}],
	})),
});

test({
	valid: [],
	invalid: [
		{type: 'boolean', fallback: 'false'},
		{type: 'string', fallback: '""'},
		{type: 'bigint', fallback: '0n'},
		{type: '"" | "value"', fallback: '""'},
		{type: '0n | 1n', fallback: '0n'},
	].map(({type, fallback}) => ({
		...typeAware(`const fn = (value?: ${type}) => value || ${fallback};`),
		output: `const fn = (value: ${type} = ${fallback}) => value;`,
		errors: [{messageId: 'preferDefaultParameterOverFallback'}],
	})),
});

test({
	valid: [],
	invalid: [
		{
			...typeAware('const fn = (count?: number, suffix?: string) => [count ?? 0, suffix];'),
			output: 'const fn = (count: number = 0, suffix?: string) => [count, suffix];',
		},
		{
			...typeAware('function fn(fallback: false, flag?: boolean) { return flag || fallback; }'),
			output: 'function fn(fallback: false, flag: boolean = fallback) { return flag; }',
		},
		{
			...typeAware('function fn(value?: number, ...items: [label?: string, ...string[]]) { return value ?? 1; }'),
			output: 'function fn(value: number = 1, ...items: [label?: string, ...string[]]) { return value; }',
		},
		{
			...typeAware('class Example { constructor(value?: number, public suffix = "!") { use(value ?? 1); } }'),
			output: 'class Example { constructor(value: number = 1, public suffix = "!") { use(value); } }',
		},
		{
			...typeAware('enum Mode { Off = "", On = "on" } function fn(fallback: Mode, value?: Mode) { return value ?? fallback; }'),
			output: 'enum Mode { Off = "", On = "on" } function fn(fallback: Mode, value: Mode = fallback) { return value; }',
		},
		{
			...typeAware('enum Mode { Off = "off", On = "on" } function fn(fallback: Mode, value?: Mode) { return value || fallback; }'),
			output: 'enum Mode { Off = "off", On = "on" } function fn(fallback: Mode, value: Mode = fallback) { return value; }',
		},
		{
			...typeAware(String.raw`const fn = (\u0061?: string) => a ?? "default";`),
			output: String.raw`const fn = (\u0061: string = "default") => a;`,
		},
		{
			...typeAware('const fn = (value?: string, suffix = "!") => (value || "") + suffix;'),
			output: 'const fn = (value: string = "", suffix = "!") => (value) + suffix;',
		},
		...['{}', 'object', 'string[]', '() => void', 'symbol', 'number & {brand: true}'].map(type => ({
			...typeAware(`function fn(fallback: ${type}, value?: ${type}) { return value ?? fallback; }`),
			output: `function fn(fallback: ${type}, value: ${type} = fallback) { return value; }`,
		})),
		...['string[]', 'readonly [number, number]', 'symbol', 'readonly number[] | symbol', '() => void', 'new () => Date'].map(type => ({
			...typeAware(`function fn(fallback: ${type}, value?: ${type}) { return value || fallback; }`),
			output: `function fn(fallback: ${type}, value: ${type} = fallback) { return value; }`,
		})),
		...['string', 'object', '{}'].map(constraint => ({
			...typeAware(`function fn<Value extends ${constraint}>(name: Value, repo?: Value) { return repo ?? name; }`),
			output: `function fn<Value extends ${constraint}>(name: Value, repo: Value = name) { return repo; }`,
		})),
		...['"on" | "off"', 'readonly string[] | symbol'].map(constraint => ({
			...typeAware(`function fn<Value extends ${constraint}>(fallback: Value, value?: Value) { return value || fallback; }`),
			output: `function fn<Value extends ${constraint}>(fallback: Value, value: Value = fallback) { return value; }`,
		})),
	].map(testCase => ({...testCase, errors: [{messageId: 'preferDefaultParameterOverFallback'}]})),
});

test({
	valid: [],
	invalid: [
		{type: '0 | 1', fallback: '0'},
		{type: 'object'},
		{type: '{name: string}'},
		{type: 'number & {brand: true}'},
		{type: '(() => void) | (number & {brand: true})'},
	].map(({type, fallback = 'fallback'}) => ({
		...typeAware(`function fn(fallback: ${type}, value?: ${type}) { return value || ${fallback}; }`),
		errors: [{
			messageId: 'preferDefaultParameterOverFallback',
			suggestions: [{messageId: 'moveDefaultToDeclaration', output: `function fn(fallback: ${type}, value: ${type} = ${fallback}) { return value; }`}],
		}],
	})),
});

/* eslint-disable no-template-curly-in-string */
test({
	valid: [
		typeAware('function fn<Value extends `id-${string}` | "">(fallback: Value, value?: Value) { return value || fallback; }'),
	],
	invalid: [
		{
			...typeAware('function fn<Value extends `id-${string}`>(fallback: Value, value?: Value) { return value || fallback; }'),
			output: 'function fn<Value extends `id-${string}`>(fallback: Value, value: Value = fallback) { return value; }',
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		},
		{
			...typeAware('function fn(value?: `${string}px`) { value ||= "1px"; return value; }'),
			output: 'function fn(value: `${string}px` = "1px") { return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('const fn = (value?: `${number}`) => value || "1";'),
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = (value: `${number}` = "1") => value;'}],
			}],
		},
	],
});
/* eslint-enable no-template-curly-in-string */

test({
	valid: [
		typeAware('function fn(value?: number, copy = value) { value ??= 0; return [copy, value]; }'),
		'function fn(value) { (() => prepare())(); value ??= 1; return value; }',
		'function fn(run, args, value) { run?.(read, ...args); value ??= 1; return value; function read() { return value; } }',
		'function fn(value) { const read = () => value; value ??= 1; return read; }',
	],
	invalid: ['value ??= 1', 'value = value ?? 1'].map(assignment => ({
		...typeAware(`function fn(value?: number) { ${assignment}; return value; }`),
		output: 'function fn(value: number = 1) { return value; }',
		errors: [{messageId: 'preferDefaultParameters'}],
	})),
});

const destructuredParameterAssignments = [
	{
		code: 'function fn([start, end]: (number | undefined)[]) { end ??= start; return end; }',
		output: 'function fn([start, end = start]: (number | undefined)[]) { return end; }',
	},
	{
		code: 'function fn({start, end}: Record<string, number>) { end ??= start; return end; }',
		output: 'function fn({start, end = start}: Record<string, number>) { return end; }',
	},
	{
		code: 'function fn(names: string[], [first = "none", second] = names) { second ??= first; return second; }',
		output: 'function fn(names: string[], [first = "none", second = first] = names) { return second; }',
	},
	{
		code: 'function fn(fallback: number, {count}: Record<string, number>) { count ??= fallback; return count; }',
		output: 'function fn(fallback: number, {count = fallback}: Record<string, number>) { return count; }',
	},
	{
		code: 'function fn({enabled}: {enabled: boolean | "auto"}) { enabled ??= "auto"; return enabled; }',
		output: 'function fn({enabled = "auto"}: {enabled: boolean | "auto"}) { return enabled; }',
	},
	{
		code: 'function fn({enabled}: {enabled: boolean}) { enabled ||= false; return enabled; }',
		output: 'function fn({enabled = false}: {enabled: boolean}) { return enabled; }',
	},
	{
		code: 'function fn([count]: number[]) { count ??= 1; return count; }',
		output: 'function fn([count = 1]: number[]) { return count; }',
	},
	{
		code: 'function fn(prepare: () => void, {label}: {label?: string}) { prepare(); label ||= ""; return label; }',
		output: 'function fn(prepare: () => void, {label = ""}: {label?: string}) { prepare(); return label; }',
	},
	{
		code: 'function fn(items: {label?: string}[]) { return items.map(function ({label}) { label ??= "none"; return label; }); }',
		output: 'function fn(items: {label?: string}[]) { return items.map(function ({label = "none"}) { return label; }); }',
	},
	{
		code: 'const key = 1; function fn({[key]: count}: readonly (number | undefined)[]) { count ??= 0; return count; }',
		output: 'const key = 1; function fn({[key]: count = 0}: readonly (number | undefined)[]) { return count; }',
	},
	{
		code: 'function fn({count}: {count?: number} = {}) { count ??= 1; return count; }',
		output: 'function fn({count = 1}: {count?: number} = {}) { return count; }',
	},
	{
		code: 'function fn({size: count}: {size?: number}, scale: number) { count = count ?? 1; return count * scale; }',
		output: 'function fn({size: count = 1}: {size?: number}, scale: number) { return count * scale; }',
	},
	{
		code: 'function fn([label]: (string | undefined)[]) { label ||= ""; return label; }',
		output: 'function fn([label = ""]: (string | undefined)[]) { return label; }',
	},
];

test({
	valid: [
		'function fn({count = 0}) { count ??= 1; return count; }',
		'function fn({count, copy = count}) { count ??= 1; return copy; }',
		'function fn({count, copy = (count = 4)}) { count ??= 1; return copy; }',
		'function fn({count}, copy = count) { count ??= 1; return copy; }',
		'function fn({count}) { function reset() { count ??= 1; } return reset; }',
		'function fn(input) { let {count} = input; count ??= 1; return count; }',
		typeAware('function fn({count}: {count?: number | null}) { count ??= 1; return count; }'),
	],
	invalid: destructuredParameterAssignments.map(({code, output}) => ({
		...typeAware(code),
		output,
		errors: [{messageId: 'preferDestructuringDefaultOverReassignment'}],
	})),
});

test({
	valid: [],
	invalid: [
		{
			code: 'function fn({name, label}) { label ??= name; return label; }',
			options: [{checkFallbackExpressions: false}],
			errors: [{
				messageId: 'preferDestructuringDefaultOverReassignment',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn({name, label = name}) { return label; }'}],
			}],
		},
		{
			code: 'function fn({count}) { count ??= /* keep */ 0; return count; }',
			errors: [{messageId: 'preferDestructuringDefaultOverReassignment', suggestions: 0}],
		},
		{
			code: 'function fn(count) { count ??= 0; return ++count; }',
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'function fn(count = 0) { return ++count; }'}],
			}],
		},
	],
});

test({
	valid: [
		typeAware('function fn(count?: number) { const value = read(); count ??= 1; return value; function read() { return count; } }'),
		typeAware('function fn(skip: boolean, value?: number) { if (skip) { return read; } value ??= 1; return read; function read() { return value; } }'),
		typeAware('function fn(fallback: number, count?: number) { change(); count ??= fallback; return count; function change() { fallback = 2; } }'),
		typeAware('function fn(fallback: number, count?: number) { change(); count ??= fallback; return count; function change() { (fallback satisfies number) = 2; } }'),
		typeAware('function fn(fallback: number, count?: number) { (fallback! as number) = 2; return count ?? fallback; }'),
		typeAware('function fn(value?: number) { (value! as number) = 1; return value ?? 0; }'),
		typeAware('function fn(count?: number) { console.log(count); count ??= 1; return count; }'),
		typeAware('function fn(value?: number) { value ??= 1; const result = value; value = undefined; return result; }'),
		typeAware('function fn({value}: {value?: number}, next?: number) { value = value ?? 1; const result = value; value = next; return result; }'),
		typeAware('function fn(value?: number) { value ??= 1; (value satisfies number) = 2; }'),
	],
	invalid: [
		{
			...typeAware('class Base {} class Child extends Base { count: number; constructor(count?: number) { super(); count ??= 1; this.count = count; } }'),
			output: 'class Base {} class Child extends Base { count: number; constructor(count: number = 1) { super(); this.count = count; } }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(prepare: () => void, fallback: string, label?: string) { prepare(); label = label ?? fallback; return label; }'),
			output: 'function fn(prepare: () => void, fallback: string, label: string = fallback) { prepare(); return label; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(value?: number) { function prepare() { return Math.random(); } value ??= 1; return value; }'),
			output: 'function fn(value: number = 1) { function prepare() { return Math.random(); } return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(fallback: string, value?: string) { value ??= fallback; return value; }'),
			output: 'function fn(fallback: string, value: string = fallback) { return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(mode?: "auto" | "manual") { mode ||= "auto"; return mode; }'),
			output: 'function fn(mode: "auto" | "manual" = "auto") { return mode; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(value?: boolean, ...items: string[]) { value ||= false; return value ? items : []; }'),
			output: 'function fn(value: boolean = false, ...items: string[]) { return value ? items : []; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(fallback: string[], value?: string[]) { value ??= fallback; return value; }'),
			output: 'function fn(fallback: string[], value: string[] = fallback) { return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(fallback: readonly string[], value?: readonly string[]) { value ||= fallback; return value; }'),
			output: 'function fn(fallback: readonly string[], value: readonly string[] = fallback) { return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(value?: number) { value ??= 1; "use strict"; return value; }'),
			output: 'function fn(value: number = 1) { ; "use strict"; return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(value?: number) { value ??= /* keep */ 1; return value; }'),
			errors: [{messageId: 'preferDefaultParameters', suggestions: []}],
		},
		{
			...typeAware('function fn(value?: number) { "first"\nvalue ??= 1; "use strict"; return value; }'),
			output: 'function fn(value: number = 1) { "first"\n;; "use strict"; return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(value?: number) { value ??= 1; type Size = number; "use strict"; return value; }'),
			output: 'function fn(value: number = 1) { ; type Size = number; "use strict"; return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(value?: number) { value ??= 1; const enum Size { Small } "use strict"; return value; }'),
			output: 'function fn(value: number = 1) { ; const enum Size { Small } "use strict"; return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(value: number | undefined) { value ??= 1; return value; }'),
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'function fn(value: number | undefined = 1) { return value; }'}],
			}],
		},
		{
			...typeAware('function fn(value: number | undefined, suffix?: string) { value ??= 1; return value; }'),
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'function fn(value: number | undefined = 1, suffix?: string) { return value; }'}],
			}],
		},
	],
});

test({
	valid: [],
	invalid: [
		'return value === 1;',
		'const isOne = value === 1; if (isOne) { return value; } return 0;',
		'function read() { return value; } return read;',
		'',
	].map(body => ({
		...typeAware(`function fn(value?: number) { value ??= 1; ${body}}`),
		errors: [{
			messageId: 'preferDefaultParameters',
			suggestions: [{messageId: 'preferDefaultParametersSuggest', output: `function fn(value: number = 1) { ${body}}`}],
		}],
	})),
});

test({
	valid: [
		...nullableFallbackCases.map(code => typeAware(code)),
		typeAware('/** @param {unknown} name\n * @param {unknown} repo */\nfunction fn(name, repo) { return repo ?? name; }', 'file.js'),
	],
	invalid: [
		{
			...typeAware('function fn(repo?: string | null) { return repo ?? null; }'),
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(repo: string | null = null) { return repo; }'}],
			}],
		},
		{
			...typeAware('function fn(name: null, repo?: string | null) { return repo ?? name; }'),
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(name: null, repo: string | null = name) { return repo; }'}],
			}],
		},
		{
			...typeAware('const fn = ({repo}: {repo?: string | null}) => repo ?? null;'),
			errors: [{
				messageId: 'preferDestructuringDefaultOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = ({repo = null}: {repo?: string | null}) => repo;'}],
			}],
		},
		{
			...typeAware('function fn(name: null, repo?: string | null) { repo ??= name; return repo; }'),
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'function fn(name: null, repo: string | null = name) { return repo; }'}],
			}],
		},
	],
});

test({
	valid: [typeAware('/** @param {string} name\n * @param {number} [repo] */\nfunction fn(name, repo) { return repo ?? name; }', 'file.js')],
	invalid: [
		{
			...typeAware('/** @param {string} name\n * @param {string} [repo] */\nfunction fn(name, repo) { const result = repo ?? name; return result; }', 'file.js'),
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{
					messageId: 'moveDefaultToDeclaration',
					output: '/** @param {string} name\n * @param {string} [repo] */\nfunction fn(name, repo = name) { const result = repo; return result; }',
				}],
			}],
		},
	],
});

test({
	valid: [
		'const fn = (name, repo) => { [name] = ["changed"]; return repo ?? name; };',
		'const fn = (name, repo) => { for (name of []) {} return repo ?? name; };',
		'const fn = (name, repo) => { function reset() { ({name} = {name: "changed"}); } return repo ?? name; };',
		'const fn = repo => [repo ?? -0, repo ?? 0];',
		'const fn = repo => [repo ?? -0, repo ?? +0];',
		'const fn = repo => repo ?? +1n;',
		'const fn = repo => repo ?? +"1";',
		'const fn = repo => [repo ?? -1, repo ?? -2];',
		'const fn = repo => [repo ?? -1, repo ?? -1n];',
		'const fn = repo => repo ?? -"1";',
		'const fn = repo => repo ?? -(1 + 2);',
		'const fn = repo => repo ?? --other;',
	],
	invalid: [
		{code: 'const fn = repo => [repo ?? -1, repo ?? -0x1];', output: 'const fn = (repo = -1) => [repo, repo];'},
		{code: 'const fn = repo => [repo ?? +1, repo ?? 0x1];', output: 'const fn = (repo = +1) => [repo, repo];'},
		{code: 'const fn = repo => [repo || -1n, repo || -0x1n];', output: 'const fn = (repo = -1n) => [repo, repo];'},
		{code: 'const fn = repo => [repo ?? -0n, repo ?? 0n];', output: 'const fn = (repo = -0n) => [repo, repo];'},
		{code: 'const {repo} = options; console.log(repo ?? -1);', output: 'const {repo = -1} = options; console.log(repo);'},
		{code: 'function fn(repo) { const result = repo ?? -1; return result; }', output: 'function fn(repo = -1) { const result = repo; return result; }'},
		{code: 'const fn = repo => repo ?? -/* Keep comment. */ 1;', output: undefined},
	].map(({code, output}) => ({
		code,
		errors: [{
			messageId: code.startsWith('const {') ? 'preferDestructuringDefaultOverFallback' : 'preferDefaultParameterOverFallback',
			suggestions: output ? [{messageId: 'moveDefaultToDeclaration', output}] : [],
		}],
	})),
});

test({
	valid: [],
	invalid: [
		{code: 'function fn(repo) { repo ??= -1; return repo; }', output: 'function fn(repo = -1) { return repo; }'},
		{code: 'function fn(repo) { repo ||= -1n; return repo; }', output: 'function fn(repo = -1n) { return repo; }'},
		{code: 'function fn(repo) { repo = repo || -0; return repo; }', output: 'function fn(repo = -0) { return repo; }'},
	].map(({code, output}) => ({
		code,
		errors: [{messageId: 'preferDefaultParameters', suggestions: [{messageId: 'preferDefaultParametersSuggest', output}]}],
	})),
});

test({
	valid: [
		'function fn(name: string, repo?: number) { return repo ?? name; }',
		'function fn(repo?: number) { return repo ?? "default"; }',
		'const fn: (name: string, repo?: number) => string | number = (name, repo) => repo ?? name;',
		'function fn<Value>(name: string, repo?: Value) { return repo ?? name; }',
		'function fn(name: string | number, repo?: number) { if (typeof name === "number") { return repo ?? name; } return 0; }',
		'function fn(name?: number, repo?: number) { return repo ?? name; }',
		'function fn(name: number | undefined, repo: number | undefined): number { console.log(repo ?? name); if (typeof name === "number") { return repo ?? name; } return 0; }',
	].map(code => typeAware(code)),
	invalid: [],
});

test({
	valid: [
		typeAware('const fn = ({name, repo}: {name: string; repo?: number}) => repo ?? name;'),
		typeAware('const {repo} = {repo: undefined}; const result = repo ?? 3;'),
	],
	invalid: [],
});

test({
	valid: [],
	invalid: [
		{
			...typeAware('function fn(repo?: number) { return repo ?? 3; }'),
			output: 'function fn(repo: number = 3) { return repo; }',
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		},
		{
			...typeAware('function fn(repo?: number) { return repo ?? -1; }'),
			output: 'function fn(repo: number = -1) { return repo; }',
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		},
		{
			...typeAware('const fn = (value?: boolean) => value ?? false;'),
			output: 'const fn = (value: boolean = false) => value;',
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		},
		{
			...typeAware('const fn = (value?: boolean | undefined) => value ?? false;'),
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = (value: boolean | undefined = false) => value;'}],
			}],
		},
		{
			...typeAware('type Args = [string]; function fn(value?: number, ...items: Args) { return value ?? 1; }'),
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'type Args = [string]; function fn(value: number = 1, ...items: Args) { return value; }'}],
			}],
		},
		{
			...typeAware('const fn = (value?: number) => (value ?? 0) === 0;'),
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = (value: number = 0) => (value) === 0;'}],
			}],
		},
		{
			...typeAware('function fn(name: number | undefined, repo: number | undefined) { return repo ?? name; }'),
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(name: number | undefined, repo: number | undefined = name) { return repo; }'}],
			}],
		},
		{
			...typeAware('function fn(name: string, repo?: string) { return repo ?? name; }'),
			output: 'function fn(name: string, repo: string = name) { return repo; }',
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		},
		{
			...typeAware('const fn: (name: string, repo?: string) => string = (name, repo) => repo ?? name;'),
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn: (name: string, repo?: string) => string = (name, repo = name) => repo;'}],
			}],
		},
		{
			...typeAware('const fn = ({name, repo}: {name: string; repo?: string}) => repo ?? name;'),
			output: 'const fn = ({name, repo = name}: {name: string; repo?: string}) => repo;',
			errors: [{messageId: 'preferDestructuringDefaultOverFallback'}],
		},
		{
			...typeAware('function fn<Value>(name: Value, repo?: Value) { return repo ?? name; }'),
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn<Value>(name: Value, repo: Value = name) { return repo; }'}],
			}],
		},
		{
			...typeAware('function fn<Value>([name, repo]: [Value, Value?]): Value { return repo ?? name; }'),
			errors: [{
				messageId: 'preferDestructuringDefaultOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn<Value>([name, repo = name]: [Value, Value?]): Value { return repo; }'}],
			}],
		},
		{
			...typeAware('const options: {fallback: string; repo?: string} = {fallback: "name"}; const {fallback, repo} = options; const output: string = repo ?? fallback;'),
			errors: [{
				messageId: 'preferDestructuringDefaultOverFallback',
				suggestions: [{
					messageId: 'moveDefaultToDeclaration',
					output: 'const options: {fallback: string; repo?: string} = {fallback: "name"}; const {fallback, repo = fallback} = options; const output: string = repo;',
				}],
			}],
		},
		{
			...typeAware('function fn(name: boolean, repo?: string | boolean) { const result = repo ?? name; return result; }'),
			output: 'function fn(name: boolean, repo: string | boolean = name) { const result = repo; return result; }',
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		},
	],
});

test({
	valid: [],
	invalid: ['unknown', 'any'].map(constraint => ({
		...typeAware(`function fn<Value extends ${constraint}>(name: Value, repo?: Value) { return repo ?? name; }`),
		errors: [{
			messageId: 'preferDefaultParameterOverFallback',
			suggestions: [{messageId: 'moveDefaultToDeclaration', output: `function fn<Value extends ${constraint}>(name: Value, repo: Value = name) { return repo; }`}],
		}],
	})),
});

test.typescript({
	valid: [
		'class Foo { set value(repo: number) { repo ||= 3; } }',
		'class Foo { set value(repo: number | undefined) { console.log(repo ?? 3); } }',
	],
	invalid: [
		...[
			{type: 'number', fallback: '1'},
			{type: 'string', fallback: '"fallback"'},
			{type: 'bigint', fallback: '1n'},
		].map(({type, fallback}) => ({
			code: `const fn = (value?: ${type}) => value || ${fallback};`,
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: `const fn = (value: ${type} = ${fallback}) => value;`}],
			}],
		})),
		{
			code: 'const fn = (a: unknown, b: unknown) => b ?? a;',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = (a: unknown, b: unknown = a) => b;'}],
			}],
		},
		{
			code: 'function fn(repo: any) { return repo ?? 3; }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(repo: any = 3) { return repo; }'}],
			}],
		},
		{
			code: 'function fn(name, repo) { const result: string = repo ?? name; return result; }',
			filename: 'file.ts',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(name, repo = name) { const result: string = repo; return result; }'}],
			}],
		},
		{
			code: 'class Foo { set value({name, repo}: {name: string; repo?: string}) { console.log(repo ?? name); } }',
			filename: 'file.ts',
			errors: [{
				messageId: 'preferDestructuringDefaultOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'class Foo { set value({name, repo = name}: {name: string; repo?: string}) { console.log(repo); } }'}],
			}],
		},
	],
});

test({
	valid: [],
	invalid: [{
		code: 'class Foo { set value(repo) { repo ||= 3; } }',
		errors: [{
			messageId: 'preferDefaultParameters',
			suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'class Foo { set value(repo = 3) { } }'}],
		}],
	}],
});

for (const parser of ['vue', 'svelte']) {
	test[parser]({
		valid: [],
		invalid: [{
			code: '<script>const fn = (name, repo) => repo ?? name;</script>',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: '<script>const fn = (name, repo = name) => repo;</script>'}],
			}],
		}],
	});
}

const getTypeScriptProgram = (code, {filename = '/prefer-default-parameters.ts', ...compilerOptions} = {}) => {
	const options = {
		strict: true,
		declaration: true,
		emitDeclarationOnly: true,
		noEmitOnError: true,
		types: [],
		skipLibCheck: true,
		target: typescript.ScriptTarget.ESNext,
		lib: ['lib.esnext.d.ts'],
		...compilerOptions,
	};
	const host = typescript.createCompilerHost(options);
	const {getSourceFile} = host;
	host.getSourceFile = (name, ...arguments_) => name === filename
		? typescript.createSourceFile(name, code, options.target, true)
		: getSourceFile(name, ...arguments_);
	return typescript.createProgram([filename], options, host);
};

const getTypeScriptDeclaration = (t, code, options) => {
	const program = getTypeScriptProgram(code, options);
	let declaration;
	const {diagnostics} = program.emit(undefined, (file, text) => {
		declaration = text;
	});
	t.assert.deepStrictEqual(diagnostics.map(diagnostic => typescript.flattenDiagnosticMessageText(diagnostic.messageText, '\n')), [], code);
	t.assert.ok(declaration, code);
	return declaration;
};

const typeAwareConfig = {
	files: ['**/*.ts'],
	languageOptions: typeAwareLanguageOptions,
	plugins: {unicorn: {rules: {[ruleId]: rule}}},
	rules: {[`unicorn/${ruleId}`]: 'error'},
};

const lintWithTypeInformation = code => new Linter().verifyAndFix(code, typeAwareConfig, {filename: 'file.ts'});

nodeTest('autofixes preserve possibly missing array elements with noUncheckedIndexedAccess', t => {
	const code = 'function fn([first, second]: string[][]) { return second || first; }';
	const options = {filename: path.resolve('file.ts').replaceAll('\\', '/'), noUncheckedIndexedAccess: true};
	const messages = new Linter().verify(code, {
		...typeAwareConfig,
		languageOptions: {parser: typescriptEslintParser, parserOptions: {programs: [getTypeScriptProgram(code, options)]}},
	}, {filename: options.filename});
	t.assert.strictEqual(messages.length, 1);
	const {fix} = messages[0];
	t.assert.ok(fix);
	const output = code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1]);
	t.assert.strictEqual(output, 'function fn([first, second = first]: string[][]) { return second; }');
	t.assert.strictEqual(getTypeScriptDeclaration(t, output, options), getTypeScriptDeclaration(t, code, options));
});

nodeTest('overlapping and dependent parameter fixes preserve the signature across ESLint passes', t => {
	const cases = [
		{
			code: 'function fn(count?: number, suffix?: string) { count ??= 0; return [count, suffix ?? "!"]; }',
			output: 'function fn(count: number = 0, suffix: string = "!") { return [count, suffix]; }',
		},
		// Moving the assignment makes fallback available as a default on the next pass. Logical OR must still replace zero.
		{
			code: 'function fn(fallback?: number, count?: number) { fallback ??= 10; return count ?? fallback; }',
			output: 'function fn(fallback: number = 10, count: number = fallback) { return count; }',
		},
		{
			code: 'function fn(fallback?: number, count?: number) { fallback ??= 10; return count || fallback; }',
			output: 'function fn(fallback: number = 10, count?: number) { return count || fallback; }',
		},
	];
	for (const {code, output} of cases) {
		const result = lintWithTypeInformation(code);
		t.assert.deepStrictEqual(result.messages, [], code);
		t.assert.strictEqual(result.output, output, code);
		t.assert.strictEqual(getTypeScriptDeclaration(t, result.output), getTypeScriptDeclaration(t, code), code);
	}
});

// eslint-disable-next-line node-test/require-assertion -- `getTypeScriptDeclaration()` asserts that the original code compiles.
nodeTest('examples with incompatible defaults compile before linting', t => {
	for (const code of [...incompatibleResultCases, ...nullableFallbackCases]) {
		getTypeScriptDeclaration(t, code);
	}

	for (const code of anyTypeCases) {
		getTypeScriptDeclaration(t, code, {noImplicitAny: false});
	}

	const code = 'function fn(repo) { return repo ?? 3; } fn("text");';
	getTypeScriptDeclaration(t, code, {
		filename: '/prefer-default-parameters.js', allowJs: true, checkJs: true, noImplicitAny: false,
	});
});

nodeTest('autofixes preserve TypeScript declarations and leave no reports', t => {
	const codes = [
		...destructuringDefaults.map(({code}) => code),
		...destructuredParameterAssignments.map(({code}) => code),
		'const formatter = { format(value?: string) { return value ?? ""; } };',
		'class Base {} class Child extends Base { count: number; constructor(count?: number) { super(); count ??= 1; this.count = count; } }',
		'function fn(value?: number, ...items: [string?]) { value ??= 1; return [value, ...items]; }',
		'function fn(input: {name: string; label?: string}) { let {name, label} = input; return label ?? name; }',
		'function fn(value?: string) { const result = value ?? "none" as const\n[0]; return result; }',
		'const fn = (value?: "on" | "off") => value ?? "on" as const;',
		'const fn = ({count}: {count?: number}) => count ?? <const>+1;',
		'function fn(value?: bigint) { value ??= -1n as const; return value; }',
		'function fn(fallback: readonly number[] | symbol, value?: readonly number[] | symbol) { return value || fallback; }',
		'function fn(fallback: (input: string) => string, format?: (input: string) => string) { format ||= fallback; return format("text"); }',
		'function fn(fallback: new () => Date, Factory?: new () => Date) { return new (Factory || fallback)(); }',
		'function fn<Value extends "on" | "off">(fallback: Value, value?: Value) { return value || fallback; }',
		'function fn<Value extends readonly number[]>(fallback: Value, {value}: {value?: Value}) { return value || fallback; }',
		'function fn({id}: {id?: `user-${string}`}) { return id || "user-default"; }', // eslint-disable-line no-template-curly-in-string
		'declare const key: unique symbol; function fn(fallback: typeof key, token?: typeof key): typeof key { return token ?? fallback; }',
		'declare const key: unique symbol; function fn(fallback: typeof key, token?: typeof key): typeof key { return token || fallback; }',
		'const key = "count"; const fn = ({[key]: count}: {count?: number}) => count ?? 3;',
		'function fn(repo?: number) { return repo ?? -1; }',
		'function fn(repo?: number) { repo ??= 0; return repo; }',
		'function fn(flag?: boolean) { flag ??= false; return flag; }',
		'function fn(value?: boolean, ...items: string[]) { value ||= false; return value ? items : []; }',
		'function fn(fallback: string[], value?: string[]) { value ??= fallback; return value; }',
		'const fn = (count?: number, suffix?: string) => [count ?? 0, suffix];',
		'function fn(mode?: "auto" | "manual") { return mode || "auto"; }',
		'function fn(name: string, repo?: string) { return repo ?? name; }',
		'function fn(fallback?: number, value?: number | undefined) { return value ?? fallback; }',
		'function fn<Value extends string>(name: Value, repo?: Value) { return repo ?? name; }',
		'declare function consume(value: unknown): void; class Foo { set value({name, repo}: {name: string; repo?: string}) { consume(repo ?? name); } }',
		'function fn(name: boolean, repo?: string | boolean) { const result = repo ?? name; return result; } fn(true, "text");',
	];
	for (const code of codes) {
		const {fixed, output, messages} = lintWithTypeInformation(code);
		t.assert.ok(fixed, code);
		t.assert.deepStrictEqual(messages, [], code);
		t.assert.strictEqual(getTypeScriptDeclaration(t, output), getTypeScriptDeclaration(t, code), code);
	}
});

nodeTest('suggestions type-check and require manual application', t => {
	const codes = [
		'declare function collect<T>(format: (value: T, index: number) => string): T[]; const values = collect((value?: string) => value ?? "");',
		'declare function collect<T>(options: {format: (value: T, index: number) => string}): T[]; const values = collect({format(value?: string): string { value ??= ""; return value; }});',
		'function fn(value?: number, ...items: [string]) { value ??= 1; return value; }',
		'function fn(flag?: boolean | undefined) { flag ??= false; return flag; }',
		'function fn(name: number | undefined, repo: number | undefined) { return repo ?? name; }',
		'declare function consume(value: unknown): void; declare const options: {fallback: null; repo?: string | null}; const {fallback, repo} = options; consume(repo ?? fallback);',
		'const fn: (name: string, repo?: string) => string = (name, repo) => repo ?? name;',
		'function fn<Value>(name: Value, repo?: Value) { return repo ?? name; }',
		...['unknown', 'any'].map(constraint => `function fn<Value extends ${constraint}>(name: Value, repo?: Value) { return repo ?? name; }`),
		'function fn<Value>([name, repo]: [Value, Value?]): Value { return repo ?? name; }',
		'const options: {fallback: string; repo?: string} = {fallback: "name"}; const {fallback, repo} = options; const output: string = repo ?? fallback;',
		'const fn: (name: boolean, repo?: string | boolean) => string | boolean = (name, repo) => { const result = repo ?? name; return result; }; fn(true, "text");',
	];
	for (const code of codes) {
		getTypeScriptDeclaration(t, code);
		const {fixed, messages} = lintWithTypeInformation(code);
		t.assert.strictEqual(fixed, false, code);
		t.assert.strictEqual(messages.length, 1, code);
		const fix = messages[0].suggestions?.[0]?.fix;
		t.assert.ok(fix, code);
		const output = code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1]);
		getTypeScriptDeclaration(t, output);
	}
});

test.snapshot({
	valid: [
		'const fn = a => [a, a ?? 3];',
		'const fn = a => [a ?? 3, a ?? 4];',
		'const fn = a => [a ?? 3, a || 3];',
		'const fn = a => [a ?? 3, a ?? "3"];',
		'const fn = a => 3 ?? a;',
		'const fn = a => a && 3;',
		'const fn = a => a?.value ?? 3;',
		'const fn = a => delete (a ?? 3);',
		'const fn = a => a ?? getDefault();',
		'const fn = a => a ?? DEFAULT;',
		'const fn = a => a ?? {};',
		'const fn = a => a ?? /pattern/;',
		'const fn = a => 3;',
		'const fn = (a = 1) => a ?? 3;',
		'const fn = ({a = 1}) => a ?? 3;',
		'const fn = ([a = 1]) => a ?? 3;',
		'const fn = (a, b) => a ?? 3;',
		'const fn = (...a) => a ?? 3;',
		'const fn = ({...a}) => a ?? 3;',
		'const fn = ([...a]) => a ?? 3;',
		'const fn = a => { a = undefined; return a ?? 3; };',
		'const fn = a => { a++; return a ?? 3; };',
		'const fn = a => { function reset() { a = undefined; } return a ?? 3; };',
		'const fn = a => { function read() { return a; } return a ?? 3; };',
		'const fn = a => { var a; return a ?? 3; };',
		'function fn(a) { "use strict"; return a ?? 3; }',
		'const a = undefined; console.log(a ?? 3);',
		'const {a} = options; console.log(a, a ?? 3);',
		'let [a] = arr; a = undefined; console.log(a ?? 3);',
		'const [a = 1] = arr; console.log(a ?? 3);',
		'const {...a} = options; console.log(a ?? 3);',
		'var [a] = arr; var a; console.log(a ?? 3);',
		'var [a] = arr; console.log(a ?? 3);',
		'console.log(a ?? 3); var [a] = [undefined];',
		'if (false) { var {a} = options; } console.log(a ?? 3);',
		'for (var [a] of []) {} console.log(a ?? 3);',
		'const fn = a => { { const a = 1; console.log(a ?? 3); } return a; };',
		'const {a} = options; export {a}; console.log(a ?? 3);',
		'export const {a} = options; console.log(a ?? 3);',
		'export let [a] = arr; console.log(a ?? 3);',
		{
			code: 'function fn(a, a) { return a ?? 3; }',
			languageOptions: {sourceType: 'script'},
		},
		{
			code: 'const fn = (a: number | undefined) => (a as number) ?? 3;',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'class Class { constructor(public a?: number) { console.log(a ?? 3); } }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const fn = (a: bigint | undefined) => [a ?? 3n, a ?? 4n];',
			languageOptions: {parser: parsers.typescript},
		},
		'let {a, b = (a = 4)} = options; console.log(a ?? 3);',
		'const fn = (repo, name) => repo ?? name;',
		'const fn = ({repo, name}) => repo ?? name;',
		'const [second, first] = array; console.log(second ?? first);',
		'const fn = (name, repo) => repo ?? repo;',
		'function fn(name, repo) { repo ||= repo; }',
		'const name = "default"; const fn = repo => repo ?? name;',
		'const {name} = options; const {repo} = options; console.log(repo ?? name);',
		'const {name} = options, {repo} = options; console.log(repo ?? name);',
		'const fn = (name, repo) => { name = "changed"; return repo ?? name; };',
		'const fn = (name, repo) => { const result = repo ?? name; name = "changed"; return result; };',
		'const fn = (name, repo) => { function reset() { name = "changed"; } return repo ?? name; };',
		'const fn = (name, repo) => { name++; return repo ?? name; };',
		'let [name, repo] = array; name = "changed"; console.log(repo ?? name);',
		'let {name, repo, other = (name = "changed")} = options; console.log(repo ?? name);',
		'const fn = (name, {repo}, other = (name = "changed")) => repo ?? name;',
		'const fn = (name, repo) => { var name; return repo ?? name; };',
		'const fn = (name, repo) => { { const name = "shadow"; return repo ?? name; } };',
		'const fn = (name, repo) => { function read(name) { return repo ?? name; } return repo ?? name; };',
		'const fn = (name, other, repo) => [repo ?? name, repo ?? other];',
		'const fn = (name, repo) => [repo ?? name, repo || name];',
		'const fn = (name, repo) => [repo ?? name, repo ?? undefined];',
		'const fn = (name, repo) => [repo ?? name, repo ?? "default"];',
		'const fn = (name, repo) => repo ?? name();',
		'const fn = (name, repo) => repo ?? name.value;',
		'function fn(name, repo) { name = "changed"; repo ||= name; }',
		'function fn(name, repo) { repo ??= name; name = "changed"; }',
		'function fn(name, repo) { function reset() { name = "changed"; } repo = repo || name; }',
		'function fn(name, repo) { sideEffect(); repo ||= name; }',
		'function fn(repo, name) { repo ||= name; }',
		'const fn = (name, repo, other) => repo ?? name;',
		'function fn(name, repo) { "use strict"; repo ??= name; }',
		'function fallback(repo) { return repo ?? fallback; }',
		'const fn = function fallback(repo) { return repo ?? fallback; };',
		'function fallback(repo) { repo ||= fallback; }',
		'function fallback(repo) { const result = repo ?? fallback; console.log(result); }',
	],
	invalid: [
		'const fn = a => [a ?? 3, a ?? 3];',
		'const fn = a => [a || 3, a || 3];',
		'const fn = a => [a ?? 3, a ?? 0x3];',
		'const fn = a => [a ?? 3n, a ?? 0x3n];',
		String.raw`const fn = a => [a ?? "default", a ?? "\u0064efault"];`,
		'const fn = a => a || false;',
		'const fn = a => a ?? null;',
		'const fn = (b, a) => a ?? 3;',
		'const fn = (a,) => a ?? 3;',
		'const fn = (a) => (a) ?? (3);',
		'const fn = a => ((a ?? 3));',
		'const fn = a => ({[a ?? 3]: a ?? 3});',
		'const fn = a => { function read() { return a ?? 3; } return a ?? 3; };',
		'const fn = a => { { const a = 1; console.log(a ?? 4); } return a ?? 3; };',
		'const fn = a => b => a ?? 3;',
		'const fn = function(a) { return a ?? 3; };',
		'async function fn(a) { return a ?? 3; }',
		'function * fn(a) { yield a ?? 3; }',
		'const object = { fn(a) { return a ?? 3; } };',
		'class Class { fn(a) { return a ?? 3; } }',
		'const fn = ({a}, b) => a ?? 3;',
		'const fn = ([a]) => a ?? 3;',
		'const fn = ({property: a}) => a ?? 3;',
		'const fn = ({nested: {a}}) => a ?? 3;',
		'const fn = ([[a]]) => a ?? 3;',
		'const fn = ({a} = {}) => a ?? 3;',
		'const fn = ({a, b = a ?? 3}) => b;',
		'const fn = ({a, b}) => [a ?? 3, b || 4];',
		'const {property: a} = options; console.log(a ?? 3);',
		'const {nested: [a]} = options; console.log(a ?? 3);',
		'const [a] = arr; console.log(a ?? 3, a ?? 3);',
		'let {a} = options; console.log(a ?? 3);',
		'for (const [a] of arrays) { console.log(a ?? 3); }',
		'const {a} = options; const fn = () => a ?? 3;',
		'const {a} = options, [b] = arr; console.log(a ?? 3, b ?? 4);',
		'const fn = (a /* Keep comment. */) => (/* Keep comment. */ a ?? 3);',
		'const fn = ({a /* Keep comment. */}) => a ?? 3;',
		'const fn = a => a /* Keep comment. */ ?? 3;',
		'const fn = a => a ?? /* Keep comment. */ 3;',
		'const fn = a => [a ?? 3, a ?? /* Keep comment. */ 3];',
		'const [a] = arr; console.log(a ?? // Keep comment.\n3);',
		'function fn(a) {\r\n  return a ?? 3;\r\n}',
		outdent`
			function abc(foo) {
				const {bar} = foo || 123;
			}
		`,
		outdent`
			function abc(foo) {
				const bar = foo || 'bar', keep = sideEffect();
			}
		`,
		outdent`
			function abc(bar, foo) {
				var bar = foo || 'bar';
			}
		`,
		outdent`
			function abc({bar}, foo) {
				var bar = foo || 'bar';
			}
		`,
		{
			code: 'const fn = (a?: number) => a ?? 3;',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const fn = (a?: number,) => a ?? 3;',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const fn = (a: number | undefined) => a ?? 3;',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const fn = ({a}: {a?: number}) => a ?? 3;',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const [a]: [number?] = arr; console.log(a ?? 3);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const fn = (a /* Keep comment. */: number | undefined) => a ?? 3;',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const fn = <Value,>(a: number | undefined) => <span>{a ?? 3}</span>;',
			languageOptions: {parser: parsers.typescript, parserOptions: {ecmaFeatures: {jsx: true}}},
		},
		'const fn = a => a ?? (3 /* Keep comment. */);',
		'const fn = async a => a ?? 3;',
		{
			code: 'const fn = (a: bigint | undefined) => [a ?? 3n, a ?? 0x3n];',
			languageOptions: {parser: parsers.typescript},
		},
		'const fn = ({[key]: a}) => a ?? 3;',
		'const fn = (name, repo) => repo || name;',
		'const fn = (name, repo) => [repo ?? name, repo ?? name];',
		'const fn = (name, repo) => [repo || name, repo || name];',
		'const fn = (name, repo) => { function read() { return repo ?? name; } return repo ?? name; };',
		'const fn = ({name, property: repo}) => repo ?? name;',
		'const fn = ({nested: {name, repo}}) => repo ?? name;',
		'const fn = ({nested: {name}, repo}) => repo ?? name;',
		'const fn = ([[name, repo]]) => repo ?? name;',
		'const fn = ({name, repo} = {}) => repo ?? name;',
		'const fn = (name = "default", repo) => repo ?? name;',
		'const fn = ({name = "default", repo}) => repo ?? name;',
		'const fn = ({name}, repo) => repo ?? name;',
		'const {name, repo} = options; console.log(repo || name);',
		'let [name, repo] = array; console.log(repo ?? name);',
		'const {name, nested: {repo}} = options; console.log(repo ?? name);',
		'for (const [name, repo] of arrays) { console.log(repo ?? name); }',
		'const fn = (name, repo) => (repo) ?? (name);',
		'const fn = (name, repo) => repo ?? /* Keep comment. */ name;',
		'const fn = ({name, repo /* Keep comment. */}) => repo ?? name;',
		'function fn(name, repo) { repo ||= /* Keep comment. */ name; }',
		'function fn(name, repo) {\r\n  repo ??= name;\r\n}',
		{
			code: 'const fn = (name: string, repo?: string) => repo ?? name;',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const fn = ({name, repo}: {name: string; repo?: string}) => repo ?? name;',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'function fn(name: string, repo?: string) { repo ??= name; }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'function fn(name: string, repo?: string) { const result: string = repo ?? name; console.log(result); }',
			languageOptions: {parser: parsers.typescript},
		},
		outdent`
			function install(packages) {
				return packages.map(({name, versionRange}) => \`\${name}@\${versionRange || 'latest'}\`);
			}

			console.log(install([{name: 'eslint', versionRange: ''}]));
		`,
		'function abc(foo) { foo = foo || \'bar\'; }',
	],
});

test.snapshot({
	valid: [
		...[
			'const fn = a => a || 3;',
			'const fn = a => a ?? 3;',
			'const fn = (name, repo) => repo ?? name;',
			'const fn = ({a}) => a || 3;',
			'const fn = ([a]) => a ?? 3;',
			'const {a} = options; console.log(a || 3);',
			'let [a] = arr; console.log(a ?? 3);',
			'function fn(a) { const b = a || 3; console.log(b); }',
		].map(code => ({code, options: [{checkFallbackExpressions: false}]})),
		{
			code: outdent`
				function install(packages) {
					return packages.map(({name, versionRange}) => \`\${name}@\${versionRange || 'latest'}\`);
				}

				console.log(install([{name: 'eslint', versionRange: ''}]));
			`,
			options: [{checkFallbackExpressions: false}],
		},
	],
	invalid: [
		{code: 'const fn = a => a || 3;', options: [{checkFallbackExpressions: true}]},
		{code: 'const fn = ({a}) => a ?? 3;', options: [{}]},
		...[
			'function fn(a) { a = a || 3; }',
			'function fn(a) { a = a ?? 3; }',
			'function fn(a) { a ||= 3; }',
			'function fn(a) { a ??= 3; }',
			'function fn(name, repo) { repo ??= name; }',
			'function outer(a) { function inner(b) { b ??= 3; } return a || 3; }',
		].map(code => ({code, options: [{checkFallbackExpressions: false}]})),
	],
});

test({
	valid: [
		'const fn = ({repo}, name) => repo ?? name;',
	],
	invalid: [
		{
			code: 'const fn = (name, repo) => repo ?? name;',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = (name, repo = name) => repo;'}],
			}],
		},
		{
			code: 'const fn = ({name, repo}) => repo ?? name;',
			errors: [{
				messageId: 'preferDestructuringDefaultOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = ({name, repo = name}) => repo;'}],
			}],
		},
		{
			code: 'const fn = (name, {repo}) => repo ?? name;',
			errors: [{
				messageId: 'preferDestructuringDefaultOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = (name, {repo = name}) => repo;'}],
			}],
		},
		{
			code: 'const fn = ({name: fallback}, repo) => repo ?? fallback;',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = ({name: fallback}, repo = fallback) => repo;'}],
			}],
		},
		{
			code: 'const [first, second] = array; console.log(second ?? first);',
			errors: [{
				messageId: 'preferDestructuringDefaultOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const [first, second = first] = array; console.log(second);'}],
			}],
		},
		{
			code: 'function abc(foo, bar) { bar = bar || foo; }',
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'function abc(foo, bar = foo) { }'}],
			}],
		},
		{
			code: 'function fn(name, repo) { repo ||= name; }',
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'function fn(name, repo = name) { }'}],
			}],
		},
		{
			code: 'function fn(name, repo) { repo ??= name; }',
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'function fn(name, repo = name) { }'}],
			}],
		},
		{
			code: 'function fn(name, repo) { function reset(name) { name = "changed"; } return repo ?? name; }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(name, repo = name) { function reset(name) { name = "changed"; } return repo; }'}],
			}],
		},
		{
			code: 'function fn(name, repo) { repo ??= name; function reset(name) { name = "changed"; } return repo; }',
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'function fn(name, repo = name) { function reset(name) { name = "changed"; } return repo; }'}],
			}],
		},
		{
			code: 'function fn(name, repo) { const /* Keep comment. */ result = repo ?? name; return result; }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(name, repo = name) { const /* Keep comment. */ result = repo; return result; }'}],
			}],
		},
		{
			code: 'function fn(name, repo) { const result = repo ?? name; console.log(result); }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(name, repo = name) { const result = repo; console.log(result); }'}],
			}],
		},
		{
			code: 'function fn(name, repo) { var result = "initial"; var result = repo ?? name; return result; }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(name, repo = name) { var result = "initial"; var result = repo; return result; }'}],
			}],
		},
		{
			code: 'function fn(name, repo) { if (true) { var result = "initial"; } var result = repo || name; return result; }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(name, repo = name) { if (true) { var result = "initial"; } var result = repo; return result; }'}],
			}],
		},
		{
			code: 'function fn(name, repo) { result = "initial"; var result = repo ?? name; return result; }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(name, repo = name) { result = "initial"; var result = repo; return result; }'}],
			}],
		},
		{
			code: 'function fn(repo) { var result = "initial"; var result = repo ?? 3; return result; }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(repo = 3) { var result = "initial"; var result = repo; return result; }'}],
			}],
		},
		{
			code: 'const result = "outer"; function fn(name = result, repo) { const result = repo ?? name; return result; }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const result = "outer"; function fn(name = result, repo = name) { const result = repo; return result; }'}],
			}],
		},
		{
			code: 'const result = "outer"; function fn(name = () => result, repo) { const result = repo ?? name; return result(); }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const result = "outer"; function fn(name = () => result, repo = name) { const result = repo; return result(); }'}],
			}],
		},
		{
			code: 'const result = "outer"; function fn({name = result}, repo) { const result = repo ?? name; return result; }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const result = "outer"; function fn({name = result}, repo = name) { const result = repo; return result; }'}],
			}],
		},
		{
			code: 'const result = "outer"; function fn(name = () => result, repo) { const result = repo ?? 3; return [name(), result]; }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const result = "outer"; function fn(name = () => result, repo = 3) { const result = repo; return [name(), result]; }'}],
			}],
		},
		{
			code: 'function fn(name = {result: "outer"}, repo) { const result = repo ?? name; return result; }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(name = {result: "outer"}, repo = name) { const result = repo; return result; }'}],
			}],
		},
		{
			code: 'const fn = a => a ?? 3;',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{
					desc: 'Move the default value to the declaration. This changes fallback behavior to apply only to undefined.',
					output: 'const fn = (a = 3) => a;',
				}],
			}],
		},
		{
			code: 'const fn = ({ a }) => a ?? 3;',
			errors: [{
				messageId: 'preferDestructuringDefaultOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = ({ a = 3 }) => a;'}],
			}],
		},
		{
			code: 'const [a] = arr; console.log(a ?? 3);',
			errors: [{
				messageId: 'preferDestructuringDefaultOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const [a = 3] = arr; console.log(a);'}],
			}],
		},
	],
});

test({
	valid: [
		/* eslint-disable no-template-curly-in-string */
		'const fn = a => a ?? `foo${bar}`;',
		'const fn = a => a ?? `foo${"bar"}`;',
		'const fn = a => a ?? tag`foo`;',
		'const fn = a => [a ?? `foo`, a ?? `bar`];',
		'const fn = a => [a ?? ``, a ?? `foo`];',
		'const fn = a => [a ?? `foo`, a ?? "bar"];',
		'const fn = a => [a ?? `foo`, a || `foo`];',
		'const fn = a => [a ?? `3`, a ?? 3];',
		'const fn = a => [a ?? `foo`, a ?? /foo/];',
		'function fn(a) { a = a ?? `foo${bar}`; }',
		'function fn(a) { a ||= `foo${bar}`; }',
		'function fn(a) { a ??= tag`foo`; }',
		'function fn(a) { const b = a || `foo${bar}`; }',
		/* eslint-enable no-template-curly-in-string */
	],
	invalid: [
		['const fn = a => a ?? `foo`;', 'const fn = (a = `foo`) => a;'],
		['const fn = a => a || `foo`;', 'const fn = (a = `foo`) => a;'],
		['function fn(a) { const b = a || `foo`; }', 'function fn(a = `foo`) { const b = a; }'],
		['const fn = ({a}) => a || `foo`;', 'const fn = ({a = `foo`}) => a;', 'preferDestructuringDefaultOverFallback'],
		['const fn = ([a]) => a ?? `foo`;', 'const fn = ([a = `foo`]) => a;', 'preferDestructuringDefaultOverFallback'],
		['const [a] = array; console.log(a ?? `foo`);', 'const [a = `foo`] = array; console.log(a);', 'preferDestructuringDefaultOverFallback'],
		['const {a} = object; console.log(a || `foo`);', 'const {a = `foo`} = object; console.log(a);', 'preferDestructuringDefaultOverFallback'],
		['const fn = a => [a ?? `foo`, a ?? `foo`];', 'const fn = (a = `foo`) => [a, a];'],
		['const fn = a => [a ?? `foo`, a ?? "foo"];', 'const fn = (a = `foo`) => [a, a];'],
		['const fn = a => [a ?? "foo", a ?? `foo`];', 'const fn = (a = "foo") => [a, a];'],
		['const fn = a => [a ?? `foo`, a ?? `\\u0066oo`];', 'const fn = (a = `foo`) => [a, a];'],
		['const fn = a => [a ?? `\\u0066oo`, a ?? "foo"];', 'const fn = (a = `\\u0066oo`) => [a, a];'],
		['const fn = a => [a ?? `\\${foo}`, a ?? "${foo}"];', 'const fn = (a = `\\${foo}`) => [a, a];'], // eslint-disable-line no-template-curly-in-string
		['const fn = a => a ?? ``;', 'const fn = (a = ``) => a;'],
		['const fn = a => [a || ``, a || ""];', 'const fn = (a = ``) => [a, a];'],
		['const fn = (a) => (a) ?? (`foo`);', 'const fn = (a = `foo`) => a;'],
		['const fn = a => a ?? `foo\n  bar`;', 'const fn = (a = `foo\n  bar`) => a;'],
		['function fn(a) {\r\n  return a ?? `foo\r\nbar`;\r\n}', 'function fn(a = `foo\r\nbar`) {\r\n  return a;\r\n}'],
		['const fn = a => [a ?? `foo\r\nbar`, a ?? "foo\\nbar"];', 'const fn = (a = `foo\r\nbar`) => [a, a];'],
	].map(([code, output, messageId = 'preferDefaultParameterOverFallback']) => ({
		code,
		errors: [{
			messageId,
			suggestions: [{messageId: 'moveDefaultToDeclaration', output}],
		}],
	})),
});

test({
	valid: [],
	invalid: [
		{
			code: 'const fn = (a?: string) => a ?? `foo`;',
			languageOptions: {parser: parsers.typescript},
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = (a: string = `foo`) => a;'}],
			}],
		},
		{
			code: 'const fn = ({a}: {a?: string}) => a ?? `foo`;',
			languageOptions: {parser: parsers.typescript},
			errors: [{
				messageId: 'preferDestructuringDefaultOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = ({a = `foo`}: {a?: string}) => a;'}],
			}],
		},
		{
			code: 'const fn = a => a ?? /* Keep comment. */ `foo`;',
			errors: [{messageId: 'preferDefaultParameterOverFallback', suggestions: []}],
		},
		{
			code: 'const fn = a => [a ?? `foo`, a ?? /* Keep comment. */ `foo`];',
			errors: [{messageId: 'preferDefaultParameterOverFallback', suggestions: []}],
		},
	],
});

const invalidTestCase = ({code, suggestions, messageIds = []}) => {
	if (!suggestions) {
		return {
			code,
			errors: [{
				messageId: 'preferDefaultParameters',
			}],
		};
	}

	return {
		code,
		errors: suggestions.map((suggestion, index) => ({
			messageId: messageIds[index] ?? 'preferDefaultParameters',
			suggestions: [{
				messageId: messageIds[index] === 'preferDefaultParameterOverFallback' ? 'moveDefaultToDeclaration' : 'preferDefaultParametersSuggest',
				output: suggestion,
			}],
		})),
	};
};

test({
	valid: [],
	invalid: [
		['function fn(a) { a = a || `foo`; }', 'function fn(a = `foo`) { }'],
		['function fn(a) { a = a ?? `foo`; }', 'function fn(a = `foo`) { }'],
		['function fn(a) { a ||= `foo`; }', 'function fn(a = `foo`) { }'],
		['function fn(a) { a ??= `foo`; }', 'function fn(a = `foo`) { }'],
		['const fn = a => { a ??= ``; };', 'const fn = (a = ``) => { };'],
		['function fn(a) { a ||= `\\u0066oo`; }', 'function fn(a = `\\u0066oo`) { }'],
		['function fn(a) { a ??= `foo\\`bar`; }', 'function fn(a = `foo\\`bar`) { }'],
		['function fn(a) {\n  a ??= `foo\nbar`;\n}', 'function fn(a = `foo\nbar`) {\n}'],
		['function fn(a) {\n  a ??= `foo\nx`;return a;\n}', 'function fn(a = `foo\nx`) {\n  return a;\n}'],
		['function fn(a) {\r\n  a ??= `foo\r\nx`;return a;\r\n}', 'function fn(a = `foo\r\nx`) {\r\n  return a;\r\n}'],
		['function fn(a) {\n  a ??= `foo\nx`; return a;\n}', 'function fn(a = `foo\nx`) {\n  return a;\n}'],
		['function fn(a) {\n    a ??= `foo\n`;/* Keep comment. */\n}', 'function fn(a = `foo\n`) {\n    /* Keep comment. */\n}'],
	].map(([code, output]) => invalidTestCase({code, suggestions: [output]})),
});

test({
	valid: [],
	invalid: [
		{
			code: 'function fn(a?: string) { a ??= `foo`; }',
			languageOptions: {parser: parsers.typescript},
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'function fn(a: string = `foo`) { }'}],
			}],
		},
		{
			code: 'function fn(a?: string) { const b: string = a ?? `foo`; return b; }',
			languageOptions: {parser: parsers.typescript},
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(a: string = `foo`) { const b: string = a; return b; }'}],
			}],
		},
		{
			code: 'function fn(a) { a ||= /* Keep comment. */ `foo`; }',
			errors: [{messageId: 'preferDefaultParameters', suggestions: []}],
		},
	],
});

test({
	valid: [
		'function abc(foo = { bar: 123 }) { }',
		'function abc({ bar } = { bar: 123 }) { }',
		'function abc({ bar = 123 } = { bar }) { }',
		'function abc(foo = fooDefault) { }',
		'function abc(foo = {}) { }',
		'function abc(foo = \'bar\') { }',
		'function abc({ bar = 123 } = {}) { }',
		'const abc = (foo = \'bar\') => { };',
		'foo = foo || \'bar\';',
		'const bar = foo || \'bar\';',
		'const abc = function(foo = { bar: 123 }) { }',
		'const abc = function({ bar } = { bar: 123 }) { }',
		'const abc = function({ bar = 123 } = {}) { }',
		outdent`
			function abc(foo) {
				foo = foo || bar();
			}
		`,
		outdent`
			function abc(foo) {
				foo = foo || {bar};
			}
		`,
		outdent`
			function abc(foo, bar) {
				bar = foo || 'bar';
			}
		`,
		outdent`
			function abc(foo, bar) {
				foo = foo || 'bar';
				baz();
			}
		`,
		outdent`
			function abc(foo) {
				foo = foo && 'bar';
			}
		`,
		outdent`
			function abc(foo) {
				foo &&= 'bar';
			}
		`,
		outdent`
			function abc(foo) {
				foo ||= bar();
			}
		`,
		outdent`
			function abc(foo) {
				foo.bar ||= 'bar';
			}
		`,
		outdent`
			function abc(foo, bar) {
				foo ||= 'bar';
			}
		`,
		{
			code: outdent`
				function abc(foo, foo) {
					foo ||= 'bar';
				}
			`,
			languageOptions: {sourceType: 'script'},
		},
		outdent`
			function abc(foo) {
				const bar = foo;
				foo ||= 'bar';
			}
		`,
		outdent`
			function abc(foo) {
				bar();
				foo ||= 'bar';
			}
		`,
		outdent`
			function abc(foo) {
				if (condition) {
					foo ||= 'bar';
				}
			}
		`,
		outdent`
			function abc(foo) {
				'use strict';
				foo ??= 'bar';
			}
		`,
		outdent`
			function abc(foo) {
				foo = foo || 1 && 2 || 3;
			}
		`,
		outdent`
			function abc(foo) {
				foo = !foo || 'bar';
			}
		`,
		outdent`
			function abc(foo) {
				foo = (foo && bar) || baz;
			}
		`,
		outdent`
			function abc(foo = 123) {
				foo = foo || 'bar';
			}
		`,
		outdent`
			function abc() {
				let foo = 123;
				foo = foo || 'bar';
			}
		`,
		outdent`
			function abc() {
				let foo = 123;
				const bar = foo || 'bar';
			}
		`,
		outdent`
			const abc = (foo, bar) => {
				bar = foo || 'bar';
			};
		`,
		outdent`
			const abc = function(foo, bar) {
				bar = foo || 'bar';
			}
		`,
		outdent`
			const abc = function(foo) {
				foo = foo || bar();
			}
		`,
		outdent`
			function abc(foo) {
				function def(bar) {
					foo = foo || 'bar';
				}
			}
		`,
		outdent`
			function abc(foo) {
				const bar = foo = foo || 123;
			}
		`,
		outdent`
			function abc(foo) {
				bar(foo = foo || 1);
				baz(foo);
			}
		`,
		// The following tests check references and side effects
		outdent`
			function abc(foo) {
				console.log(foo);
				foo = foo || 123;
			}
		`,
		outdent`
			function abc(foo) {
				console.log(foo);
				foo = foo || 'bar';
			}
		`,
		outdent`
			function abc(foo) {
				const bar = foo || 'bar';
				console.log(foo, bar);
			}
		`,
		outdent`
			function abc(foo) {
				let bar = 123;
				bar = foo;
				foo = foo || 123;
			}
		`,
		outdent`
			function abc(foo) {
				bar();
				foo = foo || 123;
			}
		`,
		outdent`
			const abc = (foo) => {
				bar();
				foo = foo || 123;
			};
		`,
		outdent`
			const abc = function(foo) {
				bar();
				foo = foo || 123;
			};
		`,
		outdent`
			function abc(foo) {
				sideEffects();
				foo = foo || 123;

				function sideEffects() {
					foo = 456;
				}
			}
		`,
		outdent`
			function abc(foo) {
				const bar = sideEffects();
				foo = foo || 123;

				function sideEffects() {
					foo = 456;
				}
			}
		`,
		outdent`
			function abc(foo) {
				const bar = sideEffects() + 123;
				foo = foo || 123;

				function sideEffects() {
					foo = 456;
				}
			}
		`,
		outdent`
			function abc(foo) {
				const bar = !sideEffects();
				foo = foo || 123;

				function sideEffects() {
					foo = 456;
				}
			}
		`,
		// `new`, dynamic `import()`, and tagged templates can also have side effects before the assignment
		outdent`
			function abc(foo) {
				new SideEffects();
				foo = foo || 123;
			}
		`,
		outdent`
			function abc(foo) {
				import('side-effects');
				foo = foo || 123;
			}
		`,
		outdent`
			function abc(foo) {
				sideEffects\`template\`;
				foo = foo || 123;
			}
		`,
		outdent`
			function abc(foo) {
				const bar = function() {
					foo = 456;
				}
				foo = foo || 123;
			}
		`,
		// Last parameter is `RestElement`
		outdent`
			function abc(...foo) {
				foo = foo || 'bar';
			}
		`,
		// Last parameter is `AssignmentPattern`
		outdent`
			function abc(foo = 'bar') {
				foo = foo || 'baz';
			}
		`,
	],
	invalid: [
		invalidTestCase({
			code: outdent`
				function abc(foo) {
					foo = foo || 123;
				}
			`,
			suggestions: [outdent`
				function abc(foo = 123) {
				}
			`],
		}),
		invalidTestCase({
			code: outdent`
				function abc(foo) {
					foo = foo || true;
				}
			`,
			suggestions: [outdent`
				function abc(foo = true) {
				}
			`],
		}),
		invalidTestCase({
			code: outdent`
				function abc(foo) {
					foo = foo || 123;
					console.log(foo);
				}
			`,
			suggestions: [outdent`
				function abc(foo = 123) {
					console.log(foo);
				}
			`],
		}),
		invalidTestCase({
			messageIds: ['preferDefaultParameterOverFallback'],
			code: outdent`
				function abc(foo) {
					const bar = foo || 'bar';
				}
			`,
			suggestions: [outdent`
				function abc(foo = 'bar') {
					const bar = foo;
				}
			`],
		}),
		{
			code: outdent`
				function abc(foo) {
					let bar = foo || 'bar';
				}
			`,
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{
					messageId: 'moveDefaultToDeclaration',
					output: outdent`
						function abc(foo = 'bar') {
							let bar = foo;
						}
					`,
				}],
			}],
		},
		invalidTestCase({
			messageIds: ['preferDefaultParameterOverFallback'],
			code: outdent`
				function abc({baz}, foo) {
					const bar = foo || 'bar';
					console.log(baz, bar);
				}
			`,
			suggestions: [outdent`
				function abc({baz}, foo = 'bar') {
					const bar = foo;
					console.log(baz, bar);
				}
			`],
		}),
		invalidTestCase({
			code: outdent`
				const abc = function(foo) {
					foo = foo || 123;
				}
			`,
			suggestions: [outdent`
				const abc = function(foo = 123) {
				}
			`],
		}),
		invalidTestCase({
			code: outdent`
				const abc = (foo) => {
					foo = foo || 'bar';
				};
			`,
			suggestions: [outdent`
				const abc = (foo = 'bar') => {
				};
			`],
		}),
		invalidTestCase({
			code: outdent`
				const abc = foo => {
					foo = foo || 'bar';
				};
			`,
			suggestions: [outdent`
				const abc = (foo = 'bar') => {
				};
			`],
		}),
		invalidTestCase({
			messageIds: ['preferDefaultParameterOverFallback'],
			code: outdent`
				const abc = (foo) => {
					const bar = foo || 'bar';
				};
			`,
			suggestions: [outdent`
				const abc = (foo = 'bar') => {
					const bar = foo;
				};
			`],
		}),
		invalidTestCase({
			code: outdent`
				function abc(foo) {
					foo = foo || 'bar';
					bar();
					baz();
				}
			`,
			suggestions: [outdent`
				function abc(foo = 'bar') {
					bar();
					baz();
				}
			`],
		}),
		invalidTestCase({
			code: outdent`
				function abc(foo) {
					foo = foo ?? 123;
				}
			`,
			suggestions: [outdent`
				function abc(foo = 123) {
				}
			`],
		}),
		invalidTestCase({
			code: outdent`
				function abc(foo) {
					foo ||= 'bar';
				}
			`,
			suggestions: [outdent`
				function abc(foo = 'bar') {
				}
			`],
		}),
		invalidTestCase({
			code: outdent`
				const abc = foo => {
					foo ??= 'bar';
				};
			`,
			suggestions: [outdent`
				const abc = (foo = 'bar') => {
				};
			`],
		}),
		{
			code: outdent`
				function abc(foo?: string) {
					foo ??= 'bar';
				}
			`,
			languageOptions: {parser: parsers.typescript},
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{
					desc: 'Replace reassignment with a default parameter. This changes fallback behavior to apply only to undefined.',
					output: outdent`
						function abc(foo: string = 'bar') {
						}
					`,
				}],
			}],
		},
		{
			code: outdent`
				function abc(foo: string | undefined) {
					const bar: string = foo || 'bar';
					consumeString(bar);
				}
			`,
			languageOptions: {parser: parsers.typescript},
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{
					messageId: 'moveDefaultToDeclaration',
					output: outdent`
						function abc(foo: string | undefined = 'bar') {
							const bar: string = foo;
							consumeString(bar);
						}
					`,
				}],
			}],
		},
		{
			code: outdent`
				function abc(foo /* Keep comment. */: string) {
					foo ??= 'bar';
				}
			`,
			languageOptions: {parser: parsers.typescript},
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{
					messageId: 'preferDefaultParametersSuggest',
					output: outdent`
						function abc(foo /* Keep comment. */: string = 'bar') {
						}
					`,
				}],
			}],
		},
		{
			code: outdent`
				function abc(foo) {
					foo ||= /* Keep comment. */ 'bar';
				}
			`,
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [],
			}],
		},
		invalidTestCase({
			messageIds: ['preferDefaultParameterOverFallback'],
			code: outdent`
				function abc(foo) {
					const bar = foo || 'bar';
					console.log(bar);
				}
			`,
			suggestions: [outdent`
				function abc(foo = 'bar') {
					const bar = foo;
					console.log(bar);
				}
			`],
		}),
		invalidTestCase({
			messageIds: ['preferDefaultParameterOverFallback'],
			code: outdent`
				const abc = function(foo) {
					const bar = foo || 'bar';
					console.log(bar);
				}
			`,
			suggestions: [outdent`
				const abc = function(foo = 'bar') {
					const bar = foo;
					console.log(bar);
				}
			`],
		}),
		invalidTestCase({
			code: outdent`
				foo = {
					abc(foo) {
						foo = foo || 123;
					}
				};
			`,
			suggestions: [outdent`
				foo = {
					abc(foo = 123) {
					}
				};
			`],
		}),
		invalidTestCase({
			code: outdent`
				foo = {
					abc(foo) {
						foo = foo || 123;
					},
					def(foo) { }
				};
			`,
			suggestions: [outdent`
				foo = {
					abc(foo = 123) {
					},
					def(foo) { }
				};
			`],
		}),
		invalidTestCase({
			code: outdent`
				class Foo {
					abc(foo) {
						foo = foo || 123;
					}
				}
			`,
			suggestions: [outdent`
				class Foo {
					abc(foo = 123) {
					}
				}
			`],
		}),
		invalidTestCase({
			code: outdent`
				class Foo {
					abc(foo) {
						foo = foo || 123;
					}
					def(foo) { }
				}
			`,
			suggestions: [outdent`
				class Foo {
					abc(foo = 123) {
					}
					def(foo) { }
				}
			`],
		}),
		// The following tests verify the correct code formatting
		invalidTestCase({
			code: 'function abc(foo) { foo = foo || \'bar\'; }',
			suggestions: ['function abc(foo = \'bar\') { }'],
		}),
		invalidTestCase({
			code: 'function abc(foo) { foo = foo || \'bar\';}',
			suggestions: ['function abc(foo = \'bar\') { }'],
		}),
		invalidTestCase({
			code: 'const abc = function(foo) { foo = foo || \'bar\';}',
			suggestions: ['const abc = function(foo = \'bar\') { }'],
		}),
		invalidTestCase({
			code: 'const abc = (foo,) => { foo ??= 3; };',
			suggestions: ['const abc = (foo = 3,) => { };'],
		}),
		invalidTestCase({
			code: outdent`
				function abc(foo) {
					foo = foo || 'bar'; bar(); baz();
				}
			`,
			suggestions: [outdent`
				function abc(foo = 'bar') {
					bar(); baz();
				}
			`],
		}),
		invalidTestCase({
			code: outdent`
				function abc(foo) {
					foo = foo || 'bar';
					function def(bar) {
						bar = bar || 'foo';
					}
				}
			`,
			suggestions: [outdent`
				function abc(foo = 'bar') {
					function def(bar) {
						bar = bar || 'foo';
					}
				}
			`, outdent`
				function abc(foo) {
					foo = foo || 'bar';
					function def(bar = 'foo') {
					}
				}
			`],
		}),
		invalidTestCase({
			messageIds: ['preferDefaultParameters', 'preferDefaultParameterOverFallback'],
			code: outdent`
				function abc(foo) {
					foo += 'bar';
					function def(bar) {
						bar = bar || 'foo';
					}
					function ghi(baz) {
						const bay = baz || 'bar';
					}
					foo = foo || 'bar';
				}
			`,
			suggestions: [outdent`
				function abc(foo) {
					foo += 'bar';
					function def(bar = 'foo') {
					}
					function ghi(baz) {
						const bay = baz || 'bar';
					}
					foo = foo || 'bar';
				}
			`, outdent`
				function abc(foo) {
					foo += 'bar';
					function def(bar) {
						bar = bar || 'foo';
					}
					function ghi(baz = 'bar') {
						const bay = baz;
					}
					foo = foo || 'bar';
				}
			`],
		}),
		invalidTestCase({
			code: outdent`
				foo = {
					abc(foo) {
						foo = foo || 123;
					},
					def(foo) {
						foo = foo || 123;
					}
				};
			`,
			suggestions: [outdent`
				foo = {
					abc(foo = 123) {
					},
					def(foo) {
						foo = foo || 123;
					}
				};
			`, outdent`
				foo = {
					abc(foo) {
						foo = foo || 123;
					},
					def(foo = 123) {
					}
				};
			`],
		}),
		invalidTestCase({
			code: outdent`
				class Foo {
					abc(foo) {
						foo = foo || 123;
					}
					def(foo) {
						foo = foo || 123;
					}
				}
			`,
			suggestions: [outdent`
				class Foo {
					abc(foo = 123) {
					}
					def(foo) {
						foo = foo || 123;
					}
				}
			`, outdent`
				class Foo {
					abc(foo) {
						foo = foo || 123;
					}
					def(foo = 123) {
					}
				}
			`],
		}),
		invalidTestCase({
			code: outdent`
				function abc(foo) {
					const noSideEffects = 123;
					foo = foo || 123;
				}
			`,
			suggestions: [outdent`
				function abc(foo = 123) {
					const noSideEffects = 123;
				}
			`],
		}),
		invalidTestCase({
			code: outdent`
				const abc = function(foo) {
					let bar = true;
					bar = false;

					foo = foo || 123;
					console.log(foo);
				}
			`,
			suggestions: [outdent`
				const abc = function(foo = 123) {
					let bar = true;
					bar = false;

					console.log(foo);
				}
			`],
		}),
		invalidTestCase({
			code: outdent`
				function abc(foo) {
					const bar = function() {};
					foo = foo || 123;
				}
			`,
			suggestions: [outdent`
				function abc(foo = 123) {
					const bar = function() {};
				}
			`],
		}),
	],
});

test({
	valid: [
		outdent`
			function abc(foo, bar) {
				const { baz, ...rest } = bar;
				foo = foo || 123;
			}
		`,
		outdent`
			function abc(foo, bar) {
				const baz = foo?.bar;
				foo = foo || 123;
			}
		`,
		outdent`
			function abc(foo, bar) {
				import('foo');
				foo = foo || 123;
			}
		`,
	],
	invalid: [],
});
