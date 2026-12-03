import nodeTest from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

test({
	valid: [
		'"foo".apply(null, []);',
		'`foo`.apply(null, []);',
		'``.apply(this, []);',
		'`\\u0066oo`.apply(null, []);',
	],
	invalid: [
		['function f() {return(factory(/* keep */)).apply(null, []);}', 'function f() {return Reflect.apply(factory(/* keep */), null, []);}'],
		['function f() {throw(factory(/* keep */)).apply(null, []);}', 'function f() {throw Reflect.apply(factory(/* keep */), null, []);}'],
		['typeof(factory(/* keep */)).apply(null, []);', 'typeof Reflect.apply(factory(/* keep */), null, []);'],
		['void(factory(/* keep */)).apply(null, []);', 'void Reflect.apply(factory(/* keep */), null, []);'],
		['function* f() {yield(factory(/* keep */)).apply(null, []);}', 'function* f() {yield Reflect.apply(factory(/* keep */), null, []);}'],
		['async function f() {await(factory(/* keep */)).apply(null, []);}', 'async function f() {await Reflect.apply(factory(/* keep */), null, []);}'],
		['for (const value of(factory(/* keep */)).apply(null, [])) {}', 'for (const value of Reflect.apply(factory(/* keep */), null, [])) {}'],
		['function f() {return(Function.prototype.apply).call(fn, null, [/* keep */]);}', 'function f() {return Reflect.apply(fn, null, [/* keep */]);}'],
	].map(([code, output]) => ({code, output, errors: 1})),
});

test({
	valid: [],
	invalid: [
		['factory(/* keep */).apply(null, [value]);', 'Reflect.apply(factory(/* keep */), null, [value]);'],
		['fn.apply(null, [/* keep */ value]);', 'Reflect.apply(fn, null, [/* keep */ value]);'],
		['Function.prototype.apply.call(object[/* keep */ key], this, []);', 'Reflect.apply(object[/* keep */ key], this, []);'],
		['(/* keep */ prepare(), fn).apply(this, []);', 'Reflect.apply((/* keep */ prepare(), fn), this, []);'],
		['fn.apply(null, [\r\n  // keep\r\n  value,\r\n]);', 'Reflect.apply(fn, null, [\r\n  // keep\r\n  value,\r\n]);'],
	].map(([code, output]) => ({code, output, errors: 1})),
});

const linter = new Linter();

const linterConfig = {
	plugins: {unicorn: {rules: {'prefer-reflect-apply': rule}}},
	rules: {'unicorn/prefer-reflect-apply': 'error'},
};

nodeTest('reflect apply fixes keep compact return and throw statements intact', t => {
	for (const statement of ['return', 'throw']) {
		const code = outdent`
			let calls = 0;
			function factory() {calls++; return () => 3;}
			function read() {${statement}(factory(/* keep */)).apply(null, []);}
			let result;
			try { result = read(); } catch (error) { result = error; }
			JSON.stringify({result, calls});
		`;
		const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
		t.assert.ok(output.includes(`${statement} Reflect.apply(factory(/* keep */), null, [])`));
		for (const source of [code, output]) {
			t.assert.strictEqual(runInNewContext(source), '{"result":3,"calls":1}');
		}
	}
});

nodeTest('optional target chains preserve missing targets and argument evaluation', t => {
	for (const [initialization, missing] of [
		['null', true],
		['undefined', true],
		['{value(input) { calls.push("call"); return input; }, getValue() { calls.push("factory"); return this.value; }}', false],
	]) {
		for (const [expression, usesFactory] of [
			['object?.value.apply(null, [record()])', false],
			['object?.["value"]["apply"](null, [record()])', false],
			['object?.getValue().apply(null, [record()])', true],
			['object?.getValue?.().apply(null, [record()])', true],
			['wrapper.value?.value.apply(null, [record()])', false],
		]) {
			const code = outdent`
				const calls = [];
				function record() { calls.push("argument"); return "argument"; }
				const object = ${initialization};
				const wrapper = {value: object};
				const result = ${expression};
				JSON.stringify({result, calls});
			`;
			const expected = missing
				? '{"calls":[]}'
				: JSON.stringify({result: 'argument', calls: [...(usesFactory ? ['factory'] : []), 'argument', 'call']});
			const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
			t.assert.strictEqual(runInNewContext(code), expected);
			t.assert.strictEqual(runInNewContext(output), expected);
			t.assert.strictEqual(output, code);
			t.assert.strictEqual(fixed, false);
			t.assert.deepStrictEqual(messages, []);
		}
	}
});

nodeTest('grouped optional targets retain autofixes and existing call failures', t => {
	for (const [initialization, expected] of [
		['null', 'TypeError'],
		['undefined', 'TypeError'],
		['{value() { return 2; }}', 2],
	]) {
		const code = `const object = ${initialization}; let result; try { result = (object?.value).apply(null, []); } catch (error) { result = error.name; } result;`;
		const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
		t.assert.strictEqual(output, code.replace('(object?.value).apply(null, [])', 'Reflect.apply(object?.value, null, [])'));
		t.assert.strictEqual(runInNewContext(code), expected);
		t.assert.strictEqual(runInNewContext(output), expected);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
	}
});

nodeTest('known nullish targets throw before evaluating the argument list', t => {
	for (const initialization of ['null', 'undefined']) {
		const code = `const target = ${initialization}; let calls = 0; try { target.apply(null, [calls++]); } catch {} calls;`;
		const {output, fixed} = linter.verifyAndFix(code, linterConfig);
		t.assert.strictEqual(runInNewContext(code), 0);
		t.assert.strictEqual(runInNewContext(output), 0);
		t.assert.strictEqual(fixed, false);
	}
});

for (const [position, getExpression] of [
	['direct apply', effect => `value[(${effect}, "apply")](null, [])`],
	['prototype', effect => `Function[(${effect}, "prototype")].apply.call(value, null, [])`],
	['prototype apply', effect => `Function.prototype[(${effect}, "apply")].call(value, null, [])`],
	['prototype call', effect => `Function.prototype.apply[(${effect}, "call")](value, null, [])`],
]) {
	nodeTest(`computed ${position} keys preserve their evaluation`, t => {
		for (const [effect, expected] of [
			['count++', 1],
			['fail()', 'RangeError'],
		]) {
			const code = outdent`
				let count = 0;
				function fail() { throw new RangeError("key"); }
				function value() { return count; }
				let result;
				try { result = ${getExpression(effect)}; } catch (error) { result = error.name; }
				result;
			`;
			const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
			t.assert.strictEqual(runInNewContext(code), expected);
			t.assert.strictEqual(runInNewContext(output), expected);
			t.assert.strictEqual(output, code);
			t.assert.strictEqual(fixed, false);
			t.assert.deepStrictEqual(messages, []);
		}
	});
}

nodeTest('literal and static template method names retain safe autofixes', t => {
	for (const expression of [
		'value.apply(null, [2])',
		'value["apply"](null, [2])',
		'value[`apply`](null, [2])',
		'Function.prototype.apply.call(value, null, [2])',
		'Function["prototype"]["apply"]["call"](value, null, [2])',
		'Function[`prototype`][`apply`][`call`](value, null, [2])',
	]) {
		const code = `function value(input) { return input + 1; } ${expression};`;
		const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
		t.assert.strictEqual(output, 'function value(input) { return input + 1; } Reflect.apply(value, null, [2]);');
		t.assert.strictEqual(runInNewContext(code), 3);
		t.assert.strictEqual(runInNewContext(output), 3);
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
	}
});

nodeTest('computed targets and sequence target arguments keep their evaluation order', t => {
	for (const [expression, replacement] of [
		[
			'object[(/* target */ record("target"), "value")].apply(null, [/* argument */ record("argument")])',
			'Reflect.apply(object[(/* target */ record("target"), "value")], null, [/* argument */ record("argument")])',
		],
		[
			'Function.prototype.apply.call((/* target */ record("target"), value), null, [/* argument */ record("argument")])',
			'Reflect.apply((/* target */ record("target"), value), null, [/* argument */ record("argument")])',
		],
	]) {
		const code = outdent`
			const calls = [];
			function record(value) { calls.push(value); return value; }
			function value() { calls.push("call"); return calls; }
			const object = {value};
			JSON.stringify(${expression});
		`;
		const {output, fixed, messages} = linter.verifyAndFix(code, linterConfig);
		t.assert.strictEqual(output, code.replace(expression, () => replacement));
		t.assert.strictEqual(runInNewContext(code), '["target","argument","call"]');
		t.assert.strictEqual(runInNewContext(output), runInNewContext(code));
		t.assert.strictEqual(fixed, true);
		t.assert.deepStrictEqual(messages, []);
	}
});

const MESSAGE_ID = 'prefer-reflect-apply';

const errors = [
	{
		messageId: MESSAGE_ID,
	},
];

test({
	valid: [
		// `super` is not a valid standalone expression
		'class A extends B { m() { return super.apply(null, [1]); } }',
		'foo.apply();',
		'foo.apply(null);',
		'foo.apply(this);',
		'foo.apply(null, 42);',
		'foo.apply(this, 42);',
		'foo.apply(bar, arguments);',
		'[].apply(null, [42]);',
		'foo.apply(bar);',
		'foo.apply(bar, []);',
		'foo.apply;',
		'apply;',
		'Reflect.apply(foo, null);',
		'Reflect.apply(foo, null, [bar]);',
		// Computed method expressions are ignored, even when their name can be inferred
		'const apply = "apply"; foo[apply](null, [42]);',
		'foo["ap" + "ply"](null, [42]);',
		'Function["proto" + "type"].apply.call(foo, null, []);',
		'Function.prototype["ap" + "ply"].call(foo, null, []);',
		'Function.prototype.apply["ca" + "ll"](foo, null, []);',
		'foo?.["apply"](null, []);',
		'foo["apply"]?.(null, []);',
		'Function.prototype.apply?.call(foo, null, []);',
		'object?.value.apply(null, []);',
		'object?.getValue().apply(null, []);',
		'((object?.value.apply))(null, []);',
		...[
			'object?.value!.apply(null, []);',
			'object?.getValue()!.apply(null, []);',
			'object?.getValue<Function>().apply(null, []);',
		].map(code => ({code, languageOptions: {parser: parsers.typescript}})),
		{
			code: 'foo[("apply" as const)](null, []);',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		{
			code: 'foo.apply(null, [42]);',
			output: 'Reflect.apply(foo, null, [42]);',
			errors,
		},
		{
			// Empty array argument list
			code: 'foo.apply(null, []);',
			output: 'Reflect.apply(foo, null, []);',
			errors,
		},
		{
			// Parenthesized callee object
			code: '(foo.bar).apply(null, [42]);',
			output: 'Reflect.apply(foo.bar, null, [42]);',
			errors,
		},
		{
			code: 'foo.bar.apply(null, [42]);',
			output: 'Reflect.apply(foo.bar, null, [42]);',
			errors,
		},
		{
			code: 'Function.prototype.apply.call(foo, null, [42]);',
			output: 'Reflect.apply(foo, null, [42]);',
			errors,
		},
		{
			code: 'Function.prototype.apply.call(foo.bar, null, [42]);',
			output: 'Reflect.apply(foo.bar, null, [42]);',
			errors,
		},
		{
			code: 'foo.apply(null, arguments);',
			output: 'Reflect.apply(foo, null, arguments);',
			errors,
		},
		{
			code: 'Function.prototype.apply.call(foo, null, arguments);',
			output: 'Reflect.apply(foo, null, arguments);',
			errors,
		},
		{
			code: 'foo.apply(this, [42]);',
			output: 'Reflect.apply(foo, this, [42]);',
			errors,
		},
		{
			code: 'Function.prototype.apply.call(foo, this, [42]);',
			output: 'Reflect.apply(foo, this, [42]);',
			errors,
		},
		{
			code: 'foo.apply(this, arguments);',
			output: 'Reflect.apply(foo, this, arguments);',
			errors,
		},
		{
			code: 'Function.prototype.apply.call(foo, this, arguments);',
			output: 'Reflect.apply(foo, this, arguments);',
			errors,
		},
		{
			code: 'foo["apply"](null, [42]);',
			output: 'Reflect.apply(foo, null, [42]);',
			errors,
		},
		{
			code: 'foo[`apply`](null, [42]);',
			output: 'Reflect.apply(foo, null, [42]);',
			errors,
		},
		{
			code: '((object?.value))["apply"](null, []);',
			output: 'Reflect.apply(object?.value, null, []);',
			errors,
		},
		{
			code: '(object?.getValue()).apply(null, []);',
			output: 'Reflect.apply(object?.getValue(), null, []);',
			errors,
		},
		...[
			['(object?.value as Function).apply(null, []);', 'Reflect.apply(object?.value as Function, null, []);'],
			['(object?.value!).apply(null, []);', 'Reflect.apply(object?.value!, null, []);'],
		].map(([code, output]) => ({
			code,
			output,
			languageOptions: {parser: parsers.typescript},
			errors,
		})),
		...[
			['(foo as Function)["apply"](null, []);', 'Reflect.apply(foo as Function, null, []);'],
			['(foo!)["apply"](null, []);', 'Reflect.apply(foo!, null, []);'],
			['(foo as /* keep */ Function).apply(null, []);', 'Reflect.apply(foo as /* keep */ Function, null, []);'],
		].map(([code, output]) => ({
			code, output, languageOptions: {parser: parsers.typescript}, errors,
		})),

		// A parenthesized sequence expression target must keep its parentheses
		{
			code: '(0, fn).apply(this, []);',
			output: 'Reflect.apply((0, fn), this, []);',
			errors: 1,
		},
		{
			code: 'Function.prototype.apply.call((0, fn), this, []);',
			output: 'Reflect.apply((0, fn), this, []);',
			errors: 1,
		},
		{
			code: '(a, b).apply(null, [1]);',
			output: 'Reflect.apply((a, b), null, [1]);',
			errors: 1,
		},

		// A comment in removed call syntax is preserved by not fixing
		...[
			'(/* keep */ fn).apply(null, []);',
			'fn.apply((/* keep */ null), []);',
			'fn.apply(null, (/* keep */ []));',
			'Function.prototype.apply.call((/* keep */ fn), null, []);',
			'Function.prototype /* keep */.apply.call(fn, null, []);',
		].map(code => ({code, errors: 1})),
		{
			code: 'fn.apply(/* keep */ this, []);',
			errors: 1,
		},
		{
			code: 'fn.apply(this, /* keep */ []);',
			errors: 1,
		},
		{
			code: 'fn /* keep */.apply(this, []);',
			errors: 1,
		},
		{
			code: 'fn[/* keep */ "apply"](null, []);',
			errors: 1,
		},
		// `super` is not a valid standalone expression
		{
			code: 'class A extends B { m() { return super.method.apply(this, [1]); } }',
			output: 'class A extends B { m() { return Reflect.apply(super.method, this, [1]); } }',
			errors: 1,
		},
	],
});

nodeTest('grouped optional targets fail before evaluating side effects in the argument list', t => {
	const linter = new Linter();
	const config = {plugins: {unicorn: {rules: {'prefer-reflect-apply': rule}}}, rules: {'unicorn/prefer-reflect-apply': 'error'}};
	for (const argument of ['record()', '...items']) {
		const code = outdent`
			let calls = 0;
			const record = () => calls++;
			const items = { *[Symbol.iterator]() { yield record(); } };
			const object = undefined;
			try { (object?.value).apply(null, [${argument}]); } catch {}
			calls;
		`;
		const {output} = linter.verifyAndFix(code, config);
		t.assert.strictEqual(runInNewContext(code), 0);
		t.assert.strictEqual(runInNewContext(output), 0);
	}
});
