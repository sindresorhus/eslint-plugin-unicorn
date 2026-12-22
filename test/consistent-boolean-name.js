import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

const typescript = testCase => typeof testCase === 'string'
	? {
		code: testCase,
		languageOptions: {parser: parsers.typescript},
	}
	: {
		...testCase,
		languageOptions: {
			...testCase.languageOptions,
			parser: parsers.typescript,
		},
	};

// Use the TypeScript project service for type information about virtual test files.
const typeAware = testCase => {
	testCase = typeof testCase === 'string' ? {code: testCase} : testCase;

	return {
		...testCase,
		filename: 'file.ts',
		languageOptions: {
			...testCase.languageOptions,
			parser: parsers.typescript,
			parserOptions: {
				...testCase.languageOptions?.parserOptions,
				projectService: {allowDefaultProject: ['*.js', '*.ts']},
			},
		},
	};
};

const invalidBooleanPrefix = (code, count = 1) => typeAware({
	code,
	errors: Array.from({length: count}, () => ({messageId: 'non-boolean-prefix'})),
});

const onlyIsPrefixOptions = {
	prefixes: {
		are: false,
		has: false,
		have: false,
		can: false,
		should: false,
		was: false,
		were: false,
		does: false,
		did: false,
		will: false,
		requires: false,
	},
};

for (const wrap of [typescript, typeAware]) {
	test({
		valid: [
			'export type ExampleFunction = (_: boolean) => void;',
			'type Callback = (_: boolean, __?: boolean) => void;',
			'type Constructor = new (_: boolean) => object;',
			'interface Callable { (_: boolean): void; }',
			'interface Constructable { new (_: boolean): object; }',
			'interface Task { run(_: boolean): void; }',
		].map(code => wrap(code)),
		invalid: [
			'type Callback = (ready: boolean) => void;',
			'type Callback = (_ready: boolean) => void;',
			'type Constructor = new (ready: boolean) => object;',
			'interface Task { run(ready: boolean): void; }',
			'function run(_: boolean) {}',
			'declare function run(_: boolean): void;',
		].map(code => wrap({
			code,
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		})),
	});
}

test({
	valid: [{
		code: '/** @param flag {string} Description. */ function check(flag = false) { return flag; }',
		options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
	}, {
		code: '/** @param flag {unknown} Description. */ function check(flag = false) { return flag; }',
		options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
	}],
	invalid: [
		...[
			[
				'/** @param flag {boolean} Description with flag. */ function check(flag) { return flag; }',
				'/** @param isFlag {boolean} Description with flag. */ function check(isFlag) { return isFlag; }',
			],
			[
				'/** @arg flag {Boolean} Description. */ function check(flag) { return flag; }',
				'/** @arg isFlag {Boolean} Description. */ function check(isFlag) { return isFlag; }',
			],
			[
				'/** @argument [flag] {boolean} Description. */ function check(flag) { return flag; }',
				'/** @argument [isFlag] {boolean} Description. */ function check(isFlag) { return isFlag; }',
			],
			[
				'/** @param [flag=false] {boolean} Description. */ function check(flag = false) { return flag; }',
				'/** @param [isFlag=false] {boolean} Description. */ function check(isFlag = false) { return isFlag; }',
			],
			[
				'/**\r\n * @param flag {boolean} Keep flag in the description.\r\n */\r\nfunction check(flag = source) {\r\n  return flag;\r\n}',
				'/**\r\n * @param isFlag {boolean} Keep flag in the description.\r\n */\r\nfunction check(isFlag = source) {\r\n  return isFlag;\r\n}',
			],
		].map(([code, output]) => ({
			code,
			options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{messageId: 'rename', data: {replacement: 'isFlag'}, output}],
			}],
		})),
		typescript({
			code: '/** @param flag {string} Description. */ function check(flag: boolean) { return flag; }',
			options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'isFlag'},
					output: '/** @param isFlag {string} Description. */ function check(isFlag: boolean) { return isFlag; }',
				}],
			}],
		}),
	],
});

test({
	valid: [],
	invalid: [
		...[
			[
				'/** @param{boolean} flag */ function check(flag) { return flag; }',
				'/** @param{boolean} isFlag */ function check(isFlag) { return isFlag; }',
			],
			[
				'/** @arg{Boolean} flag */ function check(flag = false) { return flag; }',
				'/** @arg{Boolean} isFlag */ function check(isFlag = false) { return isFlag; }',
			],
			[
				'/** @argument{boolean} [flag] */ function check(flag) { return flag; }',
				'/** @argument{boolean} [isFlag] */ function check(isFlag) { return isFlag; }',
			],
			[
				'/** @param{boolean} [flag=false] Description with flag. */ function check(flag = false) { return flag; }',
				'/** @param{boolean} [isFlag=false] Description with flag. */ function check(isFlag = false) { return isFlag; }',
			],
			[
				'/** @argument{boolean}flag */ function check(flag = false) { return flag; }',
				'/** @argument{boolean}isFlag */ function check(isFlag = false) { return isFlag; }',
			],
			[
				'/**\r\n * @param{boolean} [flag=false] Keep flag in the description.\r\n */\r\nfunction check(flag = false) {\r\n  return flag;\r\n}',
				'/**\r\n * @param{boolean} [isFlag=false] Keep flag in the description.\r\n */\r\nfunction check(isFlag = false) {\r\n  return isFlag;\r\n}',
			],
		].map(([code, output]) => ({
			code,
			options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{messageId: 'rename', data: {replacement: 'isFlag'}, output}],
			}],
		})),
		...['boolean', 'string'].map(documentedType => typescript({
			code: `/** @param{${documentedType}} flag */ function check(flag: boolean) { return flag; }`,
			options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'isFlag'},
					output: `/** @param{${documentedType}} isFlag */ function check(isFlag: boolean) { return isFlag; }`,
				}],
			}],
		})),
	],
});

/* eslint-disable no-template-curly-in-string */
for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [wrap('/** @param {string} text */ function run(text, pattern) { const ready = text.replace(pattern, "").includes("x"); consume(ready); }')],
		invalid: [
			...['Map<string, number>', 'Set<string>', 'WeakMap<object, number>', 'WeakSet<object>', 'Map<string, number> | Set<string>'].map(type => [
				`/** @param {${type}} values */ function run(values, key) { const ready = values.delete(key); consume(ready); }`,
				`/** @param {${type}} values */ function run(values, key) { const isReady = values.delete(key); consume(isReady); }`,
			]),
			...[
				'Reflect.defineProperty(target, key, descriptor)',
				'Reflect.isExtensible(target)',
				'Reflect.preventExtensions(target)',
				'Reflect.set(target, key, value)',
				'Reflect.setPrototypeOf(target, prototype)',
			].map(expression => [
				`/** @param {object} target */ function run(target, key, descriptor, value, prototype) { const ready = ${expression}; consume(ready); }`,
				`/** @param {object} target */ function run(target, key, descriptor, value, prototype) { const isReady = ${expression}; consume(isReady); }`,
			]),
			[
				'/** @param {string} text */ function run(text) { const ready = String.raw`prefix${text}`.includes("x"); consume(ready); }',
				'/** @param {string} text */ function run(text) { const isReady = String.raw`prefix${text}`.includes("x"); consume(isReady); }',
			],
			[
				'function run(template, value) { const ready = String.raw(template, value).startsWith("x"); consume(ready); }',
				'function run(template, value) { const isReady = String.raw(template, value).startsWith("x"); consume(isReady); }',
			],
			...['Array<string>', 'Uint8Array', 'BigInt64Array'].map(type => [
				`/** @param {${type}} values */ function run(values) { const ready = values.join().includes("x"); consume(ready); }`,
				`/** @param {${type}} values */ function run(values) { const isReady = values.join().includes("x"); consume(isReady); }`,
			]),
			[
				'/** @param {string} text */ function run(text) { const ready = text.toWellFormed().isWellFormed(); consume(ready); }',
				'/** @param {string} text */ function run(text) { const isReady = text.toWellFormed().isWellFormed(); consume(isReady); }',
			],
			...['URLSearchParams', 'Headers', 'FormData'].map(type => [
				`/** @param {${type}} values */ function run(values) { const ready = values.has("key"); consume(ready); }`,
				`/** @param {${type}} values */ function run(values) { const isReady = values.has("key"); consume(isReady); }`,
			]),
			[
				'/** @param {string} text */ function run(text) { const ready = text.trim().includes("x"); consume(ready); }',
				'/** @param {string} text */ function run(text) { const isReady = text.trim().includes("x"); consume(isReady); }',
			],
			[
				'/** @returns {string} */ function read() { return source; } const ready = read().toUpperCase().startsWith("X"); consume(ready);',
				'/** @returns {string} */ function read() { return source; } const isReady = read().toUpperCase().startsWith("X"); consume(isReady);',
			],
		].map(([code, output]) => wrap({
			code,
			output,
			options: [onlyIsPrefixOptions],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{messageId: 'rename', data: {replacement: 'isReady'}, output}],
			}],
		})),
	});
}

/* eslint-enable no-template-curly-in-string */

// Grouping nullish union members must not change the getter and binding naming policies.
for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [
			'/** @returns {boolean | (null | undefined)} */ function ready() { return source; }',
			'/** @type {boolean | (null | undefined)} */ const ready = source;',
			'/** @param {boolean | (null | undefined)} ready */ function run(ready) {}',
			'const task = {/** @type {boolean | (null | undefined)} */ ready: source};',
			'class Task { /** @type {boolean | (null | undefined)} */ ready = source; }',
		].map(code => wrap({code, options: [{checkMethods: 'always', checkFields: 'always'}]})),
		invalid: [
			'const task = {/** @returns {boolean | (null | undefined)} */ get ready() { return source; }};',
			'class Task { /** @return {(null | undefined) | boolean} */ get ready() { return source; } }',
			'class Task { /** @type {boolean | (Null | Undefined)} */ static get ready() { return source; } }',
		].map(code => wrap({
			code,
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name', suggestions: 0}],
		})),
	});
}

// Unsupported promise return documentation stays unresolved through unions and nullable wrappers.
for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [
			'/** @returns {Promise<boolean> | undefined} */ function isReady() { return source; }',
			'/** @returns {?PromiseLike<boolean>} */ function isReady() { return source; }',
			'/** @returns {PromiseLike<boolean> | null} */ const isReady = () => source;',
			'/** @returns {Promise<boolean> | PromiseLike<boolean>} */ const isReady = function () { return source; };',
			'/** @returns {Promise<boolean> | string} */ function isReady() { return source; }',
			'/** @returns {?Promise<boolean>} */ export function isReady() { return true; }',
		].map(code => wrap(code)),
		invalid: [
			...[
				'/** @returns {Array<Promise<boolean>>} */ function isReady() { return source; }',
				'/** @returns {() => Promise<boolean>} */ function isReady() { return source; }',
				'/** @returns {{task: Promise<boolean>}} */ function isReady() { return source; }',
			].map(code => ({code, errors: [{messageId: 'non-boolean-prefix', suggestions: 0}]})),
			{
				code: 'const task = {/** @returns {?Promise<boolean>} */ get isReady() { return source; }};',
				options: [{checkMethods: 'always'}],
				errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
			},
		].map(testCase => wrap(testCase)),
	});
}

for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [],
		invalid: [wrap({
			code: '/** @param {Uint8Array} values */ function run(values, cache) { const ready = (cache = values).some(predicate); consume(ready); }',
			output: '/** @param {Uint8Array} values */ function run(values, cache) { const isReady = (cache = values).some(predicate); consume(isReady); }',
			options: [onlyIsPrefixOptions],
			errors: 1,
		})],
	});
}

for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [
			'/** @type {Object} */ const isOptions = source;',
			'/** @type {object} */ const isOptions = source;',
			'/** @param {Object<string, boolean>} options */ function run(options) {}',
		].map(code => wrap(code)),
		invalid: [
			'/** @param {Object<string, boolean>} isOptions */ function run(isOptions) {}',
			'/** @returns {Object.<string, boolean>} */ function isOptions() { return source; }',
		].map(code => wrap({code, errors: [{messageId: 'non-boolean-prefix'}]})),
	});
}

for (const wrap of [typescript, typeAware]) {
	test({
		valid: [
			'/** @param {string} text */ function run(text) { const ready = (text as {includes(): string}).includes(); consume(ready); }',
			'/** @param {boolean} isFlag */ function run(isFlag) { const ready = isFlag as string; consume(ready); }',
			'/** @param {boolean} isFlag */ function run(isFlag) { const ready = <boolean | string>isFlag; consume(ready); }',
		].map(code => wrap(code)),
		invalid: [wrap({
			code: 'function run() { const ready = (source as string).includes("x"); consume(ready); }',
			output: 'function run() { const isReady = (source as string).includes("x"); consume(isReady); }',
			options: [onlyIsPrefixOptions],
			errors: [{messageId: 'consistent-boolean-name', suggestions: 1}],
		})],
	});
}

for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [],
		invalid: [
			['string', 'text', '(flag ? text : "fallback").startsWith("x")'],
			['Uint8Array', 'values', '(effect(), values).some(predicate)'],
		].map(([type, parameter, expression]) => wrap({
			code: `/** @param {${type}} ${parameter} */ function run(${parameter}) { const ready = ${expression}; consume(ready); }`,
			output: `/** @param {${type}} ${parameter} */ function run(${parameter}) { const isReady = ${expression}; consume(isReady); }`,
			options: [onlyIsPrefixOptions],
			errors: 1,
		})),
	});
}

for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [],
		// eslint-disable-next-line no-template-curly-in-string -- Test expressions contain template literal source.
		invalid: ['new Uint8Array(length).some(predicate)', '`${value}`.startsWith("x")'].map(expression => wrap({
			code: `function run() { const ready = ${expression}; consume(ready); }`,
			output: `function run() { const isReady = ${expression}; consume(isReady); }`,
			options: [onlyIsPrefixOptions],
			errors: 1,
		})),
	});
}

for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [
			'/** @param {function(): boolean | undefined=} ready */ function run(ready) {}',
			'/** @param {() => boolean | string=} ready */ function run(ready) {}',
			'/** @param {function(): function(): boolean=} ready */ function run(ready) {}',
		].map(code => wrap(code)),
		invalid: [
			'function(): boolean=',
			'() => boolean=',
			'(function(): boolean)=',
			'(() => boolean)=',
		].map(type => wrap({
			code: `/** @param {${type}} ready Description. */ function run(ready) { consume(ready()); }`,
			options: [onlyIsPrefixOptions],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'isReady'},
					output: `/** @param {${type}} isReady Description. */ function run(isReady) { consume(isReady()); }`,
				}],
			}],
		})),
	});
}

for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [
			'/** @type {function(this): boolean} */ let ready;',
			'/** @param {function(this): boolean} ready */ function run(ready) {}',
			'/** @type {{(): boolean; label: string}} */ let isReady;',
			'/** @type {{(): unknown; (value: string): boolean}} */ let ready;',
			'/** @type {{(): unknown; (value: string): boolean}} */ let isReady;',
			'/** @type {{(): boolean | undefined}} */ let ready;',
			'/** @type {{(): boolean | undefined}} */ let isReady;',
			'/** @returns {{(): boolean}} */ function makePredicate() { return source; }',
		].map(code => wrap(code)),
		invalid: [
			{
				code: '/** @type {{(): boolean; label: string}} */ let ready;',
				options: [onlyIsPrefixOptions],
				errors: [{
					messageId: 'consistent-boolean-name',
					suggestions: [{
						messageId: 'rename',
						output: '/** @type {{(): boolean; label: string}} */ let isReady;',
					}],
				}],
			},
			{
				code: '/**\r\n * @param {{(): boolean; (value: string): boolean}} [ready=source] Description.\r\n */\r\nfunction run(ready = source) { return ready(); }',
				options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
				errors: [{
					messageId: 'consistent-boolean-name',
					suggestions: [{
						messageId: 'rename',
						output: '/**\r\n * @param {{(): boolean; (value: string): boolean}} [isReady=source] Description.\r\n */\r\nfunction run(isReady = source) { return isReady(); }',
					}],
				}],
			},
			...[
				'/** @type {{(): boolean; (value: string): string}} */ let isReady;',
				'/** @type {{(): () => boolean}} */ let isReady;',
				'/** @type {{readonly(): boolean}} */ let isReady;',
			].map(code => ({code, errors: [{messageId: 'non-boolean-prefix'}]})),
		].map(testCase => wrap(testCase)),
	});
}

test.snapshot({
	valid: [
		'/** @param {boolean} isReferrerAllowed */ function checkSecureRel(isReferrerAllowed) {}',
		'/** @type {boolean} */ let isFoo;',
	],
	invalid: [
		'/** @param {boolean} allowReferrer */ function checkSecureRel(allowReferrer) {}',
		'/** @type {boolean} */ let foo;',
		{
			code: '/** @param {boolean} value */ function check(value = false) { return value; }',
			options: [onlyIsPrefixOptions],
		},
	],
});

test({
	valid: [],
	invalid: [{
		code: '/** @param {boolean} value */ function check(value = false) { return value; }',
		options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
		errors: [{
			messageId: 'consistent-boolean-name',
			suggestions: [{
				messageId: 'rename',
				data: {replacement: 'isValue'},
				output: '/** @param {boolean} isValue */ function check(isValue = false) { return isValue; }',
			}],
		}],
	}, typescript({
		code: '/** @param {boolean} value */ function check(value: boolean) { return value; }',
		options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
		errors: [{
			messageId: 'consistent-boolean-name',
			suggestions: [{
				messageId: 'rename',
				data: {replacement: 'isValue'},
				output: '/** @param {boolean} isValue */ function check(isValue: boolean) { return isValue; }',
			}],
		}],
	})],
});

test.snapshot({
	valid: [
		'/** @type {string} */ const value = true;',
		'/** @type {unknown} */ const value = true;',
		'/** @type {boolean | undefined} */ let value;',
		'/** @type {?boolean} */ let isReady;',
		'/** @param {boolean | undefined} value */ function run(value) {}',
		'/** @param {boolean | string} value */ function run(value) {}',
		'/** @param {boolean} different */ function run(value) {}',
		'/* @param {boolean} value */ function run(value) {}',
		'/** @param {boolean} value\n * @param {string} value */ function run(value) {}',
		'/** @type {boolean */ let value;',
		'/** @type {boolean} */ let first, second;',
		'/** @type {boolean} */ let value; value = "yes";',
		'/** @returns {?boolean} */ function isReady() { return value; }',
		'/** @returns {unknown} */ function check() { return true; }',
		'/** @returns {Promise<boolean>} */ async function isReady() { return true; }',
		'/** @returns {Promise<boolean>} */ function isReady() { return value; }',
		{
			code: 'const task = {/** @returns {?boolean} */ get isReady() { return value; }};',
			options: [{checkMethods: 'always'}],
		},
		{
			code: 'const task = {/** @returns {unknown} */ get ready() { return true; }};',
			options: [{checkMethods: 'always'}],
		},
		typescript('/** @type {boolean} */ let value: string;'),
		typescript('/** @param {boolean} value */ function run(value: string) {}'),
	],
	invalid: [
		'/** @param {boolean} [value] */ function run(value) {}',
		'/** @arg {Boolean} value */ const run = value => {};',
		'/** @argument {true | false} value */ const run = function (value) {};',
		'/** @type {boolean} */ export let value;',
		'/** @type {string} */ let isReady;',
		'/** @type {Array<boolean>} */ let isReady;',
		'/** @type {() => boolean} */ let ready;',
		'/** @param {string} isReady */ function run(isReady) {}',
		'/** @returns {boolean} */ function ready() { return value; }',
		'/** @return {boolean} */ const ready = () => value;',
		'/** @returns {string} */ function isReady() { return true; }',
		{
			code: 'const task = {/** @type {boolean} */ ready: value};',
			options: [{checkFields: 'always'}],
		},
		{
			code: 'class Task { /** @type {boolean} */ ready; }',
			options: [{checkFields: 'always'}],
		},
		{
			code: 'const task = {/** @returns {boolean} */ ready() { return value; }};',
			options: [{checkMethods: 'always'}],
		},
		{
			code: 'class Task { /** @returns {boolean} */ ready() { return value; } }',
			options: [{checkMethods: 'always'}],
		},
		{
			code: 'const task = {/** @returns {?boolean} */ get ready() { return value; }};',
			options: [{checkMethods: 'always'}],
		},
		typescript('/** @param {boolean} value */ function run(value) {}'),
		typescript('/** @type {boolean} */ let value;'),
		typescript('/** @type {string} */ let value: boolean;'),
		...[
			'/** @param {boolean} value */ function run(value) {}',
			'/** @typedef {boolean} Flag */\n/** @type {Flag} */ let value;',
			'/** @typedef {boolean} Flag */\n/** @returns {Flag} */ function ready() { return value; }',
		].map(code => ({
			...typeAware(code),
			filename: 'file.js',
		})),
	].map(testCase => {
		testCase = typeof testCase === 'string' ? {code: testCase} : testCase;
		return {...testCase, options: [{...onlyIsPrefixOptions, ...testCase.options?.[0]}]};
	}),
});

test({
	valid: [
		'/** @type {() => boolean} */ const isValue = source; const isReady = computed(isValue);',
		'/** @type {() => boolean} */ let isValue; const isReady = computed(isValue);',
		'/** @param {() => boolean} isValue */ function run(isValue) { const isReady = computed(isValue); }',
		'/** @type {unknown} */ const isValue = (): boolean => true; const isReady = computed(isValue);',
	].map(code => typeAware({
		code: `declare function computed(getter: () => boolean): {value: boolean}; ${code}`,
		options: [{checkArguments: 'never'}],
	})),
	invalid: [],
});

test({
	valid: [],
	invalid: [{
		code: '/**\r\n * @param {boolean} [value=false] Description.\r\n */\r\nfunction check(value = false) {\r\n  return value;\r\n}',
		options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
		errors: [{
			messageId: 'consistent-boolean-name',
			suggestions: [{
				messageId: 'rename',
				data: {replacement: 'isValue'},
				output: '/**\r\n * @param {boolean} [isValue=false] Description.\r\n */\r\nfunction check(isValue = false) {\r\n  return isValue;\r\n}',
			}],
		}],
	}],
});

test({
	valid: [
		'const doesPassCheck = true;',
		'const does_pass_check = false;',
		'const DOES_PASS_CHECK = true;',
		'const _doesPassCheck = true;',
		'function doesPassCheck() { return true; }',
		'function check(doesPassCheck = false) {}',
		typescript('const doesPassCheck: boolean = true;'),
		{
			code: 'const check = {doesPassCheck: true, doesMatch() { return true; }};',
			options: [{checkFields: 'always', checkMethods: 'always'}],
		},
		{
			code: 'const doesPassCheck = "yes";',
			options: [{prefixes: {does: false}}],
		},
	],
	invalid: [
		{
			code: 'const doesPassCheck = 1;',
			errors: [{messageId: 'non-boolean-prefix', data: {name: 'doesPassCheck', prefix: 'does'}}],
		},
		{
			code: 'function doesPassCheck() { return "yes"; }',
			errors: [{messageId: 'non-boolean-prefix', data: {name: 'doesPassCheck', prefix: 'does'}}],
		},
		{
			code: 'const check = {doesPassCheck: 1, doesMatch() { return "yes"; }};',
			options: [{checkFields: 'always', checkMethods: 'always'}],
			errors: [
				{messageId: 'non-boolean-prefix', data: {name: 'doesPassCheck', prefix: 'does'}},
				{messageId: 'non-boolean-prefix', data: {name: 'doesMatch', prefix: 'does'}},
			],
		},
		{
			code: 'const passCheck = true; console.log(passCheck);',
			output: 'const doesPassCheck = true; console.log(doesPassCheck);',
			options: [{prefixes: {...onlyIsPrefixOptions.prefixes, is: false, does: true}}],
			errors: [{
				messageId: 'consistent-boolean-name',
				data: {name: 'passCheck', prefixes: '`does`'},
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'doesPassCheck'},
					output: 'const doesPassCheck = true; console.log(doesPassCheck);',
				}],
			}],
		},
	],
});

test({
	valid: [
		typescript('type Fn<A, B> = () => B; function f<A, B>(g: Fn<B, A>) {}'),
		typescript('type Id<T> = T; type Fn<A, B> = () => B; function f<A, B>(g: Fn<Id<B>, Id<A>>) {}'),
		typescript('type Id<T> = T; type Fn<A, B> = () => B; function f<A, B>(isReady: Fn<Id<B>, Id<A>>) {}'),
		typescript('type Fn<A, B> = () => B; function f<A, B>(g: Fn<B | undefined, A | undefined>) {}'),
		typescript('type Fn<A, B> = () => B; function f<A, B>(g: Fn<B & {}, A & {}>) {}'),
		typescript('type Id<T> = T; type Fn<A, B> = B; function f<A, B>(g: Fn<Id<B>, Id<A>>) {}'),
		typescript('type Id<T> = T; type Fn<A, B, C> = () => C; function f<A, B, C>(g: Fn<Id<B>, Id<C>, Id<A>>) {}'),
		typescript('type Fn<A, B, C> = () => C; function f<A, B, C>(g: Fn<B, C, A>) {}'),
		typescript('type Fn<A, B> = () => Promise<B>; function f<A, B>(g: Fn<B, A>) {}'),
		typescript({
			name: 'omitted generic defaults with unresolved type arguments remain unknown',
			code: 'type Fn<A, B = A | undefined> = () => Promise<B>; function f<A>(g: Fn<A>, isReady: Fn<A>) {}',
		}),
		typescript({
			name: 'repeated sibling type argument cycles remain unknown',
			code: [
				'type Id<T> = T;',
				'type Fn<A, B> = () => B;',
				'function f<A, B>(g: Fn<Id<B> | Id<B>, Id<A> | Id<A>>, isReady: Fn<Id<B> | Id<B>, Id<A> | Id<A>>) {}',
			].join(' '),
		}),
		typeAware('type Fn<A, B> = () => B; function f<A, B>(g: Fn<B, A>) {}'),
		typeAware('type Id<T> = T; type Fn<A, B> = () => B; function f<A, B>(g: Fn<Id<B>, Id<A>>) {}'),
	],
	invalid: [
		typeAware({
			name: 'type-aware finite nested generic aliases resolve concrete values',
			code: 'type Id<T> = T; type Value<T> = Id<T>; function f(completed: Value<Value<boolean>>, isReady: Value<Value<string>>) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			name: 'type-aware finite nested generic aliases resolve repeated identity wrappers',
			code: 'type Id<T> = T; type Value<T> = Id<Id<T>>; function f(completed: Value<Value<boolean>>, isReady: Value<Value<string>>) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'sibling type arguments sharing a concrete type resolve independently',
			code: [
				'type Id<T> = T;',
				'type Fn<A, B> = () => Id<A> | Id<B>;',
				'type Both<T> = Fn<T, T>;',
				'function f(completed: Both<boolean>, isReady: Both<string>) {}',
			].join(' '),
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			code: 'type Id<A> = A; type Inner<A, B> = A; type Outer<B> = Inner<() => Id<B>, B>; function f(completed: Outer<boolean>, isReady: Outer<string>) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'concrete generic rebinding preserves parameter references when suggesting a rename',
			code: 'type Id<A> = A; type Inner<A, B> = A; type Outer<B> = Inner<() => Id<B>, B>; function f(completed: Outer<boolean>) { return completed(); }',
			options: [onlyIsPrefixOptions],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{
					messageId: 'rename',
					output: 'type Id<A> = A; type Inner<A, B> = A; type Outer<B> = Inner<() => Id<B>, B>; function f(isCompleted: Outer<boolean>) { return isCompleted(); }',
				}],
			}],
		}),
		typescript({
			code: 'type Id<A> = A; type Inner<A, B> = A; type Outer<B> = Inner<{(): Promise<Id<B>>}, B>; function f(completed: Outer<boolean>, isReady: Outer<string>) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			code: 'interface Fn<A, B> {(): Promise<B>} function f<A, B>(g: Fn<B, A>, isReady: Fn<B, A>, concrete: Fn<string, boolean>, isText: Fn<boolean, string>) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			code: 'type Fn<A, B> = () => B; type Swapped<A, B> = Fn<B, A>; function f(g: Swapped<boolean, string>, isReady: Swapped<string, boolean>) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			code: 'type Id<T> = T; type Fn<A, B> = () => B; function f(g: Fn<Id<string>, Id<Id<boolean>>>, isReady: Fn<Id<boolean>, Id<Id<string>>>) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
	],
});

test({
	valid: [
		{
			code: 'function useReady() { return true; }',
			options: [{
				...onlyIsPrefixOptions,
				ignore: ['^useReady$'],
			}],
		},
	],
	invalid: [
		{
			code: 'function foo() { const completed = true; return completed; }',
			output: 'function foo() { const isCompleted = true; return isCompleted; }',
			options: [onlyIsPrefixOptions],
			errors: 1,
		},
		typescript({
			code: 'function foo() { let completed: boolean; completed = true; return completed; }',
			output: 'function foo() { let isCompleted: boolean; isCompleted = true; return isCompleted; }',
			options: [onlyIsPrefixOptions],
			errors: 1,
		}),
		typescript({
			code: 'function foo() { const completed /* keep */: boolean = true; return completed; }',
			output: 'function foo() { const isCompleted /* keep */: boolean = true; return isCompleted; }',
			options: [onlyIsPrefixOptions],
			errors: 1,
		}),
		typescript({
			code: 'function isFoo(completed /* keep */: boolean) { return completed; }',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'consistent-boolean-name',
					suggestions: [
						{
							messageId: 'rename',
							output: 'function isFoo(isCompleted /* keep */: boolean) { return isCompleted; }',
						},
					],
				},
			],
		}),
		typescript({
			code: 'declare function useMyFlag(): boolean;',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'consistent-boolean-name',
					suggestions: [
						{
							messageId: 'rename',
							output: 'declare function useIsMyFlag(): boolean;',
						},
					],
				},
			],
		}),
		typeAware({
			code: 'declare function useRef<T>(value: T): {current: T}; const hasConsentRef = useRef("no");',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'declare function useRef<T>(value: T): {current: T}; const hasConsent = useRef(false);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'declare function useRef<T>(value: T): {current: T}; const isHandlerRef = useRef(() => true);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'declare function useRef<T>(value: T): {current: T}; const isPredicate = () => true; const isHandlerRef = useRef(isPredicate);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'declare function useRef<T>(value: T): {current: T}; let hasConsentRef = useRef(false); hasConsentRef = "yes";',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function ref<T>(value: T): Ref<T>; const isBranch = ref("main");',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function ref<T>(value: T): Ref<T>; const isHandler = ref(() => true);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function ref<T>(value: T): Ref<T>; const isPredicate = () => true; const isHandler = ref(isPredicate);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function computed<T>(getter: () => T): Readonly<Ref<T>>; const hasDepartment = computed(() => "sales");',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function computed<T>(getter: () => T): Ref<T>; declare const getDepartment: () => string; const hasDepartment = computed(getDepartment);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function computed<T>(getter: () => T): Readonly<Ref<T>>; const hasDepartment = computed(async () => true);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function computed<T>(getter: () => T): Readonly<Ref<T>>; const hasDepartment = computed((function* () { yield true; }) as () => boolean);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function computed<T>(getter: () => T): Readonly<Ref<T>>; const getDepartment = async () => true; const hasDepartment = computed(getDepartment);',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function computed<T>(getter: () => T): Readonly<Ref<T>>; const hasDepartment = computed(true);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function computed<T>(getter: () => T): Readonly<Ref<T>>; const hasDepartment = computed(() => () => true);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function ref<T>(value: T): Ref<T>; let isBranch = ref(false); isBranch = ref(true);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function vueRef<T>(value: T): Ref<T>; const isBranch = vueRef(false);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare const Vue: {ref<T>(value: T): Ref<T>}; const isBranch = Vue.ref(false);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function vueComputed<T>(getter: () => T): Ref<T>; const hasDepartment = vueComputed(() => true);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare const Vue: {computed<T>(getter: () => T): Ref<T>}; const hasDepartment = Vue.computed(() => true);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function shallowRef<T>(value: T): Ref<T>; const isBranch = shallowRef(false);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function computed<T>(options: {get(): T; set(value: T): void}): Ref<T>; const hasDepartment = computed({get: () => true, set() {}});',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'interface Ref<T> {value: T} declare function computed<T>(getter: () => T): Readonly<Ref<T>>; let hasDepartment = computed(() => true); hasDepartment = computed(() => false);',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		{
			code: 'function useReady() { return true; }',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'consistent-boolean-name',
					data: {
						name: 'ready',
						prefixes: '`is`',
					},
					suggestions: [
						{
							messageId: 'rename',
							output: 'function useIsReady() { return true; }',
						},
					],
				},
			],
		},
		{
			code: 'function useREADY() { return true; }',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'consistent-boolean-name',
					data: {
						name: 'READY',
						prefixes: '`is`',
					},
					suggestions: [
						{
							messageId: 'rename',
							output: 'function useIS_READY() { return true; }',
						},
					],
				},
			],
		},
		{
			code: 'function use2FA() { return true; }',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'consistent-boolean-name',
					data: {
						name: '2FA',
						prefixes: '`is`',
					},
					suggestions: [
						{
							messageId: 'rename',
							output: 'function useIs2FA() { return true; }',
						},
					],
				},
			],
		},
		{
			code: 'function useReady() { return true; }',
			options: [{
				...onlyIsPrefixOptions,
				ignore: ['^ready$'],
			}],
			errors: [
				{
					messageId: 'consistent-boolean-name',
					data: {
						name: 'ready',
						prefixes: '`is`',
					},
					suggestions: [
						{
							messageId: 'rename',
							output: 'function useIsReady() { return true; }',
						},
					],
				},
			],
		},
		{
			code: 'function useIS_COOL() { return 1; }',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'non-boolean-prefix',
					data: {
						name: 'IS_COOL',
						prefix: 'is',
					},
				},
			],
		},
		{
			code: 'const useReady = () => true;',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'consistent-boolean-name',
					data: {
						name: 'ready',
						prefixes: '`is`',
					},
					suggestions: [
						{
							messageId: 'rename',
							output: 'const useIsReady = () => true;',
						},
					],
				},
			],
		},
		typescript({
			code: 'declare const useReady: () => boolean;',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'consistent-boolean-name',
					data: {
						name: 'ready',
						prefixes: '`is`',
					},
					suggestions: [
						{
							messageId: 'rename',
							output: 'declare const useIsReady: () => boolean;',
						},
					],
				},
			],
		}),
		typescript({
			code: 'type Hook = () => boolean; declare const useReady: Hook;',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'consistent-boolean-name',
					data: {
						name: 'ready',
						prefixes: '`is`',
					},
					suggestions: [
						{
							messageId: 'rename',
							output: 'type Hook = () => boolean; declare const useIsReady: Hook;',
						},
					],
				},
			],
		}),
		typescript({
			code: 'interface Hook {(): boolean;} declare const useReady: Hook;',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'consistent-boolean-name',
					data: {
						name: 'ready',
						prefixes: '`is`',
					},
					suggestions: [
						{
							messageId: 'rename',
							output: 'interface Hook {(): boolean;} declare const useIsReady: Hook;',
						},
					],
				},
			],
		}),
		typescript({
			code: 'declare const useReady: {(): boolean};',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'consistent-boolean-name',
					data: {
						name: 'ready',
						prefixes: '`is`',
					},
					suggestions: [
						{
							messageId: 'rename',
							output: 'declare const useIsReady: {(): boolean};',
						},
					],
				},
			],
		}),
		typescript({
			code: 'type Hook = (() => boolean) & {description: string}; declare const useReady: Hook;',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'consistent-boolean-name',
					data: {
						name: 'ready',
						prefixes: '`is`',
					},
					suggestions: [
						{
							messageId: 'rename',
							output: 'type Hook = (() => boolean) & {description: string}; declare const useIsReady: Hook;',
						},
					],
				},
			],
		}),
		typescript({
			code: 'declare function useIsCool(): number;',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'non-boolean-prefix',
					data: {
						name: 'isCool',
						prefix: 'is',
					},
				},
			],
		}),
		typescript({
			code: 'declare const useIsCool: {(): number};',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'non-boolean-prefix',
					data: {
						name: 'isCool',
						prefix: 'is',
					},
				},
			],
		}),
		typescript({
			code: 'type Hook = () => number; declare const useIsCool: Hook;',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'non-boolean-prefix',
					data: {
						name: 'isCool',
						prefix: 'is',
					},
				},
			],
		}),
		typescript({
			code: 'interface Hook {(): number;} declare const useIsCool: Hook;',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'non-boolean-prefix',
					data: {
						name: 'isCool',
						prefix: 'is',
					},
				},
			],
		}),
		typescript({
			code: 'declare const useIsCool: (() => number) | undefined;',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'non-boolean-prefix',
					data: {
						name: 'isCool',
						prefix: 'is',
					},
				},
			],
		}),
		{
			code: 'const useIsReady = true;',
			output: 'const isUseIsReady = true;',
			options: [onlyIsPrefixOptions],
			errors: [
				{
					messageId: 'consistent-boolean-name',
					data: {
						name: 'useIsReady',
						prefixes: '`is`',
					},
					suggestions: [
						{
							messageId: 'rename',
							output: 'const isUseIsReady = true;',
						},
					],
				},
			],
		},
		typescript({
			code: 'declare const completed: boolean;',
			options: [onlyIsPrefixOptions],
			errors: 1,
		}),
		{
			code: 'const completed = true;',
			output: 'const isCompleted = true;',
			options: [onlyIsPrefixOptions],
			errors: 1,
		},
		{
			code: 'const completed = true;',
			languageOptions: {sourceType: 'script'},
			options: [onlyIsPrefixOptions],
			errors: 1,
		},
		{
			code: 'export const completed = true;',
			options: [onlyIsPrefixOptions],
			errors: 1,
		},
		{
			code: 'const completed = true; export {completed};',
			options: [onlyIsPrefixOptions],
			errors: 1,
		},
		{
			code: 'const completed = true; export {completed as isCompleted};',
			options: [onlyIsPrefixOptions],
			errors: 1,
		},
		{
			code: 'const completed = true; export default completed;',
			options: [onlyIsPrefixOptions],
			errors: 1,
		},
		{
			code: 'function isDownloaded(showProgress = false) { return showProgress; }',
			options: [onlyIsPrefixOptions],
			errors: 1,
		},
		{
			code: 'function foo() { const completed = true; return completed; }',
			output: 'function foo() { const isCompleted = true; return isCompleted; }',
			errors: 1,
		},
		{
			code: [
				'const completed = true;',
				'',
				'function foo() {',
				'\tconst isCompleted = false;',
				'\treturn completed;',
				'}',
			].join('\n'),
			errors: 1,
		},
		{
			code: 'function foo() { const completed = () => true; return completed; }',
			options: [onlyIsPrefixOptions],
			errors: 1,
		},
		typescript({
			code: 'function foo() { const completed: () => boolean = getCompleted; return completed; }',
			options: [onlyIsPrefixOptions],
			errors: 1,
		}),
	],
});

// `ignoreExports` applies only to direct named declarations.
test({
	valid: [
		{
			code: 'export const instant = false; export const dynamicParams = true; export const revalidate = false;',
			options: [{ignoreExports: ['^(instant|dynamicParams|revalidate)$']}],
		},
		{
			code: 'export function ready() { return true; } export const isReady = 1;',
			options: [{ignoreExports: [/ready/gi]}],
		},
		typescript({
			code: 'export declare function ready(): boolean; export const instant: boolean = false; const local = true;',
			options: [{ignore: ['^local$'], ignoreExports: ['^ready$', '^instant$']}],
		}),
	],
	invalid: [
		{
			code: 'export const instant = false; function render() { const instant = true; return instant ? 1 : 2; }',
			output: 'export const instant = false; function render() { const isInstant = true; return isInstant ? 1 : 2; }',
			options: [{ignoreExports: ['^instant$']}],
			errors: 1,
		},
		{
			code: 'export const instant = false, instantMode = true;',
			options: [{ignoreExports: ['^instant$']}],
			errors: [{messageId: 'consistent-boolean-name', suggestions: 0}],
		},
		{
			code: 'export function ready(instant = false) { return true; }',
			options: [{ignoreExports: ['^(ready|instant)$']}],
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		},
		{
			code: 'export const options = {instant: false};',
			options: [{checkFields: 'always', ignoreExports: ['^instant$']}],
			errors: 1,
		},
		{
			code: 'const instant = false; export {instant};',
			options: [{ignoreExports: ['^instant$']}],
			errors: 1,
		},
		{
			code: 'export default function ready() { return true; }',
			options: [{ignoreExports: ['^ready$']}],
			errors: 1,
		},
		typescript({
			code: 'export declare function ready(): boolean;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 0}],
		}),
	],
});

test.snapshot({
	valid: [
		'const isCompleted = true;',
		'const hasCompleted = true;',
		'const canComplete = true;',
		'const shouldComplete = true;',
		'const wasCompleted = true;',
		'const didComplete = true;',
		'const willComplete = true;',
		'const requiresLogin = true;',
		'function requireLogin() {}',
		'const _isCompleted = true;',
		'const __isCompleted = true;',
		'const is_ready = true;',
		'const is2FAEnabled = true;',
		'const IS_COMPLETED = true;',
		'const _IS_COMPLETED = true;',
		'const completed = 1;',
		'const completed = object && object.property;',
		'const completed = object || object.property;',
		'const completed = maybeBoolean;',
		'const isCompleted = maybeBoolean;',
		'const isReady = value;',
		'function completed() { return () => true; }',
		'const completed = () => () => true;',
		'const island = 1;',
		'const completed = new Boolean(value);',
		'const completed = object.has(value);',
		'const completed = object.includes(value);',
		'const completed = array?.includes(value);',
		'const completed = set?.has(value);',
		'const completed = pattern?.test(value);',
		'const completed = Array.isArray?.(value);',
		'let array = [1]; array = object; const completed = array.includes(1);',
		'const object = {includes() { return "yes"; }}; const completed = object.includes(value);',
		'const Array = {isArray() { return "yes"; }}; const completed = Array.isArray(value);',
		'const Number = {isFinite() { return "yes"; }}; const completed = Number.isFinite(value);',
		'const Object = {hasOwn() { return "yes"; }}; const completed = Object.hasOwn(object, property);',
		'const Object = {isFrozen() { return "yes"; }}; const completed = Object.isFrozen(object);',
		'const Reflect = {has() { return "yes"; }}; const completed = Reflect.has(object, property);',
		'const URL = {canParse() { return "yes"; }}; const completed = URL.canParse(value);',
		'const Set = class { has() { return "yes"; } }; const set = new Set(); const completed = set.has(value);',
		'const Set = class { isSubsetOf() { return "yes"; } }; const set = new Set(); const completed = set.isSubsetOf(value);',
		'const Map = class { has() { return "yes"; } }; const map = new Map(); const completed = map.has(value);',
		'const RegExp = class { test() { return "yes"; } }; const pattern = new RegExp("unicorn"); const completed = pattern.test(value);',
		'const RegExp = class { constructor() { this.global = "yes"; } }; const pattern = new RegExp("unicorn"); const completed = pattern.global;',
		'const pattern = {global: "yes"}; const completed = pattern.global;',
		'const pattern = /unicorn/; const completed = pattern.source;',
		'const pattern = /unicorn/; const completed = pattern.lastIndex;',
		'const pattern = /unicorn/; const completed = pattern?.global;',
		'const completed = pattern?.global;',
		'const set = new Set(); const completed = set?.has(value);',
		'const completed = new WeakSet().isSubsetOf(value);',
		'function getCompleted() { return value; } const completed = getCompleted();',
		'function getCompleted() { return true; return false; } const completed = getCompleted();',
		'async function getCompleted() { return true; } const completed = getCompleted();',
		'function* getCompleted() { return true; } const completed = getCompleted();',
		'let isReady = true; isReady = false;',
		'let isPredicate = () => true; isPredicate = () => false; const completed = isPredicate();',
		'let isPredicate = () => true; const task = {completed: isPredicate};',
		'let completed = true; completed = "yes";',
		'function isCompleted() { return true; }',
		'function download(shouldShowProgress = false) {}',
		'const hasCompleted = () => true;',
		'const canComplete = function () { return true; };',
		'const task = {completed: progress === 100};',
		'const {completed} = task;',
		'const {isReady = "yes"} = task;',
		'function foo({completed = true}) {}',
		'function foo({isReady = "yes"} = {}) {}',
		'function foo([completed = true]) {}',
		'function foo([isReady = "yes"] = []) {}',
		'import completed from "completed";',
		'function completed() {}',
		'function doWork() {}',
		'class completed {}',
		'try {} catch (completed) {}',
		'/* global isReady:writable */ isReady = "yes";',
		'class isReady {} isReady = "yes";',
		'try {} catch (isReady) { isReady = "yes"; }',
		{
			code: 'const needsUpdate = true; const didUpdate = true; const doesPassCheck = true;',
			options: [{prefixes: {needs: true}}],
		},
		{
			code: 'const tracksReady = 1;',
			options: [{prefixes: {tracks: false}}],
		},
		{
			code: 'const hasName = "Sindre";',
			options: [{prefixes: {has: false}}],
		},
		{
			code: 'const completed = true;',
			options: [{
				prefixes: {
					is: false,
					are: false,
					has: false,
					have: false,
					can: false,
					should: false,
					was: false,
					were: false,
					does: false,
					did: false,
					will: false,
					requires: false,
				},
			}],
		},
		// Plural prefixes are allowed by default.
		'const areFilesValid = true;',
		'const haveItemsLoaded = true;',
		'const wereLoaded = true;',
		'function areFilesValid() { return true; }',
		// `ignore` exempts matching names.
		{
			code: 'const value = true;',
			options: [{ignore: ['value']}],
		},
		{
			code: 'const completed = true;',
			options: [{ignore: ['^completed$']}],
		},
		{
			code: 'const completed = true;',
			options: [{ignore: [/^completed$/]}],
		},
		{
			code: 'const firstCompleted = true; const secondCompleted = true;',
			options: [{ignore: [/Completed/g]}],
		},
		{
			code: 'const valueIsSet = true;',
			options: [{ignore: ['value']}],
		},
		// A name is exempt if any pattern matches.
		{
			code: 'const completed = true;',
			options: [{ignore: ['other', 'completed']}],
		},
		{
			code: 'const o = {completed: true};',
			options: [{checkMethods: 'always', checkFields: 'always', ignore: ['completed']}],
		},
		typescript('const completed: boolean | undefined = true;'),
		typescript('type MaybeBoolean = boolean | undefined; const completed: MaybeBoolean = true;'),
		`const object = {value: true};
Object.defineProperty(object, 'value', {get() { return 1; }});
const completed = object.value;`,
		typeAware('declare function useRef<T>(value: T): {current: T}; const consentRef = useRef(false);'),
		typeAware('declare function useRef<T>(value: T): {current: T}; const hasConsentRef = useRef(false);'),
		typeAware('declare function useRef<T>(value: T): {current: T}; const hasConsentReference = useRef(false);'),
		typeAware('declare const React: {useRef<T>(value: T): {current: T}}; const isMountedRef = React.useRef(false);'),
		typeAware('interface Ref<T> {value: T} declare function ref<T>(value: T): Ref<T>; const isBranch = ref(false);'),
		typeAware('interface Ref<T> {value: T} declare function ref<T>(value: T): Ref<T>; let isBranch = ref(false);'),
		typeAware('interface Ref<T> {value: T} declare function ref<T>(value: T): Ref<T>; const isBranch = ref(value === true);'),
		typeAware('declare function computed<T>(getter: () => T): {value: T}; declare const departments: unknown[]; const hasDepartment = computed(() => departments.length > 0);'),
		typeAware('interface Ref<T> {value: T} declare function computed<T>(getter: () => T): Ref<T>; let hasDepartment = computed(() => true);'),
		typeAware('interface Ref<T> {value: T} declare function computed<T>(getter: () => T): Ref<T>; declare const isAvailable: () => boolean; const hasDepartment = computed(isAvailable);'),
		typeAware('declare const isSet: boolean; declare function computed<T>(getter: () => T): {value: T}; const hasDepartment = computed(() => { const isValue = isSet; return isValue; });'),
		typeAware([
			'declare module "vue" { export function ref<T>(value: T): {value: T}; export function computed<T>(getter: () => T): {value: T}; }',
			'import {ref, computed} from "vue";',
			'const isReady: {value: boolean} = ref(false); const hasReady: {value: boolean} = computed(() => true);',
		].join('\n')),
		'function useIsReady() { return true; }',
		typescript('declare function useIsMyFlag(): boolean;'),
		typescript('const useIsReady = () => true;'),
		typescript('declare const useIsReady: () => boolean;'),
		typescript('type Hook = () => boolean; declare const useIsReady: Hook;'),
		typescript('interface Hook {(): boolean;} declare const useIsReady: Hook;'),
		'function useIS_READY() { return true; }',
		// Nullable function types are not treated as boolean-returning hooks.
		typescript('declare const useIsReady: (() => boolean) | undefined;'),
		typescript('type Hook = (() => boolean) | undefined; declare const useIsReady: Hook;'),
		typescript('declare const useReady: (() => boolean) | undefined;'),
		typescript('type Hook = (() => boolean) | undefined; declare const useReady: Hook;'),
		'function useCool() { return 1; }',
		typescript('declare function useCool(): number;'),
		typescript('declare const useCool: () => number;'),
		typescript('type Hook = () => number; declare const useCool: Hook;'),
		typescript('declare const useCool: (() => number) | undefined;'),
		'async function isReady() { return true; }',
		'const isReady = async () => true;',
		'let isReady = true; isReady &&= false;',
		'let isReady = true; isReady ||= false; isReady ??= true;',
		'let isReady = true; [isReady] = [false];',
		'let isReady = true; for (isReady of [false]) {}',
		'let completed = true; completed++;',
		'let completed = true; completed += false;',
		typeAware('interface Ref<T> {value: T} declare function computed<T>(getter: () => T): Ref<T>; const isReady = computed((() => true) as () => boolean);'),
		typeAware('interface Ref<T> {value: T} declare function computed<T>(getter: () => T): Ref<T>; const isReady = computed((() => true) satisfies () => boolean);'),
		typeAware('interface Ref<T> {value: T} declare function computed<T>(getter: () => T): Ref<T>; declare const isGetter: () => boolean; const isReady = computed(isGetter!);'),
		typeAware('interface Ref<T> {value: T} declare function ref<T>(value: T): Ref<T>; let isReady = ref(false); isReady.value = true;'),
	],
	invalid: [
		'const completed = true;',
		'const completed = false;',
		// A plural prefix must be a distinct word part, so these are still reported.
		'const area = true;',
		'const haven = false;',
		// `ignore` patterns that do not match still report.
		{
			code: 'const completed = true;',
			options: [{ignore: ['other']}],
		},
		'const wasRed = 2;',
		'const hasName = "Sindre";',
		'const requiresLogin = "yes";',
		'const isReady = () => "yes";',
		'const isReady = async () => "yes";',
		'function hasTitle() { return "Unicorn"; }',
		'function isReady() {}',
		'function isReady() { return "yes"; }',
		'async function isReady() { return "yes"; }',
		'function* isReady() { yield true; }',
		'async function* isReady() { yield true; }',
		'function isReady() { return () => true; }',
		'const isReady = () => () => true;',
		'const isPredicate = () => true; function isReady() { return isPredicate; }',
		'function isPredicate() { return true; } function isReady() { return isPredicate; }',
		'function isReady() { return condition ? () => true : () => false; }',
		'let predicate; function isReady() { return (predicate = () => true); }',
		'function isReady() { return (doSomething(), () => true); }',
		'const isReady = () => {};',
		'function isReady() { return; }',
		'let isReady = true; isReady = "yes";',
		'let isPredicate = () => true; isPredicate = () => "yes"; const completed = isPredicate();',
		'function isPredicate() { return true; } isPredicate = () => "yes"; const completed = isPredicate();',
		'function isPredicate() { return true; } isPredicate = () => "yes"; const task = {completed: isPredicate};',
		{
			code: 'const tracksReady = 1;',
			options: [{prefixes: {tracks: true}}],
		},
		// Underscore-prefixed SCREAMING_SNAKE: the underscore is preserved and `IS_` prepended
		'const _COMPLETED = true;',
		'const completed = progress === 100;',
		'const hasProperty = key in object; const completed = hasProperty;',
		'const completed = key in object;',
		'const completed = value instanceof Error;',
		'const completed = Boolean(value);',
		'const completed = isFinite(value);',
		'const completed = isNaN(value);',
		'const completed = delete object.property;',
		'const completed = !value;',
		'const completed = Array.isArray(value);',
		'const completed = ArrayBuffer.isView(value);',
		'const completed = Atomics.isLockFree(4);',
		'const completed = Number.isFinite(value);',
		'const completed = Number.isInteger(value);',
		'const completed = Number.isNaN(value);',
		'const completed = Number.isSafeInteger(value);',
		'const completed = Object.hasOwn(object, property);',
		'const completed = Object.is(value, otherValue);',
		'const completed = Object.isExtensible(object);',
		'const completed = Object.isFrozen(object);',
		'const completed = Object.isSealed(object);',
		'const completed = Reflect.deleteProperty(object, property);',
		'const completed = Reflect.has(object, property);',
		'const completed = URL.canParse(value);',
		'const completed = "hello".includes("h");',
		'const completed = "hello".startsWith("h");',
		'const completed = `hello`.endsWith("o");',
		'const completed = [1, 2, 3].includes(2);',
		'const completed = [1, 2, 3].some(Boolean);',
		'const completed = [1, 2, 3].every(Boolean);',
		'const array = [1, 2, 3]; const completed = array.includes(2);',
		'const array = [1, 2, 3]; const completed = array["some"](Boolean);',
		'const array = [1, 2, 3]; const completed = array.every(Boolean);',
		'const set = new Set(); const completed = set.has(value);',
		'const set = new Set(); const completed = set.isSubsetOf(other);',
		'const set = new Set(); const completed = set["isSubsetOf"](other);',
		'const set = new Set(); const completed = set.isSupersetOf(other);',
		'const set = new Set(); const completed = set.isDisjointFrom(other);',
		'const completed = new Set().isDisjointFrom(other);',
		'const weakSet = new WeakSet(); const completed = weakSet.has(value);',
		'const map = new Map(); const completed = map.has(key);',
		'const weakMap = new WeakMap(); const completed = weakMap.has(key);',
		'const completed = /unicorn/.test(value);',
		'const completed = /unicorn/.global;',
		'const completed = /unicorn/i.ignoreCase;',
		'const completed = /unicorn/m.multiline;',
		'const completed = /unicorn/s.dotAll;',
		'const completed = /unicorn/u.unicode;',
		'const completed = /unicorn/y.sticky;',
		'const completed = /unicorn/d.hasIndices;',
		'const pattern = /unicorn/; const completed = pattern.test(value);',
		'const pattern = /unicorn/; const completed = pattern.global;',
		'const pattern = /unicorn/; const completed = pattern["sticky"];',
		'const pattern = new RegExp("unicorn"); const completed = pattern.test(value);',
		'const pattern = new RegExp("unicorn"); const completed = pattern.multiline;',
		'const completed = new RegExp("unicorn").unicodeSets;',
		'const text = "unicorn"; const completed = text.includes("corn");',
		'const text = `unicorn`; const completed = text.startsWith("uni");',
		'const text = "unicorn"; const completed = text.isWellFormed();',
		'const text = "unicorn"; const completed = text["isWellFormed"]();',
		'const completed = "unicorn".isWellFormed();',
		'function getCompleted() { return true; } const completed = getCompleted();',
		'const getCompleted = function () { return progress === 100; }; const completed = getCompleted();',
		'const getCompleted = () => progress === 100; const completed = getCompleted();',
		'const island = true;',
		'const doesntMatch = true;',
		'const candy = true;',
		'const willow = true;',
		'const haste = true;',
		'const isReady = true; const hasAccess = true; const completed = isReady && hasAccess;',
		'const isReady = true; const hasAccess = true; const completed = isReady || hasAccess;',
		'const completed = condition ? true : false;',
		'const completed = (doSomething(), true);',
		'const isReady = true; function foo() { const completed = isReady; }',
		[
			'const completed = true;',
			'',
			'const task = {completed};',
		].join('\n'),
		'export const completed = true;',
		'const completed = true; export {completed};',
		'const completed = true; export {completed as isCompleted};',
		[
			'const completed = true;',
			'',
			'function foo() {',
			'\tconst isCompleted = false;',
			'\treturn completed;',
			'}',
		].join('\n'),
		[
			'const completed = true;',
			'',
			'function foo() {',
			'\tconst isCompleted = false;',
			'\tconst hasCompleted = false;',
			'\tconst canCompleted = false;',
			'\tconst shouldCompleted = false;',
			'\tconst wasCompleted = false;',
			'\tconst didCompleted = false;',
			'\tconst willCompleted = false;',
			'\treturn completed;',
			'}',
		].join('\n'),
		{
			code: 'const doesPassCheck = true;',
			options: [{prefixes: {does: false}}],
		},
		{
			code: 'const didUpdate = true;',
			options: [{prefixes: {did: false}}],
		},
		{
			code: 'const completed = true;',
			options: [{prefixes: {tracks: true}}],
		},
		'function completed() { return true; }',
		'const completed = () => true;',
		'const completed = function () { return progress === 100; };',
		'function completed(value) { return value === true; } completed(true);',
		'export function completed() { return true; }',
	],
});

test.snapshot({
	valid: [
		typescript('const isCompleted: boolean = true;'),
		typescript('const wasCompleted: true = true;'),
		typescript('type BooleanAlias = boolean; const isCompleted: BooleanAlias = true;'),
		typescript('function download(shouldShowProgress: boolean) {}'),
		typescript('class Task { constructor(readonly isCompleted = false) {} }'),
		typescript('class Task { constructor(public isReady: boolean) {} }'),
		// A setter parameter's name is positional and dictated by the accessor.
		typescript('const task = {set completed(value: boolean) {}};'),
		typescript('class Task { set completed(value: boolean) {} }'),
		typescript('class Task { set completed(value: boolean = false) {} }'),
		typescript({
			code: 'interface Task { set isReady(value: boolean): void; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript('abstract class Task { abstract set completed(value: boolean); }'),
		typescript('function isCompleted(): boolean {}'),
		typescript('const isCompleted = (): boolean => true;'),
		typescript('const isCompleted: () => boolean = getCompleted;'),
		typescript('async function isReady(): Promise<boolean> {}'),
		typescript('const isReady = async (): Promise<boolean> => true;'),
		typescript([
			'function isReady(): Promise<boolean>;',
			'async function isReady() {',
			'\treturn true;',
			'}',
		].join('\n')),
		typescript('const isReady: unknown = value;'),
		typescript('const isReady: any = value;'),
		typescript('function run<T>(isReady: T) { return isReady; }'),
		typeAware('declare const value: unknown; const isReady = value;'),
		typeAware('declare const value: any; const isReady = value;'),
		typeAware('function run<T>(value: T) { const isReady = value; return isReady; }'),
		typeAware('function run<T extends unknown>(value: T) { const isReady = value; return isReady; }'),
		typeAware('function run<T extends any>(value: T) { const isReady = value; return isReady; }'),
		typeAware('function isRun<T extends boolean>(value: T) { const isReady = value; return isReady; }'),
		typeAware('function run<T extends boolean | undefined>(value: T) { const isReady = value; return isReady; }'),
		typeAware([
			'const isInsideSale = async (salesRep: string | null) => {',
			'\tif (salesRep) {',
			'\t\treturn false;',
			'\t}',
			'\treturn true;',
			'};',
		].join('\n')),
		typescript([
			'const isInsideSale = async (salesRep: string | null) => {',
			'\tif (salesRep) {',
			'\t\treturn false;',
			'\t}',
			'\treturn true;',
			'};',
		].join('\n')),
		typeAware('async function isReady(): Promise<boolean> {}'),
		typeAware('declare const isReady: () => Promise<boolean>; export const isDone = () => isReady();'),
		typeAware([
			'function isReady(): Promise<boolean>;',
			'async function isReady() {',
			'\treturn true;',
			'}',
		].join('\n')),
		typescript('type Predicate = () => boolean; const isCompleted: Predicate = getCompleted;'),
		typescript('interface Predicate { (): boolean; } const isCompleted: Predicate = getCompleted;'),
		typescript('interface Predicate { (): boolean; readonly description: string; } const isCompleted: Predicate = getCompleted;'),
		typescript('declare const getReady: () => Promise<() => boolean>; const completed = getReady;'),
		typescript('declare const completed: () => () => Promise<boolean>;'),
		typescript('type Predicate = () => Promise<() => boolean>; declare const getReady: Predicate; const completed = getReady;'),
		typescript('interface Predicate { (): Promise<() => boolean>; } declare const getReady: Predicate; const completed = getReady;'),
		typescript('interface Empty {} const isReady: Empty = value;'),
		typeAware('interface Empty {} declare const value: Empty; const isReady: Empty = value;'),
		typescript('type Empty = {}; const isReady: Empty = value;'),
		typeAware('type Empty = {}; declare const value: Empty; const isReady: Empty = value;'),
		typescript('type Predicate = {(): boolean}; const isReady: Predicate = getReady;'),
		typescript('type ReturnValue = boolean; interface Predicate { (): ReturnValue; } { type ReturnValue = string; const isReady: Predicate = getReady; }'),
		typescript('type ReturnValue = boolean; type Predicate = {(): ReturnValue}; { type ReturnValue = string; const isReady: Predicate = getReady; }'),
		typescript('type Alias = boolean; type Value = Alias; { type Alias = string; const isReady: Value = true; }'),
		typescript('declare function completed();'),
		typescript('const completed = value as () => boolean;'),
		typescript('function completed(): boolean; function completed(value: string): string; function completed(value?: string) { return value ?? true; }'),
		typescript('function completed(): () => boolean { return () => true; }'),
		typescript('type Predicate = () => boolean; function completed(): Predicate { return getReady; }'),
		typeAware('function* completed(): Generator<boolean> { yield true; }'),
		typescript('function assertString(value: unknown): asserts value is string {} const completed = assertString(value);'),
		typescript('function assertString(value: unknown): asserts value {} const completed = assertString(value);'),
		typescript('type BooleanAlias = boolean; namespace Foo { export type BooleanAlias = string; } const completed: Foo.BooleanAlias = "x";'),
		typescript('namespace Foo { export type BooleanAlias = boolean; } const completed: Foo.BooleanAlias = true;'),
		typescript('type BooleanAlias = BooleanAlias; const completed: BooleanAlias = true;'),
		typescript('const isCompleted: boolean | undefined = true;'),
		typeAware('declare const options: {enabled: string}; const completed = options.enabled;'),
		typeAware('type BooleanAlias = boolean; declare const isEnabled: BooleanAlias; const isCompleted = isEnabled;'),
		// Destructured bindings are intentionally not checked, even with type information.
		typeAware('declare const options: {strict: boolean}; const {strict} = options;'),
		typeAware('declare const options: {strict: boolean}; const {strict: renamed} = options;'),
		typeAware('declare const options: {strict?: boolean}; const {strict = true} = options;'),
		typeAware('declare const values: [boolean]; const [enabled] = values;'),
		typeAware('declare const o: {a: {b: boolean}}; const {a: {b}} = o;'),
		typeAware('declare const options: {isReady?: string}; const {isReady = "yes"} = options;'),
		typeAware('declare const values: string[]; const [isReady = "yes"] = values;'),
		// Destructured parameters are likewise not checked.
		typeAware('function foo({strict}: {strict: boolean}) {}'),
		typeAware('interface Options {isX?: boolean} const test = ({isX}: Options = {}) => isX;'),
		typeAware('function foo({strict}: {strict?: boolean} = {}) {}'),
		typeAware('function foo({isReady = "yes"}: {isReady?: string} = {}) {}'),
		typeAware('function foo([isReady = "yes"]: [string?] = []) {}'),
		typeAware('function foo({isReady: renamed = "yes"} = {}) {}'),
		typeAware('function foo({nested: {isReady = "yes"}} = {nested: {}}) {}'),
		typeAware('function foo({...isReady}: Record<string, string> = {}) {}'),
		typeAware('function foo([first, ...isReady]: string[] = []) {}'),
	],
	invalid: [
		typescript('const completed: boolean = true;'),
		typescript('declare const completed: boolean;'),
		typescript('declare global { const completed: boolean; }'),
		typescript('const completed: true = true;'),
		typescript('const completed: true | false = true;'),
		typescript('type BooleanAlias = boolean; const completed: BooleanAlias = true;'),
		typescript('const completed = value as boolean;'),
		// Double assertion ending in `as boolean`
		typescript('const completed = value as unknown as boolean;'),
		typescript('const completed = <boolean>value;'),
		typescript('const completed = value satisfies boolean;'),
		typescript('const isReady: boolean = true; const completed = isReady!;'),
		typescript('function check(value: unknown): value is string { return typeof value === "string"; } const completed = check(value);'),
		typescript('function download(showProgress: boolean) {}'),
		// Optional boolean parameter (`?:`)
		typescript('function download(completed?: boolean) {}'),
		typescript('function download(showProgress = false) {}'),
		typescript('class Task { constructor(readonly completed = false) {} }'),
		typescript('class Task { constructor(public completed = value === true) {} }'),
		typescript('class Task { constructor(public completed: boolean) {} }'),
		typescript('function completed(): boolean {}'),
		typescript('declare function completed(): boolean;'),
		typescript('function completed(): boolean; function completed() { return true; }'),
		typescript('function completed(): boolean; function completed(value: unknown): boolean; function completed(value?: unknown) { if (value) { return true; } return false; }'),
		typescript('function isPredicate(): boolean; function isPredicate() { return true; } const completed = isPredicate();'),
		typescript([
			'function isPredicate(): boolean;',
			'function isPredicate(value: unknown): boolean;',
			'function isPredicate(value?: unknown) {',
			'\tif (value) {',
			'\t\treturn true;',
			'\t}',
			'\treturn false;',
			'}',
			'const completed = isPredicate();',
		].join('\n')),
		typescript('const completed = (): boolean => true;'),
		typescript('const completed: () => boolean = getCompleted;'),
		typescript('declare const isPredicate: () => boolean; const completed = isPredicate;'),
		typescript('type Predicate = () => boolean; const completed: Predicate = getCompleted;'),
		typescript('type Predicate = {(): boolean}; const completed: Predicate = getCompleted;'),
		typescript('interface Predicate { (): boolean; } const completed: Predicate = getCompleted;'),
		typescript('interface Predicate { (): boolean; readonly description: string; } const completed: Predicate = getCompleted;'),
		typescript('type Alias = boolean; type Value = Alias; { type Alias = string; const completed: Value = true; }'),
		typescript('type ReturnValue = boolean; interface Predicate { (): ReturnValue; } { type ReturnValue = string; const completed: Predicate = getCompleted; }'),
		typescript('type ReturnValue = boolean; type Predicate = {(): ReturnValue}; { type ReturnValue = string; const completed: Predicate = getCompleted; }'),
		typescript('function hasTitle(): string | false {}'),
		typescript('const isReady: () => () => boolean = getReady;'),
		typescript('function isReady(): () => boolean { return () => true; }'),
		typescript('type Predicate = () => boolean; function isReady(): Predicate { return getReady; }'),
		typescript('type Predicate = () => () => boolean; const isReady: Predicate = getReady;'),
		typescript('const isReady: string = "yes";'),
		typescript('const isReady: () => string = getReady;'),
		typescript('const isReady = true as string;'),
		typescript('const isReady = (value === true) as string;'),
		typescript('const isReady = value as Promise<boolean>;'),
		typescript('const isReady = value satisfies Promise<boolean>;'),
		typescript('const isReady = (): string => true as string;'),
		typescript('interface Predicate { (): string; } const isReady: Predicate = getReady;'),
		typescript('interface Options {value: string} const isReady: Options = value;'),
		typescript('type Predicate = {(): string}; const isReady: Predicate = getReady;'),
		typescript('type Options = {value: string}; const isReady: Options = value;'),
		typeAware('interface Options {value: string} declare const value: Options; const isReady = value;'),
		typeAware('type Options = {value: string}; declare const value: Options; const isReady = value;'),
		typescript('type Alias = string; type Value = Alias; { type Alias = boolean; const isReady: Value = "yes"; }'),
		typescript('type ReturnValue = string; interface Predicate { (): ReturnValue; } { type ReturnValue = boolean; const isReady: Predicate = getReady; }'),
		typescript('type ReturnValue = string; type Predicate = {(): ReturnValue}; { type ReturnValue = boolean; const isReady: Predicate = getReady; }'),
		typescript('async function isReady(): Promise<string> {}'),
		typescript('const isReady = async (): Promise<string> => "yes";'),
		typescript('async function isReady(): Promise<() => boolean> { return () => true; }'),
		typescript('const isReady = async (): Promise<() => boolean> => () => true;'),
		typescript([
			'function isReady(): Promise<() => boolean>;',
			'async function isReady() {',
			'\treturn () => true;',
			'}',
		].join('\n')),
		typeAware('async function isReady(): Promise<string> {}'),
		typeAware('const isReady = async (): Promise<string> => "yes";'),
		typeAware('async function isReady(): Promise<() => boolean> { return () => true; }'),
		typeAware('const isReady = async (): Promise<() => boolean> => () => true;'),
		typeAware([
			'function isReady(): Promise<string>;',
			'async function isReady() {',
			'\treturn "yes";',
			'}',
		].join('\n')),
		typeAware([
			'function isReady(): Promise<() => boolean>;',
			'async function isReady() {',
			'\treturn () => true;',
			'}',
		].join('\n')),
		typeAware('function* isReady(): Generator<boolean> { yield true; }'),
		typeAware([
			'function isReady(): AsyncGenerator<boolean>;',
			'async function* isReady() {',
			'\tyield true;',
			'}',
		].join('\n')),
		typescript('const isReady: Promise<boolean> = value;'),
		typescript('const isReady: PromiseLike<boolean> = value;'),
		typescript('const isReady: Promise<boolean> | undefined = value;'),
		typescript('type ReadyPromise = Promise<boolean>; const isReady: ReadyPromise = value;'),
		typescript('declare const isReady: Promise<boolean>;'),
		typescript('function foo(isReady: Promise<boolean> | undefined) {}'),
		typeAware('declare const value: Promise<boolean>; const isReady = value;'),
		typeAware('declare const getReady: () => () => boolean; const isReady = getReady;'),
		typeAware('function run<T extends string>(value: T) { const isReady = value; return isReady; }'),
		typeAware('function isRun<T extends boolean>(value: T) { const completed = value; return completed; }'),
		typeAware('declare const options: {enabled: string}; const isCompleted = options.enabled;'),
		typeAware('const isReady = true as string;'),
		typeAware('function hasTitle(): string | false {}'),
		typeAware('declare const options: {enabled: boolean}; const completed = options.enabled;'),
		typeAware('type BooleanAlias = boolean; declare const isEnabled: BooleanAlias; const completed = isEnabled;'),
		typescript([
			'function download(showProgress: boolean) {',
			'\tconsole.log(showProgress);',
			'}',
		].join('\n')),
		'let completed = true; completed &&= false;',
		'let isReady = true; isReady++;',
		'let isReady = true; isReady += false;',
		'let isReady = true; isReady &&= "yes";',
		'let isReady = true; for (isReady in {value: true}) {}',
	].map(testCase => typeof testCase === 'string' ? typescript(testCase) : testCase),
});

test({
	valid: [],
	invalid: [
		invalidBooleanPrefix('declare const Vue: {ref<T>(value: T): {value: T}}; const {ref} = Vue; const isReady = ref(false);'),
		invalidBooleanPrefix('declare const Vue: {ref<T>(value: T): {value: T}}; const ref = Vue.ref; const isReady = ref(false);'),
		invalidBooleanPrefix('declare const Vue: {computed<T>(getter: () => T): {value: T}}; const computed = Vue.computed; const hasReady = computed(() => true);'),
		invalidBooleanPrefix('declare module "other" { export function ref<T>(value: T): {value: T}; } import {ref} from "other"; const isReady: {value: string} = ref(false);'),
		invalidBooleanPrefix('declare module "vue" { export function computed<T>(getter: () => T): {value: T}; } import {computed as ref} from "vue"; const isReady: {value: string} = ref(false);'),
		invalidBooleanPrefix([
			'declare module "vue" { function ref<T>(value: T): {value: T}; export = ref; }',
			'import ref = require("vue");',
			'const isReady: {value: string} = ref(false);',
		].join('\n')),
		invalidBooleanPrefix([
			'declare module "vue" { export function ref<T>(value: T): {value: T}; }',
			'import {ref} from "vue";',
			'let isReady: {value: boolean} = ref(false); isReady = ref(true);',
		].join('\n')),
		invalidBooleanPrefix([
			'declare module "vue" { export function ref<T>(value: T): {value: T}; export function computed<T>(getter: () => T): {value: T}; }',
			'import {ref, computed} from "vue";',
			'const isReady: {value: string} = ref("value"); const hasReady: {value: string} = computed(() => "value");',
		].join('\n'), 2),
		typescript({code: 'for (const isReady in {value: true}) {}', errors: [{messageId: 'non-boolean-prefix'}]}),
	],
});

test.snapshot({
	valid: [
		'const task = {completed: true};',
		'class Task { completed = true; }',
		{
			code: 'const task = {isCompleted: true}; class Task { hasCompleted = true; canComplete() { return true; }}',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		typescript({
			code: 'interface Task { isCompleted: boolean; canComplete(): boolean; get hasCompleted(): boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Task { isComplete: string; }',
			options: [{checkMethods: 'never', checkFields: 'never'}],
		}),
		typescript({
			code: 'interface Task { completed(): () => boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'class Task { isCompleted: boolean; canComplete(): boolean { return true; } }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		{
			code: 'const isCompleted = true; const task = {isCompleted};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const task = {completed: value};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const task = {[completed]: true};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const key = "isCompleted"; const task = {[key]: true};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const task = {set completed(value) { return true; }};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'class Task { *ready() { return true; } }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const isPredicate = () => true; const task = {isCompleted: isPredicate};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'class Task { set completed(value) { return true; } }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'class Task { #isCompleted = true; get #isReady() { return true; } }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const task = {isReady: value};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const task = {completed: async () => value};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'class Task { async completed() { return value; } }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		typeAware({
			code: 'declare const value: unknown; const task = {isReady: value};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		{
			code: 'const task = {needsUpdate: true};',
			options: [{
				checkMethods: 'always', checkFields: 'always',
				prefixes: {needs: true},
			}],
		},
		typescript('interface Task { completed: boolean; }'),
		typescript({
			code: 'interface Task { completed: boolean | undefined; }',
			options: [{checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Task { completed(): boolean | undefined; }',
			options: [{checkMethods: 'always'}],
		}),
		typescript({
			code: 'interface Task { completed(): Promise<boolean> | undefined; }',
			options: [{checkMethods: 'always'}],
		}),
	],
	invalid: [
		{
			code: 'const task = {completed: true};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const task = {isReady: "yes"};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		typescript({
			code: 'const task = {isReady: true as string};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'class Task { isReady: string = "yes"; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'class Task { isReady: Promise<boolean>; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'class Task { isReady: PromiseLike<boolean>; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'class Task { isReady: Promise<boolean> | undefined; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'abstract class Task { abstract isReady: Promise<boolean>; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		{
			code: 'class Task { isReady() {} }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'class Task { isReady() { return () => true; } }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const isPredicate = () => true; class Task { isReady() { return isPredicate; } }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		typescript({
			code: 'interface Task { isReady(): () => boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'type Predicate = () => boolean; interface Task { isReady(): Predicate; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Predicate { (): boolean; } interface Task { isReady(): Predicate; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Task { isReady: () => () => boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Task { isReady: Promise<boolean>; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Task { isReady: PromiseLike<boolean>; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Task { isReady: Promise<boolean> | null; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Task { isComplete: string; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Predicate { (): string; } interface Task { isReady: Predicate; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		{
			code: 'const task = {"completed": true};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const task = {["completed"]: true};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const key = "completed"; const task = {[key]: true};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const task = {completed: progress === 100};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const isReady = true; const task = {completed: isReady};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const task = {completed() { return true; }};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const task = {completed: () => true};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const isPredicate = () => true; const task = {completed: isPredicate};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		typescript({
			code: 'const isPredicate: () => boolean = external; const task = {completed: isPredicate};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		{
			code: 'const task = {get completed() { return true; }};',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const task = {didUpdate: true};',
			options: [{
				checkMethods: 'always', checkFields: 'always',
				prefixes: {did: false},
			}],
		},
		{
			code: 'class Task { completed = true; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		typescript({
			code: 'class Task { completed: boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		{
			code: 'class Task { completed = () => true; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		{
			code: 'const isPredicate = () => true; class Task { completed = isPredicate; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		typescript({
			code: 'type Predicate = () => boolean; const isPredicate: Predicate = external; class Task { completed = isPredicate; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Predicate { (): boolean; } const isPredicate: Predicate = external; class Task { completed = isPredicate; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'class Task { completed: () => boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'class Task { accessor completed: boolean = true; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'abstract class Task { abstract completed: boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'abstract class Task { abstract completed: () => boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'abstract class Task { abstract accessor completed: boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		{
			code: 'class Task { completed() { return true; } }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		typescript({
			code: 'abstract class Task { abstract completed(): boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		{
			code: 'class Task { get completed() { return true; } }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		},
		typescript({
			code: 'class Task { #completed: boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'class Task { get #ready(): boolean { return true; } }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'class Task { #completed(): boolean { return true; } }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'class Task { accessor #completed: boolean = true; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Task { completed: boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Task { "completed": boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'type Task = { completed: boolean; };',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'type Task = { completed(): boolean; };',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Task { completed: () => boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Predicate { (): boolean; } interface Task { completed: Predicate; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Predicate { (): boolean; readonly description: string; } interface Task { completed: Predicate; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'type Predicate = () => boolean; interface Task { completed: Predicate; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'type Predicate = {(): boolean}; interface Task { completed: Predicate; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Task { completed(): boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Task { get completed(): boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
		typescript({
			code: 'interface Task { "completed"(): boolean; }',
			options: [{checkMethods: 'always', checkFields: 'always'}],
		}),
	],
});

test({
	valid: [
		{
			name: 'variables never',
			code: 'const completed = true;',
			options: [{checkVariables: 'never'}],
		},
		typescript({code: 'const isReady = "yes";', options: [{checkVariables: 'never'}]}),
		{
			name: 'variables prohibit boolean',
			code: 'const completed = true;',
			options: [{checkVariables: 'prohibit'}],
		},
		{
			name: 'arguments never',
			code: 'function download(showProgress = false) {}',
			options: [{checkArguments: 'never'}],
		},
		typescript({code: 'function download(isReady = "yes") {}', options: [{checkArguments: 'never'}]}),
		typescript({code: 'function isReady() { return "yes"; }', options: [{checkFunctions: 'never'}]}),
		{
			name: 'functions prohibit boolean',
			code: 'function completed() { return true; }',
			options: [{checkFunctions: 'prohibit'}],
		},
		{
			name: 'fields and methods never',
			code: 'class Task { completed = true; hasTitle() { return "Unicorn"; } }',
			options: [{checkFields: 'never', checkMethods: 'never'}],
		},
		typescript({code: 'function download(completed: (() => Promise<boolean>) | undefined) {}', options: [{checkArguments: 'always'}]}),
		typescript({
			name: 'possibly async boolean callbacks allow boolean prefixes',
			code: 'function run(shouldCheck: () => boolean | Promise<boolean>) {}',
		}),
		typescript({
			name: 'possibly async PromiseLike boolean callbacks allow boolean prefixes',
			code: 'function run(shouldCheck: () => boolean | PromiseLike<boolean>) {}',
		}),
		typescript({
			name: 'generic possibly async boolean callbacks allow boolean prefixes',
			code: 'type MaybePromise<T> = T | Promise<T>; function run(shouldCheck: () => MaybePromise<boolean>) {}',
		}),
		typescript({
			name: 'possibly async callable interface overloads allow boolean prefixes',
			code: 'interface Predicate { (): boolean; (value: string): Promise<boolean>; } declare const shouldCheck: Predicate;',
		}),
		typescript({
			name: 'nullable possibly async callbacks remain unknown',
			code: [
				'declare const completed: () => boolean | Promise<boolean> | undefined;',
				'declare const isReady: () => boolean | Promise<boolean> | undefined;',
				'declare const isAvailable: (() => boolean | Promise<boolean>) | undefined;',
				'declare const available: (() => boolean | Promise<boolean>) | undefined;',
				'type MaybePromise<T> = T | Promise<T> | undefined;',
				'declare const hasAccess: () => MaybePromise<boolean>;',
				'declare const access: () => MaybePromise<boolean>;',
			].join(' '),
		}),
		typeAware({
			name: 'type-aware conditional possibly async aliases preserve boolean prefixes',
			code: 'type Result<T> = T extends boolean ? T | Promise<T> : never; declare const isReady: () => Result<boolean>;',
		}),
		typeAware({
			name: 'type-aware conditional possibly async PromiseLike aliases preserve boolean prefixes',
			code: 'type Result<T> = T extends boolean ? T | PromiseLike<T> : never; declare const isReady: () => Result<boolean>;',
		}),
		typeAware({
			name: 'type-aware conditional possibly async aliases with nullable results remain unknown',
			code: 'type Result<T> = T extends boolean ? T | Promise<T | undefined> : never; declare const completed: () => Result<boolean>; declare const isReady: () => Result<boolean>;',
		}),
		typescript({
			name: 'nullable generic aliases remain unknown',
			code: 'type Maybe<T> = T | undefined; const completed: Maybe<boolean> = true;',
		}),
		typescript({
			name: 'conditional generic aliases remain unknown without type information',
			code: 'type Result<T> = T extends string ? string : boolean; declare const isReady: Result<boolean>;',
		}),
		typeAware({
			name: 'type-aware conditional generic aliases preserve boolean prefixes',
			code: 'type Result<T> = T extends string ? string : boolean; declare const isReady: Result<boolean>;',
		}),
		typeAware({
			name: 'type-aware conditional generic aliases with nullable results remain unknown',
			code: 'type Result<T> = T extends string ? boolean | undefined : boolean | undefined; declare const completed: Result<boolean>;',
		}),
		typeAware({
			name: 'nullable async results remain unknown',
			code: 'async function completed(): Promise<boolean | undefined> {} async function isReady(): Promise<boolean | undefined> {}',
		}),
		typeAware({
			name: 'nullable async function type results remain unknown',
			code: 'declare const completed: () => Promise<boolean | undefined>; declare const isReady: () => Promise<boolean | undefined>;',
		}),
		typeAware({
			name: 'nullable async function types remain unknown',
			code: 'declare const completed: (() => Promise<boolean>) | undefined; declare const isReady: (() => Promise<boolean>) | undefined;',
		}),
		typescript({
			name: 'nullable async aliases remain unknown without type information',
			code: 'type Result = Promise<boolean | undefined>; declare const completed: () => Result; declare const isReady: () => Result;',
		}),
		typescript({
			name: 'nullable async PromiseLike aliases remain unknown without type information',
			code: 'type Result = PromiseLike<boolean | undefined>; declare const completed: () => Result; declare const isReady: () => Result;',
		}),
		typescript({
			name: 'nullable async inline callable types remain unknown without type information',
			code: 'declare const completed: {(): Promise<boolean | undefined>}; declare const isReady: {(): Promise<boolean | undefined>};',
		}),
		typescript({
			name: 'nullable async inherited callable types remain unknown without type information',
			code: 'interface Base {(): Promise<boolean | undefined>} interface Predicate extends Base {} declare const completed: Predicate; declare const isReady: Predicate;',
		}),
		typescript({
			name: 'nullable async generic inherited callable types remain unknown without type information',
			code: 'interface Base<T> {(): T} interface Predicate extends Base<Promise<boolean | undefined>> {} declare const completed: Predicate; declare const isReady: Predicate;',
		}),
		typeAware({
			name: 'unresolved generic callable interfaces remain unknown',
			code: [
				'type Result<T> = T extends string ? string : boolean;',
				'interface Predicate<T> { (): Result<T>; }',
				'function run<T>(value: T) {',
				'\tconst isReady: Predicate<T> = value as Predicate<T>;',
				'}',
			].join(' '),
		}),
		typeAware({
			name: 'unresolved generic async callable interfaces remain unknown',
			code: [
				'type Result<T> = T extends string ? Promise<string> : Promise<boolean>;',
				'interface Predicate<T> { (): Result<T>; }',
				'function run<T>(value: T) {',
				'\tconst isReady: Predicate<T> = value as Predicate<T>;',
				'}',
			].join(' '),
		}),
		typeAware({
			name: 'unresolved generic async function returns remain unknown',
			code: 'type Result<T> = T extends string ? Promise<string> : Promise<boolean>; async function isReady<T>(): Result<T> { throw new Error(); }',
		}),
		typescript({
			name: 'unresolved generic method returns remain unknown',
			code: [
				'interface Base<T> {(): Promise<T>}',
				'interface Predicate<T> extends Base<T> {}',
				'interface Task<T> { isReady(): Promise<T>; }',
				'interface GenericTask<T> { isReady(): Predicate<T>; }',
				'interface Job { isReady<T>(): PromiseLike<T>; }',
				'interface Mixed { isReady<T>(): Promise<T> | string; }',
			].join(' '),
			options: [{checkMethods: 'prohibit'}],
		}),
		typeAware({
			name: 'type-aware unresolved generic method returns remain unknown',
			code: [
				'interface Base<T> {(): Promise<T>}',
				'interface Predicate<T> extends Base<T> {}',
				'interface Task<T> { isReady(): Promise<T>; }',
				'interface GenericTask<T> { isReady(): Predicate<T>; }',
				'interface Job { isReady<T>(): PromiseLike<T>; }',
				'interface Mixed { isReady<T>(): Promise<T> | string; }',
			].join(' '),
			options: [{checkMethods: 'prohibit'}],
		}),
		typeAware({
			name: 'inferred nullable async results remain unknown',
			code: 'async function completed() { return Math.random() > 0.5 ? true : undefined; } async function isReady() { return Math.random() > 0.5 ? true : undefined; }',
		}),
		typeAware({
			name: 'nullable async methods and fields remain unknown',
			code: 'class Task { async completed() { return Math.random() > 0.5 ? true : undefined; } async isReady() { return Math.random() > 0.5 ? true : undefined; } }',
			options: [{checkMethods: 'always'}],
		}),
		typeAware({
			name: 'nullable async object fields remain unknown',
			code: 'const task = {completed: async () => Math.random() > 0.5 ? true : undefined, isReady: async () => Math.random() > 0.5 ? true : undefined};',
			options: [{checkFields: 'always'}],
		}),
		typeAware('type Maybe<T> = T | undefined; const completed: Maybe<boolean> = true;'),
		typescript({
			name: 'recursive generic aliases do not crash',
			code: 'type Recursive<T> = Recursive<T>; declare const completed: Recursive<boolean>;',
		}),
		typescript({
			name: 'mutually recursive generic aliases do not crash',
			code: 'type First<T> = Second<T>; type Second<T> = First<T>; declare const completed: First<boolean>;',
		}),
		typescript({
			name: 'recursive aliases with omitted type arguments do not crash',
			code: 'type Box<T> = T; type Pair<T, U> = T | U; type Outer<T, U> = Pair<Box<U>, Box<T>>; declare const completed: Outer;',
		}),
		typescript({code: 'class Task { constructor(public completed: boolean) {} }', options: [{checkArguments: 'never', checkFields: 'never'}]}),
		{
			name: 'fields and methods prohibit boolean',
			code: 'class Task { completed = true; title() { return "Unicorn"; } }',
			options: [{checkFields: 'prohibit', checkMethods: 'prohibit'}],
		},
	],
	invalid: [
		typescript({
			name: 'callable interfaces resolve referenced types in their declaration scope',
			code: 'type Result = string; interface Predicate {(): Result;} { type Result = Promise<boolean>; const isReady: Predicate = value; }',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		{
			name: 'variables always',
			code: 'const completed = true;',
			output: 'const isCompleted = true;',
			options: [{checkVariables: 'always'}],
			errors: 1,
		},
		{
			name: 'variables prohibit non-boolean',
			code: 'const hasName = "Sindre";',
			options: [{checkVariables: 'prohibit'}],
			errors: 1,
		},
		{
			name: 'arguments always',
			code: 'function download(showProgress = false) {}',
			options: [{checkArguments: 'always'}],
			errors: 1,
		},
		{
			name: 'arguments prohibit non-boolean',
			code: 'function download(isReady = "yes") {}',
			options: [{checkArguments: 'prohibit'}],
			errors: 1,
		},
		{
			name: 'functions prohibit non-boolean',
			code: 'function hasTitle() { return "Unicorn"; }',
			options: [{checkFunctions: 'prohibit'}],
			errors: 1,
		},
		typescript({
			name: 'async functions returning booleans require prefixes',
			code: 'async function completed(): Promise<boolean> {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'possibly async boolean callbacks require prefixes',
			code: 'function run(check: () => boolean | Promise<boolean>) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'possibly async PromiseLike boolean callbacks require prefixes',
			code: 'function run(check: () => boolean | PromiseLike<boolean>) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'generic possibly async boolean callbacks require prefixes',
			code: 'type MaybePromise<T> = T | Promise<T>; function run(check: () => MaybePromise<boolean>) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'possibly async callable interface overloads require prefixes',
			code: 'interface Predicate { (): boolean; (value: string): Promise<boolean>; } declare const check: Predicate;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			name: 'type-aware conditional possibly async aliases require prefixes',
			code: 'type Result<T> = T extends boolean ? T | Promise<T> : never; declare const check: () => Result<boolean>;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			name: 'type-aware conditional possibly async PromiseLike aliases require prefixes',
			code: 'type Result<T> = T extends boolean ? T | PromiseLike<T> : never; declare const check: () => Result<boolean>;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'possibly async callbacks reject function-valued returns',
			code: 'const isReady: () => (() => boolean) | Promise<boolean> = getReady;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'callable interfaces reject function-valued returns',
			code: 'interface Predicate { (): () => boolean; } const isReady: Predicate = getReady;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'callable type literals reject function-valued returns',
			code: 'const isReady: {(): () => boolean} = getReady;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'possibly async callbacks reject mixed non-boolean returns',
			code: 'function run(shouldCheck: () => string | Promise<boolean>) {}',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'possibly async callbacks reject non-boolean Promise returns',
			code: 'function run(shouldCheck: () => boolean | Promise<string>) {}',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'async arrow functions resolve Promise aliases',
			code: 'type Result = Promise<boolean>; const completed = async (): Result => true;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'async functions resolve non-boolean Promise aliases',
			code: [
				'type Result = Promise<string>;',
				'declare const isCondition: boolean;',
				'async function isReady(): Result {',
				'	if (isCondition) {',
				'		return "no";',
				'	}',
				'	return "yes";',
				'}',
			].join('\n'),
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'async functions resolve boolean Promise aliases',
			code: [
				'type Result = Promise<boolean>;',
				'declare const isCondition: boolean;',
				'async function completed(): Result {',
				'	if (isCondition) {',
				'		return false;',
				'	}',
				'	return true;',
				'}',
			].join('\n'),
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'async function references returning booleans require prefixes',
			code: 'async function isReady(): Promise<boolean> {} const completed = isReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'async function variable references returning booleans require prefixes',
			code: 'const isReady = async (): Promise<boolean> => true; const completed = isReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'async function type annotations reject non-booleans',
			code: 'declare const isReady: () => Promise<string>;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'generic async Promise aliases require prefixes',
			code: 'type Result<T> = Promise<T>; async function completed(): Result<boolean> {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'generic async Promise aliases reject misleading prefixes',
			code: 'type Result<T> = Promise<T>; async function isReady(): Result<string> {}',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'generic async PromiseLike aliases require prefixes',
			code: 'type Result<T> = PromiseLike<T>; async function completed(): Result<boolean> {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'nested generic async Promise aliases require prefixes',
			code: 'type Result<T> = Promise<T>; type Outer<T> = Result<T>; async function completed(): Outer<boolean> {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'nested generic callable aliases require prefixes',
			code: 'interface Inner<T> { (): Promise<T>; } type Outer<T> = Inner<T>; const completed: Outer<boolean> = getReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'generic async function aliases require prefixes',
			code: 'type Predicate<T> = () => Promise<T>; const completed: Predicate<boolean> = getReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'generic async callable interfaces require prefixes',
			code: 'interface Predicate<T> { (): Promise<T>; } const completed: Predicate<boolean> = getReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'generic callable type alias heritage requires prefixes',
			code: 'type Base<T> = {(): Promise<T>}; interface Predicate<T> extends Base<T> {} const completed: Predicate<boolean> = getReady; const isReady: Predicate<string> = getReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'nested generic callable type alias heritage resolves prefixes',
			code: [
				'type Inner<T> = {(): Promise<T>};',
				'type Base<T> = Inner<T>;',
				'interface Predicate<T> extends Base<T> {}',
				'const completed: Predicate<boolean> = getReady; const isReady: Predicate<string> = getReady;',
			].join(' '),
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'callable interface type alias heritage resolves prefixes',
			code: [
				'interface Parent<T> { (): Promise<T>; } type Base<T> = Parent<T>; interface Predicate<T> extends Base<T> {}',
				'const completed: Predicate<boolean> = getReady; const isReady: Predicate<string> = getReady;',
			].join(' '),
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'callable interface aliases preserve inherited signatures',
			code: [
				'interface Parent<T> { (): Promise<T>; } interface Child<T> extends Parent<T> {}',
				'type Base<T> = Child<T>; interface Predicate<T> extends Base<T> {}',
				'const completed: Predicate<boolean> = getReady; const isReady: Predicate<string> = getReady;',
			].join(' '),
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'generic PromiseLike callable type literals require prefixes',
			code: 'type Predicate<T> = {(): PromiseLike<T>}; const completed: Predicate<boolean> = getReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'generic PromiseLike callable type literals reject misleading prefixes',
			code: 'type Predicate<T> = {(): PromiseLike<T>}; const isReady: Predicate<string> = getReady;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'generic callable intersections require prefixes',
			code: 'type Predicate<T> = (() => Promise<T>) & {description: string}; const completed: Predicate<boolean> = getReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'generic synchronous callable intersections classify boolean results',
			code: 'type Predicate<T> = (() => T) & {description: string}; const completed: Predicate<boolean> = getReady; const isReady: Predicate<string> = getReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'generic PromiseLike callable intersections classify boolean results',
			code: 'type Predicate<T> = (() => PromiseLike<T>) & {description: string}; const completed: Predicate<boolean> = getReady; const isReady: Predicate<string> = getReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'generic type parameters in callable intersections require prefixes',
			code: 'type Wrapper<T> = T & {description: string}; type Predicate = Wrapper<() => Promise<boolean>>; declare const completed: Predicate;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'callable intersections with boolean overloads require prefixes',
			code: 'type Predicate = (() => Promise<boolean>) & ((value: string) => Promise<boolean>); declare const completed: Predicate;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'callable intersections combine return types',
			code: 'type Predicate = (() => Promise<boolean>) & (() => string); declare const isReady: Predicate;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			name: 'type-aware generic callable interfaces resolve conditional aliases',
			code: [
				'type Result<T> = T extends string ? string : boolean;',
				'interface Predicate<T> { (): Result<T>; }',
				'declare const completed: Predicate<boolean>;',
				'declare const isReady: Predicate<string>;',
			].join(' '),
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			name: 'type-aware qualified callable interfaces require prefixes',
			code: 'namespace Api { export interface Predicate<T> { (): Promise<T>; } } declare const completed: Api.Predicate<boolean>; declare const isReady: Api.Predicate<string>;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			name: 'type-aware generic async callable interfaces resolve conditional aliases',
			code: [
				'type Result<T> = T extends string ? Promise<string> : Promise<boolean>;',
				'interface Predicate<T> { (): Result<T>; }',
				'declare const completed: Predicate<boolean>;',
				'declare const isReady: Predicate<string>;',
			].join(' '),
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			name: 'type-aware generic callable interface overloads combine return types',
			code: [
				'type Result<T> = T extends string ? Promise<string> : Promise<boolean>;',
				'interface Predicate<T> { (): Result<T>; (value: number): Promise<string>; }',
				'declare const isReady: Predicate<boolean>;',
			].join(' '),
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			name: 'type-aware generic callable interfaces keep nullable Promise booleans unknown and reject non-booleans',
			code: [
				'type Result<T> = T extends string ? Promise<boolean> | undefined : Promise<string> | undefined;',
				'interface Predicate<T> { (): Result<T>; }',
				'declare const completed: Predicate<string>;',
				'declare const isReady: Predicate<boolean>;',
			].join(' '),
			errors: [{messageId: 'non-boolean-prefix', data: {name: 'isReady', prefix: 'is'}}],
		}),
		typeAware({
			name: 'type-aware generic PromiseLike callable interfaces resolve conditional aliases',
			code: [
				'type Result<T> = T extends string ? PromiseLike<string> : PromiseLike<boolean>;',
				'interface Predicate<T> { (): Result<T>; }',
				'declare const completed: Predicate<boolean>;',
				'declare const isReady: Predicate<string>;',
			].join(' '),
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			name: 'type-aware generic callable interfaces keep nullable PromiseLike booleans unknown and reject non-booleans',
			code: [
				'type Result<T> = T extends string ? PromiseLike<boolean> | undefined : PromiseLike<string> | undefined;',
				'interface Predicate<T> { (): Result<T>; }',
				'declare const completed: Predicate<string>;',
				'declare const isReady: Predicate<boolean>;',
			].join(' '),
			errors: [{messageId: 'non-boolean-prefix', data: {name: 'isReady', prefix: 'is'}}],
		}),
		typescript({
			name: 'generic synchronous function aliases require prefixes',
			code: 'type Predicate<T> = () => T; const completed: Predicate<boolean> = getReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'generic synchronous callable interfaces require prefixes',
			code: 'interface Predicate<T> { (): T; } const completed: Predicate<boolean> = getReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'inherited generic callable interfaces require prefixes',
			code: 'interface Base<T> { (): T; } interface Predicate<T> extends Base<T> {} const completed: Predicate<boolean> = getReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'inherited generic async callable interfaces require prefixes',
			code: 'interface Base<T> { (): Promise<T>; } interface Predicate<T> extends Base<T> {} const completed: Predicate<boolean> = getReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'inherited generic async callable interfaces reject misleading prefixes',
			code: 'interface Base<T> { (): Promise<T>; } interface Predicate<T> extends Base<T> {} declare const isReady: Predicate<string>;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'nested generic inherited callable interfaces require prefixes',
			code: 'type Box<T> = T; interface Base<T> { (): T; } interface Predicate<T> extends Base<Box<T>> {} declare const completed: Predicate<boolean>;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'nested generic inherited callable interfaces reject misleading prefixes',
			code: 'type Box<T> = T; interface Base<T> { (): T; } interface Predicate<T> extends Base<Box<T>> {} declare const isReady: Predicate<string>;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'nested generic inherited callable interfaces resolve unions',
			code: [
				'type Box<T> = T;',
				'interface Base<T> { (): T; }',
				'interface Predicate<T> extends Base<Box<T> | false> {}',
				'declare const completed: Predicate<boolean>; declare const isReady: Predicate<string>;',
			].join(' '),
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'nested generic inherited async callable interfaces require prefixes',
			code: 'type Box<T> = T; interface Base<T> { (): Promise<T>; } interface Predicate<T> extends Base<Box<T>> {} declare const completed: Predicate<boolean>;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'nested generic inherited async callable interfaces reject misleading prefixes',
			code: 'type Box<T> = T; interface Base<T> { (): Promise<T>; } interface Predicate<T> extends Base<Box<T>> {} declare const isReady: Predicate<string>;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'deeply nested generic aliases require prefixes',
			code: 'type Identity<T> = T; type Compose<T> = Identity<T>; type Outer<T> = Compose<Identity<T>>; declare const completed: Outer<boolean>; declare const isReady: Outer<string>;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'deeply nested generic async aliases require prefixes',
			code: [
				'type Identity<T> = T;',
				'type Result<T> = Promise<Identity<T>>;',
				'async function completed(): Result<boolean> {}',
				'async function isReady(): Result<string> {}',
			].join(' '),
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'nested generic defaults use inner type arguments',
			code: 'type Inner<T, U = T> = U; type Outer<T> = Inner<string>; declare const isReady: Outer<boolean>;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'generic value aliases require prefixes',
			code: 'type Value<T> = T; declare const completed: Value<boolean>;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			name: 'type-aware generic value aliases require prefixes',
			code: 'type Value<T> = T; declare const completed: Value<boolean>;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'default generic value aliases require prefixes',
			code: 'type Value<T = boolean> = T; declare const completed: Value;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'generic value aliases reject misleading prefixes',
			code: 'type Value<T> = T; declare const isReady: Value<string>;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			name: 'type-aware conditional generic aliases require prefixes',
			code: 'type Result<T> = T extends string ? string : boolean; declare const value: Result<boolean>; const completed = value;',
			output: 'type Result<T> = T extends string ? string : boolean; declare const value: Result<boolean>; const isCompleted = value;',
			errors: [
				{messageId: 'consistent-boolean-name', suggestions: 12},
				{messageId: 'consistent-boolean-name', suggestions: 12},
			],
		}),
		typeAware({
			name: 'type-aware conditional generic aliases reject misleading prefixes',
			code: 'type Result<T> = T extends string ? string : boolean; declare const isReady: Result<string>;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			name: 'type-aware conditional generic aliases require direct variable prefixes',
			code: 'type Result<T> = T extends string ? string : boolean; declare const completed: Result<boolean>;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			name: 'type-aware nested conditional generic aliases require prefixes',
			code: 'type Result<T> = T extends string ? string : boolean; type Outer<T> = Result<T>; declare const completed: Outer<boolean>;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			name: 'type-aware conditional generic aliases require field prefixes',
			code: 'type Result<T> = T extends string ? string : boolean; interface Task { completed: Result<boolean>; }',
			options: [{checkFields: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		}),
		typeAware({
			name: 'type-aware conditional generic aliases require method prefixes',
			code: 'type Result<T> = T extends string ? string : boolean; interface Task { completed(): Result<boolean>; }',
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		}),
		typeAware({
			name: 'type-aware conditional generic Promise aliases require method prefixes',
			code: 'type Result<T> = T extends string ? Promise<string> : Promise<boolean>; interface Task { completed(): Result<boolean>; }',
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		}),
		typeAware({
			name: 'type-aware conditional generic PromiseLike aliases require method prefixes',
			code: 'type Result<T> = T extends string ? PromiseLike<string> : PromiseLike<boolean>; interface Task { completed(): Result<boolean>; }',
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		}),
		typescript({
			name: 'generic callable aliases reject misleading prefixes',
			code: 'type Predicate<T> = () => T; declare const isReady: Predicate<string>;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'generic aliases inside unions require prefixes',
			code: 'type Value<T> = T; declare const completed: Value<boolean> | false;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'non-generic aliases wrapping generic aliases require prefixes',
			code: 'type Value<T> = T; type BooleanValue = Value<boolean>; declare const completed: BooleanValue;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'generic fields require prefixes',
			code: 'type Value<T> = T; interface Task { completed: Value<boolean>; }',
			options: [{checkFields: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		}),
		typescript({
			name: 'generic callable fields require prefixes',
			code: 'type Predicate<T> = () => T; interface Task { completed: Predicate<boolean>; }',
			options: [{checkFields: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		}),
		typescript({
			name: 'callable intersection fields require prefixes',
			code: 'interface Task { completed: (() => Promise<boolean>) & {description: string}; }',
			options: [{checkFields: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		}),
		typescript({
			name: 'generic class methods require prefixes',
			code: 'type Value<T> = T; class Task { completed(): Value<boolean> {} }',
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		}),
		typescript({
			name: 'generic method signatures require prefixes',
			code: 'type Value<T> = T; interface Task { completed(): Value<boolean>; }',
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		}),
		typescript({
			name: 'generic callable method returns prohibit misleading prefixes',
			code: 'type Predicate<T> = () => Promise<T>; interface Task { isReady(): Predicate<boolean>; }',
			options: [{checkMethods: 'prohibit'}],
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'generic function return types require prefixes',
			code: 'type Value<T> = T; function completed(): Value<boolean> { return true; }',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'async function type references returning booleans require prefixes',
			code: 'declare const isReady: () => Promise<boolean>; const completed = isReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'async aliased function type references returning booleans require prefixes',
			code: 'type Predicate = () => Promise<boolean>; declare const isReady: Predicate; const completed = isReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'async callable interface references returning booleans require prefixes',
			code: 'interface Predicate { (): Promise<boolean>; } declare const isReady: Predicate; const completed = isReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'async function type annotations returning booleans require prefixes',
			code: 'const completed: () => Promise<boolean> = getReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'async field function type annotations returning booleans require prefixes',
			code: 'interface Task { completed: () => Promise<boolean>; }',
			options: [{checkFields: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		}),
		typescript({
			name: 'async field function type annotations reject non-booleans',
			code: 'interface Task { isReady: () => Promise<string>; }',
			options: [{checkFields: 'prohibit'}],
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'PromiseLike function type references returning booleans require prefixes',
			code: 'declare const isReady: () => PromiseLike<boolean>; const completed = isReady;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			name: 'async overloads returning booleans require prefixes',
			code: 'function completed(): Promise<boolean>; async function completed() {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		{
			name: 'unspecified options keep their defaults',
			code: 'function download(showProgress = false) {}',
			options: [{checkVariables: 'never'}],
			errors: 1,
		},
		{
			name: 'fields and methods prohibit non-boolean',
			code: 'class Task { isReady = "yes"; hasTitle() { return "Unicorn"; } }',
			options: [{checkFields: 'prohibit', checkMethods: 'prohibit'}],
			errors: 2,
		},
		{
			name: 'fields and methods always',
			code: 'class Task { completed = true; completedMethod() { return true; } }',
			options: [{checkFields: 'always', checkMethods: 'always'}],
			errors: 2,
		},
		{
			name: 'methods are checked when fields are disabled',
			code: 'class Task { completed = true; completedMethod() { return true; } }',
			options: [{checkFields: 'never', checkMethods: 'always'}],
			errors: 1,
		},
		{
			name: 'fields are checked when methods are disabled',
			code: 'class Task { completed = true; completedMethod() { return true; } }',
			options: [{checkFields: 'always', checkMethods: 'never'}],
			errors: 1,
		},
		{
			name: 'object methods are checked when fields are disabled',
			code: 'const task = {completed() { return true; }};',
			options: [{checkFields: 'never', checkMethods: 'always'}],
			errors: 1,
		},
		{
			name: 'object fields are checked when methods are disabled',
			code: 'const task = {completed: true};',
			options: [{checkFields: 'always', checkMethods: 'never'}],
			errors: 1,
		},
		typescript({
			name: 'async methods returning booleans require prefixes',
			code: 'class Task { async completed(): Promise<boolean> {} }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'async object fields returning booleans require prefixes',
			code: 'const task = {completed: async (): Promise<boolean> => true};',
			options: [{checkFields: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'async object methods returning booleans require prefixes',
			code: 'const task = {async completed(): Promise<boolean> {}};',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'async method signatures returning booleans require prefixes',
			code: 'interface Task { completed(): Promise<boolean>; }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'Promise intersections in method returns require prefixes',
			code: 'interface Task { completed(): Promise<boolean> & {metadata: string}; isReady(): Promise<string> & {metadata: string}; }',
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'mixed inherited callable return types prohibit misleading prefixes',
			code: [
				'interface BooleanResult {(): Promise<boolean | undefined>}',
				'interface StringResult {(): string}',
				'interface Predicate extends BooleanResult, StringResult {}',
				'declare const isReady: Predicate;',
			].join(' '),
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'mixed merged callable return types prohibit misleading prefixes',
			code: [
				'interface BooleanResult {(): Promise<boolean | undefined>}',
				'interface StringResult {(): string}',
				'interface Predicate extends BooleanResult {}',
				'interface Predicate extends StringResult {}',
				'declare const isReady: Predicate;',
			].join(' '),
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'mixed inline callable return types prohibit misleading prefixes',
			code: 'declare const isReady: {(): Promise<boolean | undefined>; (): string};',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'nullable non-boolean async method returns are prohibited',
			code: 'interface Task { isReady(): Promise<string> | undefined; }',
			options: [{checkMethods: 'prohibit'}],
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'nullable non-boolean fields are prohibited',
			code: 'interface Task { isReady: string | undefined; }',
			options: [{checkFields: 'prohibit'}],
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'nullable non-boolean synchronous method returns are prohibited',
			code: 'interface Task { isReady(): string | undefined; }',
			options: [{checkMethods: 'prohibit'}],
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'mixed Promise and non-boolean method returns are prohibited',
			code: 'interface Task { isReady(): Promise<boolean> | string; }',
			options: [{checkMethods: 'prohibit'}],
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'mixed Promise and non-boolean fields are prohibited',
			code: 'interface Task { isReady: Promise<boolean> | string; }',
			options: [{checkFields: 'prohibit'}],
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'constructor fields are checked independently of arguments',
			code: 'class Task { constructor(public completed: boolean) {} }',
			options: [{checkArguments: 'never', checkFields: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'constructor fields and arguments are both checked',
			code: 'class Task { constructor(public completed: boolean) {} }',
			options: [{checkArguments: 'always', checkFields: 'always'}],
			errors: 2,
		}),
		typescript({
			name: 'constructor parameter properties do not get unsafe suggestions',
			code: 'class Task { constructor(public completed: boolean = false) { this.completed = completed; } }',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 0}],
		}),
		typescript({
			name: 'constructor argument prohibition',
			code: 'class Task { constructor(public isReady: string) {} }',
			options: [{checkArguments: 'prohibit', checkFields: 'never'}],
			errors: 1,
		}),
		typescript({
			name: 'constructor field prohibition',
			code: 'class Task { constructor(public isReady: string) {} }',
			options: [{checkArguments: 'never', checkFields: 'prohibit'}],
			errors: 1,
		}),
		{
			name: 'shorthand fields prohibit non-boolean prefixes',
			code: 'const isReady = "yes"; const task = {isReady};',
			options: [{checkVariables: 'never', checkFields: 'prohibit'}],
			errors: 1,
		},
		{
			name: 'shorthand fields are checked when variables are disabled',
			code: 'const completed = true; const task = {completed};',
			options: [{checkVariables: 'never', checkFields: 'always'}],
			errors: 1,
		},
		{
			name: 'shorthand variables and fields are checked independently',
			code: 'const completed = true; const task = {completed};',
			output: 'const isCompleted = true; const task = {completed: isCompleted};',
			options: [{checkVariables: 'always', checkFields: 'always'}],
			errors: 2,
		},
		{
			name: 'shorthand fields report their own non-boolean prefixes',
			code: 'const isReady = "yes"; const task = {isReady};',
			options: [{checkVariables: 'prohibit', checkFields: 'prohibit'}],
			errors: 2,
		},
	],
});

test({
	valid: [
		typescript({
			name: 'mixed overload return types do not require a boolean prefix',
			code: 'interface Task { completed(): boolean; completed(value: string): string; }',
			options: [{checkMethods: 'always'}],
		}),
	],
	invalid: [
		{
			name: 'static and instance methods with the same name are checked independently',
			code: 'class Task { static completed() { return true; } completed() { return true; } }',
			options: [{checkMethods: 'always'}],
			errors: 2,
		},
		{
			name: 'getter and setter pairs report the boolean getter once',
			code: 'const task = {get completed() { return true; }, set completed(value) {}};',
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		},
		{
			name: 'private and public methods with the same name are checked independently',
			code: 'class Task { #completed() { return true; } completed() { return true; } }',
			options: [{checkMethods: 'always'}],
			errors: 2,
		},
		{
			name: 'equivalent public method names are deduplicated',
			code: 'class Task { completed() { return true; } \'completed\'() { return true; } }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		},
		typescript({
			name: 'overloaded method signatures report once',
			code: 'interface Task { completed(): boolean; completed(value: string): boolean; }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'mixed overload return types prohibit misleading prefixes',
			code: 'interface Task { isReady(): boolean; isReady(value: string): string; }',
			options: [{checkMethods: 'prohibit'}],
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			name: 'different method names report independently',
			code: 'interface Task { completed(): boolean; finished(): boolean; }',
			options: [{checkMethods: 'always'}],
			errors: 2,
		}),
		typescript({
			name: 'overloaded method signatures with equivalent public names report once',
			code: 'interface Task { completed(): boolean; [\'completed\'](value: string): boolean; }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'overloaded class methods report once',
			code: 'class Task { completed(): boolean; completed(value: string): boolean; completed(value?: string) { return true; } }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'overloaded class methods use declared return types',
			code: 'class Task { completed(): boolean; completed(value: string): boolean; completed(value?: string) { if (value) { return true; } return false; } }',
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		}),
		typeAware({
			name: 'type-aware unannotated async function declarations require prefixes',
			code: 'async function completed() { return true; }',
			errors: 1,
		}),
		typeAware({
			name: 'type-aware unannotated async arrow functions require prefixes',
			code: 'const completed = async () => true;',
			errors: 1,
		}),
		typescript({
			name: 'merged callable interfaces are resolved together',
			code: 'interface Predicate<T> { value: string; } interface Predicate<T> { (): T; } declare const completed: Predicate<boolean>;',
			errors: 1,
		}),
		typescript({
			name: 'overloaded method signatures in merged interfaces report once',
			code: 'interface Task { completed(): boolean; } interface Task { completed(value: string): boolean; }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'overloaded method signatures in one namespace report once',
			code: 'namespace First { interface Task { completed(): boolean; } interface Task { completed(value: string): boolean; } }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'different interfaces in one namespace report independently',
			code: 'namespace First { interface Task { completed(): boolean; } interface Job { completed(): boolean; } }',
			options: [{checkMethods: 'always'}],
			errors: 2,
		}),
		typescript({
			name: 'different interfaces in one namespace report fields independently',
			code: 'namespace First { interface Task { completed: boolean; } interface Job { completed: boolean; } }',
			options: [{checkFields: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}, {messageId: 'consistent-boolean-name'}],
		}),
		typescript({
			name: 'merged interface fields report once',
			code: 'interface Task { completed: boolean; } interface Task { completed: boolean; }',
			options: [{checkFields: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'same-name type aliases report independently',
			code: 'namespace First { type Task = { completed(): boolean; }; type Task = { completed(value: string): boolean; } }',
			options: [{checkMethods: 'always'}],
			errors: 2,
		}),
		typescript({
			name: 'same-name type aliases report fields independently',
			code: 'namespace First { type Task = { completed: boolean; }; type Task = { completed: boolean; }; }',
			options: [{checkFields: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}, {messageId: 'consistent-boolean-name'}],
		}),
		typescript({
			name: 'overloaded method signatures in namespace-merged interfaces report once',
			code: 'namespace First { export interface Task { completed(): boolean; } } namespace First { export interface Task { completed(value: string): boolean; } }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'overloaded method signatures in dotted namespace-merged interfaces report once',
			code: 'namespace First.Inner { export interface Task { completed(): boolean; } } namespace First.Inner { export interface Task { completed(value: string): boolean; } }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'non-exported interfaces in separate namespaces are checked independently',
			code: 'namespace First { interface Task { completed(): boolean; } } namespace First { interface Task { completed(value: string): boolean; } }',
			options: [{checkMethods: 'always'}],
			errors: 2,
		}),
		typescript({
			name: 'overloaded method signatures in ambient module-merged interfaces report once',
			code: 'declare module \'first\' { interface Task { completed(): boolean; } } declare module \'first\' { interface Task { completed(value: string): boolean; } }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'namespace and ambient module interfaces with the same name are checked independently',
			code: 'namespace first { interface Task { completed(): boolean; } } declare module \'first\' { interface Task { completed(): boolean; } }',
			options: [{checkMethods: 'always'}],
			errors: 2,
		}),
		typescript({
			name: 'distinct ambient module and namespace paths are checked independently',
			code: 'declare module \'first.inner\' { interface Task { completed(): boolean; } } declare module \'first\' { namespace inner { interface Task { completed(): boolean; } } }',
			options: [{checkMethods: 'always'}],
			errors: 2,
		}),
		typescript({
			name: 'global interfaces in separate ambient declarations report once',
			code: 'export {}; declare global { interface Task { completed(): boolean; } } declare global { interface Task { completed(value: string): boolean; } }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'interfaces in separate ambient namespaces report once',
			code: 'declare namespace First { interface Task { completed(): boolean; } } declare namespace First { interface Task { completed(value: string): boolean; } }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'interfaces in separate dotted ambient namespaces report once',
			code: 'declare namespace First.Inner { interface Task { completed(): boolean; } } declare namespace First.Inner { interface Task { completed(value: string): boolean; } }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'interfaces in regular and ambient namespace declarations report once',
			code: 'namespace First { export interface Task { completed(): boolean; } } declare namespace First { interface Task { completed(value: string): boolean; } }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
		typescript({
			name: 'interfaces in separate identifier-named ambient modules report once',
			code: 'declare module First { interface Task { completed(): boolean; } } declare module First { interface Task { completed(value: string): boolean; } }',
			options: [{checkMethods: 'always'}],
			errors: 1,
		}),
	],
});

// Svelte `{#each}` bindings are `Parameter` definitions whose owner is the each-block, not a function.
test.svelte({
	valid: [
		'<script>let items = [];</script>{#each items as item}{item}{/each}',
		'<script>let entries = [];</script>{#each entries as [key, value]}{key}{value}{/each}',
		'<script>let items = [];</script>{#each items as isItem}{isItem}{/each}',
	],
	invalid: [],
});

const nonBooleanPrefixError = {messageId: 'non-boolean-prefix'};
const checkMembersOptions = [{checkMethods: 'always', checkFields: 'always'}];

test({
	valid: [
		'function foo(...items) { const enabled = items; }',
		'var check = async () => true; var check; const value = check;',
		'let count = 1; const isBar = (count += 1);',
		'async function foo() { const isFoo = await bar; }',
		typescript('const isFoo = bar!;'),
		// `null` is a placeholder before a boolean is assigned, like `undefined`
		'let isReady = null; isReady = true;',
		'const {value} = object; const isValue = value;',
		'let isFirst = isSecond; let isSecond = isFirst;',
		{
			code: 'const object = {isFoo};',
			options: [{checkFields: 'always'}],
		},
		typeAware('declare function load(): Promise<boolean | undefined>; type Value = ReturnType<typeof load>; declare const value: Value;'),
		typeAware('declare function load(): Promise<boolean> | undefined; type Value = ReturnType<typeof load>; async function isLoad(): Value { return value; }'),
		typeAware('declare function load(): Promise<boolean | undefined>; type Inner = ReturnType<typeof load>; type Value<T> = Inner; declare const value: Value<string>;'),
		typescript('interface Loader { (): Promise<boolean>; name: string } declare function load(): Loader; const value = load();'),
		typescript({
			code: 'interface Loader extends Loader {} interface Holder { check(): Loader }',
			options: [{checkMethods: 'always'}],
		}),
		typescript('type Base = { (): number }; interface Loader extends Base {} declare function load(): Loader; const value = load();'),
		typescript('type Base = { () }; interface Loader extends Base {} declare function load(): Loader; const value = load();'),
		typescript('type Generic<T> = () => T; type Base = Generic; interface Loader extends Base {} declare function load(): Loader; const value = load();'),
		typescript('type Base = (() => Promise<boolean>) & {name: string}; interface Loader extends Base {} declare function load(): Loader; const value = load();'),
		typescript('namespace ns { export interface Base {} } interface Inner extends ns.Base { (): Promise<boolean> } type Alias = Inner; interface Loader extends Alias {} declare function load(): Loader; const value = load();'),
		typescript('type Self = Self; interface Loader extends Self {} declare function load(): Loader; const value = load();'),
		typescript({
			code: 'type Self = Self; interface Holder { check(): Self }',
			options: [{checkMethods: 'always'}],
		}),
		typescript('interface Generic<T> { (): Promise<T> } interface Loader extends Generic {} declare function load(): Loader; const value = load();'),
		typescript('interface Loader { (): Loader } declare function load(): Loader; const value = load();'),
		typescript('declare const value: () => Missing;'),
		typescript({
			code: 'type Box<T> = T; interface Holder { check(): Box }',
			options: [{checkMethods: 'always'}],
		}),
		typescript('type Box<T> = () => T; declare function load(): Box<boolean>; const value = load();'),
		typescript('declare function load(): (() => Promise<boolean>) & (() => Promise<boolean>); const value = load();'),
		typescript('type Box<T> = T; declare const box: Box; const value = box;'),
		typescript('type Box<T> = T; declare const isValue: Box;'),
		typescript('interface Loader extends Loader {} declare const value: Loader;'),
		typescript('namespace ns { export interface Base {} } interface Loader extends ns.Base { (): boolean } declare const isValue: Loader;'),
		typescript('type Self<T> = Self<T>; async function load(): Self<boolean> { return value; }'),
		typescript('interface Loader { name: string } async function load(): Loader { return value; }'),
		typescript('type Box<T> = T; async function load(): Box { return value; }'),
		typescript('async function load(): (() => Promise<boolean>) & (() => Promise<boolean>) { return value; }'),
		typescript('async function load(): {} { return value; }'),
		typescript('function isCheck(): {}; function isCheck(value: string): {}; function isCheck(value?: string): any {}'),
		typescript('type Callback<A = B, B = A> = () => A; declare const isValue: Callback;'),
		typescript({
			code: 'class Foo { constructor(public isFoo: string, isFoo: string) {} }',
			options: [{checkFields: 'always'}],
		}),
		typescript({
			code: 'class Foo { enabled: string = !value; }',
			options: [{checkFields: 'always'}],
		}),
		typescript('type Base<T> = T; interface Loader extends Base<() => Promise<boolean>> {} declare function load(): Loader; const value = load();'),
		typescript('type Base = string; interface Loader extends Base {} declare function load(): Loader; const value = load();'),
		'const isFoo = undeclared.value;',
	],
	invalid: [
		{
			code: 'const isFoo = new Foo();',
			errors: [nonBooleanPrefixError],
		},
		// An outer type parameter with the same name as the alias type parameter is still resolved through the type argument
		typescript({
			code: 'type Box<T> = T; type Callback<B> = () => Box<B>; function foo<B>() { let isValue: Callback<B[]>; }',
			errors: [nonBooleanPrefixError],
		}),
		typescript({
			code: 'declare const isValue: ((() => boolean) & {name: string}) | string;',
			errors: [nonBooleanPrefixError],
		}),
		typescript({
			code: 'function isCheck(): (() => boolean) & {name: string} { return value; }',
			errors: [nonBooleanPrefixError],
		}),
		typescript({
			code: 'async function isLoad(): { (): boolean } { return value; }',
			errors: [nonBooleanPrefixError],
		}),
		{
			code: 'const isOpenRef = 1;',
			errors: [nonBooleanPrefixError],
		},
		{
			code: 'let isReady = null; isReady = 1;',
			errors: [nonBooleanPrefixError],
		},
		{
			code: 'function outer() { function check() {} function check() {} function isCheck() { return check; } }',
			errors: [nonBooleanPrefixError],
		},
		typescript({
			code: 'type Both = {first: 1} & {second: 2}; interface Holder { isCheck(): Both; isProperty: Both }',
			options: checkMembersOptions,
			errors: [nonBooleanPrefixError, nonBooleanPrefixError],
		}),
		typescript({
			code: 'interface Foo { isFoo(): string; isFoo(value: string): string }',
			options: [{checkMethods: 'always'}],
			errors: [nonBooleanPrefixError],
		}),
		typeAware({
			code: 'async function isLoad() { return Math.random() > 0.5 ? \'a\' : undefined; }',
			errors: [nonBooleanPrefixError],
		}),
	],
});

test.snapshot({
	valid: [],
	invalid: [
		typescript('function isValid(value: string): Promise<boolean>; function isValid(value: number): Promise<boolean>; async function isValid(value: any) { return true; } const check = isValid;'),
		'function outer() { function check() { return true; } function check() { return false; } }',
		typescript('function useFlag(value: string): boolean; function useFlag(value: number): boolean; function useFlag(value: any) { return true; }'),
		typescript('type Base = () => Promise<boolean>; interface Loader extends Base {} declare const value: Loader;'),
	],
});

test({
	valid: [
		typescript('type Id<T> = T; type Loop<T> = Id<Loop<T>>; function f(g: Loop<boolean>, isReady: Loop<string>) {}'),
		typescript('type Id<T> = T; type First<T> = Id<Second<T>>; type Second<T> = Id<First<T>>; function f(g: First<boolean>, isReady: First<string>) {}'),
		typescript('interface First<T> extends Second<T> {} interface Second<T> extends First<T> {} function f(g: First<boolean>, isReady: First<string>) {}'),
	],
	invalid: [
		typescript({
			code: 'type Id<T> = T; type Value<T> = Id<Id<T>>; function f(completed: Value<boolean>, isReady: Value<string>) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			code: 'interface First<T> extends Second<T> {} interface Second<T> extends First<T> {(): T} function f(completed: First<boolean>, isReady: First<string>) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			code: 'interface First<T> extends Second<T> {} interface Second<T> extends First<T> {(): Promise<T>} function f(completed: First<boolean>, isReady: First<string>) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'non-boolean-prefix'}],
		}),
	],
});

test({
	valid: [],
	invalid: [
		typescript({
			code: 'interface Predicate {(): boolean} interface Alias extends Predicate {} { interface Predicate extends Alias {} function f(completed: Predicate) {} }',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			code: 'interface Predicate {(): string} interface Alias extends Predicate {} { interface Predicate extends Alias {} function f(isReady: Predicate) {} }',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			code: 'interface Predicate {(): Promise<boolean>} interface Alias extends Predicate {} { interface Predicate extends Alias {} function f(completed: Predicate) {} }',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
	],
});

test({
	valid: [],
	invalid: [
		typescript({
			code: 'type Predicate = () => boolean; type Alias = Predicate; { type Predicate = Alias; type Derived = Predicate; interface Callable extends Derived {} function f(completed: Callable) {} }',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			code: 'type Predicate = () => string; type Alias = Predicate; { type Predicate = Alias; type Derived = Predicate; interface Callable extends Derived {} function f(isReady: Callable) {} }',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typescript({
			code: 'type Predicate = () => Promise<boolean>; type Alias = Predicate; { type Predicate = Alias; type Derived = Predicate; interface Callable extends Derived {} function f(completed: Callable) {} }',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
	],
});

test({
	valid: [
		typescript('type Value = Value; async function completed(): Value & {} { throw new Error(); }'),
		typescript('type First = Second; type Second = First; function f(completed: () => First & {}) {}'),
	],
	invalid: [
		typescript({
			code: 'interface Base {(): boolean} interface First extends Base {} interface Second extends Base {} interface Predicate extends First, Second {} function f(completed: Predicate) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			code: 'type Value = Promise<boolean>; function f(completed: {(): Value & {}; (value: string): Value & {}}) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			code: 'type Value = Promise<boolean>; type Alias = Value; { type Value = Alias; async function completed(): Value & {} { throw new Error(); } }',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			code: 'type Value = Promise<boolean>; type Alias = Value; { type Value = Alias; function f(completed: () => Value & {}) {} }',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			code: 'type Value = Promise<boolean>; type Alias = Value; { type Value = Alias; function f(completed: {(): Value & {}}) {} }',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
	],
});

test({
	valid: [],
	invalid: [
		typescript({
			code: 'type Id<T> = T; async function completed(): Id<Id<Promise<boolean>>> & {} { throw new Error(); }',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typescript({
			code: 'type Id<T> = T; function f(completed: () => Id<Id<Promise<boolean>>> & {}) {}',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
	],
});

for (const parserCase of [typescript, typeAware]) {
	test({
		valid: [parserCase({
			code: [
				'class Task { get valid(): Promise<boolean> { return Promise.resolve(true); } }',
				'const task = {get valid(): PromiseLike<boolean> { return Promise.resolve(true); }};',
				'interface TaskView { get valid(): Promise<boolean>; get available(): boolean | undefined; }',
			].join(' '),
			options: [{checkMethods: 'always'}],
		})],
		invalid: [parserCase({
			code: [
				'class Task { get isValid(): Promise<boolean> { return Promise.resolve(true); } }',
				'const task = {get isValid(): PromiseLike<boolean> { return Promise.resolve(true); }};',
				'interface TaskView { get isValid(): Promise<boolean>; }',
			].join(' '),
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'non-boolean-prefix'}, {messageId: 'non-boolean-prefix'}, {messageId: 'non-boolean-prefix'}],
		})],
	});

	test({
		valid: [
			'function isValid(): Promise<boolean> {}',
			'const isValid = (): boolean | Promise<boolean> => {}',
			'function isValid(): Promise<boolean> { return Promise.resolve(true); }',
			'const isValid = (): boolean | Promise<boolean> => Promise.resolve(true);',
			'const isValid = function (): PromiseLike<boolean> { return Promise.resolve(true); };',
			'type MaybePromise<T> = T | Promise<T>; function isValid(): MaybePromise<boolean> { return true; }',
			'declare function isValid(): Promise<boolean>;',
			'function isValid(value: string): boolean; function isValid(value: number): Promise<boolean>; function isValid(value: unknown): boolean | Promise<boolean> { return true; }',
			'function isValid(): Promise<boolean> { return Promise.resolve(true); } const isAvailable = isValid;',
			'const isValid = (): Promise<boolean> => Promise.resolve(true); const isAvailable = isValid;',
			'function isValid(): Promise<boolean | undefined> { return Promise.resolve(undefined); }',
			'function valid(): Promise<boolean | undefined> { return Promise.resolve(undefined); }',
			'function isValid(): Promise<boolean> | undefined { return undefined; }',
			'function valid(): Promise<boolean> | undefined { return undefined; }',
			'function valid(): boolean | Promise<boolean> | undefined { return true; }',
			'function isValid(): boolean | Promise<boolean> | undefined { return true; }',
			'const predicate: () => Promise<boolean> | string = (): Promise<boolean> => Promise.resolve(true); const available = predicate;',
			'const predicate: (() => Promise<boolean>) | string = (): Promise<boolean> => Promise.resolve(true); const available = predicate;',
			'const predicate: () => Promise<boolean> | undefined = (): Promise<boolean> => Promise.resolve(true); const available = predicate;',
			'function isValid(): boolean | undefined { return true; }',
			'function valid(): boolean | undefined { return undefined; }',
			'type Result<T> = T extends string ? Promise<string> : Promise<boolean>; function isValid<T>(): Result<T> { throw new Error(); }',
			'type Result<T> = T extends string ? Promise<string> : Promise<boolean>; function valid<T>(): Result<T> { throw new Error(); }',
			{
				code: 'class Task { isValid(): Promise<boolean> { return Promise.resolve(true); } } const task = {isValid(): boolean | Promise<boolean> { return true; }};',
				options: [{checkMethods: 'always'}],
			},
			{
				code: 'class Task { isValid = (): Promise<boolean> => Promise.resolve(true); } const task = {isValid: (): PromiseLike<boolean> => Promise.resolve(true)};',
				options: [{checkFields: 'always'}],
			},
			{
				code: [
					'class Task {',
					'valid(): boolean | Promise<boolean> | undefined { return true; }',
					'available = (): boolean | Promise<boolean> | undefined => true;',
					'}',
				].join(' '),
				options: [{checkMethods: 'always', checkFields: 'always'}],
			},
		].map(testCase => parserCase(testCase)),
		invalid: [
			'function valid(): Promise<boolean> { return Promise.resolve(true); }',
			'const valid = (): boolean | Promise<boolean> => Promise.resolve(true);',
			'const valid = function (): PromiseLike<boolean> { return Promise.resolve(true); };',
			'type MaybePromise<T> = T | Promise<T>; function valid(): MaybePromise<boolean> { return true; }',
			'declare function valid(): Promise<boolean>;',
			'function valid(value: string): boolean; function valid(value: number): Promise<boolean>; function valid(value: unknown): boolean | Promise<boolean> { return true; }',
			'function isValid(): Promise<boolean> { return Promise.resolve(true); } const available = isValid;',
			'const isValid = (): Promise<boolean> => Promise.resolve(true); const available = isValid;',
			'function valid(): boolean | undefined { return true; }',
		].map(code => parserCase({code, errors: [{messageId: 'consistent-boolean-name', suggestions: 12}]})),
	});

	test({
		valid: [],
		invalid: [
			'function isValid(): Promise<string> { return Promise.resolve("yes"); }',
			'const isValid = (): boolean | Promise<string> => true;',
			'function isValid(): string | Promise<boolean> { return "yes"; }',
			'function isValid(): Promise<() => boolean> { return Promise.resolve(() => true); }',
			'function isValid(): () => boolean | Promise<boolean> { return () => true; }',
			'function valid(): boolean | string { return true; } const isValid = valid;',
			'const predicate: () => Promise<boolean> | string = (): Promise<boolean> => Promise.resolve(true); const isValid = predicate;',
			'const predicate: () => Promise<boolean> | string = async (): Promise<boolean> => true; const isValid = predicate;',
			'const predicate: (() => Promise<boolean>) | string = (): Promise<boolean> => Promise.resolve(true); const isValid = predicate;',
			'type Predicate = () => Promise<boolean>; interface Callback extends Predicate {} function isValid(): Callback { return () => Promise.resolve(true); }',
			'function* isValid(): Generator<boolean> { yield true; }',
			'const isValid: Promise<boolean> = Promise.resolve(true);',
		].map(code => parserCase({code, errors: [{messageId: 'non-boolean-prefix'}]})),
	});

	test({
		valid: [],
		invalid: [
			{
				code: 'class Task { valid(): Promise<boolean> { return Promise.resolve(true); } } const task = {valid(): boolean | Promise<boolean> { return true; }};',
				options: [{checkMethods: 'always'}],
			},
			{
				code: 'class Task { valid = (): Promise<boolean> => Promise.resolve(true); } const task = {valid: (): PromiseLike<boolean> => Promise.resolve(true)};',
				options: [{checkFields: 'always'}],
			},
		].map(testCase => parserCase({...testCase, errors: [{messageId: 'consistent-boolean-name'}, {messageId: 'consistent-boolean-name'}]})),
	});

	test({
		valid: [parserCase({
			code: 'class Task { isValid(): Promise<boolean>; isValid(value: string): boolean; isValid(value?: string): boolean | Promise<boolean> { return true; } }',
			options: [{checkMethods: 'always'}],
		})],
		invalid: [parserCase({
			code: 'class Task { valid(): Promise<boolean>; valid(value: string): boolean; valid(value?: string): boolean | Promise<boolean> { return true; } }',
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		})],
	});
}

test({
	valid: [
		typescript('function valid() { return Promise.resolve(true); }'),
		typeAware('function isValid() { return Promise.resolve(true); }'),
		typeAware('const isValid = () => Promise.resolve(true);'),
		typeAware('function isValid() { return Math.random() > 0.5 ? Promise.resolve(true) : undefined; }'),
		typeAware('function valid() { return Math.random() > 0.5 ? Promise.resolve(true) : undefined; }'),
		typeAware('function isValid() { return Math.random() > 0.5 ? Promise.resolve(true) : false; }'),
	],
	invalid: [
		typeAware({code: 'function valid<T extends boolean>(value: T): T { return value; }', errors: [{messageId: 'consistent-boolean-name', suggestions: 12}]}),
		typeAware({code: 'function isValid<T extends string>(value: T): T { return value; }', errors: [{messageId: 'non-boolean-prefix'}]}),
		typeAware({code: 'function valid<T extends boolean>(value: T): T | false { return value; }', errors: [{messageId: 'consistent-boolean-name', suggestions: 12}]}),
		typeAware({code: 'function isValid<T extends string>(value: T): T | boolean { return value; }', errors: [{messageId: 'non-boolean-prefix'}]}),
		typeAware({code: 'function valid<T extends boolean>(value: T): T | undefined { return value; }', errors: [{messageId: 'consistent-boolean-name', suggestions: 12}]}),
		typeAware({code: 'function isValid<T extends string>(value: T): T | undefined { return value; }', errors: [{messageId: 'non-boolean-prefix'}]}),
		typeAware({code: 'namespace Flags { export type Ready = false; } function valid(): Flags.Ready { throw new Error(); }', errors: [{messageId: 'consistent-boolean-name', suggestions: 12}]}),
		typeAware({
			code: 'class Task { get isValid() { return Promise.resolve(true); } }',
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({code: 'function valid() { return Promise.resolve(true); }', errors: [{messageId: 'consistent-boolean-name', suggestions: 12}]}),
		typeAware({code: 'const valid = () => Promise.resolve(true);', errors: [{messageId: 'consistent-boolean-name', suggestions: 12}]}),
		typeAware({code: 'function valid() { return Math.random() > 0.5 ? Promise.resolve(true) : false; }', errors: [{messageId: 'consistent-boolean-name', suggestions: 12}]}),
	],
});

test({
	valid: [
		typeAware('interface Pending extends PromiseLike<boolean> {} function isValid(): Pending { throw new Error(); }'),
		typeAware('interface Pending<T> extends PromiseLike<T> {} function isValid(): Pending<boolean> { throw new Error(); }'),
		typeAware('interface Pending extends PromiseLike<boolean> {} function valid(): Pending | undefined { return undefined; }'),
		typeAware('const isValid = (() => Promise.resolve(true)) as () => Promise<boolean>;'),
		typeAware('const isValid = (() => Promise.resolve(true)) satisfies () => Promise<boolean>;'),
		typeAware('const isValid = (() => Promise.resolve(true)) satisfies () => Promise<boolean | string>;'),
		typeAware('const isValid = ((): Promise<boolean> => Promise.resolve(true))!;'),
		typeAware('const isValid = ((): Promise<boolean | undefined> => Promise.resolve(undefined))!;'),
	],
	invalid: [
		typeAware({
			code: 'interface Pending extends PromiseLike<boolean> {} function valid(): Pending { throw new Error(); }',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			code: 'interface Pending extends PromiseLike<boolean> {} class Task { valid(): Pending { throw new Error(); } }',
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		}),
		typeAware({
			code: 'interface Pending extends PromiseLike<string> {} function isValid(): Pending { throw new Error(); }',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'const isValid = (() => Promise.resolve(true)) as () => Promise<boolean | string>;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'function isValid(): Promise<boolean> { return Promise.resolve(true); } const isResult = isValid();',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'declare function computed<T>(getter: () => T): {value: T}; const isReady = computed((): Promise<boolean> => Promise.resolve(true));',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'declare function computed<T>(getter: () => T): {value: T}; const isReady = computed(() => Promise.resolve(true));',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
	],
});

test.snapshot({
	valid: [],
	invalid: [
		typescript('function valid(): Promise<boolean> { return Promise.resolve(true); } valid();'),
		typescript('const valid = (): boolean | Promise<boolean> => Promise.resolve(true); valid();'),
		typescript('const isValid = (): Promise<boolean> => Promise.resolve(true); const available = isValid; available();'),
		typeAware('const isValid = () => Promise.resolve(true); const available = isValid; available();'),
	],
});

test({
	valid: [
		typeAware('const isValid = () => Promise.resolve(true); const isAvailable = isValid; const isReady = isAvailable;'),
		typeAware('const isValid = (() => Promise.resolve(true)) as () => Promise<boolean>; const isAvailable = isValid;'),
		typeAware('const isValid = (() => Promise.resolve(true)) satisfies () => Promise<boolean>; const isAvailable = isValid;'),
		typeAware('const isValid = ((): Promise<boolean> => Promise.resolve(true))!; const isAvailable = isValid;'),
		typeAware('const predicate = (() => Promise.resolve(true)) as () => Promise<boolean | undefined>; const isAvailable = predicate;'),
		typeAware('declare const task: {predicate: () => Promise<boolean>}; const isValid = task.predicate; const isAvailable = isValid;'),
		typeAware('declare function create(): () => Promise<boolean>; const isValid = create(); const isAvailable = isValid;'),
		typeAware('function predicate<T extends boolean>(value: T): Promise<T> { return Promise.resolve(value); } const available = predicate;'),
		typeAware('function run(value: boolean | string) { if (typeof value === "boolean") { const isAvailable = value; } }'),
		typeAware('declare function load(): boolean | string; const value = load(); if (typeof value === "boolean") { const isAvailable = value; }'),
	],
	invalid: [
		typeAware({
			code: 'const valid = (() => Promise.resolve(true)) as () => Promise<boolean>;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			code: 'const valid = (() => Promise.resolve(true)) satisfies () => Promise<boolean>;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			code: 'const valid = ((): Promise<boolean> => Promise.resolve(true))!;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			code: 'const isValid = (() => Promise.resolve(true)) as () => Promise<boolean>; const available = isValid;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			code: 'const predicate: (() => Promise<boolean>) | string = () => Promise.resolve(true); const available = predicate; const isReady = available;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'const isValid = () => Promise.resolve(true); const isAvailable = isValid; const ready = isAvailable;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			code: 'let predicate = () => Promise.resolve(true); predicate = () => Promise.resolve("yes"); const isReady = predicate;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
	],
});

test.snapshot({
	valid: [],
	invalid: [typeAware('const isValid = (() => Promise.resolve(true)) as () => Promise<boolean>; const available = isValid; available();')],
});

test({
	valid: [
		typeAware({
			code: 'interface Pending extends PromiseLike<boolean> {} interface Task { isReady(): Pending; }',
			options: [{checkMethods: 'always'}],
		}),
		typeAware({
			code: 'interface Pending extends PromiseLike<boolean> {} type Task = {isReady(): Pending};',
			options: [{checkMethods: 'always'}],
		}),
		typeAware({
			code: 'interface Pending extends PromiseLike<boolean> {} interface Task { ready(): Pending | undefined; isReady(): Pending | undefined; }',
			options: [{checkMethods: 'always'}],
		}),
	],
	invalid: [
		typeAware({
			code: 'interface Pending extends PromiseLike<boolean> {} interface Task { ready(): Pending; }',
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		}),
		typeAware({
			code: 'interface Pending extends PromiseLike<boolean> {} type Task = {ready(): Pending};',
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name'}],
		}),
		typeAware({
			code: 'interface Pending extends PromiseLike<string> {} interface Task { isReady(): Pending; }',
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
	],
});

test({
	valid: [typeAware({
		code: 'const task = {get ready() { return () => true; }}; class Task { get ready() { return () => true; } }',
		options: [{checkMethods: 'always'}],
	})],
	invalid: [typeAware({
		code: 'const task = {get isReady() { return () => true; }}; class Task { get isReady() { return () => true; } }',
		options: [{checkMethods: 'always'}],
		errors: [{messageId: 'non-boolean-prefix'}, {messageId: 'non-boolean-prefix'}],
	})],
});

for (const parserCase of [typescript, typeAware]) {
	test({
		valid: [
			'function isReady(): boolean | Promise<boolean> | undefined { return true; } const ready = isReady;',
			'const isReady = (): boolean | Promise<boolean> | undefined => true; const ready = isReady;',
		].map(code => parserCase(code)),
		invalid: [
			'function isReady(): boolean | Promise<boolean> { return true; } const ready = isReady;',
			'const isReady = (): boolean | Promise<boolean> => true; const ready = isReady;',
		].map(code => parserCase({code, errors: [{messageId: 'consistent-boolean-name', suggestions: 12}]})),
	});
}

test({
	valid: [
		'function isGetValue(): boolean { return true; }',
		'const isGetValue = (): boolean => true;',
	].map(code => typeAware(`declare function computed<T>(getter: () => T): {value: T}; ${code} const isReady = computed(isGetValue);`)),
	invalid: [
		'function isGetValue(): boolean | Promise<boolean> { return true; }',
		'const isGetValue = (): boolean | Promise<boolean> => true;',
	].map(code => typeAware({
		code: `declare function computed<T>(getter: () => T): {value: T}; ${code} const isReady = computed(isGetValue);`,
		errors: [{messageId: 'non-boolean-prefix', data: {name: 'isReady', prefix: 'is'}}],
	})),
});

test({
	valid: [
		typescript('declare function computed<T>(getter: () => T): {value: T}; const isReady: {value: boolean} = computed((): boolean => true);'),
		...[
			'function isGetValue(): boolean { return true; }',
			'const isGetValue = (): boolean => true;',
			'const isGetValue: () => boolean = () => true;',
			'function isGetValue(value?: string): boolean; function isGetValue(value: number): boolean; function isGetValue(value?: string | number): boolean | string { return true; }',
		].flatMap(code => {
			const computedCode = `declare function computed<T>(getter: () => T): {value: T}; ${code} const isReady: {value: boolean} = computed(isGetValue);`;
			return [typescript, typeAware].map(parserCase => parserCase(computedCode));
		}),
	],
	invalid: [
		...[
			'function isGetValue(): boolean | Promise<boolean> { return true; }',
			'const isGetValue = (): boolean | Promise<boolean> => true;',
			'const isGetValue: () => boolean | Promise<boolean> = () => true;',
		].map(code => typescript({
			code: `declare function computed<T>(getter: () => T): {value: T}; ${code} const isReady: {value: boolean | Promise<boolean>} = computed(isGetValue);`,
			errors: [{messageId: 'non-boolean-prefix', data: {name: 'isReady', prefix: 'is'}}],
		})),
		typeAware({
			code: [
				'declare function computed<T>(getter: () => T): {value: T};',
				'const isGetValue: () => boolean | Promise<boolean> = () => true;',
				'const isReady: {value: boolean | Promise<boolean>} = computed(isGetValue);',
			].join(' '),
			errors: [{messageId: 'non-boolean-prefix', data: {name: 'isReady', prefix: 'is'}}],
		}),
	],
});

test({
	valid: [
		typeAware('declare const task: {ready(value: string): boolean; ready(value: number): Promise<boolean>}; const isReady = task.ready;'),
		typeAware('const isReady = (() => Promise.resolve(true)) as (() => boolean) & (() => Promise<boolean>);'),
		typeAware('declare function create(): () => boolean; const isReady = create();'),
	],
	invalid: [
		typeAware({
			code: 'declare const task: {ready(value: string): boolean; ready(value: number): Promise<boolean>}; const ready = task.ready;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			code: 'const ready = (() => Promise.resolve(true)) as (() => boolean) & (() => Promise<boolean>);',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			code: 'declare const task: {ready(value: string): string; ready(value: number): Promise<boolean>}; const isReady = task.ready;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'declare function create(): () => boolean; const ready = create();',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			code: 'function ready<T extends boolean>(value: T) { const isResult = value; return isResult; }',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
	],
});

for (const parserCase of [typescript, typeAware]) {
	test({
		valid: [
			'class Task { ready: (() => Promise<boolean>) | undefined = (): Promise<boolean> => Promise.resolve(true); }',
			'class Task { ready: () => Promise<boolean | undefined> = (): Promise<boolean> => Promise.resolve(true); }',
			'class Task { isReady: () => Promise<boolean | undefined> = (): Promise<boolean> => Promise.resolve(true); }',
			'class Task { ready: unknown = (): Promise<boolean> => Promise.resolve(true); }',
			'class Task { isReady: unknown = (): Promise<string> => Promise.resolve("yes"); }',
		].map(code => parserCase({code, options: [{checkFields: 'always'}]})),
		invalid: [
			parserCase({
				code: 'class Task { ready: () => Promise<boolean> = (): Promise<boolean> => Promise.resolve(true); }',
				options: [{checkFields: 'always'}],
				errors: [{messageId: 'consistent-boolean-name'}],
			}),
			parserCase({
				code: 'class Task { isReady: () => Promise<boolean | string> = (): Promise<boolean> => Promise.resolve(true); }',
				options: [{checkFields: 'always'}],
				errors: [{messageId: 'non-boolean-prefix'}],
			}),
		],
	});
}

test({
	valid: [
		typeAware({
			code: [
				'interface Pending extends PromiseLike<boolean> {metadata: string}',
				'function isReady(): Pending { throw new Error(); }',
				'interface Task { isReady(): Pending; }',
			].join(' '),
			options: [{checkMethods: 'always'}],
		}),
		typeAware({
			code: [
				'interface Pending extends PromiseLike<boolean | undefined> {metadata: string}',
				'function ready(): Pending { throw new Error(); }',
				'function isReady(): Pending { throw new Error(); }',
				'interface Task { ready(): Pending; isReady(): Pending; }',
			].join(' '),
			options: [{checkMethods: 'always'}],
		}),
	],
	invalid: [
		typeAware({
			code: [
				'interface Pending extends PromiseLike<boolean> {metadata: string}',
				'function ready(): Pending { throw new Error(); }',
				'interface Task { ready(): Pending; }',
			].join(' '),
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'consistent-boolean-name'}],
		}),
		typeAware({
			code: [
				'interface Pending extends PromiseLike<string> {metadata: string}',
				'function isReady(): Pending { throw new Error(); }',
				'interface Task { isReady(): Pending; }',
			].join(' '),
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'non-boolean-prefix'}, {messageId: 'non-boolean-prefix'}],
		}),
	],
});

test({
	valid: [
		typeAware('let isReady = () => Promise.resolve(true); let isLater = isReady; isReady = isLater;'),
		typeAware('function isReady() { return Promise.resolve(true); } const isLater = isReady; isReady = isLater;'),
	],
	invalid: [
		'let ready = () => Promise.resolve(true); let later = ready; ready = later;',
		'function ready() { return Promise.resolve(true); } const later = ready; ready = later;',
	].map(code => typeAware({
		code,
		errors: [{messageId: 'consistent-boolean-name', suggestions: 12}, {messageId: 'consistent-boolean-name', suggestions: 12}],
	})),
});

test({
	valid: [],
	invalid: [invalidBooleanPrefix([
		'let predicate = () => Promise.resolve(true);',
		'let alternate = predicate;',
		'predicate = alternate;',
		'alternate = () => Promise.resolve("yes");',
		'const isReady = predicate;',
	].join(' '))],
});

test({
	valid: [typeAware('declare const task: {isReady: () => Promise<boolean>}; const {isReady: predicate} = task; const isReady = predicate;')],
	invalid: [
		typeAware({
			code: 'declare const task: {isReady: () => Promise<boolean>}; const {isReady: predicate} = task; const ready = predicate;',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			code: 'declare const task: {isReady: () => Promise<string>}; const {isReady: predicate} = task; const isReady = predicate;',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
	],
});

test({
	valid: [
		typeAware('const useIsReady = (() => Promise.resolve(true)) as () => Promise<boolean>;'),
		typeAware('const useIsReady = (() => Promise.resolve(true)) satisfies () => Promise<boolean>;'),
		typeAware('declare function createHook(): () => Promise<boolean>; const useIsReady = createHook(); const useIsAvailable = useIsReady;'),
	],
	invalid: [typeAware({
		code: 'const useIsReady = (() => Promise.resolve("yes")) as () => Promise<string>;',
		errors: [{messageId: 'non-boolean-prefix', data: {name: 'isReady', prefix: 'is'}}],
	})],
});

test.snapshot({
	valid: [],
	invalid: [typeAware('const useReady = (() => Promise.resolve(true)) as () => Promise<boolean>; useReady();')],
});

test({
	valid: [
		typeAware('function run({predicate}: {predicate: () => Promise<boolean>}) { const isReady = predicate; }'),
		typeAware('function run({ready, isReady}: {ready: () => Promise<boolean>; isReady: () => Promise<string>}) {}'),
	],
	invalid: [
		typeAware({
			code: 'function run({predicate}: {predicate: () => Promise<boolean>}) { const ready = predicate; }',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			code: 'function run([predicate]: [() => Promise<boolean>]) { const ready = predicate; }',
			errors: [{messageId: 'consistent-boolean-name', suggestions: 12}],
		}),
		typeAware({
			code: 'function run({predicate}: {predicate: () => Promise<string>}) { const isReady = predicate; }',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
		typeAware({
			code: 'function run([predicate]: [() => Promise<string>]) { const isReady = predicate; }',
			errors: [{messageId: 'non-boolean-prefix'}],
		}),
	],
});

test({
	valid: [
		typescript('const isReady = (): Promise<boolean> => Promise.resolve(true); const useIsReady = isReady;'),
		typescript('function isReady(): PromiseLike<boolean> { return Promise.resolve(true); } const useIsReady = isReady;'),
	],
	invalid: [typescript({
		code: 'const isReady = (): Promise<boolean> => Promise.resolve(true); const useReady = isReady; useReady();',
		options: [onlyIsPrefixOptions],
		errors: [{
			messageId: 'consistent-boolean-name',
			data: {name: 'ready', prefixes: '`is`'},
			suggestions: [{
				messageId: 'rename',
				data: {replacement: 'useIsReady'},
				output: 'const isReady = (): Promise<boolean> => Promise.resolve(true); const useIsReady = isReady; useIsReady();',
			}],
		}],
	})],
});

// Documentation edits follow each suggestion's prefix, including custom prefixes.
test({
	valid: [],
	invalid: [{
		code: '/** @param {boolean} value Keep value here. */ function run(value) { consume(value); }',
		options: [{
			...onlyIsPrefixOptions,
			checkFunctions: 'never',
			prefixes: {
				...onlyIsPrefixOptions.prefixes, is: false, can: true, accepts: true,
			},
		}],
		errors: [{
			messageId: 'consistent-boolean-name',
			suggestions: [
				{
					messageId: 'rename',
					data: {replacement: 'canValue'},
					output: '/** @param {boolean} canValue Keep value here. */ function run(canValue) { consume(canValue); }',
				},
				{
					messageId: 'rename',
					data: {replacement: 'acceptsValue'},
					output: '/** @param {boolean} acceptsValue Keep value here. */ function run(acceptsValue) { consume(acceptsValue); }',
				},
			],
		}],
	}],
});

// Parameter suggestions preserve public exports and unrelated shadowed bindings.
for (const [code, output] of [
	[
		'/** @param {boolean} value */ export default function run(value) { consume(value); }',
		'/** @param {boolean} isValue */ export default function run(isValue) { consume(isValue); }',
	],
	[
		'/** @param {boolean} value */ function run(value) { function child(value) { consume(value); } consume(value); }',
		'/** @param {boolean} isValue */ function run(isValue) { function child(value) { consume(value); } consume(isValue); }',
	],
	[
		'/** @param {boolean} value */ function run(value) { return <Child value={value} />; }',
		'/** @param {boolean} isValue */ function run(isValue) { return <Child value={isValue} />; }',
	],
]) {
	test({
		valid: [],
		invalid: [{
			code,
			languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
			options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{messageId: 'rename', data: {replacement: 'isValue'}, output}],
			}],
		}],
	});
}

test({
	valid: [],
	invalid: [
		{
			code: '/** @type {boolean} */ const Flag = source; const element = <Flag />;',
			languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
			errors: [{messageId: 'consistent-boolean-name', suggestions: []}],
		},
		typescript({
			code: '/** @param {unknown} [value] */ function run(value /* keep */ ?: boolean) { consume(value); }',
			options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'isValue'},
					output: '/** @param {unknown} [isValue] */ function run(isValue /* keep */ ?: boolean) { consume(isValue); }',
				}],
			}],
		}),
	],
});

test({
	valid: [],
	invalid: [{
		code: '/** @param {boolean} first\n * @arg {boolean} second */ function run(first, second) { consume({first, second}); }',
		options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
		errors: [
			{
				messageId: 'consistent-boolean-name',
				data: {name: 'first', prefixes: '`is`'},
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'isFirst'},
					output: '/** @param {boolean} isFirst\n * @arg {boolean} second */ function run(isFirst, second) { consume({first: isFirst, second}); }',
				}],
			},
			{
				messageId: 'consistent-boolean-name',
				data: {name: 'second', prefixes: '`is`'},
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'isSecond'},
					output: '/** @param {boolean} first\n * @arg {boolean} isSecond */ function run(first, isSecond) { consume({first, second: isSecond}); }',
				}],
			},
		],
	}],
});

test({
	valid: [
		{
			code: '/** @param {boolean} value */ function run(value) {}',
			options: [{checkArguments: 'prohibit'}],
		},
		{
			code: '/** @param {string} isValue */ function run(isValue) {}',
			options: [{checkArguments: 'never'}],
		},
		{
			code: '/** @param {boolean} value */ function run(value) {}',
			options: [{ignore: ['^value$']}],
		},
		'/** @param {boolean} value */ function run(value) { value = "changed"; }',
	],
	invalid: [{
		code: '/** @param {boolean} isValue */ function run(isValue) { function mutate() { isValue++; } }',
		errors: [{messageId: 'non-boolean-prefix'}],
	}],
});

// Parameter renames preserve the documentation around the exact name token.
for (const [code, output] of [
	[
		'/** @param {boolean} value */ function run(value, isNext = value) { consume({value, isNext}); }',
		'/** @param {boolean} isValue */ function run(isValue, isNext = isValue) { consume({value: isValue, isNext}); }',
	],
	[
		'/** @param {boolean} value */ function run(/** @type {boolean} */ value) { consume(value); }',
		'/** @param {boolean} isValue */ function run(/** @type {boolean} */ isValue) { consume(isValue); }',
	],
	[
		'/** @arg {Boolean} value A value. */ const run = value => consume(value);',
		'/** @arg {Boolean} isValue A value. */ const run = isValue => consume(isValue);',
	],
	[
		'/** @argument {boolean=} value */ function run(value) { consume(value); }',
		'/** @argument {boolean=} isValue */ function run(isValue) { consume(isValue); }',
	],
	[
		'/** @param {boolean} [value = false] Keep value in the description. */ function run(value) { consume(value); }',
		'/** @param {boolean} [isValue = false] Keep value in the description. */ function run(isValue) { consume(isValue); }',
	],
	[
		'/** @param {boolean} [value="[value]"] */ function run(value) { consume(value); }',
		'/** @param {boolean} [isValue="[value]"] */ function run(isValue) { consume(isValue); }',
	],
	[
		'/** 😀\n * @param {(true | false)} value\n * Keep value here.\n */ function run(value) { consume(value); }',
		'/** 😀\n * @param {(true | false)} isValue\n * Keep value here.\n */ function run(isValue) { consume(isValue); }',
	],
	[
		'/**\r\n * @param {\r\n * Boolean\r\n * } value Description.\r\n */\r\nconst run = function (value) {\r\n    consume(value);\r\n};',
		'/**\r\n * @param {\r\n * Boolean\r\n * } isValue Description.\r\n */\r\nconst run = function (isValue) {\r\n    consume(isValue);\r\n};',
	],
	[
		'const task = {/** @param {!boolean} value */ run(value) { consume(value); }};',
		'const task = {/** @param {!boolean} isValue */ run(isValue) { consume(isValue); }};',
	],
	[
		'class Task { /** @param {true | false} value */ run(value) { consume(value); } }',
		'class Task { /** @param {true | false} isValue */ run(isValue) { consume(isValue); } }',
	],
	[
		'/** @param {string} other\n * @param {boolean} value\n */ function run(other, value) { consume({value}, other); }',
		'/** @param {string} other\n * @param {boolean} isValue\n */ function run(other, isValue) { consume({value: isValue}, other); }',
	],
]) {
	test({
		valid: [],
		invalid: [{
			code,
			options: [{...onlyIsPrefixOptions, checkFunctions: 'never', checkMethods: 'never'}],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{messageId: 'rename', data: {replacement: 'isValue'}, output}],
			}],
		}],
	});
}

test({
	valid: [],
	invalid: [
		typescript({
			code: 'class Task { /** @param {boolean} ready */ constructor(public ready) {} }',
			options: [{checkArguments: 'always', checkFields: 'never'}],
			errors: [{messageId: 'consistent-boolean-name', suggestions: 0}],
		}),
		typescript({
			code: 'class Task { /** @param {string} isReady */ constructor(private isReady) {} }',
			options: [{checkArguments: 'never', checkFields: 'prohibit'}],
			errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
		}),
		{
			code: '/** @param {Array<{matches(value: string): boolean}>} values */ function run(values) { const ready = values.some(predicate); }',
			output: '/** @param {Array<{matches(value: string): boolean}>} values */ function run(values) { const isReady = values.some(predicate); }',
			options: [onlyIsPrefixOptions],
			errors: [{messageId: 'consistent-boolean-name', suggestions: 1}],
		},
	],
});

// A shorthand property's own documentation takes precedence over its referenced binding.
for (const parserCase of [value => value, typescript, typeAware]) {
	test({
		valid: [
			'const isReady = "text"; const task = {/** @type {boolean} */ isReady};',
			'const ready = source; const task = {/** @type {unknown} */ ready};',
			'const ready = source; const task = {/** @type {boolean | undefined} */ ready};',
		].map(code => parserCase({code, options: [{checkVariables: 'never', checkFields: 'always'}]})),
		invalid: [
			parserCase({
				code: 'const isReady = true; const task = {/** @type {string} */ isReady};',
				options: [{checkVariables: 'never', checkFields: 'always'}],
				errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
			}),
			parserCase({
				code: 'const ready = "text"; const task = {/** @type {boolean} */ ready};',
				options: [{checkVariables: 'never', checkFields: 'always'}],
				errors: [{messageId: 'consistent-boolean-name', suggestions: 0}],
			}),
		],
	});
}

// Unsupported or malformed type expressions must not become evidence from their initializer or nested types.
test({
	valid: [
		'/** @type {{1.5n: boolean}} */ let isReady;',
		'/** @type {Array<{1e3n: boolean}>} */ let isReady;',
		'/** @type {"left\n * right"} */ let isReady;',
		'/** @returns {"left\r\n * right"} */ function isReady() { return source; }',
		'/** @type {Array<} */ const value = true;',
		'/** @type {boolean |} */ const value = true;',
		'/** @type {boolean &} */ const value = true;',
		'/** @type {boolean string} */ const value = true;',
		'/** @type {Array<T extends boolean ? string : number>} */ const value = true;',
		'/** @type {keyof Task} */ const value = true;',
		'/** @type {typeof task} */ const value = true;',
		'/** @type {Task["ready"]} */ const value = true;',
		'/** @type {function(,): boolean} */ const value = () => true;',
		'/** @type {(value:: string) => boolean} */ const value = () => true;',
		'/** @type {Array<function(,): boolean>} */ const value = true;',
		'/** @type {{ready: }} */ const value = true;',
		'/** @type {Array<{ready: }>} */ const value = true;',
		'/** @type {`ready`} */ const value = true;',
		'/** @type {Array<`ready`>} */ const value = true;',
		'/** @type {boolean | undefined} */ const value = unknownValue;',
		'/** @type {boolean=} */ const value = unknownValue;',
		'/** @type {boolean?} */ const isValue = unknownValue;',
		'/** @type {function(): boolean | undefined} */ const value = unknownValue;',
		'/** @type {() => boolean | undefined} */ const value = unknownValue;',
		'/** @type {Array<boolean>} */ const value = unknownValue;',
		'/** @type {boolean[]} */ const value = unknownValue;',
		'/** @type {{ready: boolean}} */ const value = unknownValue;',
		'/** @returns {boolean | undefined} */ function value() { return unknownValue; }',
		'/** @returns {Array<boolean>} */ function value() { return unknownValue; }',
		'/** @returns {boolean |} */ function value() { return true; }',
	],
	invalid: [],
});

test({
	valid: [
		'/** @callback Check\n * @param {boolean} value\n * @returns {string} */ function run(value) {}',
		'/** @typedef {function(): string} Check\n * @returns {string} */ function isReady() { return source; }',
	],
	invalid: [
		{
			code: '/** @type {{.5: boolean}} */ let isReady;',
			errors: [{messageId: 'non-boolean-prefix'}],
		},
		{
			code: '/** @returns {string} */ function text() { return source; } const ready = text().includes("x");',
			output: '/** @returns {string} */ function text() { return source; } const isReady = text().includes("x");',
			options: [onlyIsPrefixOptions],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'isReady'},
					output: '/** @returns {string} */ function text() { return source; } const isReady = text().includes("x");',
				}],
			}],
		},
		{
			code: '/** @callback Check\n * @param {boolean} value */ function run(value = false) { consume(value); }',
			options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'isValue'},
					output: '/** @callback Check\n * @param {boolean} value */ function run(isValue = false) { consume(isValue); }',
				}],
			}],
		},
	],
});

test({
	valid: [
		'/** @overload\n * @param {boolean} value\n * @returns {string} */ function run(value) {}',
		'/** @param {boolean} [value].ready */ function run(value) {}',
	],
	invalid: [
		{
			code: '/** @param {Array<{\n * active: boolean\n * label: string\n * }>} values */ function run(values) { const ready = values.some(predicate); }',
			output: '/** @param {Array<{\n * active: boolean\n * label: string\n * }>} values */ function run(values) { const isReady = values.some(predicate); }',
			options: [onlyIsPrefixOptions],
			errors: [{messageId: 'consistent-boolean-name', suggestions: 1}],
		},
		{
			code: '/** @param {boolean} [value].ready */ function run(value = false) { consume(value); }',
			options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'isValue'},
					output: '/** @param {boolean} [value].ready */ function run(isValue = false) { consume(isValue); }',
				}],
			}],
		},
		{
			code: '/** @overload\n * @param {boolean} value */ function run(value = false) { consume(value); }',
			options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'isValue'},
					output: '/** @overload\n * @param {boolean} value */ function run(isValue = false) { consume(isValue); }',
				}],
			}],
		},
	],
});

// Callable annotations preserve the same unknown and nullish return states as native types.
for (const annotation of ['() => unknown', '() => Unresolved', '() => any', '() => boolean | undefined', '() => ?boolean', 'function(): Unresolved', 'function(): (boolean | null)', '(() => unknown) | undefined']) {
	test({
		valid: [`/** @type {${annotation}} */ let isReady;`, `/** @type {${annotation}} */ let ready;`],
		invalid: [],
	});
}

test({
	valid: [],
	invalid: [
		'/** @type {() => string} */ let isReady;',
		'/** @type {() => Array<boolean>} */ let isReady;',
		'/** @type {() => () => boolean} */ let isReady;',
	].map(code => ({code, errors: [{messageId: 'non-boolean-prefix'}]})),
});

// Type-free parameter documentation still needs to follow a rename inferred from code.
for (const [code, output] of [
	[
		'/** @param value Description mentioning value. */ function run(value = false) { consume(value); }',
		'/** @param isValue Description mentioning value. */ function run(isValue = false) { consume(isValue); }',
	],
	[
		'/** @arg [value=false] */ function run(value = false) { consume(value); }',
		'/** @arg [isValue=false] */ function run(isValue = false) { consume(isValue); }',
	],
	[
		'/**\r\n * @argument [value = false] Preserve value.\r\n */\r\nfunction run(value = false) {\r\n  consume(value);\r\n}',
		'/**\r\n * @argument [isValue = false] Preserve value.\r\n */\r\nfunction run(isValue = false) {\r\n  consume(isValue);\r\n}',
	],
	[
		'/** @param value */ function run(value: boolean) { consume(value); }',
		'/** @param isValue */ function run(isValue: boolean) { consume(isValue); }',
	],
]) {
	test({
		valid: [],
		invalid: [{
			code,
			languageOptions: {parser: parsers.typescript},
			options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{messageId: 'rename', data: {replacement: 'isValue'}, output}],
			}],
		}],
	});
}

// Optional inline types use the same parameter naming policy as named optional tags.
test({
	valid: [],
	invalid: [{
		code: 'function run(/** @type {boolean=} */ value) { consume(value); }',
		options: [onlyIsPrefixOptions],
		errors: [{
			messageId: 'consistent-boolean-name',
			suggestions: [{
				messageId: 'rename',
				data: {replacement: 'isValue'},
				output: 'function run(/** @type {boolean=} */ isValue) { consume(isValue); }',
			}],
		}],
	}],
});

// Every callable intersection member contributes to the return contract.
test({
	valid: [
		'/** @type {(() => boolean) & (() => string)} */ let ready;',
		'/** @type {(() => boolean) & ((() => string) & {label: string})} */ let ready;',
		'/** @type {(() => boolean) & (() => unknown)} */ let ready;',
		'/** @type {(() => boolean) & (() => unknown)} */ let isReady;',
		'/** @type {(() => boolean) & ({label: string} & {tag: string})} */ let isReady;',
	],
	invalid: [
		{
			code: '/** @type {(() => boolean) & (() => string)} */ let isReady;',
			errors: [{messageId: 'non-boolean-prefix'}],
		},
		{
			code: '/** @type {(() => boolean) & ((() => string) & {label: string})} */ let isReady;',
			errors: [{messageId: 'non-boolean-prefix'}],
		},
		{
			code: '/** @type {(() => boolean) & {label: string}} */ let ready;',
			options: [onlyIsPrefixOptions],
			errors: [{messageId: 'consistent-boolean-name', suggestions: 1}],
		},
		{
			code: '/** @type {(() => boolean) & (() => true) & {label: string}} */ let ready;',
			options: [onlyIsPrefixOptions],
			errors: [{messageId: 'consistent-boolean-name', suggestions: 1}],
		},
		{
			code: '/** @type {(() => boolean) & ({label: string} & {tag: string})} */ let ready;',
			options: [onlyIsPrefixOptions],
			errors: [{messageId: 'consistent-boolean-name', suggestions: 1}],
		},
	],
});

// Rename the documented token to the final collision-free identifier.
for (const [code, output, replacement] of [
	[
		'/** @param {boolean} [value = false] Keep value. */ task.run = function (value, isValue) { consume(value, isValue); };',
		'/** @param {boolean} [isValue_ = false] Keep value. */ task.run = function (isValue_, isValue) { consume(isValue_, isValue); };',
		'isValue_',
	],
	[
		'/** @arg {Boolean} value */ module.exports = value => consume({value});',
		'/** @arg {Boolean} isValue */ module.exports = isValue => consume({value: isValue});',
		'isValue',
	],
	[
		'/** 😀\r\n * @argument {boolean} válue Keep válue.\r\n */ Task.prototype.run = function (válue) { consume(válue); };',
		'/** 😀\r\n * @argument {boolean} isVálue Keep válue.\r\n */ Task.prototype.run = function (isVálue) { consume(isVálue); };',
		'isVálue',
	],
]) {
	test({
		valid: [],
		invalid: [{
			code,
			options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{messageId: 'rename', data: {replacement}, output}],
			}],
		}],
	});
}

test({
	valid: [
		'/** @param {boolean} value */ task.run ||= function (value) { consume(value); };',
		'/** @param {boolean} value */ consume(task.run = function (value) {});',
		'/** @type {boolean} */ const first = source, second = source;',
	],
	invalid: [
		{
			code: 'const /** @type {boolean} */ value = source, other = source;',
			output: 'const /** @type {boolean} */ isValue = source, other = source;',
			options: [onlyIsPrefixOptions],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'isValue'},
					output: 'const /** @type {boolean} */ isValue = source, other = source;',
				}],
			}],
		},
		{
			code: '/** @param {string} isValue */ task.run = function (isValue) {};',
			errors: [{messageId: 'non-boolean-prefix'}],
		},
	],
});

// Unknown union members and nullish placeholders do not establish a non-boolean contract.
for (const annotation of ['unknown | string', 'any | number', 'Unresolved | string', 'boolean | unknown | string', 'null', 'undefined', 'null | undefined', '() => (unknown | string)', '() => (null | undefined)']) {
	test({
		valid: [
			`/** @type {${annotation}} */ let isReady;`,
			typescript(`let isReady: ${annotation};`),
		],
		invalid: [],
	});
}

test({
	valid: [
		typescript({
			code: 'class Example { /** @type {boolean} */ value = source as string; }',
			options: [{checkFields: 'always'}],
		}),
		typescript({
			code: 'const object = {/** @type {boolean} */ value: (source as string)!};',
			options: [{checkFields: 'always'}],
		}),
	],
	invalid: [],
});

// Contextual type keywords can be ordinary callback parameter names.
for (const wrap of [testCase => testCase, typescript]) {
	test({
		valid: [
			wrap('/** @type {(is: string) => boolean | undefined} */ let ready;'),
			wrap('/** @type {(is: keyof Options) => boolean} */ let ready;'),
		],
		invalid: [wrap({
			code: '/** @param {(is: string) => boolean} ready */ function run(ready) { consume(ready("value")); }',
			options: [onlyIsPrefixOptions],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'isReady'},
					output: '/** @param {(is: string) => boolean} isReady */ function run(isReady) { consume(isReady("value")); }',
				}],
			}],
		})],
	});
}

// Documented callable bindings keep React's required `use` prefix when checked or renamed.
for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [
			'/** @type {() => boolean} */ let useIsReady;',
			'/** @type {(() => boolean) | undefined} */ let useReady;',
			'/** @type {?(() => boolean)} */ let useIsReady;',
			'/** @type {() => unknown} */ let useIsReady;',
			'/** @type {Unresolved} */ let useIsReady;',
			'/** @type {(value:) => boolean} */ let useIsReady;',
			'/** @type {(() => boolean) | string} */ let useIsReady;',
		].map(code => wrap(code)),
		invalid: [
			...['() => boolean', '(() => boolean) & {label: string}', '(() => boolean) | (() => true)'].map(type => wrap({
				code: `/** @type {${type}} */ const useReady = source; useReady();`,
				options: [onlyIsPrefixOptions],
				errors: [{
					messageId: 'consistent-boolean-name',
					data: {name: 'ready', prefixes: '`is`'},
					suggestions: [{
						messageId: 'rename',
						data: {replacement: 'useIsReady'},
						output: `/** @type {${type}} */ const useIsReady = source; useIsReady();`,
					}],
				}],
			})),
			...['() => string', '(() => string) | undefined', '(() => string)='].map(type => wrap({
				code: `/** @type {${type}} */ let useIsReady;`,
				errors: [{messageId: 'non-boolean-prefix', data: {name: 'isReady', prefix: 'is'}}],
			})),
			wrap({
				code: '/** @type {boolean} */ const useReady = source;',
				output: '/** @type {boolean} */ const isUseReady = source;',
				options: [onlyIsPrefixOptions],
				errors: [{
					messageId: 'consistent-boolean-name',
					data: {name: 'useReady', prefixes: '`is`'},
					suggestions: [{
						messageId: 'rename',
						output: '/** @type {boolean} */ const isUseReady = source;',
					}],
				}],
			}),
			wrap({
				code: '/** @type {boolean | (() => boolean)} */ let useReady;',
				options: [onlyIsPrefixOptions],
				errors: [{
					messageId: 'consistent-boolean-name',
					data: {name: 'useReady', prefixes: '`is`'},
					suggestions: [{
						messageId: 'rename',
						output: '/** @type {boolean | (() => boolean)} */ let isUseReady;',
					}],
				}],
			}),
		],
	});
}

for (const wrap of [typescript, typeAware]) {
	test({
		valid: [wrap('/** @type {() => boolean} */ const useIsReady: string = source;')],
		invalid: [wrap({
			code: '/** @type {() => boolean} */ const useReady: boolean = source;',
			output: '/** @type {() => boolean} */ const isUseReady: boolean = source;',
			options: [onlyIsPrefixOptions],
			errors: [{
				messageId: 'consistent-boolean-name',
				data: {name: 'useReady', prefixes: '`is`'},
				suggestions: [{
					messageId: 'rename',
					output: '/** @type {() => boolean} */ const isUseReady: boolean = source;',
				}],
			}],
		})],
	});
}

// Legacy primitive aliases use the same naming policies as their lowercase counterparts.
for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [
			'/** @returns {Void} */ function ready() {}',
			'/** @type {boolean | Null | Undefined} */ let isReady;',
		].map(code => wrap(code)),
		invalid: [
			'/** @returns {Void} */ function isReady() {}',
			'/** @param {Void} isReady */ function run(isReady) {}',
		].map(code => wrap({code, errors: [{messageId: 'non-boolean-prefix'}]})),
	});
}

// Native function return annotations take precedence over conflicting callable JSDoc on the binding.
for (const wrap of [typescript, typeAware]) {
	for (const expression of [
		value => `(${value})!`,
		value => `(${value}) satisfies Function`,
	]) {
		test({
			valid: [wrap(`const useIsReady = ${expression('(): boolean => true')};`)],
			invalid: [wrap({
				code: `const useReady = ${expression('(): boolean => true')};`,
				options: [onlyIsPrefixOptions],
				errors: [{
					messageId: 'consistent-boolean-name',
					suggestions: [{
						messageId: 'rename',
						output: `const useIsReady = ${expression('(): boolean => true')};`,
					}],
				}],
			})],
		});

		test({
			valid: [
				`/** @type {() => boolean} */ const ready = ${expression('(): string => "text"')};`,
				`/** @type {() => string} */ const isReady = ${expression('(): boolean => true')};`,
				`/** @type {() => boolean} */ const ready = ${expression('function* () { yield true; }')};`,
				`/** @type {boolean} */ const isReady = ${expression('(): string => "text"')};`,
				`/** @param {() => boolean} isReady */ function run(isReady = ${expression('(): string => "text"')}) {}`,
			].map(code => wrap(code)),
			invalid: [
				wrap({
					code: `/** @type {() => boolean} */ const isReady = ${expression('(): string => "text"')};`,
					errors: [{messageId: 'non-boolean-prefix'}],
				}),
				wrap({
					code: `/** @type {() => boolean} */ const isReady = ${expression('function* () { yield true; }')};`,
					errors: [{messageId: 'non-boolean-prefix'}],
				}),
			],
		});
	}

	test({
		valid: [
			'const task = {/** @type {() => boolean} */ ready: ((): string => "text")!};',
			'class Task { /** @type {() => string} */ isReady = (((): boolean => true) satisfies Function)!; }',
			'const task = {/** @type {() => boolean} */ ready: (function* () { yield true; })!};',
		].map(code => wrap({code, options: [{checkFields: 'always'}]})),
		invalid: [
			['const task = {/** @type {() => boolean} */ isReady: ((): string => "text")!};', 'non-boolean-prefix'],
			['class Task { /** @type {() => string} */ ready = (((): boolean => true) satisfies Function)!; }', 'consistent-boolean-name'],
			['const task = {/** @type {() => boolean} */ isReady: (function* () { yield true; })!};', 'non-boolean-prefix'],
		].map(([code, messageId]) => wrap({code, options: [{checkFields: 'always'}], errors: [{messageId}]})),
	});

	test({
		valid: [
			wrap('/** @type {() => boolean} */ const ready = ((() => true) as (() => unknown))!;'),
			wrap('/** @returns {boolean} */ const ready = (() => source) as (() => string);'),
		],
		invalid: [
			wrap({
				code: '/** @returns {boolean} */ const isReady = ((<() => string>(() => source)) satisfies (() => string))!;',
				errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
			}),
			wrap({
				code: 'const useReady = (() => true) as boolean;',
				output: 'const isUseReady = (() => true) as boolean;',
				options: [onlyIsPrefixOptions],
				errors: [{messageId: 'consistent-boolean-name', suggestions: 1}],
			}),
			wrap({
				code: 'const task = {ready: source satisfies boolean};',
				options: [{checkFields: 'always'}],
				errors: [{messageId: 'consistent-boolean-name'}],
			}),
			wrap({
				code: '/** @type {() => boolean} */ const isReady = ((() => true) as (() => string))!;',
				errors: [{messageId: 'non-boolean-prefix'}],
			}),
			wrap({
				code: '/** @type {() => string} */ const ready = (((): boolean => true) satisfies Function)!;',
				options: [onlyIsPrefixOptions],
				errors: [{
					messageId: 'consistent-boolean-name',
					suggestions: [{
						messageId: 'rename',
						output: '/** @type {() => string} */ const isReady = (((): boolean => true) satisfies Function)!;',
					}],
				}],
			}),
		],
	});
}

for (const wrap of [typescript, typeAware]) {
	test({
		valid: [
			'/** @type {() => string} */ const isReady = (): boolean => true;',
			'/** @type {() => boolean} */ const ready = (): string => "text";',
			'/** @type {() => boolean} */ const ready = (): void => {};',
			'/** @type {() => boolean} */ const ready = (): unknown => source;',
			'/** @type {() => string} */ const isReady = (): unknown => source;',
			'/** @type {() => boolean} */ const ready = (): boolean | undefined => source;',
			'/** @type {() => string} */ const isReady = (): boolean | undefined => source;',
			'type Result = boolean; /** @type {function(): string} */ const isReady = (): Result => source;',
			'/** @type {() => boolean} */ const isReady = (((): boolean => true) satisfies (() => boolean))!;',
			'/** @type {() => string} */ const ready = (function (): string { return "text"; })!;',
		].map(code => wrap(code)),
		invalid: [
			...[
				'(function (): boolean { return true; })!',
				'(((): boolean => true) satisfies (() => boolean))!',
			].map(initializer => wrap({
				code: `/** @type {() => boolean} */ const ready = ${initializer};`,
				options: [onlyIsPrefixOptions],
				errors: [{messageId: 'consistent-boolean-name', suggestions: 1}],
			})),
			wrap({
				code: '/** @type {() => string} */ const ready = (): boolean => true;',
				options: [onlyIsPrefixOptions],
				errors: [{
					messageId: 'consistent-boolean-name',
					suggestions: [{
						messageId: 'rename',
						data: {replacement: 'isReady'},
						output: '/** @type {() => string} */ const isReady = (): boolean => true;',
					}],
				}],
			}),
			...['string', 'void'].map(returnType => wrap({
				code: `/** @type {() => boolean} */ const isReady = (): ${returnType} => source;`,
				errors: [{messageId: 'non-boolean-prefix'}],
			})),
		],
	});
}

// Initializer return types do not replace scalar binding annotations or the contract of a supplied callback.
for (const wrap of [typescript, typeAware]) {
	test({
		valid: [
			'/** @type {boolean} */ const isReady = (): string => "text";',
			'/** @type {string} */ const ready = (): boolean => true;',
			'/** @type {unknown} */ const isReady = (): boolean => true;',
		].map(code => wrap(code)),
		invalid: [
			wrap({
				code: '/** @type {string} */ const isReady = (): boolean => true;',
				errors: [{messageId: 'non-boolean-prefix'}],
			}),
			wrap({
				code: '/** @param {() => string} isReady */ function run(isReady = (): boolean => true) {}',
				errors: [{messageId: 'non-boolean-prefix'}],
			}),
			wrap({
				code: '/** @param {() => boolean} ready */ function run(ready = (): string => "text") {}',
				options: [onlyIsPrefixOptions],
				errors: [{
					messageId: 'consistent-boolean-name',
					suggestions: [{
						messageId: 'rename',
						data: {replacement: 'isReady'},
						output: '/** @param {() => boolean} isReady */ function run(isReady = (): string => "text") {}',
					}],
				}],
			}),
		],
	});
	test({
		valid: [
			'const task = {/** @type {() => string} */ isReady: (): boolean => true};',
			'const task = {/** @type {() => boolean} */ ready: (): string => "text"};',
			'class Task { /** @type {() => string} */ isReady = (): boolean => true; }',
			'class Task { /** @type {() => boolean} */ ready = (): string => "text"; }',
		].map(code => wrap({code, options: [{checkFields: 'always'}]})),
		invalid: [
			['const task = {/** @type {() => string} */ ready: (): boolean => true};', 'consistent-boolean-name'],
			['const task = {/** @type {() => boolean} */ isReady: (): string => "text"};', 'non-boolean-prefix'],
			['class Task { /** @type {() => string} */ ready = (): boolean => true; }', 'consistent-boolean-name'],
			['class Task { /** @type {() => boolean} */ isReady = (): string => "text"; }', 'non-boolean-prefix'],
		].map(([code, messageId]) => wrap({code, options: [{checkFields: 'always'}], errors: [{messageId}]})),
	});
}

// Generator initializers remain generators when their callable documentation claims a scalar result.
for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [
			'/** @type {() => boolean} */ const ready = function* () { yield true; };',
			'/** @type {() => boolean} */ const ready = async function* () { yield true; };',
		].map(code => wrap(code)),
		invalid: [
			'/** @type {() => boolean} */ const isReady = function* () { yield true; };',
			'/** @type {() => boolean} */ const isReady = async function* () { yield true; };',
		].map(code => wrap({code, errors: [{messageId: 'non-boolean-prefix'}]})),
	});
}

// Native optionality keeps shared inference uncertain while naming still requires boolean prefixes.
for (const wrap of [typescript, typeAware]) {
	test({
		valid: [],
		invalid: [wrap({
			code: '/** @param {boolean} ready */ function run(ready?) { consume(ready); }',
			options: [onlyIsPrefixOptions],
			errors: [{
				messageId: 'consistent-boolean-name',
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'isReady'},
					output: '/** @param {boolean} isReady */ function run(isReady?) { consume(isReady); }',
				}],
			}],
		})],
	});
}

for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [
			'const task = { /** @type {boolean} */ get isReady() { return source; } };',
			'class Task { /** @type {string} */ get ready() { return source; } }',
			'const task = { /** @type {() => boolean} */ get ready() { return source; } };',
			'class Task { /** @type {boolean} */ get [/** @type {boolean} */ function ready() { return "text"; }]() { return source; } }',
			'class Task { /** @type {boolean}\n * @returns {string} */ get isReady() { return source; } }',
		].map(code => wrap({code, options: [{checkMethods: 'always'}]})),
		invalid: [
			...[
				'const task = { /** @type {boolean} */ get ready() { return source; } };',
				'class Task { /** @type {Boolean} */ get ready() { return source; } }',
			].map(code => wrap({code, options: [{checkMethods: 'always'}], errors: [{messageId: 'consistent-boolean-name'}]})),
			...[
				'const task = { /** @type {string} */ get isReady() { return source; } };',
				'class Task { /** @type {Array<boolean>} */ get isReady() { return source; } }',
			].map(code => wrap({code, options: [{checkMethods: 'always'}], errors: [{messageId: 'non-boolean-prefix'}]})),
		],
	});
}

for (const wrap of [typescript, typeAware]) {
	test({
		valid: [],
		invalid: [
			wrap({
				code: 'class Task { /** @type {string} */ get ready(): boolean { return source; } }',
				options: [{checkMethods: 'always'}],
				errors: [{messageId: 'consistent-boolean-name'}],
			}),
			wrap({
				code: 'const task = { /** @type {boolean} */ get isReady(): string { return source; } };',
				options: [{checkMethods: 'always'}],
				errors: [{messageId: 'non-boolean-prefix'}],
			}),
		],
	});
}

for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: ['Promise<boolean>', 'PromiseLike<boolean>'].flatMap(type => [
			`const task = { /** @type {${type}} */ get ready() { return true; } };`,
			`class Task { /** @returns {${type}} */ get ready() { return true; } }`,
		]).map(code => wrap({code, options: [{checkMethods: 'always'}]})),
		invalid: ['Promise<boolean>', 'PromiseLike<boolean>'].flatMap(type => [
			`const task = { /** @type {${type}} */ get isReady() { return source; } };`,
			`class Task { /** @returns {${type}} */ get isReady() { return source; } }`,
		]).map(code => wrap({
			code,
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
		})),
	});
}

for (const wrap of [typescript, typeAware]) {
	test({
		valid: ['Promise<boolean>', 'PromiseLike<boolean>'].map(type => wrap({
			code: `class Task { get ready(): ${type} { return source; } }`,
			options: [{checkMethods: 'always'}],
		})),
		invalid: ['Promise<boolean>', 'PromiseLike<boolean>'].map(type => wrap({
			code: `const task = { get isReady(): ${type} { return source; } };`,
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
		})),
	});
}

// Unknown documentation keeps syntax-only getters uncertain while type information can resolve them.
for (const wrap of [testCase => testCase, typescript]) {
	test({
		valid: [
			'const task = {/** @returns {unknown} */ get ready() { return true; }};',
			'class Task { /** @returns {Unresolved} */ get isReady() { return "text"; } }',
			'const task = {/** @type {unknown} */ get ready() { return true; }};',
			'class Task { /** @type {unknown} */ get isReady() { return "text"; } }',
		].map(code => wrap({code, options: [{checkMethods: 'always'}]})),
		invalid: [],
	});
}

test({
	valid: [
		'const task = {/** @returns {string} */ get ready() { return true; }};',
		'class Task { /** @returns {boolean} */ get isReady() { return "text"; } }',
	].map(code => typeAware({code, options: [{checkMethods: 'always'}]})),
	invalid: [
		...[
			'const task = {/** @returns {unknown} */ get ready() { return true; }};',
			'class Task { /** @returns {Unresolved} */ get ready() { return true; } }',
			'const task = {/** @type {unknown} */ get ready() { return true; }};',
		].map(code => typeAware({
			code,
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'consistent-boolean-name', suggestions: 0}],
		})),
		...[
			'const task = {/** @returns {unknown} */ get isReady() { return "text"; }};',
			'class Task { /** @returns {Unresolved} */ get isReady() { return "text"; } }',
			'class Task { /** @type {unknown} */ get isReady() { return "text"; } }',
		].map(code => typeAware({
			code,
			options: [{checkMethods: 'always'}],
			errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
		})),
	],
});

// Static evaluation must not bypass documented types through surrounding expressions.
for (const wrap of [testCase => testCase, typescript]) {
	test({
		valid: [
			'/** @type {unknown} */ const value = "text"; const isReady = (0, value);',
			'/** @type {unknown} */ const value = "text"; const isReady = true ? value : value;',
			'/** @type {unknown} */ const value = "text"; const isReady = [value][0];',
		].map(code => wrap(code)),
		invalid: [wrap({
			code: '/** @type {string} */ const value = true; const isReady = (0, value);',
			errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
		}), wrap({
			code: '/** @type {unknown} */ const value = "text"; const isReady = value + "";',
			errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
		})],
	});
}

// Unknown property documentation can use compiler information without trusting syntax-only initializers.
for (const wrap of [testCase => testCase, typescript]) {
	test({
		valid: [
			'const task = {/** @type {unknown} */ isReady: "text"};',
			'class Task { /** @type {Unresolved} */ isReady = "text"; }',
		].map(code => wrap({code, options: [{checkFields: 'always'}]})),
		invalid: [],
	});
}

test({
	valid: [
		'const task = {/** @type {boolean} */ isReady: "text"};',
		'class Task { /** @type {string} */ ready = true; }',
	].map(code => typeAware({code, options: [{checkFields: 'always'}]})),
	invalid: [
		...[
			'const task = {/** @type {unknown} */ ready: true};',
			'class Task { /** @type {Unresolved} */ ready = true; }',
		].map(code => typeAware({
			code,
			options: [{checkFields: 'always'}],
			errors: [{messageId: 'consistent-boolean-name', suggestions: 0}],
		})),
		...[
			'const task = {/** @type {unknown} */ isReady: "text"};',
			'class Task { /** @type {Unresolved} */ isReady = "text"; }',
		].map(code => typeAware({
			code,
			options: [{checkFields: 'always'}],
			errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
		})),
	],
});

// Empty record types describe any non-nullish value, including booleans.
for (const wrap of [testCase => testCase, typescript]) {
	test({
		valid: [
			'/** @type {{}} */ const isReady = true;',
			'/** @param {{}} isReady */ function run(isReady = true) {}',
			'/** @returns {{}} */ function isReady() { return true; }',
			{code: 'const task = {/** @type {{}} */ isReady: true};', options: [{checkFields: 'always'}]},
			{code: 'class Task { /** @type {{}} */ isReady = true; }', options: [{checkFields: 'always'}]},
			{code: 'const task = {/** @returns {{}} */ get isReady() { return true; }};', options: [{checkMethods: 'always'}]},
			'/** @type {boolean & {}} */ const ready = true;',
		].map(testCase => wrap(testCase)),
		invalid: [],
	});
}

test({
	valid: [
		typescript('const isReady: {} = true;'),
		typescript('function run(isReady: {} = true) {}'),
		typescript('function isReady(): {} { return true; }'),
		typescript({code: 'class Task { isReady: {} = true; }', options: [{checkFields: 'always'}]}),
		typescript({code: 'const task = {get isReady(): {} { return true; }};', options: [{checkMethods: 'always'}]}),
		typescript('const ready: boolean & {} = true;'),
	],
	invalid: [],
});

// Documented identifier types remain authoritative through aliases, including with compiler information.
for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [
			'/** @type {boolean} */ const isValue = "text"; const isAlias = isValue;',
			'/** @type {unknown} */ const isValue = true; const isAlias = isValue;',
		].map(code => wrap(code)),
		invalid: [
			{
				code: '/** @type {string} */ const value = true; const isAlias = value;',
				errors: [{messageId: 'non-boolean-prefix', data: {name: 'isAlias', prefix: 'is'}}],
			},
			{
				code: '/** @type {string} */ const value = true; const first = value; const isAlias = first;',
				errors: [{messageId: 'non-boolean-prefix', data: {name: 'isAlias', prefix: 'is'}}],
			},
			{
				code: '/** @type {boolean} */ const isValue = "text"; const isFirst = isValue; const ready = isFirst;',
				options: [onlyIsPrefixOptions],
				output: '/** @type {boolean} */ const isValue = "text"; const isFirst = isValue; const isReady = isFirst;',
				errors: [{
					messageId: 'consistent-boolean-name',
					data: {name: 'ready', prefixes: '`is`'},
					suggestions: [{
						messageId: 'rename',
						data: {replacement: 'isReady'},
						output: '/** @type {boolean} */ const isValue = "text"; const isFirst = isValue; const isReady = isFirst;',
					}],
				}],
			},
			{
				code: '/** @type {boolean} */ let isValue = true; isValue = "text"; const isAlias = isValue;',
				errors: [
					{messageId: 'non-boolean-prefix', data: {name: 'isValue', prefix: 'is'}},
					{messageId: 'non-boolean-prefix', data: {name: 'isAlias', prefix: 'is'}},
				],
			},
		].map(testCase => wrap(testCase)),
	});
}

test({
	valid: [
		typeAware('/** @type {boolean} */ const value: string = "text"; const text = value;'),
		typeAware('/** @type {string} */ const isValue: boolean = true; const isAlias = isValue;'),
		typeAware('/** @type {string} */ const isValue = true as boolean; const isAlias = isValue;'),
	],
	invalid: [
		typeAware({
			code: '/** @type {unknown} */ const value = "text"; const isAlias = value;',
			errors: [{messageId: 'non-boolean-prefix', data: {name: 'isAlias', prefix: 'is'}}],
		}),
		typeAware({
			code: '/** @type {boolean} */ const value = "text" as string; const isAlias = value;',
			errors: [{messageId: 'non-boolean-prefix', data: {name: 'isAlias', prefix: 'is'}}],
		}),
	],
});

// Function aliases keep React's required `use` prefix in rename suggestions.
for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [wrap('/** @type {() => boolean} */ const isReady = source; const useIsReady = isReady;')],
		invalid: [
			...[
				'/** @type {() => boolean} */ const isReady = source;',
				'/** @returns {boolean} */ function isReady() { return source; }',
				'const isReady = () => true;',
			].map(declaration => wrap({
				code: `${declaration} const useReady = isReady; useReady();`,
				options: [onlyIsPrefixOptions],
				errors: [{
					messageId: 'consistent-boolean-name',
					data: {name: 'ready', prefixes: '`is`'},
					suggestions: [{
						messageId: 'rename',
						data: {replacement: 'useIsReady'},
						output: `${declaration} const useIsReady = isReady; useIsReady();`,
					}],
				}],
			})),
			wrap({
				code: '/** @type {boolean} */ const isReady = true; const useReady = isReady; consume(useReady);',
				output: '/** @type {boolean} */ const isReady = true; const isUseReady = isReady; consume(isUseReady);',
				options: [onlyIsPrefixOptions],
				errors: [{
					messageId: 'consistent-boolean-name',
					data: {name: 'useReady', prefixes: '`is`'},
					suggestions: [{
						messageId: 'rename',
						data: {replacement: 'isUseReady'},
						output: '/** @type {boolean} */ const isReady = true; const isUseReady = isReady; consume(isUseReady);',
					}],
				}],
			}),
		],
	});
}

for (const wrap of [typescript, typeAware]) {
	test({
		valid: [],
		invalid: [wrap({
			code: 'const isReady: () => boolean = source; const useReady = isReady; useReady();',
			options: [onlyIsPrefixOptions],
			errors: [{
				messageId: 'consistent-boolean-name',
				data: {name: 'ready', prefixes: '`is`'},
				suggestions: [{
					messageId: 'rename',
					data: {replacement: 'useIsReady'},
					output: 'const isReady: () => boolean = source; const useIsReady = isReady; useIsReady();',
				}],
			}],
		})],
	});
}

// Parameter suggestions must update the owning tag while preserving each reference's syntax.
for (const [code, output, replacement = 'isReady'] of [
	[
		'#!/usr/bin/env node\n/** 🦄\n * @param {boolean} ready */ function run(ready) { consume(ready); }',
		'#!/usr/bin/env node\n/** 🦄\n * @param {boolean} isReady */ function run(isReady) { consume(isReady); }',
	],
	[
		'/** @param {boolean} [__ready=false] */ function run(__ready = false) { consume(__ready); }',
		'/** @param {boolean} [__isReady=false] */ function run(__isReady = false) { consume(__isReady); }',
		'__isReady',
	],
	[
		'/** @param {boolean} READY */ function run(READY) { return () => consume({READY}); }',
		'/** @param {boolean} IS_READY */ function run(IS_READY) { return () => consume({READY: IS_READY}); }',
		'IS_READY',
	],
	[
		String.raw`/** @param {boolean} ready */ function run(r\u0065ady) { consume(r\u0065ady); }`,
		'/** @param {boolean} isReady */ function run(isReady) { consume(isReady); }',
	],
	[
		'/** 🦄\n * @argument {boolean} [r𐐨ady=false] Keep r𐐨ady.\n */ function run(r𐐨ady) { consume(r𐐨ady); }',
		'/** 🦄\n * @argument {boolean} [isR𐐨ady=false] Keep r𐐨ady.\n */ function run(isR𐐨ady) { consume(isR𐐨ady); }',
		'isR𐐨ady',
	],
	[
		'/** @param {boolean} ready */ function run(ready) { function child(isReady) { consume(ready, isReady); } child(source); }',
		'/** @param {boolean} isReady_ */ function run(isReady_) { function child(isReady) { consume(isReady_, isReady); } child(source); }',
		'isReady_',
	],
	[
		'/** @param {string} ready */ function run(/** @type {boolean} */ ready) { consume(ready); }',
		'/** @param {string} isReady */ function run(/** @type {boolean} */ isReady) { consume(isReady); }',
	],
	[
		'/** @param {boolean} ready\n * @arg {string} ready */ function run(/** @type {boolean} */ ready) { consume(ready); }',
		'/** @param {boolean} ready\n * @arg {string} ready */ function run(/** @type {boolean} */ isReady) { consume(isReady); }',
	],
	[
		'/** @param [ready=false] Use ready. */ export default (ready = false) => consume(ready);',
		'/** @param [isReady=false] Use ready. */ export default (isReady = false) => consume(isReady);',
	],
	[
		'class Task { /** @argument {boolean} [ready=false] */ static run(ready = false) { consume(ready); } }',
		'class Task { /** @argument {boolean} [isReady=false] */ static run(isReady = false) { consume(isReady); } }',
	],
	[
		'/** @param {boolean} ready */ function* run(ready) { yield ready; }',
		'/** @param {boolean} isReady */ function* run(isReady) { yield isReady; }',
	],
	[
		'/** @param {boolean} ready */ async function run(ready) { await consume(ready); }',
		'/** @param {boolean} isReady */ async function run(isReady) { await consume(isReady); }',
	],
	[
		'class Task { /** @param {boolean} ready */ constructor(ready) { this.ready = ready; } }',
		'class Task { /** @param {boolean} isReady */ constructor(isReady) { this.ready = isReady; } }',
	],
	[
		'const task = {/** @param {boolean} ready */ run: ready => consume({ready})};',
		'const task = {/** @param {boolean} isReady */ run: isReady => consume({ready: isReady})};',
	],
	[
		'/** @param {boolean} ready */ function run(ready) { ({ready} = source); consume(ready); }',
		'/** @param {boolean} isReady */ function run(isReady) { ({ready: isReady} = source); consume(isReady); }',
	],
	[
		'/** @param {boolean} ready */ function run(ready, callback = () => ready) { consume(callback, ready); }',
		'/** @param {boolean} isReady */ function run(isReady, callback = () => isReady) { consume(callback, isReady); }',
	],
	[
		'/** @param {boolean} ready */ function run(ready) { consume({get ready() { return ready; }}); }',
		'/** @param {boolean} isReady */ function run(isReady) { consume({get ready() { return isReady; }}); }',
	],
	[
		'/** @param {boolean} [ready={"ready":[true]}] */ function run(ready) { consume(ready); }',
		'/** @param {boolean} [isReady={"ready":[true]}] */ function run(isReady) { consume(isReady); }',
	],
	[
		'/** @ARGUMENT {boolean} ready Keep @param ready in this description. */ function run(ready) { consume("ready", ready); }',
		'/** @ARGUMENT {boolean} isReady Keep @param ready in this description. */ function run(isReady) { consume("ready", isReady); }',
	],
]) {
	for (const wrap of [testCase => testCase, typescript, typeAware]) {
		test({
			valid: [],
			invalid: [wrap({
				code,
				options: [{...onlyIsPrefixOptions, checkFunctions: 'never', checkMethods: 'never'}],
				errors: [{
					messageId: 'consistent-boolean-name',
					suggestions: [{messageId: 'rename', data: {replacement}, output}],
				}],
			})],
		});
	}
}

// Independent documented parameters with the same spelling keep separate rename ranges.
for (const wrap of [testCase => testCase, typescript, typeAware]) {
	const code = '/** @param {boolean} ready */ function first(ready) { consume(ready); } /** @arg {boolean} ready */ function second(ready) { consume(ready); }';
	test({
		valid: [],
		invalid: [wrap({
			code,
			options: [{...onlyIsPrefixOptions, checkFunctions: 'never'}],
			errors: [
				{
					messageId: 'consistent-boolean-name',
					suggestions: [{
						messageId: 'rename',
						output: '/** @param {boolean} isReady */ function first(isReady) { consume(isReady); } /** @arg {boolean} ready */ function second(ready) { consume(ready); }',
					}],
				},
				{
					messageId: 'consistent-boolean-name',
					suggestions: [{
						messageId: 'rename',
						output: '/** @param {boolean} ready */ function first(ready) { consume(ready); } /** @arg {boolean} isReady */ function second(isReady) { consume(isReady); }',
					}],
				},
			],
		})],
	});
}

// Documentation does not move parameters across ownership boundaries or enable disabled occurrence kinds.
for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [
			'/** @param {boolean} ready */ const run = wrap(ready => consume(ready));',
			'/** @param {boolean} ready */ const run = outer => ready => consume(ready, outer);',
			'/** @param {boolean} ready */ function run({ready = false}) { consume(ready); }',
			'/** @type {boolean} */ const [ready] = source;',
			'const task = {/** @param {boolean} ready */ set value(ready) { consume(ready); }};',
			'/** @param {boolean} ready */ function run(/** @type {string} */ ready = true) {}',
			{code: '/** @type {boolean} */ let ready;', options: [{checkVariables: 'prohibit'}]},
			{code: '/** @returns {boolean} */ function ready() { return source; }', options: [{checkFunctions: 'prohibit'}]},
			{code: 'const task = {/** @type {boolean} */ get ready() { return source; }};', options: [{checkFields: 'always', checkMethods: 'never'}]},
			{code: 'const task = {/** @type {boolean} */ ready: source};', options: [{checkFields: 'never', checkMethods: 'always'}]},
		].map(testCase => wrap(testCase)),
		invalid: [
			{
				code: '/** @param {boolean} isReady */ function run(/** @type {string} */ isReady) {}',
				errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
			},
			{
				code: '/** @returns {string} */ function isReady() { return source; }',
				options: [{checkFunctions: 'prohibit'}],
				errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
			},
		].map(testCase => wrap(testCase)),
	});
}

// Function-valued fields and getter pairs keep their own annotation and occurrence policies.
for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [],
		invalid: [
			{
				code: 'const task = {/** @returns {boolean} */ ready: () => source};',
				options: [{checkFields: 'always'}],
				errors: [{messageId: 'consistent-boolean-name', suggestions: 0}],
			},
			{
				code: 'const task = {/** @returns {string} */ isReady: () => source};',
				options: [{checkFields: 'prohibit'}],
				errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
			},
			{
				code: 'class Task { /** @returns {boolean} */ static ready = () => source; }',
				options: [{checkFields: 'always'}],
				errors: [{messageId: 'consistent-boolean-name', suggestions: 0}],
			},
			{
				code: 'class Task { /** @type {boolean} */ get ready() { return source; } /** @param {string} value */ set ready(value) {} }',
				options: [{checkMethods: 'always'}],
				errors: [{messageId: 'consistent-boolean-name', suggestions: 0}],
			},
			{
				code: 'class Task { /** @type {boolean} */ get ready() { return source; } /** @type {boolean} */ static get ready() { return source; } }',
				options: [{checkMethods: 'always'}],
				errors: [
					{messageId: 'consistent-boolean-name', suggestions: 0},
					{messageId: 'consistent-boolean-name', suggestions: 0},
				],
			},
		].map(testCase => wrap(testCase)),
	});
}

// Subsequent writes still participate in naming when the initial contract comes from documentation.
for (const wrap of [testCase => testCase, typescript, typeAware]) {
	test({
		valid: [],
		invalid: [
			{
				code: '/** @param {boolean} isReady */ function run(isReady) { isReady = {value: isReady}; }',
				errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
			},
			{
				code: '/** @type {() => boolean} */ let isReady = source; isReady = () => "changed";',
				errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
			},
			{
				code: '/** @returns {boolean} */ function isReady() { return source; } isReady = () => "changed";',
				errors: [{messageId: 'non-boolean-prefix', suggestions: 0}],
			},
		].map(testCase => wrap(testCase)),
	});
}
