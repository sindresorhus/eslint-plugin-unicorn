import outdent from 'outdent';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

const typeAware = code => ({
	code,
	filename: 'file.ts',
	languageOptions: {
		parser: typescriptEslintParser,
		parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
	},
});

test.snapshot({
	valid: [
		'array.some(element => element.foo) && array.some(element => element.bar);',
		'array.every(element => element.foo) || array.every(element => element.bar);',
		'array.some(element => element.foo) || other || array.some(element => element.bar);',
		'array.some(element => element.foo) || otherArray.some(element => element.bar);',
		'users.some(user => user.banned) || users.some(member => member === user);',
		'users.some(user => user.banned) || users.some(member => groups.some(user => user.includes(member)));',
		'users.some(user => user = user.parent) || users.some(member => member.banned);',
		{
			code: 'users.some(user => user.banned) || users.some(Member => check(<Member />));',
			languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
		},
		{
			code: 'factories.some(factory => factory.disabled) || factories.some(React => check(<div />));',
			filename: 'file.tsx',
			languageOptions: {parser: parsers.typescript, parserOptions: {ecmaFeatures: {jsx: true}}},
		},
		'users.some(isBanned) || users.some(hasRole("guest"));',
		'users.some(({banned}) => banned) || users.some(({suspended}) => suspended);',
		'!users.some(user => user.banned) || !users.some(user => user.suspended);',
		'!users.every(user => user.banned) && !users.every(user => user.suspended);',
		'!users.some(user => user.banned) && users.every(user => user.active);',
		'users.some(user => user.banned) || !users.every(user => user.active);',
		'array.some((element, index) => element.foo || index > 0) || array.some(element => element.bar);',
		'array.some(element => element.foo === index) || array.some((element, index) => element.bar === index);',
		'array.some((item, index) => item.id === index) || array.some((item, position) => position === index);',
		'array.some((item, index) => item.id === index) || array.some((item, position) => positions.some(index => position === index));',
		'array.some((item, index) => item.id === index) || array.some((item, index) => ++index === item.id);',
		'array.some((item, index = 0) => item.foo === index) || array.some((item, index = 0) => item.bar === index);',
		'array.some((item, ...rest) => item.foo === rest[0]) || array.some((item, ...rest) => item.bar === rest[0]);',
		'array.some(() => isReady()) || array.some(() => isDone());',
		'array.some(function (element) { return element.foo; }) || array.some(function (element) { return element.bar; });',
		'array.some(element => { log(element); return element.foo; }) || array.some(element => element.bar);',
		'array.some(element => element.foo) || array.some(element => { return; });',
		'array.some(element => element.foo) || array.some(async element => { return element.bar; });',
		'array.some(element => element.foo) || array.some(element => element.bar, thisArgument);',
		'array?.some(element => element.foo) || array.some(element => element.bar);',
		'array.some(element => element.foo) || array.some?.(element => element.bar);',
		'array?.some(element => element.foo) || array.some?.(element => element.bar);',
		'team?.users.some(user => user.banned) || team.users?.some(user => user.suspended);',
		'getUsers()?.some(user => user.banned) || getUsers()?.some(user => user.suspended);',
		'const collection = {}; collection.some(element => element.foo) || collection.some(element => element.bar);',
		{
			code: 'function foo(array: string[]) { array.some(element => element.length > 1) && array.some(element => element.length < 10); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'function foo(array: string[]) { array.some((element): element is string => element.length > 1) || array.some((element): element is string => element.length < 10); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'function foo<T>(array: T[]) { array.some(<Value>(element: Value) => Boolean(element)) || array.some(<Value>(element: Value) => element === undefined); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'function foo(array: string[]) { array.some((element: string) => element.length > 1) || array.some((element: number) => element.toFixed()); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'values.some((value: string, index: number) => value.length > index) || values.some((item: string, position) => item.length < position);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'values.some((value: string) => value.length > 1) || values.some((item?: string) => item === undefined);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'values.some((value: Item, index: typeof item.id) => value.id === index) || values.some((item: Item, index: typeof item.id) => item.parent === index);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'function foo(array: string[]) { array.some<string>(element => element.length > 1) || array.some<string>(element => element.length < 10); }',
			languageOptions: {parser: parsers.typescript},
		},
		'array.some(element => element === 1) ?? array.some(element => element === 2);',
	],
	invalid: [
		outdent`
			if (
				array.some(element => element.foo === 1)
				|| array.some(element => element.bar === 2)
			) {}
		`,
		outdent`
			if (
				array.every(element => element.foo === 1)
				&& array.every(element => element.bar === 2)
			) {}
		`,
		'array.some(element => element.foo) || array.some(element => element.bar) || array.some(element => element.baz);',
		'array.some(element => (element.foo)) || array.some(element => (element.bar));',
		'array.every(element => element.foo || element.bar) && array.every(element => element.baz);',
		'array.some(element => element.foo && element.bar) || array.some(element => element.baz);',
		'this.items.some(element => element.foo) || this.items.some(element => element.bar);',
		{
			code: 'function foo(array: string[]) { array.some(element => element.length > 1) || array.some(element => element.length < 10); }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'function foo(array: string[]) { array.some((element: string) => element.length > 1) || array.some((element: string) => element.length < 10); }',
			languageOptions: {parser: parsers.typescript},
		},
		// A typed array shares `Array#some()`
		{
			code: 'function f(array: Int8Array) { if (array.some(element => element === 1) || array.some(element => element === 2)) {} }',
			languageOptions: {parser: parsers.typescript},
		},
	],
});

test.snapshot({
	valid: [],
	invalid: [
		'array.some(element => element.foo) /* comment */ || array.some(element => element.bar);',
		'array.every(element => /* comment */ element.foo) && array.every(element => element.bar);',
		'array.some(element => element.foo) || array.some(value => value.bar);',
		'isLocked || users.some(user => user.banned) || users.some(member => member.suspended) || isDisabled;',
		'users.some(user => user.banned) || users.some(user => user.suspended) || other || users.some(user => user.locked) || users.some(user => user.deleted);',
		'a.every(x => x.foo) && a.every(y => y.bar) && b.every(x => x.baz) && b.every(x => x.qux);',
		'flag || (users.some(user => user.banned) || (users.some(member => member.active ? member.suspended : member.locked)));',
		'flag /* keep */ || users.some(user => user.banned) || users.some(member => check({member}, member.member));',
		'flag || users.some(user => user.banned) /* keep */ || users.some(user => user.suspended);',
		'array.every(x => x.valid) && array.every(y => (y.active || y.pending)) && array.every(z => z.visible);',
		'users.some(user => user.banned) || users.some(member => roles.some(role => role === member.role));',
		'users.some(user => user.banned) || users.some(member => members.some(member => member.active));',
		'users.some(user => user.banned) || users.some(user => user.active) || users.some(member => member === user);',
		'users.some(user => user.banned) || users.some(user => user.active) || users.some(isLocked);',
		'(flag || users.some(user => user.banned)) || users.some(member => member.locked);',
		'(users.some((user => user.banned),)) || users.some(member => member.locked) || users.some(member => member.active);',
		{
			code: 'function test(users: User[]) { return users.some(user => user.banned) || users.some(member => member.active as boolean); }',
			languageOptions: {parser: parsers.typescript},
		},
		'array.some(element => { return element.foo; }) || array.some(element => { return element.bar; });',
		'array.every(element => element.valid) && array.every(item => { return item.active || item.pending; });',
		'array.some(element => { return (element.foo ?? false); }) || array.some(item => item.bar);',
		'array.some(element => element.foo) || array.some(item => { /* keep */ return item.bar; });',
		'array?.some(element => element.foo) || array?.some(element => element.bar);',
		'array.some?.(element => element.foo) || array.some?.(element => element.bar);',
		'ready && team?.users.every(user => user.active) && team?.users.every(member => member.verified);',
		'!users.some(user => user.banned) && !users.some(user => user.suspended);',
		'locked || !(users.every(user => user.active || user.pending)) || !users.every(member => member.verified);',
		'!users.some(user => user.banned) && !users.some(user => user.locked) && users.every(user => user.active) && users.every(user => user.verified);',
		'items.some((item, index) => item.id === index) || items.some((item, index) => item.parent === index);',
		'items.some((item, index) => item.id === index) || items.some((value, position) => matches({value, position}));',
		'items.every((item, index, array) => item !== array[index - 1]) && items.every((value, position, list) => value !== list[position + 1]);',
		{
			code: 'users.some((user: User) => user.banned) || users.some((member:User) => member.suspended);',
			languageOptions: {parser: parsers.typescript},
		},
		'function check(items) { return(items.some(x => x.a) || items.some(x => x.b)) || items.some(x => x.c); }',
		'items.some(x => x.a) || (items.some(y => y.b) || items.some(z => z.c));',
		'items.some(x => x.active) || items.some(y => y.disabled ?? false);',
		'users?.some(user => user.banned) || users ?. some(user => user.locked);',
		'users?.some(user => user.banned) || users?. /* keep */ some(user => user.locked);',
	],
});

const customCollectionCode = outdent`
	declare function getValues(): ReturnType<() => {every(predicate: (value: number) => boolean): boolean}>;
	const values = getValues();
	values.every(value => value > 0 /* keep */) && values.every(value => value < 10);
`;

test.snapshot({
	valid: [
		typeAware(customCollectionCode),
		typeAware('declare const values: Array<string | number>; values.every((value, index) => typeof value === "string") && values.every((item, position) => item.length > position);'),
		typeAware('declare const values: Array<string | number>; !values.every(value => { return typeof value === "string"; }) || !values.every(value => value.length > 1);'),
		typeAware('declare const values: Array<string | number> | undefined; values?.every(value => typeof value === "string") && values?.every(value => value.length > 1);'),
		typeAware('declare const values: Array<string | number>; values.every(value => Boolean(value)) && values.every(value => typeof value === "string");'),
		typeAware(outdent`
			declare const values: Array<string | number>;
			if (values.every(value => typeof value === 'string') && values.every(value => value.length > 1)) {
				console.log(values[0].toUpperCase());
			}
		`),
	],
	invalid: [
		{code: customCollectionCode, languageOptions: {parser: parsers.typescript}},
		typeAware(outdent`
			declare function getValues(): ReturnType<() => number[]>;
			const values = getValues();
			values.every(value => value > 0 /* keep */) && values.every(value => value < 10);
		`),
		typeAware('declare const values: Uint8Array; values.every(value => value === 1) && values.every(item => item < 10);'),
		typeAware('declare const values: string[]; values.some((value: string, index: number) => value.length === index) || values.some((item: string, position: number) => item.length < position);'),
	],
});
