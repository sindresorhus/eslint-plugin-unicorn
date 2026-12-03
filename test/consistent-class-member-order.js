import test from 'node:test';
import {Linter} from 'eslint';
import outdent from 'outdent';
import plugin from '../index.js';
import {getTester, parsers} from './utils/test.js';
import {DEFAULT_LANGUAGE_OPTIONS} from './utils/language-options.js';

const {ruleId, rule, test: ruleTest} = getTester(import.meta);

const customOrder = [
	'private-field',
	'public-field',
	'static-field',
	'constructor',
	'private-method',
	'public-method',
	'static-method',
	'static-block',
];

ruleTest.snapshot({
	valid: [
		'class Foo {}',
		'class Foo { #privateField = 1; }',
		'class Foo { publicField = 1; }',
		'class Foo { static staticField = 1; }',
		'class Foo { constructor() {} }',
		'class Foo { #privateMethod() {} }',
		'class Foo { publicMethod() {} }',
		'class Foo { static staticMethod() {} }',
		'class Foo { static {} }',
		outdent`
			class Unicorn {
				static staticField = 1;

				static {}

				static staticMethod() {}

				#privateField = 1;
				publicField = 1;

				constructor() {}

				#privateMethod() {}
				publicMethod() {}
			}
		`,
		outdent`
			const Foo = class {
				static a = 1;
				static #c = 2;

				static {}

				static a() {}
				static #f() {}

				#a = 1;
				#b = 2;
				a = 1;
				b = 2;

				constructor() {}

				#d() {}
				#e() {}
				a() {}
				b() {}
			};
		`,
		outdent`
			class SearchQuery {
				static escapeValue() {}
				static from() {}

				#queryParts = [];

				constructor() {}

				get() {}
			}
		`,
		outdent`
			class Foo {
				static get staticGetter() {}
				static set staticSetter(value) {}
				get #privateGetter() {}
				set #privateSetter(value) {}
				get publicGetter() {}
				set publicSetter(value) {}
			}
		`,
		{
			code: outdent`
				abstract class Foo {
					static staticField: string;

					static staticMethod(): void {}

					private privateField: string;
					protected protectedField: string;
					public publicField: string;
					declare declaredField: string;

					constructor() {}

					private privateMethod(): void {}
					abstract protected protectedMethod(): void;
					abstract public publicMethod(): void;
				}
			`,
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: outdent`
				class Foo {
					static accessor staticAccessor = 1;
					private accessor privateAccessor = 1;
					accessor publicAccessor = 1;
				}
			`,
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: outdent`
				class Foo {
					#privateField = 1;
					publicField = 1;
					static staticField = 1;

					constructor() {}

					#privateMethod() {}
					publicMethod() {}
					static staticMethod() {}

					static {}
				}
			`,
			options: [{order: customOrder}],
		},
		{
			code: outdent`
				class Foo {
					static staticField = 1;
					static {}
					field = 1;
				}
			`,
			options: [{}],
		},
	],
	invalid: [
		outdent`
			class Singleton {
				onePublicMethod() {}

				static getInstance() {}
			}
		`,
		// String literal key resolves to a name.
		outdent`
			class Foo {
				publicMethod() {}
				static 'create'() {}
			}
		`,
		// Numeric literal key resolves to a name.
		outdent`
			class Foo {
				publicMethod() {}
				static 1_000() {}
			}
		`,
		// Dynamic computed key falls back to the group label without a name.
		outdent`
			class Foo {
				publicMethod() {}
				static [getName()]() {}
			}
		`,
		// Getters and setters are named like other methods.
		outdent`
			class Foo {
				get publicValue() {}
				static set sharedValue(value) {}
			}
		`,
		outdent`
			class Foo {
				constructor() {}

				field = 1;
			}
		`,
		outdent`
			class Foo {
				publicField = 1;
				#privateField = 1;
			}
		`,
		outdent`
			class Foo {
				['computedField'] = 1;
				#privateField = 1;
			}
		`,
		outdent`
			class Foo {
				field = 1;
				static staticField = 1;
			}
		`,
		'class Foo { field = 1; static staticField = 1; }',
		outdent`
			class Foo {
				field = 1;
				// Keep this comment attached.
				static staticField = 1;
			}
		`,
		outdent`
			class Foo {
				publicMethod() {}
				#privateMethod() {}
			}
		`,
		outdent`
			class Foo {
				method() {}
				static staticMethod() {}
			}
		`,
		outdent`
			class Foo {
				static {}
				static staticField = 1;
			}
		`,
		outdent`
			class Foo {
				publicMethod() {}
				#privateMethod() {}
				constructor() {}
				publicField = 1;
				#privateField = 1;
				static {}
				static staticField = 1;
				static staticMethod() {}
			}
		`,
		{
			code: outdent`
				abstract class Foo {
					protected protectedField: string;
					private privateField: string;

					abstract public publicMethod(): void;
					private privateMethod(): void {}
				}
			`,
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: outdent`
				class Foo {
					accessor publicAccessor = 1;
					private accessor privateAccessor = 1;
				}
			`,
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		{
			code: outdent`
				class Foo {
					static staticField = 1;
					publicField = 1;
				}
			`,
			options: [{order: customOrder}],
		},
		// Index signatures have no group and are skipped
		{
			code: outdent`
				class Foo {
					method() {}
					[key: string]: unknown;
					firstField = 1;
					secondField = 2;
				}
			`,
			languageOptions: {
				parser: parsers.typescript,
			},
		},
		outdent`
			class Foo {
			method() {}
			field = 1;
			}
		`,
		// Members of the same group keep their order
		outdent`
			class Foo {
				method() {}
				firstField = 1;
				secondField = 2;
			}
		`,
	],
});

const verifyWithOrder = order => {
	const linter = new Linter();
	linter.verify(
		'class Foo {}',
		{
			languageOptions: DEFAULT_LANGUAGE_OPTIONS,
			plugins: {
				'rule-to-test': {
					rules: {
						[ruleId]: rule,
					},
				},
			},
			rules: {
				[`rule-to-test/${ruleId}`]: ['error', {order}],
			},
		},
	);
};

test('order option must contain each group exactly once', t => {
	t.assert.throws(() => {
		verifyWithOrder(customOrder.slice(1));
	}, {message: /should NOT have fewer than 8 items/u});
	t.assert.throws(() => {
		verifyWithOrder([...customOrder.slice(0, -1), customOrder[0]]);
	}, {message: /should NOT have duplicate items/u});
	t.assert.throws(() => {
		verifyWithOrder([...customOrder.slice(0, -1), 'unknown-group']);
	}, {message: /Value "unknown-group" should be equal to one of the allowed values/u});
});

test('uses the line ending of the file to separate the reordered members', t => {
	const linter = new Linter();
	const result = linter.verifyAndFix('class A {\r\n\tb() {}\r\n\r\n\ta = 1;\r\n}', {
		languageOptions: DEFAULT_LANGUAGE_OPTIONS,
		plugins: {
			'rule-to-test': {
				rules: {
					[ruleId]: rule,
				},
			},
		},
		rules: {
			[`rule-to-test/${ruleId}`]: 'error',
		},
	});

	t.assert.deepStrictEqual(result.messages[0].suggestions.map(({fix}) => fix.text), ['\ta = 1;\r\n\r\n\tb() {}']);
});

// A static field initializer and a static block both run in declaration order, so moving one across the other changes what runs first. The rule's documentation already says it does not autofix for this reason, so a reorder that crosses the two is not offered at all.
test('a static field is not moved across a static block', t => {
	const linter = new Linter();
	const config = {
		plugins: {unicorn: plugin},
		rules: {'unicorn/consistent-class-member-order': 'error'},
	};
	const first = code => linter.verify(code, config, 'index.js').find(problem => !problem.fatal);

	for (const [code, hasSuggestion] of [
		['class A {\n\tstatic {\n\t\trun();\n\t}\n\tstatic field = 1;\n}', false],
		['class A {\n\tstatic {\n\t\trun();\n\t}\n\tmethod() {}\n\tstatic field = 1;\n}', false],
		// No static block, so the groups are reordered against each other as usual
		['class A {\n\tmethod() {}\n\tstatic value = 2;\n}', true],
		['class A {\n\tmethod() {}\n\tfield = 1;\n}', true],
		// Only a static method moves, so the static field and the static block keep their order
		['class A {\n\tstatic field = 1;\n\tstatic {\n\t\trun();\n\t}\n\tmethod() {}\n\tstatic create() {}\n}', true],
	]) {
		const problem = first(code);

		t.assert.strictEqual(Boolean(problem?.suggestions?.length), hasSuggestion, `suggestion for \`${code}\``);
	}
});

ruleTest({
	valid: [],
	invalid: [{
		code: 'class Ordered {\n\tin() {}\n\tvalue = source\n}',
		errors: [{
			messageId: 'consistent-class-member-order',
			suggestions: [{
				messageId: 'consistent-class-member-order-suggestion',
				output: 'class Ordered {\n\tvalue = source;\n\n\tin() {}\n}',
			}],
		}],
	}],
});
