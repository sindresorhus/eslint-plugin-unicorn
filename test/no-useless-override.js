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

test.svelte({
	testerOptions: {languageOptions: {parserOptions: {parser: typescriptEslintParser}}},
	valid: [
		outdent`
			<script lang="ts">
				class Base { protected run(...args: string[]) { return args.length; } }
				class Child extends Base { run(...args: string[]) { return super.run(...args); } }
				const value = new Child().run("x");
			</script>
			{value}
		`,
	],
	invalid: [
		{
			code: '<script>class Child extends Parent { run(...args) { return super.run(...args); } }</script>',
			output: '<script>class Child extends Parent { }</script>',
			errors: 1,
		},
	],
});

test({
	valid: [
		'class Base { static name(...args) { return args.length; } } class Child extends Base { static name(...args) { return super.name(...args); } } Child.name(1);',
		'class Base { static length(...args) { return args.length; } } class Child extends Base { static ["length"](...args) { return super.length(...args); } } Child.length(1);',
		'const key = "foo"; const alias = key; { const key = "bar"; class Child extends Base { [alias](...args) { return super[key](...args); } } }',
		'const key = "foo"; const alias = key; { const key = "bar"; class Child extends Base { [alias]() {} foo(...args) { return super.foo(...args); } } }',
		'class Child extends Base { [Symbol.iterator](...args) { return super["Symbol(Symbol.iterator)"](...args); } }',
		'class Child extends Base { [getKey()]() {} foo(...args) { return super.foo(...args); } }',
		...[
			'class Base { protected run(...args: string[]) { return args.length; } } class Child extends Base { run(...args: string[]) { return super.run(...args); } } new Child().run("value");',
			'class Base { protected run(...args: string[]) { return args.length; } } class Child extends Base { run(...args) { return super.run(...args); } } new Child().run("value");',
			'class Base { run(...args: string[]) { return args.length; } } class Child extends Base { run(...args) { return super.run(...args); } } new Child().run(42);',
			'class Base { run(...args: unknown[]) { return args.length; } } class Child extends Base { run(...args: string[]) { return super.run(...args); } }',
			outdent`
				class Base { query<Result = unknown>(...args: [string]): Result | undefined { return undefined; } }
				class Child extends Base { override query<Result = {id: string}>(...args: [string]): Result | undefined { return super.query<Result>(...args); } }
				new Child().query("key")?.id;
			`,
			outdent`
				class Base { query<Value extends string>(...args: []): Value | "default" { return "default"; } }
				class Child extends Base { override query<Value extends string>(...args: []): "default" { return super.query(...args); } }
				const result: "default" = new Child().query<"custom">();
			`,
			outdent`
				class Base { run(...args: unknown[]): Promise<void> { throw new Error("failed"); } }
				class Child extends Base { async run(...args) { return super.run(...args); } }
				new Child().run().catch(handleError);
			`,
		].map(code => typeAware(code)),
	],
	invalid: [
		{
			code: 'class Child extends Parent {\n field = value\n method(...args) { return super.method(...args); }\n ["key"]() {}\n}',
			output: 'class Child extends Parent {\n field = value;\n\n ["key"]() {}\n}',
			errors: 1,
		},
		{
			code: 'class Child extends Parent {\n field = value\n method(...args) { return super.method(...args); }\n [key] = value\n}',
			output: 'class Child extends Parent {\n field = value;\n\n [key] = value\n}',
			errors: 1,
		},
		{
			code: 'class Child extends Parent {\n field = value\n method(...args) { return super.method(...args); }\n *items() {}\n}',
			output: 'class Child extends Parent {\n field = value;\n\n *items() {}\n}',
			errors: 1,
		},
		{
			code: 'class Child extends Parent {\n field = value\n first(...args) { return super.first(...args); }\n second(...args) { return super.second(...args); }\n ["key"]() {}\n}',
			output: 'class Child extends Parent {\n field = value;\n\n\n ["key"]() {}\n}',
			errors: 2,
		},
		{
			code: 'class Child extends Parent {\n field\n method(...args) { return super.method(...args); }\n ["key"]() {}\n}',
			output: 'class Child extends Parent {\n field\n\n ["key"]() {}\n}',
			errors: 1,
		},
		{
			...typeAware(outdent`
				class Base { run(...args: number[]) { return args.length; } }
				class Child extends Base {
					accessor field = value
					run(...args: number[]) { return super.run(...args); }
					["key"]() {}
				}
			`),
			output: outdent`
				class Base { run(...args: number[]) { return args.length; } }
				class Child extends Base {
					accessor field = value;

					["key"]() {}
				}
			`,
			errors: 1,
		},
	],
});

test.snapshot({
	valid: [
		// No superclass.
		'class Foo { foo(...args) { return super.foo(...args); } }',
		// Different method name.
		'class Foo extends Bar { foo(...args) { return super.bar(...args); } }',
		// Removing a later method would reveal the earlier definition.
		'class Foo extends Bar { foo() { return 1; } foo(...args) { return super.foo(...args); } }',
		'class Foo extends Bar { get foo() { return 1; } ["foo"](...args) { return super.foo(...args); } }',
		'class Foo extends Bar { static [Symbol.iterator]() { return 1; } static [Symbol.iterator](...args) { return super[Symbol.iterator](...args); } }',
		'class Base { run(...values) { return values; } } class Child extends Base { run(value) { return super.run(value); } } new Child().run(1, 2);',
		'class Base { run(...values) { return values; } } class Child extends Base { run(value, ...rest) { return super.run(value, ...rest); } } new Child().run();',
		'class Base { ["constructor"]() { return 1; } } class Child extends Base { ["constructor"](...values) { return super["constructor"](...values); } } new Child().constructor();',
		'class Foo extends Bar { foo() { return super.foo(); } }',
		'class Foo extends Bar { foo(a, b) { return super.foo(a, b); } }',
		'class Foo extends Bar { foo(a, ...rest) { return super.foo(a, ...rest); } }',
		// Constructor is handled by `no-useless-constructor`.
		'class Foo extends Bar { constructor(a) { super(a); } }',
		// Getters and setters (paired-accessor shadowing makes removal unsafe).
		'class Foo extends Bar { get foo() { return super.foo; } }',
		'class Foo extends Bar { set foo(value) { super.foo = value; } }',
		// Adds logic.
		'class Foo extends Bar { foo(a) { log(); return super.foo(a); } }',
		'class Foo extends Bar { foo(a) { return super.foo(a) + 1; } }',
		'class Foo extends Bar { foo(a) { this.x = a; return super.foo(a); } }',
		// Transformed, extra, or missing arguments.
		'class Foo extends Bar { foo(a) { return super.foo(a + 1); } }',
		'class Foo extends Bar { foo(a) { return super.foo(); } }',
		'class Foo extends Bar { foo(a) { return super.foo(a, 1); } }',
		'class Foo extends Bar { foo(a, b) { return super.foo(b, a); } }',
		'class Foo extends Bar { foo(...args) { return super.foo(...args, 1); } }',
		'class Foo extends Bar { foo(a) { return super.foo(b); } }',
		// Default and destructured parameters.
		'class Foo extends Bar { foo(a = 1) { return super.foo(a); } }',
		'class Foo extends Bar { foo({a}) { return super.foo({a}); } }',
		'class Foo extends Bar { foo([a]) { return super.foo([a]); } }',
		// Legacy `arguments` forwarding (only equivalent with no named params).
		'class Foo extends Bar { foo() { return super.foo(...arguments); } }',
		// Optional chaining changes semantics.
		'class Foo extends Bar { foo(a) { return super.foo?.(a); } }',
		// `super` used in a nested function rebinds nothing useful here; not a direct passthrough.
		'class Foo extends Bar { foo(a) { return () => super.foo(a); } }',
		// Dynamic computed name cannot be matched.
		'class Foo extends Bar { [key](a) { return super[key](a); } }',
		// Computed keys with side effects must keep their evaluation.
		'class Foo extends Bar { [(calls++, "foo")](...args) { return super.foo(...args); } }',
		'class Foo extends Bar { [(key = "foo")](...args) { return super.foo(...args); } }',
		'class Foo extends Bar { [(tag`key`, "foo")](...args) { return super.foo(...args); } }',
		'class Foo extends Bar { foo(...args) { return super[([...items], "foo")](...args); } }',
		// A rest parameter forwarded as an array, not spread, changes what the parent receives.
		'class Foo extends Bar { foo(...args) { return super.foo(args); } }',
		// Spreading a non-rest parameter is not plain forwarding.
		'class Foo extends Bar { foo(a) { return super.foo(...a); } }',
		// The call target is `super.foo.call`, not `super.foo`.
		'class Foo extends Bar { foo(a) { return super.foo.call(this, a); } }',
		// Class fields are own properties, not prototype methods, so the rule ignores them.
		'class Foo extends Bar { foo = (a) => super.foo(a); }',
		// Async wrappers can change throws, promise identity, and timing.
		'class Foo extends Bar { async foo(...args) { return super.foo(...args); } }',
		// Statement-form passthrough does not return the result.
		'class Foo extends Bar { foo(...args) { super.foo(...args); } }',
		// Generators are not supported.
		'class Foo extends Bar { * foo(a) { yield* super.foo(a); } }',
		// Empty body.
		'class Foo extends Bar { foo() {} }',
		// A lone empty statement is not a super-forwarding body.
		'class Foo extends Bar { foo() { ; } }',
		// `void` wraps the call in a `UnaryExpression`, so it is not a plain passthrough.
		'class Foo extends Bar { foo(a) { return void super.foo(a); } }',
		// A sequence expression is not a plain super call.
		'class Foo extends Bar { foo(a) { (super.foo(a), 0); } }',
		// The rest parameter is spread under a different name.
		'class Foo extends Bar { foo(...args) { return super.foo(...other); } }',
		// A `'use strict'` directive makes the body two statements.
		'class Foo extends Bar { foo(a) { "use strict"; return super.foo(a); } }',
		// A tagged template is not a call expression.
		'class Foo extends Bar { foo(a) { return super.foo`x`; } }',
		// `new super.foo(a)` constructs rather than forwards.
		'class Foo extends Bar { foo(a) { return new super.foo(a); } }',
	],
	invalid: [
		'class Foo extends Bar { foo(...args) { return super.foo(...args); } }',
		'class Foo extends Bar { static foo(...args) { return super.foo(...args); } }',
		// Computed but statically-known matching name.
		'class Foo extends Bar { ["foo"](...args) { return super["foo"](...args); } }',
		// Mixed dot and computed access resolve to the same name.
		'class Foo extends Bar { foo(...args) { return super["foo"](...args); } }',
		// A well-known symbol key is matched.
		'class Foo extends Bar { [Symbol.iterator](...args) { return super[Symbol.iterator](...args); } }',
		// A constant computed key is resolved in scope.
		'const key = "foo"; class Foo extends Bar { [key](...args) { return super[key](...args); } }',
		// The static `"constructor"` key does not shadow the prototype's constructor.
		'class Foo extends Bar { static ["constructor"](...args) { return super["constructor"](...args); } }',
		// A trailing comma after the spread adds no argument node.
		'class Foo extends Bar { foo(...args) { return super.foo(...args,); } }',
		// A parenthesized callee still resolves to the same method.
		'class Foo extends Bar { foo(...args) { return (super.foo)(...args); } }',
		// A template-literal computed key resolves to a static name.
		'class Foo extends Bar { [`foo`](...args) { return super[`foo`](...args); } }',
		// Parentheses around the super call do not affect matching.
		'class Foo extends Bar { foo(...args) { return (super.foo(...args)); } }',
		// Class expression.
		'const Foo = class extends Bar { foo(...args) { return super.foo(...args); } };',
		// Exported.
		'export class Foo extends Bar { foo(...args) { return super.foo(...args); } }',
		'export default class Foo extends Bar { foo(...args) { return super.foo(...args); } }',
		// Multiple methods, only the useless one is removed.
		outdent`
			class Foo extends Bar {
				foo(...args) {
					return super.foo(...args);
				}

				bar(a) {
					log();
					return super.bar(a);
				}
			}
		`,
		// Comments inside are preserved (reported, but not auto-fixed).
		outdent`
			class Foo extends Bar {
				foo(...args) {
					// Keep me.
					return super.foo(...args);
				}
			}
		`,
	],
});

test({
	valid: [],
	invalid: [
		{
			code: 'class Foo extends Bar { static foo() { return 1; } foo(...args) { return super.foo(...args); } }',
			output: 'class Foo extends Bar { static foo() { return 1; } }',
			errors: [{messageId: 'no-useless-override'}],
		},
	],
});

test.snapshot({
	testerOptions: {
		languageOptions: {
			parser: parsers.typescript,
		},
	},
	valid: [
		// Accessibility modifiers change the API surface.
		'class Foo extends Bar { public foo(...args) { return super.foo(...args); } }',
		'class Foo extends Bar { protected foo(...args) { return super.foo(...args); } }',
		'class Foo extends Bar { private foo(...args) { return super.foo(...args); } }',
		// Decorators change behavior.
		'class Foo extends Bar { @decorator foo(...args) { return super.foo(...args); } }',
		// A parameter decorator registers metadata when the method is defined.
		'class Foo extends Bar { foo(@decorator ...args) { return super.foo(...args); } }',
		// Abstract methods have no body.
		'abstract class Foo extends Bar { abstract foo(a): void; }',
		// Type-cast and non-null assertions on arguments signal intent.
		'class Foo extends Bar { foo(a) { return super.foo(a as any); } }',
		'class Foo extends Bar { foo(a) { return super.foo(a!); } }',
		'class Foo extends Bar { foo(a) { return super.foo(a satisfies number); } }',
		// An old-style type cast wraps the call, so it is not a plain passthrough.
		'class Foo extends Bar { foo(a) { return <number>super.foo(a); } }',
		// A leading `this` parameter changes the param/argument count (documented limitation).
		'class Foo extends Bar { foo(this: Foo, a) { return super.foo(a); } }',
		// Optional methods are skipped.
		'class Foo extends Bar { foo?(a) { return super.foo(a); } }',
		// A non-null assertion on the result is not a plain passthrough.
		'class Foo extends Bar { foo(a) { return super.foo(a)!; } }',
		// Removing the implementation would orphan its overload signatures.
		outdent`
			class Foo extends Bar {
				foo(a: string): void;
				foo(a: number): void;
				foo(...args: [string | number]) { return super.foo(...args); }
			}
		`,
		// Without type information, the inherited signature and visibility are unknown.
		'class Foo extends Bar { override foo(...args) { return super.foo(...args); } }',
	],
	invalid: [],
});

// Type information must confirm that removing a synchronous forwarding method preserves the public signature.
test.snapshot({
	valid: [
		// Parent is synchronous, so the `async` wrapper changes the return type.
		typeAware('class Base { foo(a: number) { return a; } } class Foo extends Base { async foo(...args: [number]) { return super.foo(...args); } }'),
		// Statement-form passthrough whose parent returns a value (removal would expose that value).
		typeAware('class Base { foo(a: number) { return a; } } class Foo extends Base { foo(...args: [number]) { super.foo(...args); } }'),
		// An `async` statement-form passthrough returns a promise, even when the parent returns nothing.
		typeAware('class Base { foo(a: number) {} } class Foo extends Base { async foo(...args: [number]) { super.foo(...args); } }'),
		// `return await super.foo()` is not a plain `return super.foo()`, so it is left alone.
		typeAware('class Base { async foo() { return 1; } } class Foo extends Base { async foo() { return await super.foo(); } }'),
		// Statement-form passthrough whose parent may return a value.
		typeAware('class Base { foo(a: number): number | undefined { return a; } } class Foo extends Base { foo(...args: [number]) { super.foo(...args); } }'),
		// Even when the parent is `async`, a wrapper returns a distinct promise.
		typeAware('class Base { async foo(a: number) { return a; } } class Foo extends Base { async foo(...args: [number]) { return super.foo(...args); } }'),
		// A synchronous parent can throw before returning its promise.
		typeAware('class Base { foo(a: number): Promise<number> { return Promise.resolve(a); } } class Foo extends Base { async foo(...args: [number]) { return super.foo(...args); } }'),
		// A void return type does not guarantee that the parent returns nothing at runtime.
		typeAware(outdent`
			const callback: (...args: number[]) => void = () => 42;
			class Base { foo(...args: number[]) { return callback(...args); } }
			class Foo extends Base { foo(...args: number[]) { super.foo(...args); } }
		`),
		// Statement-form passthrough is skipped even when the parent returns nothing.
		typeAware('class Base { foo(a: number) {} } class Foo extends Base { foo(...args: [number]) { super.foo(...args); } }'),
		// A union of void and undefined does not prove that the result can be discarded.
		typeAware('class Base { foo(a: number): void | undefined {} } class Foo extends Base { foo(...args: [number]) { super.foo(...args); } }'),
	],
	invalid: [
		// The `override` keyword is still a runtime-redundant passthrough when the signatures match.
		typeAware('class Base { foo(...args: number[]) { return args.length; } } class Foo extends Base { override foo(...args: number[]) { return super.foo(...args); } }'),
		// Quoted property access resolves the base member too.
		typeAware('class Base { foo(...args: number[]) { return args.length; } } class Foo extends Base { foo(...args: number[]) { return super["foo"](...args); } }'),
	],
});
