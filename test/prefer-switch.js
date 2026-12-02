import {test as nodeTest} from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import {parse} from 'espree';
import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test, rule} = getTester(import.meta);

const config = {
	plugins: {fixture: {rules: {'prefer-switch': rule}}},
	rules: {'fixture/prefer-switch': 'error'},
};
const linter = new Linter();

nodeTest('compares object case labels without string coercion', t => {
	const objectLabel = 'const value = 2; let result; if (value === {toString: 0}) {result = 1;} else if (value === 2) {result = 2;} else if (value === 3) {result = 3;} result;';
	const {fixed, output, messages} = linter.verifyAndFix(objectLabel, config);
	t.assert.strictEqual(fixed, true);
	t.assert.deepStrictEqual(messages, []);
	t.assert.strictEqual(runInNewContext(output), runInNewContext(objectLabel));
});

nodeTest('suggests a switch when a tagged case label can change the discriminant', t => {
	const taggedLabel = outdent`
		let value = 0;
		function advance() { value = 2; return 7; }
		let result = 'default';
		if (value === advance\`\`) { result = 'first'; }
		else if (value === 2) { result = 'second'; }
		else if (value === 3) { result = 'third'; }
		result;
	`;
	const [problem] = linter.verify(taggedLabel, config);
	t.assert.strictEqual(problem.fix, undefined);
	const {fix} = problem.suggestions[0];
	const suggestion = taggedLabel.slice(0, fix.range[0]) + fix.text + taggedLabel.slice(fix.range[1]);
	t.assert.strictEqual(runInNewContext(taggedLabel), 'second');
	t.assert.strictEqual(runInNewContext(suggestion), 'default');
});

nodeTest('checks outside break statements once for a whole chain', t => {
	const breakCount = 300;
	let breakRangeReads = 0;
	const parser = {
		parse(code, options) {
			const ast = parse(code, options);
			for (const {body} of ast.body.slice(0, breakCount)) {
				const [statement] = body.body;
				const {range} = statement;
				Object.defineProperty(statement, 'range', {
					get() {
						breakRangeReads++;
						return range;
					},
				});
			}

			return ast;
		},
	};
	const code = 'while (open) { break; }\n'.repeat(breakCount)
		+ Array.from({length: 80}, (_, index) => `if (value === ${index}) { handle(${index}); }`).join(' else ');
	const messages = new Linter().verify(code, {
		languageOptions: {parser},
		plugins: {fixture: {rules: {'prefer-switch': rule}}},
		rules: {'fixture/prefer-switch': 'error'},
	});

	t.assert.strictEqual(messages.length, 1);
	t.assert.ok(messages[0].fix);
	t.assert.ok(breakRangeReads < breakCount * 20, `read ${breakRangeReads} ranges for ${breakCount} breaks`);
});

test({
	valid: [
		'if ("name" === first) { a(); } else if ("name" === second) { b(); } else if ("name" === third) { c(); }',
		'if (`name` === first) { a(); } else if (`name` === second) { b(); } else if (`name` === third) { c(); }',
		// Keep peer conditions flat instead of nesting the remaining chain under `default`.
		outdent`
			if (node.type === 'A') {
				do1();
			} else if (node.type === 'B' || node.type === 'C') {
				do2();
			} else if (node.type === 'D') {
				do3();
			} else if (isEOrF(node)) {
				do4();
			}
		`,
		// Longer runs must not be reported again as shorter suffixes.
		outdent`
			if (foo === 1) {}
			else if (foo === 2) {}
			else if (foo === 3) {}
			else if (foo === 4) {}
			else if (foo === 5) {}
			else if (predicate()) {}
		`,
		// The last condition compares a different value.
		outdent`
			if (foo === 1) {}
			else if (foo === 2) {}
			else if (foo === 3) {}
			else if (bar === 3) {}
		`,
		outdent`
			if (foo === 1) {}
			else if (foo === 2) {}
			else if (foo === 3) {}
			else if (foo === 4 && ready) {}
			else {}
		`,
		{
			code: 'if (foo === 1) {} else if (foo === 2) {} else if (predicate()) {}',
			options: [{minimumCases: 2}],
		},
	],
	invalid: [],
});

test.snapshot({
	valid: [
		// Less cases
		outdent`
			if (foo === 1) {}
			else if (foo === 2) {}
		`,
		// Less cases
		outdent`
			if (foo === 1) {
				if (foo === 2) {}
			}
			else if (foo === 2) {}
		`,
		outdent`
			if (foo === 1 || foo === 2) {}
			else if (foo === 3 || foo === 4) {}
		`,
		// No fixable branches
		outdent`
			if (foo === 1) {}
			else if (foo === 2) {}
			else if (bar === 1) {}
			else if (foo === 3) {}
			else if (foo === 4) {}
			else if (bar === 1) {}
			else if (foo === 5) {}
			else if (foo === 6) {}
		`,
		// Not considered same
		outdent`
			if (foo() === 1) {}
			else if (foo() === 2) {}
			else if (foo() === 3) {}
		`,
		// Ternary
		'foo === 1 ? 1 : foo === 2 ? 2 : foo === 3 ? 3 : 0',
		// Not comparison
		outdent`
			if (foo === 1) {}
			else if (foo !== 2) {}
			else if (foo === 3) {}
		`,
		outdent`
			if (foo === 1) {}
			else if (foo === 2 && foo === 4) {}
			else if (foo === 3) {}
		`,
		outdent`
			if (foo === 1) {}
			else if (foo === 2 || foo !== 4) {}
			else if (foo === 3) {}
		`,
		// Compare to `true`
		outdent`
			if (true === foo) {}
			else if (bar.bar === true) {}
			else if (true === baz()) {}
		`,
		// Compare `typeof` results
		outdent`
			if (typeof document.exitFullscreen === 'function') {
				await document.exitFullscreen();
			} else if (typeof document.webkitExitFullscreen === 'function') {
				await document.webkitExitFullscreen();
			} else if (typeof document.mozExitFullscreen === 'function') {
				await document.mozExitFullscreen();
			}
		`,
		// Compare to `undefined`
		outdent`
			if (foo === undefined) {}
			else if (bar === undefined) {}
			else if (baz === undefined) {}
		`,
		// Compare to `undefined`
		outdent`
			if (undefined === foo) {}
			else if (undefined === bar) {}
			else if (undefined === baz) {}
		`,
	],
	invalid: [
		outdent`
			if (foo === 1) {}
			else if (foo === 2) {}
			else if (foo === 3) {}
		`,
		outdent`
			if (foo === 1) {}
			else if (foo === 2) {}
			else if (foo === 3) {}
			else {
				// default
			}
		`,
		outdent`
			if (foo === 1) (notBlock())
			else if (foo === 2) (notBlock())
			else if (foo === 3) (notBlock())
			else (notBlock())
		`,
		// First condition is not fixable
		outdent`
			if (bar = 1) {}
			else if (foo === 1) {}
			else if (foo === 2) {}
			else if (foo === 3) {}
		`,
		// The conditional fallback is already nested.
		outdent`
			if (foo === 1) {}
			else if (foo === 2) {}
			else if (foo === 3) {}
			else {
				if (predicate()) {}
			}
		`,
		// Inside if
		outdent`
			if (foo === 0) {
				if (foo === 1) {}
				else if (foo === 2) {}
				else if (foo === 3) {}
			}
		`,
		// Variable is on right side
		outdent`
			if (1 === foo) {}
			else if (foo === 2) {}
			else if (3 === foo) {}
		`,
		// Undefined is on left side
		outdent`
			if (undefined === foo) {}
			else if (foo === 2) {}
			else if (3 === foo) {}
		`,
		// Variable is always on right side
		outdent`
			if (Action.open === action) {}
			else if (Action.save === action) {}
			else if (Action.close === action) {}
		`,
		// No need to add parentheses
		outdent`
			if (foo === ((0, 1))) {}
			else if (foo === (bar + 2)) {}
			else if (foo === (baz = 2)) {}
		`,
		// All conditions are same
		outdent`
			// Should use "foo" as discriminant
			if (foo === bar) {}
			else if (foo === bar) {}
			else if (foo === bar) {}

			// Should use "bar" as discriminant
			if (bar === foo) {}
			else if (bar === foo) {}
			else if (foo === bar) {}
		`,
		// Many cases
		outdent`
			if (foo === 1) {}
			${Array.from({length: 49}, (_, index) => `else if (foo === ${index + 2}) {}`).join('\n')}
			else {}
		`,
		// `OR`
		outdent`
			if (foo === 1) {}
			else if ((foo === 2 || foo === 3) || (foo === 4)) {}
			else if (foo === 5) {}
		`,
		// Indention
		outdent`
			function foo() {
				for (const a of b) {
					if (foo === 1) {
						return 1;
					} else if (foo === 2) {
						throw new Error();
					} else if (foo === 3) {
						alert(foo);
					} else {
						console.log('wow');
					}
				}
			}
		`,
		outdent`
			function foo() {
				return bar.map(foo => {
					if (foo === 1) return foo;
					else if (foo === 2) throw new Error();
					else if (foo === 3) foo++
					else console.log('wow');
				})
			}
		`,
		// Multiple
		outdent`
			if (one) {}
			else if (foo === 1) {}
			else if (foo === 2) {}
			else if (foo === 3) {}
			else if (two) {}
			else if (bar === 1) {}
			else if (bar === 2) {}
			else if (bar === 3) {}
			else if (foo === 1) {}
			else if (foo === 2) {}
			else if (foo === 3) {}
		`,
		// Same reference. A `switch` reads the discriminant once and the chain reads it per branch, so a member read that could be a getter is suggested rather than autofixed.
		outdent`
			if (foo.baz === 1) {}
			else if (foo['baz'] === 2) {}
			else if (foo["ba" + 'z'] === 3) {}
		`,
		// Still fixable even there are `break`
		outdent`
			while (bar) {
				if (foo === 1) {
					for (const foo of bar) {
						break;
					}
				} else if (foo === 2) {
				} else if (foo === 3) {
				}
			}
		`,
		// Not fixable
		outdent`
			while (bar) {
				if (foo === 1) {
					break;
				} else if (foo === 2) {
				} else if (foo === 3) {
				}
			}
		`,
		outdent`
			while (bar) {
				if (foo === 1) {
				} else if (foo === 2) {
					break;
				} else if (foo === 3) {
				}
			}
		`,
		outdent`
			while (bar) {
				if (foo === 1) {
				} else if (foo === 2) {
				} else if (foo === 3) {
					if (a) {
						if (b) {
							if (c) {
								break;
							}
						}
					}
				}
			}
		`,
		outdent`
			switch (bar) {
				case 'bar':
					if (foo === 1) {
					} else if (foo === 2) {
					} else if (foo === 3) {
						break;
					}
			}
		`,
		// Should not insert `break`, #1232
		outdent`
			function unicorn() {
				if (foo === 1) return 1;
				else if (foo === 2) throw new Error("");
				else if (foo === 3) process.exit(1);
				else if (foo === 4) {}
				else if (foo === 5) ;
				else if (foo === 6) {
					return 6;
					// Already unreachable
					call();
				}
				else if (foo === 7) {
					return 7;
					// EmptyStatement after return
					;;;;;;
				}
				else if (foo === 8) {
					return 8;
					// FunctionDeclaration after return
					function afterReturn() {}
				}
				else if (foo === 9) {
					return 9;
					// FunctionExpression after return
					const afterReturn = function afterReturn() {return 9}
				}
				else if (foo === 10) {
					{{{
						return 10;
					};};};
				}
				else if (foo === 11) {
					return 11;

					{{{
						;;;
						function afterReturn() {}
						;;;
						function afterReturn2() {}
						;;;
					}}}
				}
				else if (foo === 12) {
					return twelve;
					var twelve = 12;
				}
				else return 'default';
			}
		`,
		outdent`
			function unicorn() {
				if (foo === 1) {
					if (true) {
						throw error;
					} else {
						return false;
					}
				}
				else if (foo === 2) {
					if (true) {
						throw error;
					}
				// no else, need break
				}
				else if (foo === 3) {
					if (a) {
						return a;
					} else if (b) {
						return b;
					} else if (c) {
						return c;
					} else if (d) {
						if (dd) {
							return dd;
						} else {
							return dd;
						}
					} else {
						return f;
					}
				}
				else if (foo === 4) {
					if (a) {
						return a;
					} else if (b) {
						return b;
					} else if (c) {
						return c;
					} else if (d) {
						return e;
					} // here
				// missing else deep inside, need break
				}
				else if (foo === 5) {
					if (a) {
						return a;
					} else if (b) {
						return b;
					} else if (c) {
						return c;
					} else if (d) {
						if (dd) {
							return dd;
						} else if (de) {
							return de;
						} // here
					} else {
						return f;
					}
				// missing else deep inside, need break
				}
				else if (foo === 6) {
					if (a) {
						return a;
					} else if (b) {
						return b;
					} else if (c) {
						// here
					} else if (d) {
						return e;
					} else {
						return f;
					}
				// missing one return, need break
				}
				else if (foo === 7) {
					if (a) return a;
					else if (b) {
						return b;;;;;
					} else if (c) {
						return c;
						function x() {}
					} else if (d) {
						return e;
					} else {
						return f;
					}
				}
			}
		`,
		{
			code: outdent`
				if ((foo as number) === 1) {}
				else if ((foo as number) === 2) {}
				else if ((foo as number) === 3) {}
			`,
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: outdent`
				if (foo! === 1) {}
				else if (foo! === 2) {}
				else if (foo! === 3) {}
			`,
			languageOptions: {parser: parsers.typescript},
		},
		// Skipping the outer chain must not skip an independent nested chain.
		outdent`
			if (outer === 1) {
				if (inner === 1) {}
				else if (inner === 2) {}
				else if (inner === 3) {}
			} else if (outer === 2) {}
			else if (outer === 3) {}
			else if (predicate()) {}
		`,
		// A skipped branch can be part of a convertible suffix with a different discriminant.
		outdent`
			if (foo === first) {}
			else if (foo === second) {}
			else if (foo === bar) {}
			else if (bar === third) {}
			else if (bar === fourth) {}
		`,
	],
});

// `options`
test.snapshot({
	valid: [
		{
			code: outdent`
				if (foo === 1) {}
				else if (foo === 2) {}
				else if (foo === 3) {}
			`,
			options: [{minimumCases: 4}],
		},
		{
			code: outdent`
				if (foo === 1) {}
				else if (foo === 2) {}
				else if (foo === 3) {}
				else {}
			`,
			options: [{minimumCases: 4}],
		},
	],
	invalid: [
		{
			code: outdent`
				if (foo === 1) {}
				else if (foo === 2) {}
			`,
			options: [{minimumCases: 2}],
		},
		{
			code: outdent`
				if (foo === 1) {}
				else if (foo === 2) {}
				else {}
			`,
			options: [{minimumCases: 2}],
		},
		{
			code: outdent`
				function foo() {
					if (foo === 1) {}
					else if (foo === 2) {}
					else if (foo === 3) {}
				}
			`,
			options: [{emptyDefaultCase: 'no-default-comment'}],
		},
		{
			code: outdent`
				function foo() {
					if (foo === 1) {}
					else if (foo === 2) {}
					else if (foo === 3) {}
				}
			`,
			options: [{emptyDefaultCase: 'do-nothing-comment'}],
		},
		{
			code: outdent`
				function foo() {
					if (foo === 1) {}
					else if (foo === 2) {}
					else if (foo === 3) {}
				}
			`,
			options: [{emptyDefaultCase: 'no-default-case'}],
		},
	],
});

test.typescript({
	valid: [],
	invalid: [
		// TypeScript allow `break` here
		{
			code: outdent`
				if (foo === 1) {}
				else if (foo === 2) {}
				else if (foo === 3) {break;}
			`,
			errors: 1,
		},
	],
});

// The generated `switch` uses the file's line ending
test({
	valid: [],
	invalid: [
		{
			code: [
				'if (foo === 1) {',
				'\ta();',
				'} else if (foo === 2) {',
				'\tb();',
				'} else if (foo === 3) {',
				'\tc();',
				'} else {',
				'\td();',
				'}',
				'',
			].join('\r\n'),
			output: [
				'switch (foo) {',
				'case 1: {',
				'\ta();',
				'',
				'break;',
				'}',
				'case 2: {',
				'\tb();',
				'',
				'break;',
				'}',
				'case 3: {',
				'\tc();',
				'',
				'break;',
				'}',
				'default: {',
				'\td();',
				'}',
				'}',
				'',
			].join('\r\n'),
			errors: 1,
		},
		{
			code: [
				'if (foo === 1) {',
				'\ta();',
				'} else if (foo === 2) {',
				'\tb();',
				'} else if (foo === 3) {',
				'\tc();',
				'}',
				'',
			].join('\r\n'),
			options: [{emptyDefaultCase: 'do-nothing-comment'}],
			output: [
				'switch (foo) {',
				'case 1: {',
				'\ta();',
				'',
				'break;',
				'}',
				'case 2: {',
				'\tb();',
				'',
				'break;',
				'}',
				'case 3: {',
				'\tc();',
				'',
				'break;',
				'}',
				'default:',
				'// Do nothing',
				'}',
				'',
			].join('\r\n'),
			errors: 1,
		},
		{
			code: 'if (foo === 1) a();\r\nelse if (foo === 2) b();\r\nelse if (foo === 3) c();\r\nelse d();\r\n',
			output: [
				'switch (foo) {',
				'case 1: {',
				'a();',
				'break;',
				'}',
				'case 2: {',
				'b();',
				'break;',
				'}',
				'case 3: {',
				'c();',
				'break;',
				'}',
				'default: d();',
				'}',
				'',
			].join('\r\n'),
			errors: 1,
		},
		{
			code: [
				'if (foo === 1) {',
				'\ta();',
				'} else if (foo === 2) {',
				'\tb();',
				'} else if (foo === 3) {',
				'\tc();',
				'}',
				'',
			].join('\r\n'),
			options: [{emptyDefaultCase: 'no-default-comment'}],
			output: [
				'switch (foo) {',
				'case 1: {',
				'\ta();',
				'',
				'break;',
				'}',
				'case 2: {',
				'\tb();',
				'',
				'break;',
				'}',
				'case 3: {',
				'\tc();',
				'',
				'break;',
				'}',
				'// No default',
				'}',
				'',
			].join('\r\n'),
			errors: 1,
		},
		// The `// No default` comment belongs after the last `case` block, not inside it
		{
			code: 'if (a === 1) foo(); else if (a === 2) bar(); else if (a === 3) baz();',
			output: outdent`
				switch (a) {
				case 1: {
				foo();
				break;
				}
				case 2: {
				bar();
				break;
				}
				case 3: {
				baz();
				break;
				}
				// No default
				}
			`,
			options: [{emptyDefaultCase: 'no-default-comment'}],
			errors: 1,
		},

		// A comment in the removed text is preserved by not fixing
		{
			code: 'if (a === 1) foo(); // keep\nelse if (a === 2) bar();\nelse if (a === 3) baz();',
			errors: 1,
		},
		{
			code: 'if (a === 1) /* keep */ foo();\nelse if (a === 2) bar();\nelse if (a === 3) baz();',
			errors: 1,
		},
		{
			code: 'if (a === 1) foo();\nelse /* keep */ if (a === 2) bar();\nelse if (a === 3) baz();',
			errors: 1,
		},
		{
			// The `if` body is not a block, the `default:` case must not end up inside the last `case` block
			code: 'if (a === 1) foo(); else if (a === 2) bar(); else if (a === 3) baz();',
			output: outdent`
				switch (a) {
				case 1: {
				foo();
				break;
				}
				case 2: {
				bar();
				break;
				}
				case 3: {
				baz();
				break;
				}
				default:
				// Do nothing
				}
			`,
			options: [{emptyDefaultCase: 'do-nothing-comment'}],
			errors: 1,
		},
	],
});

// A repeated `case` label is already dead in the `else-if` chain, the fix should not produce a duplicate label
test({
	valid: [],
	invalid: [
		...[
			'if (foo === 1) { a(); } else if (foo === 2) { b(); } else if (foo === 1) { c(); }',
			'if (foo === 1 || foo === 2) { a(); } else if (foo === 2) { b(); } else if (foo === 3) { c(); }',
			'if (foo === a) { x(); } else if (foo === b) { y(); } else if (foo === a) { z(); }',
			// The same value spelled differently is still a duplicate label
			'if (foo === \'1\') { a(); } else if (foo === 2) { b(); } else if (foo === "1") { c(); }',
		].map(code => ({code, errors: 1})),
	],
});

// A `switch` reads the discriminant once, an `else-if` chain reads it once per branch. A member read could be a getter that returns a different value each time, so it is suggested, not autofixed.
test.snapshot({
	valid: [],
	invalid: [
		'if (o?.v === 1) { a(); } else if (o?.v === 2) { b(); } else if (o?.v === 3) { c(); }',
		'if (o["v"] === 1) { a(); } else if (o["v"] === 2) { b(); } else if (o["v"] === 3) { c(); }',
	],
});

// A case value with side effects can change the discriminant before a later branch reads it, so the chain and the `switch` differ.
test.snapshot({
	valid: [],
	invalid: [
		'let a = 1; const f = () => { a = 2; return 5; }; if (a === f()) { x(); } else if (a === 2) { y(); } else if (a === 3) { z(); }',
		// The case value is on the left, and in a later branch
		'if (a === 1) { x(); } else if (a === 2) { y(); } else if (f() === a) { z(); }',
		// The case value is in an `||` group
		'if (a === 1 || a === index++) { x(); } else if (a === 2) { y(); } else if (a === 3) { z(); }',
		// A side-effect-free case value is still fixed
		'if (a === b.c) { x(); } else if (a === CONSTANT) { y(); } else if (a === -1) { z(); }',
	],
});
