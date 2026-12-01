import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test.typescript({
	valid: [],
	invalid: [
		'const load = () => "value"; const result = new Promise<string>(resolve => resolve(load()));',
		'const load = async () => "value"; const result = new Promise<Promise<string>>(resolve => resolve(load()));',
	].map(code => ({code, errors: [{messageId: 'prefer-promise-try'}]})),
});

test({
	valid: [
		'new Promise(resolve => resolve(eval("typeof resolve")));',
		'new Promise(resolve => resolve(run(() => eval("typeof resolve"))));',
		{
			code: 'new Promise(resolve => resolve(eval("typeof resolve") as string));',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		{
			code: 'new Promise(resolve => resolve((0, eval)("typeof resolve")));',
			output: 'Promise.try(() => (0, eval)("typeof resolve"));',
			errors: [{messageId: 'prefer-promise-try'}],
		},
	],
});

test({
	valid: [],
	invalid: [
		['function run() { return(new Promise(resolve => resolve(work()))); }', 'function run() { return Promise.try(() => work()); }'],
		['function run() { throw((new Promise(resolve => resolve(work())))); }', 'function run() { throw Promise.try(() => work()); }'],
		['void(new Promise(resolve => resolve(work())));', 'void Promise.try(() => work());'],
	].map(([code, output]) => ({code, output, errors: [{messageId: 'prefer-promise-try'}]})),
});

test.snapshot({
	valid: [
		'Promise.try(fn);',
		'new Promise(resolve => resolve(value));',
		'new Promise(resolve => resolve(...values));',
		'new Promise(resolve => resolve(fn));',
		'new Promise(resolve => resolve(new Foo()));',
		{
			code: 'new Promise(resolve => resolve(value as Result));',
			languageOptions: {parser: parsers.typescript},
		},
		'new Promise(resolve => resolve(fn(resolve)));',
		'new Promise(resolve => resolve(resolve()));',
		'new Promise(resolve => resolve(fn()), extra);',
		'new Promise((resolve, reject) => resolve(fn()));',
		'new Promise(async resolve => resolve(fn()));',
		'new Promise(function (resolve) { resolve(fn()); });',
		'new Promise(function (resolve) { resolve(this.method()); });',
		'new Promise(function (resolve) { resolve(fn(arguments)); });',
		'new Promise(function * (resolve) { resolve(fn()); });',
		'new Promise(resolve => { setup(); resolve(fn()); });',
		'new Promise(resolve => { resolve(fn()); cleanup(); });',
		'new Promise(resolve => { return resolve(fn()); });',
		'new Promise(resolve => { if (condition) { resolve(fn()); } });',
		'new Promise(resolve => reject(fn()));',
		'new Promise(({resolve}) => resolve(fn()));',
		'new Promise((resolve = defaultResolve) => resolve(fn()));',
		'new NotPromise(resolve => resolve(fn()));',
		'Promise.resolve(value).then(fn);',
		'Promise.resolve().then(fn, onRejected);',
		'Promise.resolve().then(undefined);',
		{
			code: 'Promise.resolve().then(undefined as Callback);',
			languageOptions: {parser: parsers.typescript},
		},
		'Promise.resolve().then(null);',
		'Promise.resolve().then(condition && fn);',
		'Promise.resolve().then(fn());',
		'Promise.resolve().then?.(fn);',
		'Promise.resolve?.().then(fn);',
		'Promise.resolve()["then"](fn);',
		'Promise["resolve"]().then(fn);',
		'new Promise(resolve => resolve?.(fn()));',
		'const Promise = CustomPromise; new Promise(resolve => resolve(fn()));',
		'const Promise = CustomPromise; Promise.resolve().then(fn);',
		'globalThis.Promise.resolve().then(fn);',
	],
	invalid: [
		'new Promise(resolve => resolve(fn()));',
		'new Promise(resolve => resolve((fn())));',
		'new Promise(resolve => resolve(fn(arg)));',
		'new Promise(resolve => resolve(object.method()));',
		'new Promise(resolve => resolve(object["method"]()));',
		'new Promise(resolve => resolve(fn?.()));',
		'new Promise(resolve => { resolve(fn()); });',
		'(new Promise(resolve => resolve(fn())))',
		'(new Promise(resolve => resolve(fn()))).then(onFulfilled);',
		'new (new Promise(resolve => resolve(fn())))();',
		'new (new Promise(resolve => resolve(fn()))).foo();',
		'new (new Promise(resolve => resolve(fn()))).foo.bar();',
		{
			code: 'new Promise<string>(resolve => resolve(fn()));',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'new Promise((resolve: Resolve) => resolve(fn()));',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'new Promise((resolve): void => resolve(fn()));',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'new Promise(<Type>(resolve) => resolve(fn()));',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'new Promise(resolve => resolve(fn<string>()));',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'new Promise(resolve => resolve(fn() as Result));',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'new Promise(resolve => resolve(fn()!));',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'new Promise(resolve => resolve(fn() satisfies Result));',
			languageOptions: {parser: parsers.typescript},
		},
		'new Promise(resolve => resolve(/* keep */ fn()));',
		outdent`
			new Promise(resolve => {
				// Keep comment.
				resolve(fn());
			});
		`,
		'Promise.resolve().then(fn);',
		'Promise.resolve().then(object.method);',
		'Promise.resolve().then(() => fn());',
		'Promise.resolve().then(async () => fn());',
		'Promise.resolve().then(function () { return fn(); });',
		'const promise = Promise.resolve().then(fn);',
		{
			code: 'Promise.resolve().then(fn!);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'Promise.resolve().then(fn as Callback);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'Promise.resolve().then(fn satisfies Callback);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'Promise.resolve().then(<Callback>fn);',
			languageOptions: {parser: parsers.typescript},
		},
		'new Promise(resolve => resolve({foo}.foo()));',
	],
});

test({
	valid: [],
	invalid: [{
		code: 'new new Promise(resolve => resolve(getValue()))!.constructor(resolve => resolve(2));',
		languageOptions: {parser: parsers.typescript},
		errors: 1,
	}, {
		code: 'new (new Promise(resolve => resolve(getValue())) as any).constructor(resolve => resolve(2));',
		languageOptions: {parser: parsers.typescript},
		errors: 1,
	}, {
		code: 'const promise = new Promise(resolve => resolve(getValue()))!.then(onFulfilled);',
		languageOptions: {parser: parsers.typescript},
		output: 'const promise = Promise.try(() => getValue())!.then(onFulfilled);',
		errors: 1,
	}],
});
