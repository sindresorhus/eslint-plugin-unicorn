import outdent from 'outdent';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test({
	valid: [
		...['script', 'commonjs'].map(sourceType => ({
			code: 'async function run() {} run();',
			filename: 'file.js',
			languageOptions: {sourceType},
		})),
		{
			code: 'async function run() {} run();',
			filename: 'file.cts',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'async function run() {} run();',
			languageOptions: {ecmaVersion: 2021},
		},
		{
			code: '(async () => {})(); promise.then(run);',
			languageOptions: {sourceType: 'commonjs'},
		},
	],
	invalid: [
		{
			code: 'async function run() {} run();',
			languageOptions: {ecmaVersion: 2022},
			errors: [{messageId: 'identifier', suggestions: [{messageId: 'add-await', output: 'async function run() {} await run();'}]}],
		},
		{
			code: 'async function run() {} run();',
			filename: 'file.mts',
			languageOptions: {parser: parsers.typescript},
			errors: [{messageId: 'identifier', suggestions: [{messageId: 'add-await', output: 'async function run() {} await run();'}]}],
		},
	],
});

test({
	valid: [],
	invalid: [
		['foo() as Promise<void>;', 'await (foo() as Promise<void>);'],
		['foo() satisfies Promise<void>;', 'await (foo() satisfies Promise<void>);'],
		['foo?.() satisfies Promise<void>;', 'await (foo?.() satisfies Promise<void>);'],
		['(foo() as Promise<void>)!;', 'await (foo() as Promise<void>)!;'],
		['(foo() as Promise<void>);', '(await (foo() as Promise<void>));'],
		['<Promise<void>>foo();', 'await <Promise<void>>foo();'],
		['foo()!;', 'await foo()!;'],
		['(/* before */ foo() /* after */ as Promise<void>);', '(/* before */ await (foo() /* after */ as Promise<void>));'],
		['(foo() as Promise<void>) ** 2;', '(await (foo() as Promise<void>)) ** 2;'],
	].map(([expression, replacement]) => ({
		code: `async function foo() {} ${expression}`,
		languageOptions: {parser: parsers.typescript},
		errors: [{
			messageId: 'identifier',
			suggestions: [{messageId: 'add-await', output: `async function foo() {} ${replacement}`}],
		}],
	})),
});

const typeAware = code => ({
	code,
	filename: 'file.ts',
	languageOptions: {
		parser: typescriptEslintParser,
		parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
	},
});

// Async IIFE
test.snapshot({
	valid: [
		'a()',
		'a = async () => {}',
		'(async function *() {})()',
		outdent`
			function foo() {
				if (foo) {
					(async () => {})()
				}
			}
		`,
		'await (async () => {})()',
		'void (async () => {})()',
		'void async function() {}()',
		'void (async () => {})().catch(handleError)',
		'a = (async () => {})()',
	],
	invalid: [
		'(async () => {})()',
		'(async () => {})?.()',
		'(async function() {})()',
		'(async function() {}())',
		'(async function run() {})()',
		'(async function(c, d) {})(a, b)',
		'if (foo) (async () => {})()',
		outdent`
			{
				(async () => {})();
			}
		`,
		'!async function() {}()',
		'(async () => {})().catch(foo)',
		{
			code: '((async () => {})() satisfies Promise<void>);',
			languageOptions: {parser: parsers.typescript},
		},
	],
});

// Promise
test.snapshot({
	valid: [
		'foo.then',
		'await foo.then(bar)',
		'await foo.then(bar).catch(bar)',
		'void foo.then(bar)',
		'void foo.catch(bar)',
		'void foo.finally(bar)',
		'void foo.then(onFulfilled).catch(onRejected)',
		'await foo.then?.(bar)',
		'await foo.then(bar)?.catch(bar)',
		'await foo.then(bar)?.catch?.(bar)',
		outdent`
			class Example {
				property = promise.then(bar)
			}
		`,
		outdent`
			const Example = class Example {
				property = promise.then(bar)
			}
		`,
		outdent`
			class Example {
				static {
					promise.then(bar)
				}
			}
		`,
		outdent`
			const Example = class Example {
				static {
					promise.then(bar)
				}
			}
		`,
		{
			code: 'foo.then(bar)',
			filename: 'foo.cjS',
		},
		'z.string().catch("")',
		'z.coerce.string().catch("")',
		'z.coerce.string().optional().catch("")',
		'z.string().optional().catch("")',
		'(z?.string()).catch("fallback")',
		'z.string().catch("a").optional().catch("b")',
		'schema.catch("fallback")',
		'someSchema.catch("fallback")',
		'someSchema.optional().catch("fallback")',
		'someSchema.default("x").catch("fallback")',
		'someSchema.nullable().catch("fallback")',
		'someSchema.nullish().catch("fallback")',
		'someSchema.catch("a").optional().catch("b")',
		outdent`
			const resultOfRun = run().catch(error => {
				console.error(error);
				process.exit(1);
			});
		`,
		'const promise = foo.then(bar)',
		'const promise = foo.catch(bar)',
		'const promise = foo.finally(bar)',
		'const promise = foo?.then?.(bar)',
		'promise = foo.then(bar)',
		{
			code: outdent`
				const promise = foo.then(bar) as Promise<void>;
				const promise2 = foo.then(bar)!;
				const promise3 = <Promise<void>>foo.then(bar);
				const promise4 = foo.then(bar) satisfies Promise<void>;
				const promise5 = foo?.then?.(bar) as Promise<void>;
			`,
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'void (foo.then(bar) as Promise<void>);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'await (foo.then(bar) as Promise<void>);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'await (foo.then(bar) as Promise<void>).catch(handleError);',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		'foo.then(bar)',
		'foo.then?.(bar)',
		'foo?.then(bar)',
		'foo.catch(() => process.exit(1))',
		'foo.finally(bar)',
		'foo.then(bar, baz)',
		'foo.then(bar, baz).finally(qux)',
		'(foo.then(bar, baz)).finally(qux)',
		'(async () => {})().catch(() => process.exit(1))',
		'(async () => {})().then(bar)',
		'(async function() {}()).finally(() => {})',
		'for (const foo of bar) foo.then(bar)',
		'foo?.then(bar).finally(qux)',
		'foo.then().toString()',
		'!foo.then()',
		'foo.then(bar).then(baz)?.then(qux)',
		'foo.then(bar).then(baz).then?.(qux)',
		'foo.then(bar).catch(bar).finally(bar)',
		'objectWithCatch.catch()',
		'getCatchMethod().catch()',
		'z["string"]().catch("fallback")',
		'z.string().parse(value).catch(handle)',
		'z.string().safeParse(value).catch(handle)',
		'z.string().spa(value).catch(handle)',
		'z.string().parseAsync(value).catch(handle)',
		'z.string().optional.catch(handle)',
		'z.string().array.catch(handle)',
		'z.string().catch.catch(handle)',
		'z.string.optional().catch(handle)',
		'z.coerce.string.optional().catch(handle)',
		'z.string.array().catch(handle)',
		'z.coerce().string().catch(handle)',
		'z.string().coerce().catch(handle)',
		'schema.fetch().catch(handle)',
		'userSchema.validate().catch(handle)',
		'someSchema.optional.catch(handle)',
		'someSchema.parseAsync(value).catch(handle)',
		'someSchema.then(foo).catch(bar)',
		{
			code: '(foo.then(bar) as Promise<void>);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: '(foo.then(bar) as Promise<void>).catch(handleError);',
			languageOptions: {parser: parsers.typescript},
		},
	],
});

// Effect.catch is a non-promise function.
test.snapshot({
	valid: [
		outdent`
			import {Effect} from 'effect';
			const program = Effect.fail('boom').pipe(
				Effect.catch(() => Effect.void),
			);
		`,
		{
			code: outdent`
				import {Effect} from 'effect';
				const program = Effect.fail('boom').pipe(
					Effect.catch(() => Effect.void),
				);
			`,
			languageOptions: {parser: parsers.typescript},
		},
		'Effect.catch(handleError)',
		'Effect?.catch?.(handleError)',
	],
	invalid: [
		'Effect.then(handleResult)',
		'Effect.finally(cleanup)',
		'Effect.runPromise(program).catch(handleError)',
		'Effect.catch(handleError).then(handleResult)',
		'consume(promise.catch(handleError))',
	],
});

// Full TypeScript type information
test.snapshot({
	valid: [
		typeAware('declare const object: {then(): void}; object.then();'),
		typeAware('declare const object: {catch(handler: () => void): void}; object.catch(() => {});'),
		typeAware('declare const object: {finally(handler: () => void): void}; object.finally(() => {});'),
		typeAware('declare const object: {catch(handler: () => void): void} | undefined; object?.catch(() => {});'),
		typeAware('declare const object: {catch(): void} | {catch(): number}; object.catch();'),
		typeAware('declare const object: {catch(): {catch(): void}}; object.catch().catch();'),
	],
	invalid: [
		typeAware('declare const promise: Promise<string>; promise.then(value => value);'),
		typeAware('declare const promise: Promise<string>; promise.catch(() => {});'),
		typeAware('declare const promise: Promise<string>; promise.finally(() => {});'),
		typeAware('declare const promise: PromiseLike<string>; promise.then(value => value);'),
		typeAware('declare const object: any; object.catch(() => {});'),
		typeAware('declare const object: unknown; object.catch(() => {});'),
		typeAware('declare const object: Missing; object.catch(() => {});'),
		typeAware('declare const promise: Promise<string> | undefined; promise?.catch(() => {});'),
		typeAware('declare const object: Promise<string> | {catch(handler: () => void): void}; object.catch(() => {});'),
		typeAware('declare const object: {catch(): Promise<void>}; object.catch().catch(() => {});'),
		typeAware('declare const thenable: {then(onFulfilled: (value: string) => unknown): unknown}; thenable.then(value => value);'),
		typeAware('declare const promise: Promise<string> & {extra: string}; promise.catch(() => {});'),
	],
});

// Identifier
test.snapshot({
	valid: [
		'foo()',
		'foo.bar()',
		outdent`
			function foo() {
				return async () => {};
			}
			foo()();
		`,
		outdent`
			const [foo] = [async () => {}];
			foo();
		`,
		outdent`
			function foo() {}
			foo();
		`,
		outdent`
			async function * foo() {}
			foo();
		`,
		outdent`
			var foo = async () => {};
			foo();
		`,
		outdent`
			let foo = async () => {};
			foo();
		`,
		outdent`
			const foo = 1, bar = async () => {};
			foo();
		`,
		outdent`
			async function foo() {}
			const bar = foo;
			bar();
		`,
		{
			code: outdent`
				async function foo() {}
				async function foo() {}
				foo();
			`,
			languageOptions: {parserOptions: {sourceType: 'script'}},
		},
		{
			code: outdent`
				foo();
				async function foo() {}
				async function foo() {}
			`,
			languageOptions: {parserOptions: {sourceType: 'script'}},
		},
		outdent`
			const program = {async run () {}};
			program.run()
		`,
		outdent`
			const program = {async run () {}};
			const {run} = program;
			run()
		`,
		outdent`
			const foo = async () => {};
			await foo();
		`,
		outdent`
			const foo = async () => {};
			void foo();
		`,
		{
			code: 'const foo = async () => {}; void (foo() as Promise<void>);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const foo = async () => {}; await (foo() satisfies Promise<void>);',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const foo = async () => {}; await (foo() as Promise<void>).catch(handleError);',
			languageOptions: {parser: parsers.typescript},
		},
		outdent`
			async function run() {}
			const resultOfRun = run();
		`,
		outdent`
			async function run() {}
			resultOfRun = run();
		`,
		'for (const statement of statements) { statement() };',
		// #2946: lock in that `let`/`var` (and by extension `using`/`await using`)
		// still fall through under `@typescript-eslint/parser`, preserving the
		// rule's intentional const-only behavior alongside the kind fallback.
		{
			code: outdent`
				let foo = async () => {};
				foo();
			`,
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		outdent`
			const foo = async () => {};
			foo();
		`,
		outdent`
			const foo = async () => {};
			foo?.();
		`,
		outdent`
			const foo = async () => {};
			const x = condition ? foo() : null;
		`,
		outdent`
			const foo = async () => {};
			foo().then(foo);
		`,
		outdent`
			const foo = async function () {}, bar = 1;
			foo(bar);
		`,
		outdent`
			foo();
			async function foo() {}
		`,
		outdent`
			const foo = async () => {};
			if (true) {
				alert();
			} else {
				foo();
			}
		`,
		// #2946: the TypeScript parser does not populate `definition.kind`, so
		// falling back to the parent `VariableDeclaration.kind` is required to
		// still flag top-level async-function calls under `@typescript-eslint/parser`.
		{
			code: outdent`
				const foo = async () => {};
				foo();
			`,
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'const foo = async () => {}; (foo() as Promise<void>);',
			languageOptions: {parser: parsers.typescript},
		},
		// `await` is a unary expression, which is not allowed as the left operand of `**`
		outdent`
			const foo = async () => {};
			foo() ** 2;
		`,
		{
			code: 'const foo = async () => {}; foo()! ** 2;',
			languageOptions: {parser: parsers.typescript},
		},
		'const foo = async () => {}; foo?.() ** 2;',
		'const foo = async () => {}; (foo()) ** 2;',
		// `await foo().bar` awaits `.bar`, not the promise, so there is no suggestion
		'const foo = async () => {}; foo().bar;',
		'const foo = async () => {}; foo()[0] ** 2;',
		'const foo = async () => {}; foo()();',
		'const foo = async () => {}; foo()?.bar;',
		{
			code: 'const foo = async () => {}; foo()!.bar;',
			languageOptions: {parser: parsers.typescript},
		},
		'const foo = async () => {}; (foo()).bar;',
		'const foo = async () => {}; foo()`bar`;',
	],
});

// Cached promise assignments
test.snapshot({
	valid: [
		...['cache.promise', 'cache["promise"]'].flatMap(target => ['=', '??=', '||=', '&&='].flatMap(operator => [
			`${target} ${operator} (async () => {})();`,
			`${target} ${operator} promise.then(onFulfilled).catch(onRejected).finally(onFinally);`,
			`async function run() {} ${target} ${operator} run();`,
		])),
		'promise ??= (async () => {})();',
		'promise ||= source.then(onFulfilled);',
		'async function run() {} promise &&= run();',
		outdent`
			cache.promise = (async () => {
				try {
					return await run();
				} catch (error) {
					console.error(error);
				}
				return null;
			})();
		`,
		'cache.promise = (async function() {})();',
		'(cache).promise = (((async () => {})()));',
		'cache.promise = (async () => {})?.();',
		'cache.promise = promise?.then?.(onFulfilled);',
		'async function run() {} cache.promise = run?.();',
		{
			code: outdent`
				async function run() {}
				cache.promise = (async () => {})() as Promise<void>;
				cache.promise ??= promise.then(onFulfilled)!;
				cache.promise ||= run() satisfies Promise<void>;
				cache.promise &&= <Promise<void>>(async () => {})();
				cache.promise = (run?.() as Promise<void>)!;
				cache.promise ??= promise?.then?.(onFulfilled) satisfies Promise<void>;
			`,
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		'cache.promise += (async () => {})();',
		'cache.promise *= promise.then(onFulfilled);',
		'async function run() {} cache.promise -= run();',
		'cache[(async () => {})()] = value;',
		'cache[promise.then(onFulfilled)] ??= value;',
		'async function run() {} cache[run()] ||= value;',
		'cache.promise = !(async () => {})();',
		'cache.promise = promise.then(onFulfilled).value;',
		'async function run() {} cache.promise = condition ? run() : undefined;',
		{
			code: 'async function run() {} cache[run() as string] = value;',
			languageOptions: {parser: parsers.typescript},
		},
		'async function run() {} cache[run()] ??= run();',
		'async function run() {} run().promise = run();',
		'async function run() {} cache.promise = run(run());',
	],
});

// In `Promise` methods
test.snapshot({
	valid: [
		outdent`
			const foo = async () => {};
			await Promise.all([
				(async () => {})(),
				/* hole */,
				foo(),
				foo?.(),
				foo.then(bar),
				foo.catch(bar),
			]);
			await Promise.allSettled([foo()]);
			await Promise?.any([foo()]);
			await Promise.race?.([foo()]);
		`,
		outdent`
			async function getStat() {}
			const [core, pure, bundle] = await Promise.all([
				getStat('core-js'),
				ALL && getStat('core-js-pure'),
				ALL && getStat('core-js-bundle'),
			]);
		`,
		outdent`
			async function getStat() {}
			const [core] = await Promise.all([
				ALL ? getStat('core-js') : getStat('core-js-pure'),
			]);
		`,
		outdent`
			const foo = async () => {};
			const promise = Promise.all([
				(async () => {})(),
				foo(),
				foo.then(bar),
				foo.catch(bar),
			]);
			await promise;
		`,
		'const promise = (async () => {})()',
		{
			code: 'const promise = (async () => {})() as Promise<void>',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		outdent`
			const runAsync = async () => {};
			const value = true;
			await Promise.all([runAsync() && value]);
		`,
	],
});

test({
	valid: [
		'await foo',
		'await foo()',
		outdent`
			try {
				await run()
			} catch {
				process.exit(1)
			}
		`,
	],
	invalid: [],
});

// Svelte component scripts have framework-specific top-level `await` behavior.
test.svelte({
	valid: [
		{
			code: outdent`
				<script lang="ts">
					async function loadCached(): Promise<string> {
						return fetch('https://example.com');
					}

					let hotfixesPromise = $state(loadCached());
				</script>

				{#await hotfixesPromise}
					fetching...
				{/await}
			`,
			filename: 'example.svelte',
			languageOptions: {
				parserOptions: {
					parser: parsers.typescript.implementation,
				},
			},
		},
	],
	invalid: [],
});
