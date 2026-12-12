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
		typeAware('function configure(fallback: number) { const change = () => eval("fallback = 2"); return (value?: number) => { change(); return value ?? fallback; }; }'),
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

test({
	valid: [
		'const create = (options, size) => new Image(update(options), size ?? options.size);',
		'const resize = (options, size) => render(...args, size ?? options.size);',
		'const resize = (options, size) => render("width", options.size++, size ?? options.size);',
		'const resize = (options, size) => render({width: update(options)}, size ?? options.size);',
		'const resize = (view, size) => render({point: [view.x, view.size++]}, size ?? view.size);',
		'const resize = (view, size) => render(!view.size++, size ?? view.size);',
		'const resize = (view, size) => render(delete view.size, size ?? view.size);',
		'const resize = (view, size) => render(view instanceof Widget, size ?? view.size);',
		'const resize = (view, size) => view.width > 0 && (size ?? view.size);',
		'const resize = (view, size) => render({[getKey()]: view.id}, size ?? view.size);',
		'const resize = (view, size) => render([...view.points], size ?? view.size);',
		'const resize = (view, size) => render({...view}, size ?? view.size);',
		'const resize = (view, size) => size ?? [view.size];',
		'const resize = (options, size) => render(options[getKey()], size ?? options.size);',
		'const resize = (options, size) => render(options?.update(), size ?? options.size);',
		'const resize = (options, size) => render(options?.[getKey()], size ?? options.size);',
		'const resize = (options, size) => api.render?.(options, size ?? options.size);',
		'const resize = (options, size) => api?.image.render(options, size ?? options.size);',
		'const resize = (options, size) => getApi(options).render(size ?? options.size);',
		'const resize = (options, size) => api[getMethod(options)](size ?? options.size);',
		'const resize = (options, size) => api?.["resize"](size ?? options.size);',
		'const resize = (options, size) => api[method](size ?? options.size);',
		'const create = (options, size) => new (getImage(options))(size ?? options.size);',
		'const resize = async (options, size) => (await update(options), size ?? options.size);',
		'const resize = async (options, size) => await render?.(size ?? options.size);',
		'const resize = (options, size, {scale} = update(options)) => render(size ?? options.size, scale);',
		'const resize = (options, size, {scale = options.size++} = {}) => render(size ?? options.size, scale);',
		'const resize = (options, size, [scale] = []) => render(size ?? options.size, scale);',
		'const fn = (options, {size, scale = update(options)}) => size ?? options.size;',
		'const fn = (options, {size, [update(options)]: label}) => size ?? options.size;',
		'const fn = (options, {size, ["name"]: name = update(options)}) => size ?? options.size;',
		'const fn = (options, {size, metadata: {label = update(options)}}) => size ?? options.size;',
		'const fn = (options, {size, ...rest}) => size ?? options.size;',
		'const fn = (options, {size}, scale = update(options)) => size ?? options.size;',
		'const fn = (view, size, point = [view.size++]) => size ?? view.size;',
		'const fn = (options, [size]) => size ?? options.size;',
		'const fn = (options, {nested: {size}, ...rest}) => size ?? options.size;',
		'const fn = ({options, size}) => ready && (size ?? options.size);',
		'const fn = (options, {debug}) => (debug || options.verbose) && ready ? log() : skip();',
		'function fn(isOwner, isAdmin) { if (isAdmin || isOwner) { allow(); } }',
		'users.filter(({isOwner, isAdmin}) => isAdmin || isOwner);',
		'users.some(function ({isOwner, isAdmin}) { if (restricted) { return isAdmin || isOwner; } return true; });',
		'users.every(({isOwner, isAdmin}) => restricted ? isAdmin || isOwner : true);',
		'users[`findIndex`](({isOwner, isAdmin}) => enabled && (isAdmin || isOwner));',
		{code: 'users.find(({isOwner, isAdmin}) => (isAdmin || isOwner) as boolean);', languageOptions: {parser: parsers.typescript}},
		'function fn(isOwner, isAdmin) { if (override ?? (isAdmin || isOwner)) { allow(); } }',
		'function fn(fallback, id) { return (id || fallback) ?? load(); }',
		'function fn(isOwner, isAdmin) { (isAdmin || isOwner) && allow(); }',
		'function fn(isOwner, isAdmin) { (isAdmin || isOwner || isEditor) && allow(); }',
		'function fn(isOwner, isAdmin) { ready && (isAdmin || isOwner) && allow(); }',
		'function fn(isOwner, isAdmin) { isAdmin || isOwner || deny(); }',
		'function fn(isOwner, isAdmin) { isAdmin || isOwner || deny`no access`; }',
		'function fn(fallback, items) { return items || fallback || [...source]; }',
		'function fn(isOwner, isAdmin) { return isAdmin || isOwner || isEditor || (denied = true); }',
		'function fn(value) { return value || "default" || load(); }',
		'function fn(value) { (value || true) && send(); }',
		'const fn = (options, debug) => Boolean(debug || options.verbose);',
		'import {limit, update} from "./config.js"; function fn(value) { update(); return value ?? limit; }',
		'import defaults from "./config.js"; const fn = value => () => value ?? defaults.size;',
		'import {limit} from "./config.js"; function * fn(value) { return value ?? limit; }',
		'import {limit} from "./config.js"; const fn = (value, other = update()) => value ?? limit;',
		'import {limit} from "./config.js"; const fn = async value => send(await prepare(), value ?? limit);',
		'import {limit} from "./config.js"; function fn(value) { const limit = 1; return value ?? limit; }',
		'import {limit} from "./config.js"; const {value} = options; use(value ?? limit);',
		'const fn = ({size}) => size ?? Number.custom;',
		'function fn(size) { const Number = limits; return size ?? Number.MAX_VALUE; }',
		'function fn(size) { const Infinity = 100; return size ?? Infinity; }',
		'function fn(size) { return size ?? Number[key]; }',
		typeAware('function fn(size?: number) { return size || Infinity; }'),
		'function configure(fallback) { return size => { fallback++; return size ?? fallback; }; }',
		'function configure(fallback) { return size => { const fallback = 2; return size ?? fallback; }; }',
		'function configure(render = size => size ?? fallback, fallback = 1) { return render; }',
		'const defaults = {size: 1}; class View { changed = ++defaults.size; constructor(size) { update(size ?? defaults.size); } }',
		typeAware('const defaults = {size: 1}; class View { changed = ++defaults.size; result: number; constructor(size?: number) { size ??= defaults.size; this.result = size; } }'),
		typeAware('class View { size = 1; constructor(size?: number) { size ??= this.size; this.size = size; } }'),
		typeAware('class View { constructor(size: number | undefined, public name: string) { size ??= 1; } }'),
		'class View { render(size) { this.size++; return size ?? this.size; } }',
		'class View { static size = 1; render(size) { View.size++; return size ?? View.size; } }',
		'class Defaults { static size = 1; } function render(size) { return size ?? Defaults.size; } Defaults = other;',
		typeAware('function select(mode?: number) { enum Mode { View } return mode ?? Mode.View; }'),
		'class View { render(size) { return size ?? this.getSize(); } }',
		'class View { render(size) { return size ?? this[key]; } }',
		'class View { * render(size) { return size ?? this.size; } }',
		'class View { constructor(target) { target ??= this; this.target = target; } }',
		'function fail(options, message) { update(options); throw new Error(message ?? options.message); }',
		'function fn(value) { (() => setup())(); value ??= 1; return value; }',
		'function fn(value) { const read = () => value; value ??= 1; return read; }',
		'function build(items) { for (const row of rows) { class Table { static list = items ?? []; } } }',
		'const load = async (options, result) => render(await prepare(), result ?? options.result);',
		'const schedule = (options, delay) => setTimeout(makeCallback(options), delay ?? options.delay);',
		'const fn = (options, items) => ready && (items ?? options.items).length;',
		'const fn = (options, items) => ready ? (items ?? options.items).length : 0;',
		'const fn = (options, key) => lookup?.[key ?? options.key];',
		'const fn = (options, key) => data?.lookup[key ?? options.key];',
		'const fn = (options, key) => getLookup(options)[key ?? options.key];',
		'const load = (options, type) => import(getPath(options), {with: {type: type ?? options.type}});',
		'class View extends Base { constructor(size) { super(size ?? this.size); } }',
		'const fn = (options, items) => render?.((items ?? options.items).length);',
		'const fn = (options, items) => api?.render((items ?? options.items).length);',
		'const fn = (options, items) => [prepare(), ...(items ?? options.items)];',
		'const fn = (options, items) => ["list", ...source, items ?? options.items];',
		'const fn = (options, size) => [options.width, options.size++, size ?? options.size];',
		'const fn = (options, size) => [options[getKey()], size ?? options.size];',
		'const fn = (options, items) => ({[prepare()]: items ?? options.items});',
		'const fn = (options, size) => ({[key]: size ?? options.size});',
		'const fn = (options, size) => ({["id"]: update(options), size: size ?? options.size});',
		'const fn = (options, size) => ({id: update(options), size: size ?? options.size});',
		'const fn = (options, size) => ({...source, size: size ?? options.size});',
		'const fn = (options, items) => ({get items() { return items ?? options.items; }});',
		'function fn(options, items) { for (const item of rows) { render(items ?? options.items); } }',
		'function fn(options, size) { return update(options) + (size ?? options.size); }',
		'function fn(options, size) { function update() { options.size++; } update(); return size ?? options.size; }',
		'function fn(options, size) { "use memo"; "use strict"; return size ?? options.size; }',
		'function fn(options, size) { const width = update(options); return [width, size ?? options.size]; }',
		'function fn(options, size) { const width = options.width, height = options.size++; return size ?? options.size; }',
		'function fn(options, size) { const {width = update(options)} = options; return size ?? options.size; }',
		'function fn(options, size) { const {[update(options)]: width} = options; return size ?? options.size; }',
		'function fn(options, size) { const {width, ...rest} = options; return size ?? options.size; }',
		'function fn(options, size) { const [width] = stream; return size ?? options.size; }',
		'async function fn(options, size) { const width = await pending; return size ?? options.size; }',
		'function fn(options, size) { using resource = handle; return size ?? options.size; }',
		'function fn(options, size) { class View { static size = options.size++; } return size ?? options.size; }',
		'function fn(options, size) { return (update(options), size ?? options.size); }',
		'function fn(options, size) { switch (mode) { case 1: return size ?? options.size; } }',
		/* eslint-disable no-template-curly-in-string */
		'const fn = (options, size) => `${update(options)}: ${size ?? options.size}`;',
		'const fn = (options, size) => tag`${options.size++}: ${size ?? options.size}`;',
		'const fn = (options, size) => getTag(options)`${size ?? options.size}`;',
		'const fn = (view, size) => render(`${view.id}-${update(view)}`, size ?? view.size);',
		'const fn = (view, size) => render(tag`${view.id}`, size ?? view.size);',
		'function fn(view, size) { const label = `size-${view.size++}`; return [label, size ?? view.size]; }',
		/* eslint-enable no-template-curly-in-string */
		'function fn(options, size) { for (; size ?? options.size;) { options.size--; } }',
		'function fn(options, size) { for (let i = 1; i; i = size ?? options.size) { options.size--; } }',
		'function fn(options, size) { this.size ||= size ?? options.size; }',
		'function fn(options, size) { this[getKey(options)] = size ?? options.size; }',
		'function fn(options, size) { getTarget(options).size = size ?? options.size; }',
		'function fn(target, options, size) { target[getKey(options)] = size ?? options.size; }',
	],
	invalid: [
		{
			...typeAware('function fn(value?: number) { function prepare() { return Math.random(); } value ??= 1; return value; }'),
			errors: [{messageId: 'preferDefaultParameters'}],
			output: 'function fn(value: number = 1) { function prepare() { return Math.random(); } return value; }',
		},
		{
			...typeAware('class View { size = 8; render(size?: number) { return size ?? this.size; } }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'class View { size = 8; render(size: number = this.size) { return size; } }',
		},
		{
			...typeAware('class View { #size = 8; render(size?: number) { size ??= this.#size; return size; } }'),
			errors: [{messageId: 'preferDefaultParameters'}],
			output: 'class View { #size = 8; render(size: number = this.#size) { return size; } }',
		},
		{
			...typeAware('class View { result: number; constructor(size?: number, readonly name = "view") { size ??= 1; this.result = size; } }'),
			errors: [{messageId: 'preferDefaultParameters'}],
			output: 'class View { result: number; constructor(size: number = 1, readonly name = "view") { this.result = size; } }',
		},
		{
			...typeAware('class View { result: number; constructor(size?: number, public name?: string) { this.result = size ?? 1; } }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'class View { result: number; constructor(size: number = 1, public name?: string) { this.result = size; } }',
		},
		{
			...typeAware('function configure(fallback: number) { return (size?: number) => size ?? fallback; }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'function configure(fallback: number) { return (size: number = fallback) => size; }',
		},
		{
			...typeAware('function render(options: {size?: number}, fallback: number) { const {size} = options; return size ?? fallback; }'),
			errors: [{messageId: 'preferDestructuringDefaultOverFallback'}],
			output: 'function render(options: {size?: number}, fallback: number) { const {size = fallback} = options; return size; }',
		},
		{
			...typeAware('function configure(defaults: {size: number}) { return (size?: number) => { size ??= defaults.size; return size; }; }'),
			errors: [{messageId: 'preferDefaultParameters'}],
			output: 'function configure(defaults: {size: number}) { return (size: number = defaults.size) => { return size; }; }',
		},
		...[
			['function fail(options, message) { throw new Error(message ?? options.message); }', 'function fail(options, message = options.message) { throw new Error(message); }'],
			['function fail(error) { throw error ?? this.error; }', 'function fail(error = this.error) { throw error; }'],
			['class View { select(target) { return target ?? this; } }', 'class View { select(target = this) { return target; } }'],
			['const view = {render(size) { return size ?? this.options?.size; }};', 'const view = {render(size = this.options?.size) { return size; }};'],
			['const create = (options, size) => new Image(size ?? options.size);', 'const create = (options, size = options.size) => new Image(size);'],
			['const fn = (options, size) => (value => render(value))(size ?? options.size);', 'const fn = (options, size = options.size) => (value => render(value))(size);'],
			['const schedule = (options, delay) => setTimeout(() => work(), delay ?? options.delay);', 'const schedule = (options, delay = options.delay) => setTimeout(() => work(), delay);'],
			['function fn(view, size) { const draw = function () {}; return [draw, size ?? view.size]; }', 'function fn(view, size = view.size) { const draw = function () {}; return [draw, size]; }'],
			['function fn(view, size) { const {id = 0} = view; return [id, size ?? view.size]; }', 'function fn(view, size = view.size) { const {id = 0} = view; return [id, size]; }'],
			['class View { static size = 1; } function render(size) { return size ?? View.size; }', 'class View { static size = 1; } function render(size = View.size) { return size; }'],
			['const create = (options, size) => new Image("icon", size ?? options.size);', 'const create = (options, size = options.size) => new Image("icon", size);'],
			['const collect = items => new Set(items ?? [1]);', 'const collect = (items = [1]) => new Set(items);'],
			['const collect = items => new Set(items || []);', 'const collect = (items = []) => new Set(items);'],
			['const copy = items => [...(items ?? [])];', 'const copy = (items = []) => [...(items)];'],
			['const copy = ({options}) => ({...(options ?? {visible: true})});', 'const copy = ({options = {visible: true}}) => ({...(options)});', 'preferDestructuringDefaultOverFallback'],
			['const fn = (options, size) => resize(options, size ?? options.size);', 'const fn = (options, size = options.size) => resize(options, size);'],
			['const fn = (view, size) => render({id: view.id}, size ?? view.size);', 'const fn = (view, size = view.size) => render({id: view.id}, size);'],
			['const fn = (view, size) => render([view.x, view.y], size ?? view.size);', 'const fn = (view, size = view.size) => render([view.x, view.y], size);'],
			['const fn = (view, size) => render(view.width * scale, size ?? view.size);', 'const fn = (view, size = view.size) => render(view.width * scale, size);'],
			['(view, size) => [!view.hidden, view.width > 100, size ?? view.size];', '(view, size = view.size) => [!view.hidden, view.width > 100, size];'],
			['(view, size) => ({point: [view.x, view.y], width: size ?? view.size});', '(view, size = view.size) => ({point: [view.x, view.y], width: size});'],
			['import {size as limit} from "./config.js"; const fn = value => value ?? limit;', 'import {size as limit} from "./config.js"; const fn = (value = limit) => value;'],
			['import config from "config"; ({size}) => size ?? config.size;', 'import config from "config"; ({size = config.size}) => size;', 'preferDestructuringDefaultOverFallback'],
			['import * as config from "./config.js"; const fn = size => resize(size ?? config.size);', 'import * as config from "./config.js"; const fn = (size = config.size) => resize(size);'],
			['const fn = (options, {size}) => size ?? options.size;', 'const fn = (options, {size = options.size}) => size;', 'preferDestructuringDefaultOverFallback'],
			['(options, {size, scale = 1}) => (size ?? options.size) * scale;', '(options, {size = options.size, scale = 1}) => (size) * scale;', 'preferDestructuringDefaultOverFallback'],
			['(options, {size, scale = zoom}) => [size ?? options.size, scale];', '(options, {size = options.size, scale = zoom}) => [size, scale];', 'preferDestructuringDefaultOverFallback'],
			['const fn = ({options, size: width}) => width ?? options.size;', 'const fn = ({options, size: width = options.size}) => width;', 'preferDestructuringDefaultOverFallback'],
			['const fn = size => size ?? Infinity;', 'const fn = (size = Infinity) => size;'],
			['const fn = size => size ?? -Infinity;', 'const fn = (size = -Infinity) => size;'],
			['const fn = value => value ?? NaN;', 'const fn = (value = NaN) => value;'],
			['const fn = angle => angle ?? Math.PI;', 'const fn = (angle = Math.PI) => angle;'],
			['const fn = (fallback, name) => ready && (name || fallback);', 'const fn = (fallback, name = fallback) => ready && (name);'],
			['users.map(({name, alias}) => alias || name);', 'users.map(({name, alias = name}) => alias);', 'preferDestructuringDefaultOverFallback'],
			['const fn = (name, alias) => showName ? alias || name : "";', 'const fn = (name, alias = name) => showName ? alias : "";'],
			['users.filter(({name, alias}) => matches(alias || name));', 'users.filter(({name, alias = name}) => matches(alias));', 'preferDestructuringDefaultOverFallback'],
			['users.filter(({active}) => active ?? true);', 'users.filter(({active = true}) => active);', 'preferDestructuringDefaultOverFallback'],
			['const fn = (fallback, name) => name || fallback || "guest";', 'const fn = (fallback, name = fallback) => name || "guest";'],
			['const fn = (fallback, name) => override ?? (name || fallback);', 'const fn = (fallback, name = fallback) => override ?? (name);'],
			['function fn(value) { (value ?? false) && run(); }', 'function fn(value = false) { (value) && run(); }'],
			['const fn = value => ready ? value ?? 1 : 0;', 'const fn = (value = 1) => ready ? value : 0;'],
			[
				'function fn(options, size) { function draw(value) { return render(value); } return draw(size ?? options.size); }',
				'function fn(options, size = options.size) { function draw(value) { return render(value); } return draw(size); }',
			],
			['const {min} = range; use(min ?? Number[`NEGATIVE_INFINITY`]);', 'const {min = Number[`NEGATIVE_INFINITY`]} = range; use(min);', 'preferDestructuringDefaultOverFallback'],
			['const fn = (options, size) => api.resize(size ?? options.size);', 'const fn = (options, size = options.size) => api.resize(size);'],
			['(options, size) => { "use memo"; return size ?? options.size; }', '(options, size = options.size) => { "use memo"; return size; }'],
			['(options, size) => { const id = options.id; return [id, size ?? options.size]; }', '(options, size = options.size) => { const id = options.id; return [id, size]; }'],
			['(options, size) => { const id = 1, value = size ?? options.size; return value; }', '(options, size = options.size) => { const id = 1, value = size; return value; }'],
			['const fn = (options, key) => lookup[key ?? options.key];', 'const fn = (options, key = options.key) => lookup[key];'],
			['const load = (options, path) => import(path ?? options.path);', 'const load = (options, path = options.path) => import(path);'],
			['class View extends Base { constructor(options, size) { super(size ?? options.size); } }', 'class View extends Base { constructor(options, size = options.size) { super(size); } }'],
			['const fn = (options, size) => api.image.resize(options.url, size ?? options.size);', 'const fn = (options, size = options.size) => api.image.resize(options.url, size);'],
			['(options, size) => render(options.ui?.label, size ?? options.size);', '(options, size = options.size) => render(options.ui?.label, size);'],
			['(options, {size, ["id"]: id}) => size ?? options.size;', '(options, {size = options.size, ["id"]: id}) => size;', 'preferDestructuringDefaultOverFallback'],
			['const fn = (options, size) => api["resize"](options[`url`], size ?? options.size);', 'const fn = (options, size = options.size) => api["resize"](options[`url`], size);'],
			['class View { show(item, size) { return this.render(item, size ?? this.size); } }', 'class View { show(item, size = this.size) { return this.render(item, size); } }'],
			['const resize = async (options, size) => await render(size ?? options.size);', 'const resize = async (options, size = options.size) => await render(size);'],
			['async function load(options, result) { return await (result ?? options.result); }', 'async function load(options, result = options.result) { return await (result); }'],
			['const load = async (options, result) => render(await (result ?? options.result));', 'const load = async (options, result = options.result) => render(await (result));'],
			['const fn = (options, items) => (items ?? options.items).map(render);', 'const fn = (options, items = options.items) => (items).map(render);'],
			['const fn = (options, items) => render((items ?? options.items)?.length);', 'const fn = (options, items = options.items) => render((items)?.length);'],
			['const fn = (options, items) => [...(items ?? options.items)];', 'const fn = (options, items = options.items) => [...(items)];'],
			['const fn = (options, size) => ["image", options[0], size ?? options.size];', 'const fn = (options, size = options.size) => ["image", options[0], size];'],
			['const fn = (options, size) => "width: " + (size ?? options.size);', 'const fn = (options, size = options.size) => "width: " + (size);'],
			['const fn = (options, size) => (0, size ?? options.size);', 'const fn = (options, size = options.size) => (0, size);'],
			['const fn = (options, size) => ({size: size ?? options.size});', 'const fn = (options, size = options.size) => ({size: size});'],
			['(options, size) => ({["id"]: options.id, [`size`]: size ?? options.size});', '(options, size = options.size) => ({["id"]: options.id, [`size`]: size});'],
			['const fn = (options, size) => ({id: options.id, size: size ?? options.size});', 'const fn = (options, size = options.size) => ({id: options.id, size: size});'],
			['const fn = (options, size) => (size ?? options.size) * 2;', 'const fn = (options, size = options.size) => (size) * 2;'],
			/* eslint-disable no-template-curly-in-string */
			['const fn = (options, size) => `size: ${size ?? options.size}`;', 'const fn = (options, size = options.size) => `size: ${size}`;'],
			['const fn = (options, size) => `${options.name}: ${size ?? options.size}`;', 'const fn = (options, size = options.size) => `${options.name}: ${size}`;'],
			['const fn = (options, size) => html`<img width="${size ?? options.size}">`;', 'const fn = (options, size = options.size) => html`<img width="${size}">`;'],
			['(view, size) => render(`item-${view.id}`, size ?? view.size);', '(view, size = view.size) => render(`item-${view.id}`, size);'],
			/* eslint-enable no-template-curly-in-string */
			['function fn(options, count) { for (let i = count ?? options.count; i > 0; i--) {} }', 'function fn(options, count = options.count) { for (let i = count; i > 0; i--) {} }'],
			['function fn(options, size) { this.size = size ?? options.size; }', 'function fn(options, size = options.size) { this.size = size; }'],
			['let width; function fn(options, size) { ({width} = size ?? options.size); }', 'let width; function fn(options, size = options.size) { ({width} = size); }'],
			['let first; function fn(options, items) { [first] = items ?? options.items; }', 'let first; function fn(options, items = options.items) { [first] = items; }'],
			['function fn(target, options, size) { target.size = size ?? options.size; }', 'function fn(target, options, size = options.size) { target.size = size; }'],
			['function fn(options, size) { this["image-size"] = size ?? options.size; }', 'function fn(options, size = options.size) { this["image-size"] = size; }'],
			['let last; function fn(options, size) { last = size ?? options.size; }', 'let last; function fn(options, size = options.size) { last = size; }'],
			['const fn = (options, enabled) => (enabled ?? options.enabled) ? 1 : 0;', 'const fn = (options, enabled = options.enabled) => (enabled) ? 1 : 0;'],
			['function fn(options, items) { for (const item of items ?? options.items) { use(item); } }', 'function fn(options, items = options.items) { for (const item of items) { use(item); } }'],
			['function fn(options, values) { for (const key in values ?? options.values) { use(key); } }', 'function fn(options, values = options.values) { for (const key in values) { use(key); } }'],
			['function fn(options, enabled) { if (!(enabled ?? options.enabled)) { return; } }', 'function fn(options, enabled = options.enabled) { if (!(enabled)) { return; } }'],
			['function fn(options, mode) { switch (mode ?? options.mode) { case 1: return true; } }', 'function fn(options, mode = options.mode) { switch (mode) { case 1: return true; } }'],
			['(options, size) => { switch (size ?? options.size) { case 1: const options = {}; } };', '(options, size = options.size) => { switch (size) { case 1: const options = {}; } };'],
			['const fn = (options, items) => ((items ?? options.items).push(1), done());', 'const fn = (options, items = options.items) => ((items).push(1), done());'],
			['const build = items => class { static list = items ?? []; };', 'const build = (items = []) => class { static list = items; };'],
			['const resize = (options, size, scale = 1) => render(size ?? options.size, scale);', 'const resize = (options, size = options.size, scale = 1) => render(size, scale);'],
			['const resize = (options, size, {scale} = {}) => render(size ?? options.size, scale);', 'const resize = (options, size = options.size, {scale} = {}) => render(size, scale);'],
		].map(([code, output, messageId = 'preferDefaultParameterOverFallback']) => ({
			code,
			errors: [{messageId, suggestions: [{messageId: 'moveDefaultToDeclaration', output}]}],
		})),
	],
});

test({
	valid: [
		'const copy = options => ({...(options || {})});',
		'const collect = ({entries}) => new Map(entries ?? []);',
		typeAware('function copy(options?: object) { return {...(options ?? {})}; }'),
		typeAware('function collect(items?: string[]) { return new Set(items ?? []); }'),
		typeAware('function collect(value?: string) { return new Set(value ?? ``); }'),
		'const fn = items => delete (items ?? []);',
		typeAware('function fn(value?: number) { value ?? 3; }'),
		'const fn = value => { value || "default"; };',
		'const fn = value => (value ?? 1, done());',
		'function fn(value) { prepare(), value ?? 1; }',
		'function fn(value) { ready && (value ?? 1); }',
		'function fn({value}) { ready ? save() : value ?? 1; }',
		'function fn(value) { for (; ready; step(), value ?? 1) {} }',
		typeAware('function fn(value?: number) { void (Math.random(), value ?? 1); }'),
		{code: 'function fn(value?: number) { (prepare(), value ?? 1) as number; }', languageOptions: {parser: parsers.typescript}},
		'function fn(value) { for (value ?? 1; ready;) {} }',
		'function fn(value) { for (; ready; value ?? 1) {} }',
		'const fn = value => void (value ?? 1);',
		'function fn({value}) { value === undefined ? 1 : value; }',
		'const {value} = options; value ?? 1; use(value ?? 1);',
		{code: 'function fn(value?: number) { (value ?? 1) as number; }', languageOptions: {parser: parsers.typescript}},
		{code: '"use strict"; const await = 1; async function fn(value) { return () => value ?? await; }', languageOptions: {sourceType: 'script'}},
		'const fn = ({value}) => delete (value || 1);',
		{code: 'const fn = (value?: number) => delete ((value ?? 0) as number);', languageOptions: {parser: parsers.typescript}},
	],
	invalid: [
		{
			code: String.raw`items.map(\u0076alue => value ?? []);`,
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: String.raw`items.map((\u0076alue = []) => value);`}],
			}],
		},
		{
			code: 'const fn = (options, size, ...rest) => resize(size ?? options.size, ...rest);',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = (options, size = options.size, ...rest) => resize(size, ...rest);'}],
			}],
		},
		{
			code: 'function fn(value) { return(value ?? 1); }',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function fn(value = 1) { return(value); }'}],
			}],
		},
		{
			code: 'items.map(value => { value ??= []; return value; });',
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'items.map((value = []) => { return value; });'}],
			}],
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
		code: 'function fn(input: {options?: {message?: string}}) { const {message} = input.options ?? {}; return () => message ?? "Aborted"; }',
		output: 'function fn(input: {options?: {message?: string}}) { const {message = "Aborted"} = input.options ?? {}; return () => message; }',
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
			code: 'function fn({nested: {enabled, payload}}: {nested: Input}) { if (enabled ?? false) { return 0; } return payload.toFixed(); }',
			output: 'function fn({nested: {enabled = false, payload}}: {nested: Input}) { if (enabled) { return 0; } return payload.toFixed(); }',
		},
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

test({
	valid: [],
	invalid: [
		'function fn(flag: boolean) { const {mode} = {mode: flag ? "view" : undefined}; return (mode ?? "edit") === "print"; }',
		'function fn(flag: boolean) { let [count] = [flag ? 1 : undefined]; return (count ?? 2 as const) === 3; }',
	].map(code => ({
		...typeAware(code),
		errors: [{messageId: 'preferDestructuringDefaultOverFallback', suggestions: 1}],
	})),
});

test({
	valid: [],
	invalid: [
		'function fn(value?: number) { value ??= 1; const isOne = value === 1; return isOne && value === 2 ? 3 : 4; }',
		'function fn(value?: number) { value = value ?? 1; function read() { return value; } return read; }',
	].map(code => ({
		...typeAware(code),
		errors: [{messageId: 'preferDefaultParameters', suggestions: 1}],
	})),
});

test({
	valid: [
		'function fn(value) { if (value == undefined) { value = 1; } return value; }',
		'function fn(value) { if (typeof value != "undefined") value = 1; return value; }',
		'function fn(value) { if (typeof value < "undefined") value = 1; return value; }',
		'function fn(undefined, value) { if (undefined === value) value = 1; return value; }',
		'function fn(value) { value = value == undefined ? 1 : value; return value; }',
		'function fn(value) { value = other === undefined ? 1 : other; return value; }',
		'function fn(value) { value = value === undefined ? 1 : other; return value; }',
		'function fn(value) { value = value !== undefined ? 1 : value; return value; }',
		'function fn(value) { value = value === undefined ? getValue() : value; return value; }',
		'function fn(value) { value = value === undefined ? 1 : Number(value); return value; }',
		'function fn(value) { use(value = value === undefined ? 1 : value); }',
		typeAware('function fn(value?: number) { value = value === undefined ? 1 : value; value = undefined; return value; }'),
		'function fn(value) { if (value === null) { value = 1; } return value; }',
		'function fn(value) { if (value === void setup()) { value = 1; } return value; }',
		'function fn(value) { if (typeof value === "string") { value = "fallback"; } return value; }',
		'function fn(value) { if (typeof value === undefined) { value = 1; } return value; }',
		'function fn(value) { if (typeof other === "undefined") { value = 1; } return value; }',
		'function fn(value) { if (typeof value === tag`undefined`) { value = 1; } return value; }',
		'function fn(value) { if (value !== undefined) { value = 1; } return value; }',
		'function fn(undefined, value) { if (value === undefined) { value = 1; } return value; }',
		'function fn(value) { if (value === undefined) { other = 1; } return value; }',
		'function fn(value) { if (value === undefined) { value += 1; } return value; }',
		'function fn(value) { if (value === undefined) { value = getValue(); } return value; }',
		'function fn(value) { if (value === undefined) { value = 1; log(value); } return value; }',
		'function fn(value) { if (value === undefined) { value = 1; } else { log(value); } return value; }',
		'function fn(value) { const before = value; if (value === undefined) { value = 1; } return before; }',
		'function fn(value) { if (ready) { if (value === undefined) { value = 1; } } return value; }',
		'function fn(value) { "use strict"; if (value === undefined) { value = 1; } return value; }',
		'function fn(value) { const fallback = 1; if (value === undefined) { value = fallback; } return value; }',
		'function fn(value) { this.limit++; if (value === undefined) { value = this.limit; } return value; }',
	],
	invalid: [
		{
			code: 'function fn(value) { value = typeof value !== "undefined" ? value : 1; return value; }',
			options: [{checkFallbackExpressions: false}],
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'moveGuardedDefault', output: 'function fn(value = 1) { return value; }'}],
			}],
		},
		{
			code: 'function fn(value) { value = value === undefined ? /* keep */ 1 : value; }',
			errors: [{messageId: 'preferDefaultParameters', suggestions: 0}],
		},
		{
			...typeAware('function fn(options: {size: number}, size?: number | null) { size = size === undefined ? options.size : size; return size; }'),
			output: 'function fn(options: {size: number}, size: number | null = options.size) { return size; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn({items}: {items?: string[]}) { items = void 0 !== items ? items : []; return items; }'),
			output: 'function fn({items = []}: {items?: string[]}) { return items; }',
			errors: [{messageId: 'preferDestructuringDefaultOverReassignment'}],
		},
		{
			...typeAware('function fn(value?: number | null) { if (undefined === value) value = 1; return value; }'),
			output: 'function fn(value: number | null = 1) { return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(value?: number | null) { if (typeof value == "undefined") value = 1; return value; }'),
			output: 'function fn(value: number | null = 1) { return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			code: 'function prepare(options) { if (typeof options === "undefined") options = {}; return options; }',
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'moveGuardedDefault', output: 'function prepare(options = {}) { return options; }'}],
			}],
		},
		{
			...typeAware('class View { size = 1; read(size?: number) { if (typeof size === `undefined`) size = this.size; return size; } }'),
			errors: [{messageId: 'preferDefaultParameters'}],
			output: 'class View { size = 1; read(size: number = this.size) { return size; } }',
		},
		{
			...typeAware('function fn(value?: number | null) { if (value === void 0) value = 1; return value; }'),
			errors: [{messageId: 'preferDefaultParameters'}],
			output: 'function fn(value: number | null = 1) { return value; }',
		},
		{
			code: 'function fn(value) { if (value === undefined) { value = 1; } return value; }',
			options: [{checkFallbackExpressions: false}],
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'moveGuardedDefault', output: 'function fn(value = 1) { return value; }'}],
			}],
		},
		{
			code: 'function fn(value) { if (value === undefined) { /* keep */ value = 1; } return value; }',
			errors: [{messageId: 'preferDefaultParameters', suggestions: 0}],
		},
		{
			...typeAware('function fn(fallback: string, value?: string | null) { if (value === undefined) value = fallback; return value; }'),
			errors: [{messageId: 'preferDefaultParameters'}],
			output: 'function fn(fallback: string, value: string | null = fallback) { return value; }',
		},
		{
			...typeAware('function fn({items}: {items?: string[]}) { if (items === undefined) { items = []; } return items; }'),
			errors: [{messageId: 'preferDestructuringDefaultOverReassignment'}],
			output: 'function fn({items = []}: {items?: string[]}) { return items; }',
		},
		{
			...typeAware('function fn(value?: number) { if (value === undefined) { value = 1; } "use strict"; return value; }'),
			errors: [{messageId: 'preferDefaultParameters'}],
			output: 'function fn(value: number = 1) { ; "use strict"; return value; }',
		},
	],
});

test({
	valid: [
		'const fn = value => value == undefined ? 1 : value;',
		'const fn = value => void 0 != value ? value : 1;',
		'const fn = value => typeof value >= "undefined" ? 1 : value;',
		'const fn = value => value !== null ? value : 1;',
		'const fn = value => value !== void setup() ? value : 1;',
		'const fn = value => void setup() === value ? 1 : value;',
		'const fn = value => typeof value === "undefined" ? value : 1;',
		'const fn = value => typeof value !== "number" ? value : 1;',
		'const fn = value => typeof value === "undefined" ? 1 : value + 1;',
		'const fn = value => typeof value === `unde${suffix}` ? 1 : value;', // eslint-disable-line no-template-curly-in-string
		'const fn = value => value === undefined ? value : 1;',
		'const fn = (undefined, value) => value === undefined ? 1 : value;',
		'const fn = value => value === undefined ? getValue() : value;',
		'const fn = value => [value, value === undefined ? 1 : value];',
		'const fn = value => delete (value === undefined ? 1 : value);',
		'const fn = items => () => items === undefined ? [] : items;',
		{code: 'const fn = value => value === undefined ? 1 : value;', options: [{checkFallbackExpressions: false}]},
		'function run(callback) { function noop() {} return callback ?? noop; }',
		{code: 'function noop() {} function run(callback) { return callback ?? noop; }', languageOptions: {sourceType: 'script'}},
		typeAware('function fallback() { return 1; } function run(callback?: typeof fallback) { Object.assign(globalThis, {fallback: () => 2}); return (callback ?? fallback)(); }'),
		'function noop() {} function run(callback) { return callback ?? noop; } noop = other;',
		'function noop() {} function change() { eval("noop = other"); } function run(callback) { return callback ?? noop; }',
	],
	invalid: [
		{
			code: 'const fn = value => `undefined` != typeof value ? value : 1;',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveGuardedDefault', output: 'const fn = (value = 1) => value;'}],
			}],
		},
		{
			code: 'const extend = (name, delimiter) => name + (typeof delimiter === "undefined" ? ":" : delimiter);',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveGuardedDefault', output: 'const extend = (name, delimiter = ":") => name + (delimiter);'}],
			}],
		},
		{
			...typeAware('function fn(value?: number | null) { return typeof value !== `undefined` ? value : 1; }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'function fn(value: number | null = 1) { return value; }',
		},
		{
			code: 'const fn = value => value !== void 0 ? value : 1;',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveGuardedDefault', output: 'const fn = (value = 1) => value;'}],
			}],
		},
		{
			code: 'const fn = value => send(value === undefined ? -1 : value);',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveGuardedDefault', output: 'const fn = (value = -1) => send(value);'}],
			}],
		},
		{
			code: 'const fn = value => ready ? value ?? 1 : value ?? 1;',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = (value = 1) => ready ? value : value;'}],
			}],
		},
		{
			code: 'const {items} = options; use(items !== undefined ? items : []);',
			errors: [{
				messageId: 'preferDestructuringDefaultOverFallback',
				suggestions: [{messageId: 'moveGuardedDefault', output: 'const {items = []} = options; use(items);'}],
			}],
		},
		{
			code: 'const fn = value => value === undefined ? /* keep */ 1 : value;',
			errors: [{messageId: 'preferDefaultParameterOverFallback', suggestions: 0}],
		},
		{
			...typeAware('function fn(options: {size: number}, size?: number | null) { return size === undefined ? options.size : size; }'),
			output: 'function fn(options: {size: number}, size: number | null = options.size) { return size; }',
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		},
		{
			...typeAware('function fn(value?: number) { const result = value !== undefined ? value : 1 as const\n[0]; return result; }'),
			output: 'function fn(value: number = 1 as const) { const result = value;\n[0]; return result; }',
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		},
		{
			code: 'function run(callback) { return callback || noop; } function noop() {}',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'function run(callback = noop) { return callback; } function noop() {}'}],
			}],
		},
	],
});

const receiverTypes = 'type General = {handle(value: string): void}; type Special = {tag: string; handle(value: "dog"): void};';
const incompatibleResultCases = [
	'function fn([{count} = {count: 1}]: {count: number}[]) { return count ?? 0; }',
	'function fn({settings: {count} = {count: 1}}: Record<string, {count: number}>) { count ??= 0; return count; }',
	'function fn(items: {count: number}[]) { const [{count} = {count: 1}]: {count: number}[] = items; return count ?? 0; }',
	'const fn = ({settings: {label} = {label: "a" as string | undefined}} = {}) => label ?? "b";',
	'function fn(flag: boolean) { const {settings: {count} = {count: flag ? 1 : undefined}} = {}; return count ?? 0; }',
	'function isEnabled(flag?: boolean): flag is true | undefined { return flag ?? true; }',
	'const view = {size: 1, read(size?: number) { return size ?? this.size; }};',
	'const view = {size: 1, read({size}: {size?: number}) { size ??= this.size; return size; }};',
	'const view = {size: 1, make() { return (size?: number) => size ?? this.size; }};',
	'function fn(reset: boolean, value?: number) { value ??= 1; if (reset) { value = undefined; } return value; }',
	'function fn({value}: {value?: number}) { if (value === undefined) { value = 1; } value = undefined; return value; }',
	'function fn(value?: string) { return value === undefined ? 1 : value; }',
	'function read<T extends string | undefined>(fallback: T, {value}: {value?: T}): T { if (value === undefined) { value = fallback; } return value; }',
	'function read<T extends string | undefined>(fallback: NonNullable<T>, [value]: [T?]): T { if (value === undefined) { value = fallback; } return value; }',
	'function read<T extends string | undefined>(fallback: T, input: {value?: T}): T { const {value} = input; return value ?? fallback; }',
	'declare const key: unique symbol; function read({value}: {value?: typeof key}): typeof key { if (value === undefined) { value = key; } return value; }',
	`${receiverTypes} function run(fallback: General, receiver?: General | Special) { (receiver ?? fallback).handle("cat"); }`,
	`${receiverTypes} function run(fallback: General, {receiver}: {receiver?: General | Special}) { (receiver || fallback).handle("cat"); }`,
	`${receiverTypes} function run(fallback: General, receiver?: General | Special) { receiver = receiver ?? fallback; receiver.handle("cat"); }`,
	'type Base = {id: number}; type Detail = Base & {title: string}; function read(fallback: Base, input?: Base | Detail | string) { return input ?? fallback; }',
	'function read(fallback: {readonly size: number}, options?: {size: number}) { return options ?? fallback; }',
	'function run(fallback: (value: number, label?: string) => void, callback?: (value: number) => void) { (callback ?? fallback)(1, "label"); }',
	'declare const key: unique symbol; function read(fallback: typeof key, {token}: {token?: typeof key}): typeof key { return token ?? fallback; }',
	'declare const key: unique symbol; function read(input: [(typeof key)?]): typeof key { const [token] = input; return token ?? key; }',
	'function fn(items?: string[]) { return items ?? [1]; }',
	'function fn({options}: {options?: {size: number} | null}) { options ??= {size: 1}; return options; }',
	'function fn(pattern?: string) { return pattern ?? /default/; }',
	'const defaultSize = "large"; const fn = (size?: number) => size ?? defaultSize;',
	'function fn(options: {size: string}, size?: number) { return size ?? options.size; }',
	'function fn(options: {size?: number}, size?: number) { return options.size ? size ?? options.size : 0; }',
	'function fn(items?: [number]) { return items ?? []; }',
	'function fn(options?: {size: number}) { return options ?? {}; }',
	'function fn(items?: string[] | null) { return items ?? []; }',
	'function fn(items?: string[] | false) { return items || []; }',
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
		typeAware('/** @param {*} [repo] */\nfunction fn(repo) { return repo ?? 3; }', 'file.js'),
	],
	invalid: [],
});

const primitiveFallbacks = [
	{type: 'number', fallback: '1', literalType: '1 | 2'},
	{type: 'string', fallback: '"fallback"', literalType: '"fallback" | "other"'},
	{type: 'bigint', fallback: '1n', literalType: '1n | 2n'},
];

const falsyPrimitiveCases = primitiveFallbacks.flatMap(({type, fallback}) => [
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
		typeAware('const fn = (value?: number) => value || 0;'),
		typeAware('const fn = (value?: string | null) => value || "";'),
		typeAware('const fn = (value?: string | bigint) => value || 0n;'),
		typeAware('function fn({fallback, flag}: Record<string, false>) { return flag || fallback; }'),
		typeAware('function fn({fallback, flag}: {fallback?: boolean; flag?: boolean}) { return flag || fallback; }'),
		typeAware('function fn([fallback]: false[], flag?: boolean) { return flag || fallback; }'),
		typeAware('function fn([initial]: false[], fallback = initial, flag?: boolean) { return flag || fallback; }'),
		typeAware('function fn({fallback}: Record<string, "">, label?: string) { label ||= fallback; return label; }'),
		typeAware('function fn(flags: Record<string, false>, enabled?: boolean) { return enabled || flags.default; }'),
		typeAware('function fn(values: false[], enabled?: boolean) { return enabled || values[0]; }'),
		typeAware('function fn(values: false[], enabled?: boolean) { return enabled || values[0]!; }'),
		typeAware('function fn({fallback}: Record<string, "">, label?: string) { label ||= fallback!; return label; }'),
		typeAware('const values: false[] = []; const fallback = values[0]; function fn(enabled?: boolean) { return enabled || fallback; }'),
		typeAware('const fallback = null!; function fn(label?: string) { return label || fallback; }'),
		typeAware('enum Mode { Off = "", On = "on" } function fn(fallback: Mode, value?: Mode) { return value || fallback; }'),
		typeAware('enum Mode { Off = "", On = "on" } function fn(fallback: Mode, value?: Mode) { value ||= fallback; return value; }'),
		typeAware('function fn<Value extends readonly string[] | null>(fallback: Value, value?: Value) { return value || fallback; }'),
		...falsyLiteralCases.map(code => typeAware(code)),
		...nonNullishTypeCases.map(code => typeAware(code)),
		...numericStructuralTypeCases.map(code => typeAware(code)),
		typeAware('const fn = ({value}: {value?: Number}) => value || 0;'),
		typeAware('const fn: (value?: Number) => Number = value => value || 0;'),
		typeAware('enum Value { One = 1, Two = 2 } function fn(fallback: Value, value?: Value) { return value || fallback; }'),
		typeAware('function fn<Value extends {}>(fallback: Value, value?: Value) { return value || fallback; }'),
		typeAware('function fn(fallback: {toString(): string}, value?: {toString(): string}) { return value || fallback; }'),
		typeAware('/** @param {{}} name\n * @param {{}} [value] */\nfunction fn(name, value) { return value || name; }', 'file.js'),
		typeAware('function fn<Value extends boolean>(fallback: Value, value?: Value) { return value || fallback; }'),
		typeAware('function fn<Value extends 0 | 1>(fallback: Value, value?: Value) { return value || fallback; }'),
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
		typeAware('type Key = "" | `key:${string}`; function fn(fallback: Key, value?: Key) { return value || fallback; }'), // eslint-disable-line no-template-curly-in-string
		typeAware('const fn = (value?: 0n | 1n) => value || 1n;'),
		...primitiveFallbacks.map(({type}) => typeAware(`/** @param {${type}} name\n * @param {${type}} [value] */\nfunction fn(name, value) { return value || name; }`, 'file.js')),
	],
	invalid: primitiveFallbacks.flatMap(({type, fallback, literalType}) => [
		{code: `const fn = (value?: ${type}) => value ?? ${fallback};`, output: `const fn = (value: ${type} = ${fallback}) => value;`},
		{code: `const fn = (value?: ${literalType}) => value || ${fallback};`, output: `const fn = (value: ${literalType} = ${fallback}) => value;`},
	]).map(({code, output}) => ({
		...typeAware(code),
		errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		output,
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
		errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		output: `const fn = (value: ${type} = ${fallback}) => value;`,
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
			...typeAware('const fallback = false; function fn(flag?: boolean) { return flag || fallback; }'),
			output: 'const fallback = false; function fn(flag: boolean = fallback) { return flag; }',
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
		{type: '{}', operator: '??'},
		{type: 'object', operator: '||'},
		{type: '{name: string}', operator: '||'},
	].map(({type, operator}) => ({
		...typeAware(`function fn(fallback: ${type}, value?: ${type}) { return value ${operator} fallback; }`),
		errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		output: `function fn(fallback: ${type}, value: ${type} = fallback) { return value; }`,
	})),
});

test({
	valid: [],
	invalid: [
		{type: '0 | 1', fallback: '0'},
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
		code: 'function fn({items}: {items?: string[]} = {}) { items ??= []; return items; }',
		output: 'function fn({items = []}: {items?: string[]} = {}) { return items; }',
	},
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
		'function fn({items}) { log(items); items ??= []; return items; }',
		'function fn({items}) { items ??= create(); return items; }',
		'function fn({items, fallback}) { items ??= fallback; return items; }',
		'function fn({items, ...rest}) { rest ??= {}; return rest; }',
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
			code: 'const fn = ({settings: {theme}}) => { theme ||= "dark"; return theme; };',
			options: [{checkFallbackExpressions: false}],
			errors: [{
				messageId: 'preferDestructuringDefaultOverReassignment',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = ({settings: {theme = "dark"}}) => { return theme; };'}],
			}],
		},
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
		typeAware('/** @param {unknown} name\n * @param {unknown} repo */\nfunction fn(name, repo) { return repo ?? name; }', 'file.js'),
	],
	invalid: [
		{
			...typeAware('function fn(repo?: string | null) { return repo ?? null; }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'function fn(repo: string | null = null) { return repo; }',
		},
		{
			...typeAware('function fn(name: null, repo?: string | null) { return repo ?? name; }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'function fn(name: null, repo: string | null = name) { return repo; }',
		},
		{
			...typeAware('const fn = ({repo}: {repo?: string | null}) => repo ?? null;'),
			errors: [{messageId: 'preferDestructuringDefaultOverFallback'}],
			output: 'const fn = ({repo = null}: {repo?: string | null}) => repo;',
		},
		{
			...typeAware('function fn(name: null, repo?: string | null) { repo ??= name; return repo; }'),
			errors: [{messageId: 'preferDefaultParameters'}],
			output: 'function fn(name: null, repo: string | null = name) { return repo; }',
		},
	],
});

test({
	valid: [typeAware('/** @param {string} name\n * @param {number} [repo] */\nfunction fn(name, repo) { return repo ?? name; }', 'file.js')],
	invalid: [
		{
			...typeAware('/** @param {string} name\n * @param {string} [repo] */\nfunction fn(name, repo) { const result = repo ?? name; return result; }', 'file.js'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: '/** @param {string} name\n * @param {string} [repo] */\nfunction fn(name, repo = name) { const result = repo; return result; }',
		},
		{
			...typeAware('/** @param {number | undefined} value */\nexport function fn(value) { return value ?? 1; }', 'file.js'),
			errors: [{messageId: 'preferDefaultParameterOverFallback', suggestions: 1}],
		},
		{
			...typeAware(outdent`
				/** @param {{size?: number}} options */
				export function read({size}) {
					/** @type {typeof size} */
					const previous = undefined;
					return [previous, size ?? 0];
				}
			`, 'file.js'),
			errors: [{messageId: 'preferDestructuringDefaultOverFallback', suggestions: 1}],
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
		'const fn = limit => [limit ?? -Infinity, limit ?? Infinity];',
		'const fn = angle => [angle ?? Math.PI, angle ?? Math.E];',
		'const fn = limit => [limit ?? Number.MIN_VALUE, limit ?? Number.MAX_VALUE];',
		'function fn(limit) { const Number = settings; return [limit ?? Number.MAX_VALUE, limit ?? Number.MAX_VALUE]; }',
		'function fn(angle, start = angle ?? Math.PI) { const Math = {PI: 1}; return angle ?? 1; }',
		'const fn = repo => [repo ?? -1, repo ?? -2];',
		'const fn = repo => [repo ?? -1, repo ?? -1n];',
		'const fn = repo => repo ?? -"1";',
		'const fn = repo => repo ?? -(1 + 2);',
		'const fn = repo => repo ?? --other;',
	],
	invalid: [
		{code: 'const fn = limit => [limit ?? -Infinity, limit ?? -Infinity];', output: 'const fn = (limit = -Infinity) => [limit, limit];'},
		{code: 'const fn = angle => [angle ?? Math.PI, angle ?? Math[`PI`]];', output: 'const fn = (angle = Math.PI) => [angle, angle];'},
		{code: 'const fn = limit => [limit ?? Infinity, limit ?? Number.POSITIVE_INFINITY];', output: 'const fn = (limit = Infinity) => [limit, limit];'},
		{code: 'const fn = value => [value ?? Number.NaN, value ?? NaN];', output: 'const fn = (value = Number.NaN) => [value, value];'},
		{code: 'const fn = repo => [repo ?? -1, repo ?? -0x1];', output: 'const fn = (repo = -1) => [repo, repo];'},
		{code: 'const fn = repo => [repo || -1n, repo || -0x1n];', output: 'const fn = (repo = -1n) => [repo, repo];'},
		{code: 'const fn = repo => [repo ?? -0n, repo ?? 0n];', output: 'const fn = (repo = -0n) => [repo, repo];'},
		{code: 'const {repo} = options; console.log(repo ?? -1);', output: 'const {repo = -1} = options; console.log(repo);', messageId: 'preferDestructuringDefaultOverFallback'},
		{code: 'function fn(repo) { const result = repo ?? -1; return result; }', output: 'function fn(repo = -1) { const result = repo; return result; }'},
		{code: 'const fn = repo => repo ?? -/* Keep comment. */ 1;', output: undefined},
	].map(({code, output, messageId = 'preferDefaultParameterOverFallback'}) => ({
		code,
		errors: [{
			messageId,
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
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'function fn(repo: number = 3) { return repo; }',
		},
		{
			...typeAware('function fn(repo?: number) { return repo ?? -1; }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'function fn(repo: number = -1) { return repo; }',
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
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'function fn(name: string, repo: string = name) { return repo; }',
		},
		{
			...typeAware('const fn: (name: string, repo?: string) => string = (name, repo) => repo ?? name;'),
			errors: [{messageId: 'preferDefaultParameterOverFallback', suggestions: 1}],
		},
		{
			...typeAware('const fn = ({name, repo}: {name: string; repo?: string}) => repo ?? name;'),
			errors: [{messageId: 'preferDestructuringDefaultOverFallback'}],
			output: 'const fn = ({name, repo = name}: {name: string; repo?: string}) => repo;',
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
			...typeAware('export {}; const options: {fallback: string; repo?: string} = {fallback: "name"}; const {fallback, repo} = options; const output: string = repo ?? fallback;'),
			errors: [{messageId: 'preferDestructuringDefaultOverFallback'}],
			output: 'export {}; const options: {fallback: string; repo?: string} = {fallback: "name"}; const {fallback, repo = fallback} = options; const output: string = repo;',
		},
		{
			...typeAware('const {size}: {size?: number} = {}; console.log(size ?? 1);'),
			errors: [{messageId: 'preferDestructuringDefaultOverFallback', suggestions: 1}],
		},
		{
			...typeAware('function fn(name: boolean, repo?: string | boolean) { const result = repo ?? name; return result; }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'function fn(name: boolean, repo: string | boolean = name) { const result = repo; return result; }',
		},
	],
});

test({
	valid: [],
	invalid: [
		{
			...typeAware('function fn<Value extends string>(name: Value, repo?: Value) { return repo ?? name; }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'function fn<Value extends string>(name: Value, repo: Value = name) { return repo; }',
		},
		{
			...typeAware('const fn = ({items}: {items?: number[]}) => items ?? [1];'),
			errors: [{messageId: 'preferDestructuringDefaultOverFallback'}],
			output: 'const fn = ({items = [1]}: {items?: number[]}) => items;',
		},
		{
			...typeAware('const fn = (options: {size: number}, size?: number) => size ?? options.size;'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'const fn = (options: {size: number}, size: number = options.size) => size;',
		},
		{
			...typeAware('const size = 10; const fn = (value?: number) => value ?? size;'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'const size = 10; const fn = (value: number = size) => value;',
		},
		{
			...typeAware('enum Status { None = "", Ready = "ready" } function fn(fallback: Status, value?: Status) { return value ?? fallback; }'),
			output: 'enum Status { None = "", Ready = "ready" } function fn(fallback: Status, value: Status = fallback) { return value; }',
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
		},
		{
			...typeAware('function fn(options: {size: number}, size?: number, label?: string) { return render(size ?? options.size, label); }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'function fn(options: {size: number}, size: number = options.size, label?: string) { return render(size, label); }',
		},
		{
			...typeAware('function fn(options: {size: number}, size?: number) { return (size ?? options.size) as number; }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'function fn(options: {size: number}, size: number = options.size) { return (size) as number; }',
		},
		{
			...typeAware('const fn = (label?: string, count?: number) => [label || "", count];'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'const fn = (label: string = "", count?: number) => [label, count];',
		},
		{
			...typeAware('function fn(count?: bigint, ...items: string[]) { count ||= 0n; return [count, items]; }'),
			errors: [{messageId: 'preferDefaultParameters'}],
			output: 'function fn(count: bigint = 0n, ...items: string[]) { return [count, items]; }',
		},
		{
			...typeAware('function fn(items?: string[], size = 1) { return (items ?? []).slice(size); }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'function fn(items: string[] = [], size = 1) { return (items).slice(size); }',
		},
		{
			...typeAware('function fn(options: {ui: {size: number}}, size?: number) { size ??= options.ui["size"]; return size; }'),
			errors: [{messageId: 'preferDefaultParameters'}],
			output: 'function fn(options: {ui: {size: number}}, size: number = options.ui["size"]) { return size; }',
		},
		{
			...typeAware('function fn(options: {size: number}, size?: number) { size ??= options.size; }'),
			errors: [{messageId: 'preferDefaultParameters', suggestions: 1}],
		},
		{
			...typeAware('function fn(size?: number) { size = size ?? 1; }'),
			errors: [{messageId: 'preferDefaultParameters', suggestions: 1}],
		},
		{
			...typeAware('function fn(value?: string) { return (value || "") === ""; }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback', suggestions: 1}],
		},
		{
			...typeAware('function fn(flag?: boolean | undefined) { return flag ?? true; }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback', suggestions: 1}],
		},
		{
			...typeAware('function fn(flag?: boolean | null) { return (flag ?? null) === true; }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback', suggestions: 1}],
		},
		{
			...typeAware('function fn(value?: string): boolean { return (value || "") === ""; }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback'}],
			output: 'function fn(value: string = ""): boolean { return (value) === ""; }',
		},
		{
			...typeAware('function fn(size?: number) { size ??= 1; return size === 1; }'),
			errors: [{messageId: 'preferDefaultParameters', suggestions: 1}],
		},
		{
			...typeAware('function fn(input: {size?: number}) { const fallback = 5; const {size} = input; return size ?? fallback; }'),
			errors: [{messageId: 'preferDestructuringDefaultOverFallback'}],
			output: 'function fn(input: {size?: number}) { const fallback = 5; const {size = fallback} = input; return size; }',
		},
		{
			...typeAware('function fn(options?: {size?: number}) { options ||= {}; return options.size; }'),
			errors: [{messageId: 'preferDefaultParameters'}],
			output: 'function fn(options: {size?: number} = {}) { return options.size; }',
		},
		{
			...typeAware('function fn(value?: number) { value ??= 1; "use strict"; return value; }'),
			errors: [{messageId: 'preferDefaultParameters'}],
			output: 'function fn(value: number = 1) { ; "use strict"; return value; }',
		},
		{
			...typeAware('function fn(value?: number) { value ??= 1; const enum Size { Small } "use strict"; return value; }'),
			output: 'function fn(value: number = 1) { ; const enum Size { Small } "use strict"; return value; }',
			errors: [{messageId: 'preferDefaultParameters'}],
		},
		{
			...typeAware('function fn(items?: string[]) { return items ?? [/* Keep comment. */]; }'),
			errors: [{messageId: 'preferDefaultParameterOverFallback', suggestions: 0}],
		},
		{
			code: 'function fn(reset, value) { value ??= 1; if (reset) { value = undefined; } return value; }',
			errors: [{
				messageId: 'preferDefaultParameters',
				suggestions: [{messageId: 'preferDefaultParametersSuggest', output: 'function fn(reset, value = 1) { if (reset) { value = undefined; } return value; }'}],
			}],
		},
	],
});

test({
	valid: [],
	invalid: [
		'function fn(value?: 0 | 1) { return 1 / (value || 0); }',
		'const fallback = 0; function fn(value?: 0 | 1) { return value || fallback; }',
		'type Key = `${number}`; function fn(fallback: Key, value?: Key) { return value || fallback; }', // eslint-disable-line no-template-curly-in-string
		'type Args = [string]; function fn(value?: number, ...items: Args) { return value ?? 1; }',
		'const defaults = {size: 1} as const; function fn(options?: {size: number}) { return options ?? defaults; }',
		'type Price = number & {readonly currency: "USD"}; function fn(fallback: Price, value?: Price) { return value || fallback; }',
		'function fn(mode?: "auto" | "manual") { if ((mode ?? "auto") === "auto") { return 0; } return (mode ?? "auto") === "auto"; }',
	].map(code => ({
		...typeAware(code),
		errors: [{messageId: 'preferDefaultParameterOverFallback', suggestions: 1}],
	})),
});

test({
	valid: [],
	invalid: [{
		...typeAware('const fn = ({items} = {items: ["example"]}) => items ?? [];'),
		errors: [{messageId: 'preferDestructuringDefaultOverFallback', suggestions: 1}],
	}],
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
		'function fn(isOwner: boolean, isAdmin: boolean) { if ((isAdmin || isOwner) as boolean) { allow(); } }',
		'function fn(isOwner: boolean, isAdmin: boolean) { ((isAdmin || isOwner) satisfies boolean) && allow(); }',
		'function fn(isOwner: boolean, isAdmin: boolean) { ((isAdmin || isOwner) as boolean || isEditor) && allow(); }',
		'import type {limit} from "./config.js"; const fn = value => value ?? limit;',
		'import {type defaults} from "./config.js"; const fn = value => value ?? defaults.size;',
		'import defer * as config from "./config.js"; const fn = value => value ?? config.size;',
		'import defer * as config from "./config.js"; function fn(options, size) { const name = config.name; return size ?? options.size; }',
		'import defer * as config from "./config.js"; const fn = (options, size, scale = config.scale) => [size ?? options.size, scale];',
		'import defer * as config from "./config.js"; function read(options, size, scale = config.scale) { const config = size ?? options.size; return [config, scale]; }',
		'const view = {size: 1, read(size?: number) { return size ?? this.size; }};',
		'const fn = (options, size) => render(prepare(options)!, size ?? options.size);',
		'const fn = (view, size) => render((view.width * update(view)) as number, size ?? view.size);',
		'const fn = (options, size) => getRender(options)!(size ?? options.size);',
		'const fn = (options, size) => render!?.(size ?? options.size);',
		'const fn = (options, size) => api?.view!.render(size ?? options.size);',
		'const fn = (options, size) => size ?? getOptions()!.size;',
		'function fn(options, size) { type Settings = {size: number}; return size ?? (options as Settings).size; }',
		'function fn(options, size) { type Size = number; options.size++; return size ?? options.size; }',
		'import {limit} from "./config.js"; import defer * as api from "./api.js"; const fn = value => api.render(value ?? limit);',
		'import {limit} from "./config.js"; import defer * as api from "./api.js"; const fn = value => render(api.name, value ?? limit);',
		'import {limit} from "./config.js"; import defer * as api from "./api.js"; const fn = value => render(api?.name, value ?? limit);',
		'import {limit} from "./config.js"; import defer * as api from "./api.js"; const fn = value => [api["name"], value ?? limit];',
		'class Foo { set value(repo: number) { repo ||= 3; } }',
		'class Foo { set value(repo: number | undefined) { console.log(repo ?? 3); } }',
	],
	invalid: [
		{
			code: 'const fn = (options: {size: number} | undefined, size?: number) => size ?? options!.size;',
			errors: [{
				messageId: 'preferDefaultParameterOverFallback',
				suggestions: [{messageId: 'moveDefaultToDeclaration', output: 'const fn = (options: {size: number} | undefined, size: number = options!.size) => size;'}],
			}],
		},
		...primitiveFallbacks.map(({type, fallback}) => ({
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

const createTypeScriptProgram = (code, {filename = '/prefer-default-parameters.ts', ...compilerOptions} = {}) => {
	filename = filename.replaceAll('\\', '/');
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
	const program = createTypeScriptProgram(code, options);
	let declaration;
	const {diagnostics} = program.emit(undefined, (file, text) => {
		declaration = text;
	});
	t.assert.deepStrictEqual(diagnostics.map(diagnostic => typescript.flattenDiagnosticMessageText(diagnostic.messageText, '\n')), [], code);
	t.assert.ok(declaration, code);
	return declaration;
};

const getTypeAwareConfig = languageOptions => ({
	files: ['**/*.{js,ts}'],
	languageOptions,
	plugins: {unicorn: {rules: {[ruleId]: rule}}},
	rules: {[`unicorn/${ruleId}`]: 'error'},
});

const getTypeAwareMessages = ({code, languageOptions, filename}) => new Linter().verify(code, getTypeAwareConfig(languageOptions), {filename});

const lintWithTypeInformation = code => new Linter().verifyAndFix(code, getTypeAwareConfig(typeAwareLanguageOptions), {filename: 'file.ts'});

nodeTest('autofixes preserve possibly missing array elements with noUncheckedIndexedAccess', t => {
	const code = 'function fn([first, second]: string[][]) { return second || first; }';
	const options = {filename: path.resolve('file.ts'), noUncheckedIndexedAccess: true};
	const messages = getTypeAwareMessages({
		code,
		filename: options.filename,
		languageOptions: {parser: typescriptEslintParser, parserOptions: {programs: [createTypeScriptProgram(code, options)]}},
	});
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
		{
			code: 'function fn(view: {width: number; size: number}, scale?: number, size?: number) { return [view.width * (scale ?? 1), size ?? view.size]; }',
			output: 'function fn(view: {width: number; size: number}, scale: number = 1, size: number = view.size) { return [view.width * (scale), size]; }',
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

nodeTest('without strict null checks a nullable parameter stays a suggestion', t => {
	const code = 'const fn = (value?: number | null) => value ?? 1;';
	const filename = path.resolve('file.ts');
	const program = createTypeScriptProgram(code, {filename, strictNullChecks: false});
	const messages = getTypeAwareMessages({
		code,
		filename,
		languageOptions: {parser: typescriptEslintParser, parserOptions: {programs: [program]}},
	});
	t.assert.strictEqual(messages.length, 1);
	t.assert.strictEqual(messages[0].fix, undefined);
	t.assert.strictEqual(messages[0].suggestions?.length, 1);
});

nodeTest('incompatible transformations are not reported', t => {
	const codes = [
		'function fn(name: number | undefined, repo: number | undefined): number { if (typeof name === "number") { return repo ?? name; } return 0; }',
		'const fn: (name?: number, repo?: number) => number = (name, repo) => typeof name === "number" ? repo ?? name : 0;',
		...incompatibleResultCases,
		...nullableFallbackCases,
	];
	for (const code of codes) {
		getTypeScriptDeclaration(t, code);
		t.assert.deepStrictEqual(getTypeAwareMessages(typeAware(code)), [], code);
	}
});

nodeTest('a JSDoc @this type is unavailable in parameter initializers', t => {
	for (const code of [
		outdent`
			export class View {
				/** @this {{size: number}}
				 * @param {number} [size] */
				read(size) { return size ?? this.size; }
			}
		`,
		outdent`
			export class View {
				/** @this {{size: number}} */
				create() {
					/** @param {number} [size] */
					const read = size => size ?? this.size;
					return read;
				}
			}
		`,
	]) {
		getTypeScriptDeclaration(t, code, {filename: '/file.js', allowJs: true, checkJs: true});
		t.assert.deepStrictEqual(getTypeAwareMessages(typeAware(code, 'file.js')), [], code);
	}
});

nodeTest('any types cannot change inferred call signatures or return types', t => {
	for (const code of anyTypeCases) {
		getTypeScriptDeclaration(t, code, {noImplicitAny: false});
		t.assert.deepStrictEqual(getTypeAwareMessages(typeAware(code)), [], code);
	}

	const code = 'function fn(repo) { return repo ?? 3; } fn("text");';
	getTypeScriptDeclaration(t, code, {
		filename: '/prefer-default-parameters.js', allowJs: true, checkJs: true, noImplicitAny: false,
	});
	t.assert.deepStrictEqual(getTypeAwareMessages(typeAware(code, 'file.js')), []);
});

nodeTest('fixes and suggestions type-check and autofixes preserve declarations', t => {
	const autofixes = [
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
		'function fn(repo?: number) { repo ??= 0; return repo; }',
		'function fn(flag?: boolean) { flag ??= false; return flag; }',
		'function fn(value?: boolean, ...items: string[]) { value ||= false; return value ? items : []; }',
		'function fn(fallback: string[], value?: string[]) { value ??= fallback; return value; }',
		'const fn = (count?: number, suffix?: string) => [count ?? 0, suffix];',
		'function fn(fallback?: number, value?: number | undefined) { return value ?? fallback; }',
		'const fn = (value?: readonly string[]) => value ?? [] as const;',
		'function collect(values?: Iterable<object>) { return new WeakSet(values ?? []); }',
		'enum Mode { Edit, View } function select(mode?: Mode) { return mode ?? Mode.View; }',
		'class Chart { static size = 1; draw(size?: number) { return size ?? Chart.size; } }',
		'declare function enqueue(callback: () => void, delay: number): void; function schedule(options: {delay: number}, delay?: number) { enqueue(() => options.delay++, delay ?? options.delay); }',
		'function read(): number; function read(value: number): number; function read(value?: number) { return value ?? 1; }',
		'const read = (({size}) => size ?? 1) satisfies (options: {size?: number}) => number;',
		'declare const render: ((size: number) => void) | undefined; function fn(options: {size: number}, size?: number) { render!(size ?? options.size); }',
		'function fn(options: {size: number}, size?: number) { type Size = number; const result: Size = size ?? options.size; return result; }',
		'function fn(options: {ui?: {size: number}}, size?: number) { return size ?? options.ui!.size; }',
		'function fn(options: {size?: number}, size?: number) { size ??= options.size!; return size; }',
		'function fn(options: {size: number; api?: {draw(size: number): void}}, size?: number) { options.api!.draw(size ?? options.size); }',
		'function fn(options: {items: string[]; index: number}, index?: number) { return options.items[index ?? options.index]; }',
		'class Base { render(size: number) {} } class View extends Base { size = 1; render(size?: number) { super.render(size ?? this.size); } }',
		'function read(value?: number | undefined): number { return value ?? 1; }',
		'function choose(fallback: number | undefined, value?: number | undefined) { return value === undefined ? fallback : value; }',
		'function fn(value?: number | null) { value = value === undefined ? 1 : value; return value; }',
		'function fn(value?: boolean) { return "undefined" === typeof value ? true : value; }',
		'class View { size = 1; read = (size?: number) => size ?? this.size; }',
		'function fn(options: {id?: number; size: number}, size?: number) { return [options.id!, size ?? options.size]; }',
		'function fn(options: {size: number; scale: number}, size?: number, scale = options.scale) { return (size ?? options.size) * scale; }',
		'function fn(options: {size: number}, size?: number, {scale = 1} = {}) { return (size ?? options.size) * scale; }',
		'function fn(view: {size: number; dimensions: {width: number}}, size?: number) { const {dimensions: {width}} = view; return [width, size ?? view.size]; }',
		'function fn({options, size, label}: {options: {size: number}; size?: number; label: string}) { return [size ?? options.size, label]; }',
		'function fn(flag: boolean) { const {mode}: {mode?: string} = {mode: flag ? "view" : undefined}; return (mode ?? "edit") === "print"; }',
		'function fn(input: {options: {mode?: string}}) { const {mode} = input.options; return mode ?? "edit"; }',
		'function fn(options: {id: number; size: number}, size?: number) { return {id: options.id, size: size ?? options.size}; }',
		'function fn(options: {width: number; height: number}, height?: number) { "use memo"; const width = options.width; return width * (height ?? options.height); }',
		'function fn(options: {width: number; height: number}, height?: number) { const {width} = options; return width * (height ?? options.height); }',
		'function fn(view: {x: number; size: number}, size?: number) { const point = [view.x, 0]; return {point, size: size ?? view.size}; }',
		'function fn(view: {width: number; size: number}, scale: number, size?: number) { const width = view.width * scale; return width + (size ?? view.size); }',
		'function fn(options: {size: number}, size?: number) { return ((value: number) => value + options.size++)(size ?? options.size); }',
		'function fn(options: {ui?: {label: string}; size: number}, size?: number) { return {label: options.ui?.label, ["size"]: size ?? options.size}; }',
		'function fn(target: {size: number}, options: {size: number}, size?: number) { target.size = size ?? options.size; }',
		'function prepare(options?: {size?: number}) { if (typeof options === "undefined") options = {}; return options; }',
		'function fn(value?: number | null) { return typeof value !== "undefined" ? value : 1; }',
		'function fn(value?: number | null) { value = typeof value == "undefined" ? 1 : value; return value; }',
		'function fn(options: {width: number; height: number}, height?: number) { return [options.width, height ?? options.height]; }',
		'function fn(options: {size: number}, size?: number) { return 2 * (size ?? options.size); }',
		'import {version} from "typescript"; export function fn(value?: string) { return value ?? version; }',
		'import * as compiler from "typescript"; export function fn(value?: string) { value ??= compiler.version; return value; }',
		'function fn({options, size}: {options: {size: number}; size?: number}) { return size ?? options.size; }',
		'class Cache { ttl = 1; set({ttl}: {ttl?: number} = {}) { ttl ??= this.ttl; return ttl; } }',
		'function fn(limit?: number) { return limit ?? Infinity; }',
		'function fn(input: {max?: number}) { const {max} = input; return max ?? Number.POSITIVE_INFINITY; }',
		'class View { size = 1; render(item: string, size: number) {} show(item: string, size?: number) { this.render(item, size ?? this.size); } }',
		'export function run(callback?: typeof noop) { callback ??= noop; callback(); } function noop() {}',
		'function fn(options: {size: number}, size?: number | null) { return size === undefined ? options.size : size; }',
		'function fn({items}: {items?: string[]}) { return items !== undefined ? items : []; }',
		'function read<T extends string | undefined>(fallback: T, value?: T): T { if (value === undefined) { value = fallback; } return value; }',
		'function read<T extends string>(fallback: T, {value}: {value?: T}): T { if (value === undefined) { value = fallback; } return value; }',
		'function fn(value?: number) { if (value === undefined) { value = 1; } return value; }',
		'function fn(fallback: string, value?: string | null) { if (value === undefined) value = fallback; return value; }',
		'function fn({items}: {items?: string[]}) { if (items === undefined) { items = []; } return items; }',
		'function fn({value}: {value?: {id: number}}) { if (value === undefined) value = {id: 1} as const; return value.id++; }',
		'function fn({settings: {size} = {}}: {settings?: {size?: number}}) { if (size === undefined) size = 1; return size; }',
		'class View { limit = 5; read(value?: number) { if (value === undefined) { value = this.limit; } return value; } }',
		/* eslint-disable no-template-curly-in-string */
		'type Key = `key:${string}`; function fn(fallback: Key, value?: Key) { return value || fallback; }',
		'function fn<Key extends `${string}.js`>(fallback: Key, value?: Key) { value ||= fallback; return value; }',
		'type Key = `${string}:${number}`; function fn({fallback, value}: {fallback: Key; value?: Key}) { return value || fallback; }',
		'function fn(options: {label: string}, label?: string) { return `label: ${label ?? options.label}`; }',
		'function fn(view: {id: string; size: number}, size?: number) { const label = `item-${view.id}`; return [label, size ?? view.size]; }',
		'declare function html<T>(strings: TemplateStringsArray, ...values: T[]): string; function fn(options: {size: number}, size?: number) { return html<number>`${size ?? options.size}`; }',
		/* eslint-enable no-template-curly-in-string */
		'function fn(options: {count: number}, count?: number) { for (let i = count ?? options.count; i > 0; i--) {} }',
		'function fn(enabled?: boolean) { for (; enabled ?? false;) { break; } }',
		'class View { size = 0; setSize(options: {size: number}, size?: number) { this.size = size ?? options.size; } }',
		'const fn = (options: {items: string[]}, items?: string[]) => (items ?? options.items)?.map(String);',
		'const fn = (options: {size: number}, size?: number) => ((size ?? options.size) + 1) satisfies number;',
		'function fn(options: {items: string[]}, items?: string[]) { return (items ?? options.items).slice(); }',
		'function fn(options: {size: number}, size?: number) { return {size: size ?? options.size}; }',
		'function fn(options: {items: string[]}, items?: string[]) { for (const item of items ?? options.items) { return item; } }',
		'function fn(value?: number, ...items: [string?]) { return value ?? 1; }',
		'function fn(fallback: symbol, value?: symbol) { return value || fallback; }',
		'declare const key: unique symbol; function read(token?: typeof key): typeof key { return token || key; }',
		'function fn(fallback: string[] | symbol, value?: string[] | symbol) { value ||= fallback; return value; }',
		'declare const key: unique symbol; function read(token?: typeof key): typeof key { return token ?? key; }',
		'class View { #size = 8; render(size?: number) { size ??= this.#size; return size; } }',
		'function render(this: {size: number}, size?: number) { return size ?? this.size; }',
		'function select(this: object, target?: object) { return target ?? this; }',
		'function fail(options: {message: string}, message?: string) { throw new Error(message ?? options.message); }',
		'const defaults = {size: 1}; class View { result: number; constructor(size?: number) { size ??= defaults.size; this.result = size; } }',
		'class View { result: number; constructor(size?: number, readonly name = "view") { size ??= 1; this.result = size; } }',
		'function configure(fallback: number) { return (size?: number) => size ?? fallback; }',
		'function fn(input: Array<{size?: number}>) { return input.map(({size}) => size ?? 1); }',
		'declare function render(size: number): Promise<number>; async function resize(options: {size: number}, size?: number) { return await render(size ?? options.size); }',
		'declare class Image { constructor(size: number); } function create(options: {size: number}, size?: number) { return new Image(size ?? options.size); }',
		'function fn(label?: string, count?: number) { return [label || "", count]; }',
		'function fn(count?: bigint, ...items: string[]) { count ||= 0n; return [count, items]; }',
		'function fn(items?: string[], size = 1) { return (items ?? []).slice(size); }',
		'function fn(options: {ui: {size: number}}, size?: number) { size ??= options.ui["size"]; return size; }',
		'function fn(input: {size?: number}) { const fallback = 5; const {size} = input; return size ?? fallback; }',
		'function fn(items?: readonly string[]) { return items ?? ["text"] as const; }',
		'function fn({options}: {options?: {size: number}}) { return options ?? {size: 1}; }',
		'function fn({options}: {options?: {size: number}}) { options ??= {size: 1}; return options.size; }',
		'function fn(pattern?: RegExp) { return pattern ?? /default/g; }',
		'const defaultSize = 10; const fn = (size?: number) => size ?? defaultSize;',
		'const formats = {none: "none"} as const; const fn = (format?: string) => format ?? formats.none;',
		'function fn(options: {size: number}, size?: number) { return size ?? options.size; }',
		'function fn<Value>(items?: Value[]) { return items ?? []; }',
		'function fn({options}: {options?: {size?: number}}) { return options || {}; }',
		'function fn(repo?: number) { return repo ?? -1; }',
		'function fn(value?: number) { value = value ?? 1; return value; }',
		'function fn(value?: boolean) { value ||= false; return value; }',
		'const fallback = "" as const; function fn(label?: string) { label ||= fallback; return label; }',
		'const fallback = 0n; function fn(value?: bigint) { return value || fallback; }',
		'const fallback = null; function fn(value?: string | null) { return value ?? fallback; }',
		'function fn(mode?: "auto" | "manual") { return mode || "auto"; }',
		'function fn(name: string, repo?: string) { return repo ?? name; }',
		'function fn<Value extends string>(name: Value, repo?: Value) { return repo ?? name; }',
		'declare function consume(value: unknown): void; class Foo { set value({name, repo}: {name: string; repo?: string}) { consume(repo ?? name); } }',
		'function fn(name: boolean, repo?: string | boolean) { const result = repo ?? name; return result; } fn(true, "text");',
	];
	const suggestions = [
		'declare function collect<T>(format: (value: T, index: number) => string): T[]; const values = collect((value?: string) => value ?? "");',
		'declare function collect<T>(options: {format: (value: T, index: number) => string}): T[]; const values = collect({format(value?: string): string { value ??= ""; return value; }});',
		'function fn(flag?: boolean | undefined) { flag ??= false; return flag; }',
		'function fn([fallback, items]: [string[], string[]?]) { items ||= fallback; return items; }',
		'function fn([fallback]: null[], value?: string | null) { return value ?? fallback; }',
		'function fn(defaults: Record<string, null>, value?: string | null) { return value ?? defaults.value; }',
		'function fn(limit?: number) { return [limit ?? -Infinity, limit ?? Number.NEGATIVE_INFINITY]; }',
		'async function fn(flag: boolean) { const {mode} = await Promise.resolve({mode: flag ? "view" : undefined}); return mode ?? "edit"; }',
		'function fn(value: number | undefined) { if (value === undefined) { value = 1; } return value; }',
		'function fn(rows: {value?: {id: number} | {id: number; title: string}}[]) { return rows.map(({value}) => { if (value === undefined) value = {id: 1}; return value; }); }',
		'function fn(rows: {data: {value?: {id: number}}}[]) { return rows.map(({data: {value}}) => { if (value === undefined) value = {id: 1} as const; return value; }); }',
		'const fn = ((...[value]) => { if (value === undefined) value = {id: 1} as const; return value; }) satisfies (value?: {id: number}) => unknown;',
		'function fn({items}: {items?: string[]}) { items ??= []; items.push("text"); return items; }',
		'function fn(value?: number, ...items: [string]) { value ??= 1; return value; }',
		'function fn(value?: number, ...[label]: [string]) { return value ?? 1; }',
		'function fn({options}: {options?: {size: number}}) { return options ?? {size: 1} as const; }',
		'function fn(name: number | undefined, repo: number | undefined) { return repo ?? name; }',
		'declare function consume(value: unknown): void; declare const options: {fallback: null; repo?: string | null}; const {fallback, repo} = options; consume(repo ?? fallback);',
		'const fn: (name: string, repo?: string) => string = (name, repo) => repo ?? name;',
		'function fn<Value>(name: Value, repo?: Value) { return repo ?? name; }',
		...['unknown', 'any'].map(constraint => `function fn<Value extends ${constraint}>(name: Value, repo?: Value) { return repo ?? name; }`),
		'function fn<Value>([name, repo]: [Value, Value?]): Value { return repo ?? name; }',
		'const options: {fallback: string; repo?: string} = {fallback: "name"}; const {fallback, repo} = options; const output: string = repo ?? fallback;',
		'const fn: (name: boolean, repo?: string | boolean) => string | boolean = (name, repo) => { const result = repo ?? name; return result; }; fn(true, "text");',
	];
	const cases = [
		...autofixes.map(code => typeAware(code)),
		typeAware('/** @param {number} [size] */\nexport function resize(size) { return size ?? 1; }', 'file.js'),
		typeAware('export class View { size = 1;\n/** @param {number} [size] */\nread(size) { return size ?? this.size; } }', 'file.js'),
		typeAware(outdent`
			const sizes = [1];
			/** @param {number} [size] */
			export function read(size) {
				/** @type {typeof sizes} */
				const values = [];
				return [values, size ?? 0];
			}
		`, 'file.js'),
		...suggestions.map(code => ({...typeAware(code), suggestion: true})),
	];
	for (const testCase of cases) {
		const {code, filename} = testCase;
		const options = {filename: path.resolve(filename), allowJs: true, checkJs: true};
		const declaration = getTypeScriptDeclaration(t, code, options);
		const messages = getTypeAwareMessages(testCase);
		t.assert.strictEqual(messages.length, 1, code);
		const fix = testCase.suggestion ? messages[0].suggestions?.[0]?.fix : messages[0].fix;
		t.assert.ok(fix, code);
		const output = code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1]);
		const outputDeclaration = getTypeScriptDeclaration(t, output, options);
		if (messages[0].fix) {
			t.assert.strictEqual(outputDeclaration, declaration, code);
		}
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
		'const fn = a => a ?? getDefault();',
		'const fn = a => a ?? DEFAULT;',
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

// Plain parameters with non-empty object defaults would violate `no-object-as-default-parameter`.
test({
	valid: [
		'const fn = options => options ?? {size: 1};',
		'function fn(options) { options ||= {size: 1}; return options; }',
		'function fn(options) { if (options === undefined) { options = {size: 1}; } return options; }',
		typeAware('function fn(options?: {size: number}) { return options ?? {size: 1} as const; }'),
		typeAware('function fn(options?: {size: number}) { options ??= {size: 1}; return options.size; }'),
	],
	invalid: [],
});

test.snapshot({
	valid: [
		'const fn = items => items ?? [...defaults];',
		'const fn = items => items ?? [getItem()];',
		'const fn = items => [items ?? [1], items ?? [1]];',
		'const fn = items => () => items ?? [1];',
		'const fn = ({options}) => options ?? {size: settings.size};',
		'const fn = ({options}) => options ?? {[key]: 1};',
		'const fn = ({options}) => options ?? {...defaults};',
		'const fn = ({options}) => options ?? {get size() { return 1; }};',
		'const fn = pattern => () => pattern ?? /x/g;',
		'const fn = pattern => [pattern ?? /x/g, pattern ?? /x/g];',
		'const fn = items => { (items ?? []).push(1); return items ?? []; };',
		'const fn = options => [options || {}, options || {}];',
		'const fn = items => values.map(value => (items ?? []).push(value));',
		'const {options} = config; const read = () => options ?? {};',
		'const fn = items => class { field = items ?? []; };',
		'function fn(items) { for (const value of values) { use(items ?? []); } }',
		'function fn(items) { while ((items ?? []).length) { work(); } }',
		'function fn(items) { for (const row of rows) { for (const item of items ?? []) { use(row, item); } } }',
		'for (let [items] = values; keepGoing;) { use(items ?? []); }',
		'function fn(items) { use(items); items ??= []; }',
		'function fn(options) { setup(); options ||= {}; }',
		'function fn({options}) { options ??= {size: getSize()}; }',
		{code: 'const fn = items => items ?? [];', options: [{checkFallbackExpressions: false}]},
	],
	invalid: [
		'const fn = a => a ?? {};',
		'const fn = ({items}) => process(items ?? []);',
		'const fn = items => items || [];',
		'const {config: options} = input; use(options || {});',
		'function fn(items) { for (const item of items ?? []) { use(item); } }',
		'for (const [items] of rows) { for (const item of items ?? []) { use(item); } }',
		'for (const row of rows) { const {items} = row; use(items ?? []); }',
		'function fn(items) { for (let list = items ?? []; list.length;) { list.pop(); } }',
		'function fn(items) { return(items)??[]; }',
		'const fn = items => items ?? [/* Keep comment. */];',
		{code: 'const fn = (items?: string[]) => items ?? [];', languageOptions: {parser: parsers.typescript}},
		'rows.map(items => items ?? []);',
		'const fn = items => items ?? [1];',
		'const fn = options => options ?? [{size: 1}];',
		'const fn = ({options}) => options ?? {deps: {}, missing: [{count: -1, pattern: /a/}]};',
		'const fn = a => a ?? /pattern/;',
		'const fn = pattern => (pattern || /x/g).test(value);',
		'function fn(items) { items ??= []; items.push(1); return items; }',
		'function fn(options) { options = options || {}; }',
		'function fn(items) { items = items ?? ["text"]; return items; }',
		'function fn({options}) { options ||= {size: 1}; return options; }',
		'function fn(items) { items ??= [/* Keep comment. */ 1]; }',
		{code: 'const fn = (items?: readonly string[]) => items ?? ["text"] as const;', languageOptions: {parser: parsers.typescript}},
	],
});

test.snapshot({
	valid: [
		'const fn = size => size ?? defaultSize; const defaultSize = 10;',
		'let defaultSize = 10; const fn = size => size ?? defaultSize;',
		'function fn(size) { const defaultSize = 10; return size ?? defaultSize; }',
		'const defaultSize = 10; function fn(size) { const defaultSize = 20; return size ?? defaultSize; }',
		'const fn = (options, size) => options ? size ?? options.size : 0;',
		'function fn(options, size) { options.size = 2; return size ?? options.size; }',
		'const fn = (options, size) => resize(update(options), size ?? options.size);',
		'const fn = (options, size) => resize?.(size ?? options.size);',
		'const fn = (options, size) => () => size ?? options.size;',
		'function * fn(options, size) { return size ?? options.size; }',
		'const fn = (options, size) => size ?? options[key];',
		'const fn = (options, size) => size ?? options[getKey()];',
		'const fn = (options, size) => size ?? options.getDefaults().size;',
		'const fn = (options, size) => size ?? options?.getSize();',
		'const fn = (options, size) => size ?? options?.[key]?.size;',
		'const fn = (options, size, other = update(options)) => size ?? options.size;',
		'const fn = (options, size, ...[other = update(options)]) => size ?? options.size;',
		'const fn = (options, size) => resize(size ?? options.size, size ?? options.size);',
		'const fn = (options, size) => resize(size ?? options.size, options = {});',
		'function fn(options, size) { options.size = 10; size ??= options.size; }',
		'function * fn(options, size) { size ??= options.size; }',
		'function fn(options, size) { size ??= options[getKey()]; }',
		'function fn(options, size) { const other = update(options), result = size ?? options.size; }',
		'function fn(options, size) { if (options) { render(size ?? options.size); } }',
		'function outer() { let fallback = 1; return size => size ?? fallback; }',
		'function outer() { const fn = size => size ?? fallback; const fallback = 1; }',
		'function fn(size, other = size) { size ??= 1; }',
		'function fn(size, other, ...rest) { size ??= 1; }',
		'const fn = (size, other, ...rest) => size ?? 1;',
		'const formats = {none: "none"}; function fn(format) { const formats = {}; return format ?? formats.none; }',
		'const fn = format => format ?? formats.none; const formats = {none: "none"};',
	],
	invalid: [
		'const name = "default"; const fn = repo => repo ?? name;',
		'const {name} = options; const {repo} = options; console.log(repo ?? name);',
		'const {name} = options, {repo} = options; console.log(repo ?? name);',
		'const defaults = []; const fn = items => [items ?? defaults, items ?? defaults];',
		'const defaultSize = 10; function fn(size) { size ??= defaultSize; }',
		'const formats = {none: "none"}; const fn = format => format ?? formats.none;',
		'const formats = {none: "none"}; const fn = format => render(format ?? formats.none);',
		'const fn = (name, repo) => repo ?? name.value;',
		'const fn = (options, size) => resize(size ?? options.size);',
		'function fn(options, size) { return resize(size || options.size, true); }',
		'const fn = (options, size) => size ?? options./* Keep comment. */size;',
		'const fn = (options, size) => size ?? options["size"];',
		'const fn = (options, size) => size ?? options?.size;',
		'const fn = (options, size) => size ?? options.default.size;',
		'const fn = (options, size) => size ?? options?.[`defaults`]?.size;',
		'function fn(options, size) { size ??= options.size; }',
		'function fn(options, size) { size = size || options.defaults.size; return size; }',
		'function fn(options, size) { render(size ?? options.size); }',
		'function fn(options, size) { const result = size ?? options.size; return result; }',
		'function outer() { const fallback = 1; return size => size ?? fallback; }',
		'function outer() { const options = {size: 1}; return size => size ?? options.size; }',
		'const fn = (size, ...rest) => [size ?? 1, rest];',
		'function fn(size, other = 2) { size ??= 1; return [size, other]; }',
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
