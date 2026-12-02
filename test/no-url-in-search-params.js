/* eslint-disable no-template-curly-in-string */
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import {Linter} from 'eslint';
import {transpileModule, ScriptTarget} from 'typescript';
import {typescriptEslintParser} from '../scripts/parsers.js';
import plugin from '../index.js';
import {getTester, parsers} from './utils/test.js';

const {test: ruleTest} = getTester(import.meta);

ruleTest({
	valid: [
		'new URLSearchParams(new URL(input)[property]);',
		'new URLSearchParams(new URL(input)["search"]);',
		'new URLSearchParams(new URL(input)?.["href"]);',
		'new URLSearchParams({href: "?query=hello"}["href"]);',
	],
	invalid: [
		{
			code: 'new URLSearchParams({href: "https://example.com/"}["href"]);',
			errors: [{
				messageId: 'no-url-in-search-params',
				suggestions: [{messageId: 'parse-url', output: 'new URL({href: "https://example.com/"}["href"]).searchParams;'}],
			}],
		},
		{
			code: 'new URLSearchParams(window.location["href" satisfies "href"]);',
			languageOptions: {parser: parsers.typescript},
			errors: [{messageId: 'no-url-in-search-params', suggestions: []}],
		},
		{
			code: 'new URLSearchParams(new URL(input)["href"]);',
			errors: [{
				messageId: 'no-url-in-search-params',
				suggestions: [
					{messageId: 'detached-copy', output: 'new URLSearchParams(new URL(input)["search"]);'},
					{messageId: 'live-search-params', output: 'new URL(input).searchParams;'},
				],
			}],
		},
		{
			code: 'const url = new URL(input); new URLSearchParams(url["href"])',
			errors: [{
				messageId: 'no-url-in-search-params',
				suggestions: [
					{messageId: 'detached-copy', output: 'const url = new URL(input); new URLSearchParams(url["search"])'},
					{messageId: 'live-search-params', output: 'const url = new URL(input); url.searchParams'},
				],
			}],
		},
		...[
			['new URLSearchParams(location[`href`]);', 'new URLSearchParams(location[`search`]);'],
			['new URLSearchParams(new URL(input)[/* keep */ "href"]);', 'new URLSearchParams(new URL(input)[/* keep */ "search"]);'],
		].map(([code, output]) => ({code, errors: [{messageId: 'no-url-in-search-params', suggestions: [{messageId: 'detached-copy', output}]}]})),
		{
			code: 'new URLSearchParams(window.location["href" as keyof Location]);',
			languageOptions: {parser: parsers.typescript},
			errors: [{
				messageId: 'no-url-in-search-params',
				suggestions: [],
			}],
		},
	],
});

ruleTest({
	valid: [],
	invalid: ['in object', 'instanceof Object'].map(operator => ({
		code: `new URLSearchParams(new URL(/* keep */ input))${operator};`,
		errors: [{
			messageId: 'no-url-in-search-params',
			suggestions: [
				{messageId: 'detached-copy', output: `new URLSearchParams(new URL(/* keep */ input).search)${operator};`},
				{messageId: 'live-search-params', output: `new URL(/* keep */ input).searchParams ${operator};`},
			],
		}],
	})),
});

ruleTest({
	valid: [],
	invalid: [
		...['in object', 'instanceof URLSearchParams'].flatMap(operator => [
			{
				code: `new URLSearchParams(new URL(/* keep */ input).href)${operator};`,
				errors: [{
					messageId: 'no-url-in-search-params',
					suggestions: [
						{messageId: 'detached-copy', output: `new URLSearchParams(new URL(/* keep */ input).search)${operator};`},
						{messageId: 'live-search-params', output: `new URL(/* keep */ input).searchParams ${operator};`},
					],
				}],
			},
			{
				code: `new URLSearchParams("https://example.com/" /* keep */ + "?query=hello")${operator};`,
				errors: [{
					messageId: 'no-url-in-search-params',
					suggestions: [{messageId: 'parse-url', output: `new URL("https://example.com/" /* keep */ + "?query=hello").searchParams ${operator};`}],
				}],
			},
		]),
		...[
			['new URLSearchParams("https://example.com/" /* keep */ + "?x=1")', 'new URL("https://example.com/" /* keep */ + "?x=1").searchParams'],
			['new URLSearchParams((/* keep */ "https://example.com/"))', 'new URL((/* keep */ "https://example.com/")).searchParams'],
		].map(([code, output]) => ({code, errors: [{messageId: 'no-url-in-search-params', suggestions: [{messageId: 'parse-url', output}]}]})),
	],
});

test('URL parameter suggestions preserve trailing operator keywords', t => {
	const linter = new Linter();
	const config = {plugins: {unicorn: plugin}, rules: {'unicorn/no-url-in-search-params': 'error'}};
	for (const [argument, expectedCalls] of [
		['new URL(getInput(/* keep */))', 1],
		['new URL(getInput(/* keep */)).href', 1],
		['"https://example.com/" /* keep */ + "?query=hello"', 0],
	]) {
		for (const operator of ['in object', 'instanceof URLSearchParams']) {
			const code = `new URLSearchParams(${argument})${operator};`;
			const {fixed, output, messages} = linter.verifyAndFix(code, config);
			t.assert.strictEqual(fixed, false);
			t.assert.strictEqual(output, code);
			t.assert.strictEqual(messages.length, 1);
			for (const {fix} of messages[0].suggestions) {
				let calls = 0;
				const corrected = code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1]);
				const result = runInNewContext(corrected, {
					URL,
					URLSearchParams,
					object: {'query=hello': true},
					getInput() {
						calls++;
						return 'https://example.com/?query=hello';
					},
				});
				t.assert.strictEqual(result, true);
				t.assert.strictEqual(calls, expectedCalls);
			}
		}
	}
});

const typeAware = code => ({
	code,
	filename: 'file.ts',
	languageOptions: {
		parser: typescriptEslintParser,
		parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
	},
});

ruleTest.snapshot({
	valid: [
		'new URLSearchParams()',
		'new URLSearchParams("")',
		'new URLSearchParams("query=hello")',
		'new URLSearchParams("?query=hello")',
		'new URLSearchParams("redirect=https://example.com/?query=hello")',
		'new URLSearchParams({redirect: "https://example.com/"})',
		'new URLSearchParams([["query", "hello"]])',
		'new URLSearchParams(parameters)',
		'new URLSearchParams(url.search)',
		'new URLSearchParams(url.searchParams)',
		'new URLSearchParams(location.search)',
		'new URLSearchParams(url.href)',
		'new URLSearchParams({href: "?query=hello"}.href)',
		'new URLSearchParams({href: "https://example.com/"}.href)',
		'new URLSearchParams(getInput())',
		'new URLSearchParams(`https://example.com/?query=${query}`)',
		'new URLSearchParams("mailto:user@example.com?query=hello")',
		'new URLSearchParams("data:text/plain,hello?query=hello")',
		'new URLSearchParams("https:example.com/?query=hello")',
		'new URLSearchParams("//example.com/?query=hello")',
		'new URLSearchParams("/path?query=hello")',
		'new URLSearchParams("https://[invalid/?query=hello")',
		'new URLSearchParams(...["https://example.com/"])',
		'new URLSearchParams("https://example.com/", extra)',
		'URLSearchParams("https://example.com/")',
		'new OtherParams("https://example.com/")',
		'new globalThis.URLSearchParams("https://example.com/")',
		'const Params = URLSearchParams; new Params("https://example.com/")',
		'let input = "https://example.com/"; new URLSearchParams(input)',
		'new URLSearchParams(input); const input = "https://example.com/"',
		'let url = new URL(input); new URLSearchParams(url.href)',
		'class Address extends URL {} const url = new Address(input); new URLSearchParams(url.href)',
		'const url = new URL(input); new URLSearchParams(url?.href)',
		'new URLSearchParams(window?.location.href)',
		'new URLSearchParams(window["location"].href)',
		'const href = new URL(input).href; new URLSearchParams(href)',
	],
	invalid: [
		...[
			'https://example.com/?query=hello',
			'http://example.com/?query=hello',
			'HTTPS://example.com/?query=hello',
			'file:///path?query=hello',
			'custom+scheme://host/path?query=hello',
			'https://example.com/',
			'https://example.com/?',
			'https://example.com/?query=hello&query=again#fragment',
			'https://example.com/?query=a%2Bb+c&empty=',
			' https://example.com/?query=hello ',
		].map(input => `new URLSearchParams(${JSON.stringify(input)})`),
		'new URLSearchParams(`https://example.com/?query=hello`)',
		'new URLSearchParams("https://" + "example.com/?query=hello")',
		'new URLSearchParams({input: "https://example.com/"}["input"])',
		'new URLSearchParams({href: "https://example.com/"}?.href)',
		'const input = "https://example.com/"; new URLSearchParams(input)',
		'const input = "https://example.com/"; const alias = input; new URLSearchParams(alias)',
		'new URLSearchParams((("https://example.com/")),)',
		'new URLSearchParams("https://example.com/").get("query")',
		{
			code: 'const view = <div>{new URLSearchParams("https://example.com/").get("query")}</div>',
			languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
		},
		'new URLSearchParams(/* keep */ "https://example.com/")',
		'new URLSearchParams(new URL(input).href)',
		'new URLSearchParams(new URL("mailto:user@example.com?query=hello").href)',
		'const url = new URL(input, base); new URLSearchParams(url.href)',
		'const url = new URL(input); const alias = url; new URLSearchParams(alias.href)',
		'new URLSearchParams((new URL(input)).href)',
		'new URLSearchParams(((new URL(input).href)),)',
		'const url = new URL(input); new URLSearchParams(/* keep */ url.href)',
		'const url = new URL(input); new URLSearchParams(url /* keep */ .href)',
		'new URLSearchParams(new URL(/* keep */ input).href)',
		'new URLSearchParams((condition ? new URL(first) : new URL(second)).href)',
		'const url = new URL(input); new URLSearchParams((before(), url).href)',
		'const value = foo\nnew URLSearchParams((condition ? new URL(first) : new URL(second)).href)',
		...['location', 'window.location', 'globalThis.location', 'document.location', 'self.location'].map(receiver => `new URLSearchParams(${receiver}.href)`),
		'new URLSearchParams(/* keep */ window.location.href)',
		'new URLSearchParams(\r\n  "https://example.com/",\r\n)',
		'const url = new URL(input);\nconst parameters = new URLSearchParams(\n  url.href,\n);',
		'new /* keep */ URLSearchParams("https://example.com/")',
		'new URLSearchParams((/* keep */ new URL(input).href))',
		'new URLSearchParams(new URL(// keep\r\n  input).href)',
	],
});

ruleTest.snapshot({
	testerOptions: {languageOptions: {parser: typescriptEslintParser}},
	valid: [
		'function read(url: {href: string}) { return new URLSearchParams(url.href); }',
		'function read(url: URL | string) { return new URLSearchParams(url.href); }',
		'function read(url: URL | undefined) { return new URLSearchParams(url?.href); }',
		'function read(url: unknown) { return new URLSearchParams(url.href); }',
	],
	invalid: [
		'function read(url: URL) { return new URLSearchParams(url.href); }',
		'type Address = URL; function read(url: Address) { return new URLSearchParams(url.href); }',
		'import type {URL as Address} from "node:url"; function read(url: Address) { return new URLSearchParams(url.href); }',
		'new URLSearchParams(("https://example.com/" as string))',
		'new URLSearchParams(<string>"https://example.com/")',
		'new URLSearchParams((new URL(input) as URL).href)',
		'new URLSearchParams((new URL(input) satisfies URL).href)',
		'const url = new URL(input); new URLSearchParams(url!.href)',
		'const url = new URL(input); new URLSearchParams(url.href as string)',
		'new URLSearchParams(new URL(input).href as /* keep */ string)',
		'new URLSearchParams((new URL(input) as /* keep */ URL).href)',
	],
});

ruleTest.snapshot({
	valid: [typeAware('declare const holder: {url: {href: string}}; new URLSearchParams(holder.url.href)')],
	invalid: [
		typeAware('declare const holder: {url: URL}; new URLSearchParams(holder.url.href)'),
		typeAware('let url = new URL("https://example.com/"); new URLSearchParams(url.href)'),
	],
});

ruleTest.snapshot({
	valid: [
		'new URLSearchParams(new URLSearchParams("query=hello"))',
		'const url = new URL(input); new URLSearchParams(url.searchParams)',
		'let url = new URL(input); new URLSearchParams(url)',
		'class Address extends URL {} new URLSearchParams(new Address(input))',
		'new URLSearchParams(...[new URL(input)])',
		'new URLSearchParams(new URL(input), extra)',
	],
	invalid: [
		'new URLSearchParams(new URL(input))',
		'const url = new URL(input, base); new URLSearchParams(url)',
		'const url = new URL(input); const alias = url; new URLSearchParams(alias)',
		'new URLSearchParams(((new URL(input))),)',
		'new URLSearchParams(condition ? new URL(first) : new URL(second))',
		'new URLSearchParams((before(), new URL(input)))',
		'const value = foo\nnew URLSearchParams(condition ? new URL(first) : new URL(second))',
		'new URLSearchParams(new URL(input)).get("query")',
		'new URLSearchParams(/* keep */ new URL(input))',
		'new URLSearchParams(new URL(/* keep */ input))',
		'new /* keep */ URLSearchParams(new URL(input))',
		'new URLSearchParams(new URL(input) /* keep */)',
	],
});

ruleTest.snapshot({
	testerOptions: {languageOptions: {parser: typescriptEslintParser}},
	valid: [
		'function read(value: URLSearchParams) { return new URLSearchParams(value); }',
		'function read(value: URL | string) { return new URLSearchParams(value); }',
	],
	invalid: [
		'function read(url: URL) { return new URLSearchParams(url); }',
		'import type {URL as Address} from "node:url"; function read(url: Address) { return new URLSearchParams(url); }',
		'new URLSearchParams(new URL(input) as URL)',
		'new URLSearchParams(<URL>new URL(input))',
		'new URLSearchParams(new URL(input) satisfies URL)',
		'const url = new URL(input); new URLSearchParams(url!)',
		'new URLSearchParams((new URL(input) as /* keep */ URL))',
	],
});

ruleTest.snapshot({
	valid: [typeAware('declare const holder: {parameters: URLSearchParams}; new URLSearchParams(holder.parameters)')],
	invalid: [
		typeAware('declare const holder: {url: URL}; new URLSearchParams(holder.url)'),
		typeAware('let url = new URL("https://example.com/"); new URLSearchParams(url)'),
		typeAware('declare const holder: {href: URL}; new URLSearchParams(holder.href)'),
	],
});

test('URL object suggestions extract queries and distinguish detached copies from live parameters', t => {
	const linter = new Linter();
	const config = {plugins: {unicorn: plugin}, rules: {'unicorn/no-url-in-search-params': 'error'}};
	const prefix = 'const url = new URL(input); ';
	const code = `${prefix}new URLSearchParams((/* keep */ url))`;
	const [problem] = linter.verify(code, config);
	t.assert.strictEqual(problem?.suggestions?.length, 2);
	const url = new URL('https://example.com/?query=hello&query=again#fragment');
	t.assert.deepStrictEqual([...new URLSearchParams(url)], []);
	const [detached, live] = problem.suggestions.map(({fix}) => {
		const corrected = code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1]);
		t.assert.ok(corrected.includes('/* keep */'));
		return runInNewContext(corrected.slice(prefix.length), {url, URLSearchParams});
	});
	t.assert.deepStrictEqual([...detached], [['query', 'hello'], ['query', 'again']]);
	t.assert.deepStrictEqual([...live], [...detached]);
	detached.set('query', 'detached');
	t.assert.strictEqual(url.searchParams.get('query'), 'hello');
	live.set('query', 'live');
	t.assert.strictEqual(url.searchParams.get('query'), 'live');
});

test('suggestions extract queries and distinguish detached copies from live parameters', t => {
	const linter = new Linter();
	const config = {plugins: {unicorn: plugin}, rules: {'unicorn/no-url-in-search-params': 'error'}};
	const prefix = 'const url = new URL(input); ';
	const code = `${prefix}new URLSearchParams((/* keep */ url).href)`;
	const [problem] = linter.verify(code, config);
	t.assert.strictEqual(problem?.suggestions?.length, 2);
	const input = 'https://example.com/?query=hello&query=again#fragment';
	const url = new URL(input);
	t.assert.deepStrictEqual([...new URLSearchParams(input)], [['https://example.com/?query', 'hello'], ['query', 'again#fragment']]);
	const [detached, live] = problem.suggestions.map(({fix}) => {
		const corrected = code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1]);
		t.assert.ok(corrected.includes('/* keep */'));
		return runInNewContext(corrected.slice(prefix.length), {url, URLSearchParams});
	});
	t.assert.deepStrictEqual([...detached], [['query', 'hello'], ['query', 'again']]);
	t.assert.deepStrictEqual([...live], [...detached]);
	detached.set('query', 'detached');
	t.assert.strictEqual(url.searchParams.get('query'), 'hello');
	live.set('query', 'live');
	t.assert.strictEqual(url.searchParams.get('query'), 'live');
	url.search = '?query=updated';
	t.assert.strictEqual(live.get('query'), 'updated');
	t.assert.strictEqual(detached.get('query'), 'detached');
});

for (const [input, expected] of [
	['https://example.com/?query=a%2Bb+c&query=again&empty=#fragment', [['query', 'a+b c'], ['query', 'again'], ['empty', '']]],
	['https://example.com/#?query=hello', []],
]) {
	test(`the URL-string suggestion extracts only query parameters: ${input}`, t => {
		const linter = new Linter();
		const config = {plugins: {unicorn: plugin}, rules: {'unicorn/no-url-in-search-params': 'error'}};
		const code = `new URLSearchParams((/* keep */ ${JSON.stringify(input)}))`;
		const [problem] = linter.verify(code, config);
		t.assert.strictEqual(problem?.suggestions?.length, 1);
		const {fix} = problem.suggestions[0];
		const corrected = code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1]);
		t.assert.ok(corrected.includes('/* keep */'));
		const parameters = runInNewContext(corrected, {URL});
		t.assert.deepStrictEqual([...parameters], expected);
	});
}

for (const argument of ['new URL(getInput(/* keep */)).href', 'new URL(getInput(/* keep */))']) {
	test(`URL receiver suggestions evaluate the input once: ${argument}`, t => {
		const linter = new Linter();
		const config = {plugins: {unicorn: plugin}, rules: {'unicorn/no-url-in-search-params': 'error'}};
		const code = `new URLSearchParams(${argument})`;
		const [problem] = linter.verify(code, config);
		t.assert.strictEqual(problem?.suggestions?.length, 2);
		for (const {fix} of problem.suggestions) {
			let calls = 0;
			const corrected = code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1]);
			t.assert.ok(corrected.includes('/* keep */'));
			const parameters = runInNewContext(corrected, {
				URL,
				URLSearchParams,
				getInput() {
					calls++;
					return 'https://example.com/?query=hello#fragment';
				},
			});
			t.assert.strictEqual(calls, 1);
			t.assert.strictEqual(parameters.get('query'), 'hello');
		}
	});
}

test('URL preference rules complement the diagnostic', t => {
	const linter = new Linter();
	const config = {
		plugins: {unicorn: plugin},
		rules: {
			'unicorn/no-url-in-search-params': 'error',
			'unicorn/prefer-url-href': 'error',
			'unicorn/prefer-url-search-parameters': 'error',
		},
	};
	const href = linter.verifyAndFix('new URLSearchParams(new URL(input).toString())', config);
	t.assert.strictEqual(href.output, 'new URLSearchParams(new URL(input).href)');
	t.assert.deepStrictEqual(href.messages.map(({ruleId}) => ruleId), ['unicorn/no-url-in-search-params']);
	const original = 'new URLSearchParams("https://example.com/".split("&").map(part => part.split("=")))';
	const [manual] = linter.verify(original, config);
	t.assert.strictEqual(manual.ruleId, 'unicorn/prefer-url-search-parameters');
	const {fix} = manual.suggestions[0];
	const corrected = original.slice(0, fix.range[0]) + fix.text + original.slice(fix.range[1]);
	t.assert.deepStrictEqual(linter.verify(corrected, config).map(({ruleId}) => ruleId), ['unicorn/no-url-in-search-params']);
});

ruleTest({
	valid: [],
	invalid: [{
		...typeAware('new URLSearchParams({url: new URL("https://example.com/?x=1")}.url.href);'),
		errors: [{
			messageId: 'no-url-in-search-params', suggestions: [{
				messageId: 'detached-copy',
				output: 'new URLSearchParams({url: new URL("https://example.com/?x=1")}.url.search);',
			}, {
				messageId: 'live-search-params',
				output: '({url: new URL("https://example.com/?x=1")}.url).searchParams;',
			}],
		}],
	}, {
		...typeAware('const parameters = new URLSearchParams({url: new URL("https://example.com/?x=1")}.url.href);'),
		errors: [{
			messageId: 'no-url-in-search-params', suggestions: [{
				messageId: 'detached-copy',
				output: 'const parameters = new URLSearchParams({url: new URL("https://example.com/?x=1")}.url.search);',
			}, {
				messageId: 'live-search-params',
				output: 'const parameters = {url: new URL("https://example.com/?x=1")}.url.searchParams;',
			}],
		}],
	}],
});

ruleTest({
	valid: [],
	invalid: [
		...[
			['getUrl()', 'getUrl().search', '(getUrl().searchParams)'],
			['getUrl().href', 'getUrl().search', '(getUrl().searchParams)'],
			['getUrl()!', 'getUrl()!.search', '(getUrl()!.searchParams)'],
			['(getUrl())', '(getUrl()).search', '(getUrl()).searchParams'],
			['url', 'url.search', 'url.searchParams'],
		].map(([argument, search, replacement]) => ({
			code: `declare function getUrl(): URL; declare const url: URL; new new URLSearchParams(${argument}).constructor();`,
			languageOptions: {parser: typescriptEslintParser},
			errors: [{
				messageId: 'no-url-in-search-params', suggestions: [{
					messageId: 'detached-copy',
					output: `declare function getUrl(): URL; declare const url: URL; new new URLSearchParams(${search}).constructor();`,
				}, {
					messageId: 'live-search-params',
					output: `declare function getUrl(): URL; declare const url: URL; new ${replacement}.constructor();`,
				}],
			}],
		})),
	],
});

test('live URL suggestions preserve constructor callees', t => {
	const prefix = 'declare function getUrl(): URL; ';
	const linter = new Linter();
	const config = {
		files: ['**/*.ts'],
		plugins: {unicorn: plugin},
		rules: {'unicorn/no-url-in-search-params': 'error'},
		languageOptions: {parser: typescriptEslintParser},
	};
	for (const argument of ['getUrl()', 'getUrl().href', 'getUrl() as URL', 'getUrl() satisfies URL', '<URL>getUrl()']) {
		const code = `${prefix}new new URLSearchParams(${argument}).constructor("answer=42").get("answer");`;
		const [problem] = linter.verify(code, config, {filename: 'file.ts'});
		const {fix} = problem.suggestions.find(suggestion => suggestion.messageId === 'live-search-params');
		const corrected = code.slice(0, fix.range[0]) + fix.text + code.slice(fix.range[1]);
		const execute = source => {
			const {outputText, diagnostics} = transpileModule(source.slice(prefix.length), {compilerOptions: {target: ScriptTarget.ESNext}, reportDiagnostics: true});
			t.assert.deepStrictEqual(diagnostics, []);
			return runInNewContext(outputText, {URLSearchParams, getUrl: () => new URL('https://example.com/?x=1')});
		};

		t.assert.strictEqual(execute(code), '42');
		t.assert.strictEqual(execute(corrected), execute(code));
		t.assert.deepStrictEqual(linter.verify(corrected, config, {filename: 'file.ts'}), []);
	}
});

ruleTest({
	valid: [],
	invalid: [
		['getUrl() as URL', '(getUrl() as URL)'],
		['getUrl() satisfies URL', '(getUrl() satisfies URL)'],
		['<URL>getUrl()', '(<URL>getUrl())'],
	].map(([argument, receiver]) => ({
		code: `declare function getUrl(): URL; new new URLSearchParams(${argument}).constructor("x=1");`,
		languageOptions: {parser: typescriptEslintParser},
		errors: [{
			messageId: 'no-url-in-search-params', suggestions: [{
				messageId: 'detached-copy',
				output: `declare function getUrl(): URL; new new URLSearchParams(${receiver}.search).constructor("x=1");`,
			}, {
				messageId: 'live-search-params',
				output: `declare function getUrl(): URL; new ${receiver}.searchParams.constructor("x=1");`,
			}],
		}],
	})),
});
