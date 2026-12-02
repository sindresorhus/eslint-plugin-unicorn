import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test.snapshot({
	valid: [
		'fetch(url, {method: "POST", body})',
		'new Request(url, {method: "POST", body})',
		'fetch(url, {})',
		'new Request(url, {})',
		'fetch(url)',
		'new Request(url)',
		'fetch(url, {method: "UNKNOWN", body})',
		'new Request(url, {method: "UNKNOWN", body})',
		'fetch(url, {body: undefined})',
		'new Request(url, {body: undefined})',
		'fetch(url, {body: null})',
		'new Request(url, {body: null})',
		// `void` always evaluates to `undefined`, so the body is effectively absent
		'fetch(url, {body: void 0})',
		'new Request(url, {method: "GET", body: void 0})',
		'fetch(url, {...options, body})',
		'new Request(url, {...options, body})',
		'new fetch(url, {body})',
		'Request(url, {body})',
		'not_fetch(url, {body})',
		'new not_Request(url, {body})',
		'fetch({body}, url)',
		'new Request({body}, url)',
		'fetch(url, {[body]: "foo=bar"})',
		'new Request(url, {[body]: "foo=bar"})',
		outdent`
			fetch(url, {
				body: 'foo=bar',
				body: undefined,
			});
		`,
		outdent`
			new Request(url, {
				body: 'foo=bar',
				body: undefined,
			});
		`,
		outdent`
			fetch(url, {
				method: 'HEAD',
				body: 'foo=bar',
				method: 'post',
			});
		`,
		outdent`
			new Request(url, {
				method: 'HEAD',
				body: 'foo=bar',
				method: 'post',
			});
		`,
		outdent`
			const modes = new Set(['foo']);
			modes.clear();
			fetch(url, {method: modes.size ? 'GET' : 'POST', body});
		`,
		'const alias = condition; var condition = true; fetch(url, {method: alias ? "GET" : "POST", body});',
		'const alias = condition; var condition = true; fetch(url, {method: (0, alias ? "GET" : "POST"), body});',
		'const modes = new Set(["foo"]); modes.clear(); fetch(url, {method: modes.size && "GET", body});',
		'const modes = new Set(["foo"]); modes.clear(); new Request(url, {method: modes.size ? "HEAD" : "POST", body});',
		'const object = {value: true}; Object.defineProperty(object, "value", {get() { return false; }}); fetch(url, {method: object.value ? "GET" : "POST", body});',
		'fetch(url, {method: (sideEffect(), "GET"), body});',
		// A quoted or computed key is the same property
		outdent`
			fetch(url, {
				'method': 'POST',
				body: 'x',
			});
		`,
		outdent`
			fetch(url, {
				['method']: 'POST',
				body: 'x',
			});
		`,
	],
	invalid: [
		'fetch("/", {body})',
		'new Request("/", {body})',
		'fetch(url, {method: "GET", body})',
		'new Request(url, {method: "GET", body})',
		'fetch(url, {method: "HEAD", body})',
		'new Request(url, {method: "HEAD", body})',
		'fetch(url, {method: "head", body})',
		'new Request(url, {method: "head", body})',
		'fetch(url, {method: true ? "GET" : "POST", body})',
		'new Request(url, {method: false ? "POST" : "HEAD", body})',
		'const condition = true; let value; fetch(url, {method: condition ? "GET" : value, body})',
		'const method = "head"; new Request(url, {method, body: "foo=bar"})',
		'const method = "head"; fetch(url, {method, body: "foo=bar"})',
		'fetch("/", {body}, extraArgument)',
		'new Request("/", {body}, extraArgument)',
		outdent`
			fetch('/', {
				body: undefined,
				body: 'foo=bar',
			});
		`,
		outdent`
			new Request('/', {
				body: undefined,
				body: 'foo=bar',
			});
		`,
		outdent`
			fetch(url, {
				method: 'post',
				body: 'foo=bar',
				method: 'HEAD',
			});
		`,
		outdent`
			new Request(url, {
				method: 'post',
				body: 'foo=bar',
				method: 'HEAD',
			});
		`,
		// A quoted or computed key is the same property
		'fetch(url, {[\'method\']: \'GET\', \'body\': \'x\'})',
		'fetch("/", {[\'body\']: \'x\'})',
		// A spread before `method` cannot replace it, a later own property wins
		'fetch(url, {...options, method: "GET", body: "x"})',
	],
});

// A `SpreadElement` after `method` can replace it, so the method is not known
test({
	valid: [
		'fetch(url, {method: "GET", ...{method: "POST"}, body: "x"});',
		'fetch(url, {method: "GET", ...options, body: "x"});',
		'fetch(url, {body: "x", ...{body: null}, method: "GET"});',
		'new Request(url, {body: "x", ...options, method: "HEAD"});',
		'fetch(url, {body: "x", method: "GET", [key]: null});',
		'new Request(url, {body: "x", method: "GET", [key]: "POST"});',
	],
	invalid: [
		{code: 'fetch(url, {...options, body: "x", method: "GET"});', errors: 1},
		{code: 'new Request(url, {[key]: null, body: "x", method: "HEAD"});', errors: 1},
		{code: 'fetch(url, {method: "GET", body: "x", ["headers"]: headers});', errors: 1},
	],
});

// `as`, `satisfies` and `!` are erased at compile time
test({
	valid: [],
	invalid: [
		...[
			'fetch(url, {method: "GET", body: "x"} as RequestInit);',
			'fetch(url, {method: "GET", body: "x"} satisfies RequestInit);',
			'fetch(url, {method: "GET", body: "x"}!);',
			'new Request(url, {method: "GET", body: "x"} as RequestInit);',
		].map(code => ({code, languageOptions: {parser: parsers.typescript}, errors: 1})),
	],
});

test({
	valid: [
		'fetch(new Request(url, {method: "POST"}), {body: "x"});',
		'new Request(new Request(url, {method: "PUT"}), {body: "x"});',
		'const request = new Request(url, {method: "POST"}); fetch(request, {body: "x"});',
		{
			code: 'const request = new Request(url, {method: "POST"}) as Request; fetch(request!, {body: "x"});',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		{code: 'fetch("https://" + host, {body: "x"});', errors: 1},
		{
			code: 'function send(url: string) { return fetch(url, {body: "x"}); }',
			languageOptions: {parser: parsers.typescript},
			errors: 1,
		},
		...[
			'const url: string = getUrl(); fetch(url, {body: "x"});',
			'const url = getUrl() as string; fetch(url, {body: "x"});',
			'const url: string = getUrl(); new Request(new Request(url), {body: "x"});',
		].map(code => ({code, languageOptions: {parser: parsers.typescript}, errors: 1})),
		{code: 'fetch(new Request(url, {method: "POST"}), {method: "GET", body: "x"});', errors: 1},
		{code: 'new Request(new URL(url), {body: "x"});', errors: 1},
		{code: 'const url = "https://example.com"; fetch(url, {body: "x"});', errors: 1},
		{code: '/** @type {Request | string} */ const url = "https://example.com"; fetch(url, {body: "x"});', errors: 1},
		{code: 'const url = "https://example.com"; fetch(new Request(url), {body: "x"});', errors: 1},
		{code: 'const url = new URL("https://example.com"); fetch(new Request(url), {body: "x"});', errors: 1},
		{code: outdent`fetch(\`https://\${host}/\`, {body: "x"});`, errors: 1},
		{code: outdent`const url = \`https://\${host}/\`; new Request(url, {body: "x"});`, errors: 1},
		{code: outdent`fetch(new Request(\`https://\${host}/\`), {body: "x"});`, errors: 1},
		{code: 'const url = "https://example.com"; new Request(new Request(url), {method: undefined, body: "x"});', errors: 1},
	],
});

test({
	valid: [
		'const request = new Request("https://example.com", {method: "POST"}); fetch(request, {method: "GET"});',
		'const request = new Request("https://example.com", {method: "POST", body: "x"}); fetch(request, {method: "POST", body: null});',
		'const request = new Request("https://example.com", {method: "POST", body: "x"}); fetch(request, {method: "GET", ...overrides});',
		'const request = new Request(url, {method: "POST", body: "x"}); const copy = new Request(request); fetch(copy, {body: "y"});',
		'const request = new Request(url, {method: "POST"}); const copy = new Request(request); new Request(copy, {method: "GET"});',
	],
	invalid: [
		'const request = new Request("https://example.com", {method: "POST", body: "x"}); fetch(request, {method: "GET"});',
		'new Request(new Request("https://example.com", {method: "POST", body: "x"}), {method: "HEAD", body: null});',
		'new Request(new Request("https://example.com", {method: "POST", body: ""}), {method: "GET", body: undefined});',
		'const request = new Request(url, {method: "POST", body: "x"}); const copy = new Request(request); new Request(copy, {method: "GET"});',
		'const request = new Request(url, {method: "POST", body: "x"}); const copy = new Request(request, {body: null}); fetch(copy, {method: "HEAD"});',
		'fetch(new Request(new Request("https://example.com")), {body: "x"});',
	].map(code => ({code, errors: [{messageId: 'no-invalid-fetch-options'}]})),
});

// `'method'`, `['method']` and `[`method`]` are the same property
test({
	valid: [
		'fetch(url, {body: "x", [`method`]: "POST"});',
		'new Request(url, {body: "x", [`method`]: "POST"});',
	],
	invalid: [
		{
			code: 'fetch(url, {[`body`]: "x", method: "GET"});',
			errors: 1,
		},
		{
			code: 'fetch(url, {body: "x", [`method`]: "GET"});',
			errors: 1,
		},
		{
			code: 'fetch(url, {[`body`]: "x", [`method`]: "GET"});',
			errors: 1,
		},
	],
});

test({
	valid: [
		'fetch(...args, {body: "x"});',
		'new Request(...args, {method: "GET", body: "x"});',
		'fetch(new Request(...args, {method: "GET"}), {body: "x"});',
		'const body = null; fetch(url, {method: "GET", body});',
		'const body = undefined; new Request(url, {method: "HEAD", body});',
		'fetch(url, {method: "GET", body: true ? null : "x"});',
		'fetch(new Request(url, {method: "POST"}), {method: undefined, body: "x"});',
		'new Request(new Request("https://example.com", {__proto__: {method: "POST"}}), {method: undefined, body: "x"});',
		'function forward(request) { return fetch(request, {body: "x"}); }',
		'function copy(request) { return new Request(request, {method: undefined, body: "x"}); }',
		{
			code: 'new Request(url, {method: "HEAD", body: void sideEffect() as undefined});',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		{code: 'const undefined = "x"; fetch(url, {method: "GET", body: undefined});', errors: 1},
		{code: 'fetch("/", {method: undefined, body: "x"});', errors: 1},
		{code: 'const method = undefined; new Request("/", {method, body: "x"});', errors: 1},
		{code: 'fetch(url, {method: "GET", body: ""});', errors: 1},
		{code: 'fetch(url, {method: "GET", body: "x"}, ...extras);', errors: 1},
		{code: 'new Request(url, {method: "HEAD", body: "x"}, ...extras);', errors: 1},
		{code: 'fetch(new Request("https://example.com"), {body: "x"});', errors: 1},
		{code: 'const request = new Request(url, {method: "HEAD"}); fetch(request, {body: "x"});', errors: 1},
		{code: 'new Request(new Request(new URL(url)), {method: undefined, body: "x"});', errors: 1},
	],
});
