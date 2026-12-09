/*
Run all unicorn rules on codebase
*/

// Keep the review instruction separate from the file description.
/*
! If you're making a new rule, you can ignore this before review.
*/
import eslintPluginUnicorn from './index.js';

const config = [
	// Module-local class setup is allowed by `no-top-level-side-effects`.
	// Building project lists and configuring `node:test` also need no exemption.
	eslintPluginUnicorn.configs.all,
	disableExternalRules([
		// If external rules need to be disabled, add the rule name here.
		'n/no-unsupported-features/es-syntax',
		'eslint-plugin/require-meta-default-options',
		'@stylistic/max-len',
		'internal/prefer-context-on',
		'node-test/no-duplicate-assertions',
		'node-test/no-skip-test',
		'node-test/require-assertion',
	]),
	{
		linterOptions: {
			reportUnusedDisableDirectives: false,
		},
	},
	{
		ignores: [
			'coverage',
			'dist',
			'rules/index.js',
			'.ai-temporary',
			'test/integration/fixtures',
			'test/integration/fixtures-local',
		],
	},
	{
		rules: {
			'unicorn/prefer-named-character-references': ['error', {checkStrings: true}],
			// https://github.com/sindresorhus/eslint-plugin-unicorn/issues/1109#issuecomment-782689255
			'unicorn/consistent-destructuring': 'off',
			// https://github.com/sindresorhus/eslint-plugin-unicorn/issues/2341
			'unicorn/escape-case': 'off',
			'unicorn/prefer-unicode-code-point-escapes': 'off',
			'unicorn/prefer-short-escape-sequences': 'off',
			// Rules and fixtures intentionally use explicit numeric escapes.
			'unicorn/no-magic-escape-sequences': 'off',
			// Buggy
			'unicorn/custom-error-definition': 'off',
			'unicorn/consistent-function-scoping': 'off',
			// Annoying
			'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
			'unicorn/no-manually-wrapped-comments': 'off',
			'unicorn/single-line-block-comment-style': 'off',
			'unicorn/no-keyword-prefix': 'off',
			'unicorn/no-array-front-mutation': 'off',
			'unicorn/no-invalid-argument-count': 'off',
			'unicorn/no-unreadable-for-of-expression': 'off',
			// Test matrices and shared operations intentionally loop over two values.
			'unicorn/no-two-element-array-literal-loop': 'off',
			// Internal AST walkers intentionally use empty iterable fallbacks.
			'unicorn/iteration-fallback-style': 'off',
			'unicorn/try-complexity': 'off',
			'unicorn/consistent-boolean-name': 'off',
			// Recursive AST/tree walkers are intentional in rule implementation code.
			'unicorn/no-useless-recursion': 'off',
			// Disabled violations remain intentional in this codebase.
			'unicorn/prefer-continue': 'off',
			'unicorn/prefer-early-return': 'off',
			'unicorn/prefer-minimal-ternary': 'off',
			'unicorn/prefer-simple-condition-first': 'off',
			'unicorn/prefer-simplified-conditions': 'off',
			// Internal code intentionally retains boolean ternaries where they make conditional return values clearer.
			'unicorn/prefer-logical-operator-over-ternary': 'off',
			'unicorn/prefer-ternary': 'off',
			// Existing rule implementations keep independent guard clauses for readability.
			'unicorn/prefer-combined-guards': 'off',
			// Many existing internal utilities intentionally export declarations separately.
			'unicorn/default-export-style': 'off',
			// The plugin intentionally keeps a few internal barrel files for shared utilities and rule exports.
			'unicorn/no-barrel-files': 'off',
			// Keep existing arrow function and spread formatting in this codebase.
			'unicorn/consistent-arrow-return-style': 'off',
			'unicorn/require-spread-parentheses': 'off',
			// Internal helpers intentionally retain explicit dependencies and recursive default parameters.
			'unicorn/no-unnecessary-parameters': 'off',
			'unicorn/no-unnecessary-default-arguments': 'off',
			// Existing internal APIs intentionally use optional positional parameters.
			'unicorn/prefer-options-parameter': 'off',
			// TODO: Enable when targeting Node.js 26.
			'unicorn/prefer-iterator-concat': 'off',
			'unicorn/prefer-temporal': 'off',
		},
	},
	{
		files: [
			'rules/consistent-boolean-name.js',
			'rules/no-loop-iterable-mutation.js',
			'rules/prefer-math-constants.js',
			'test/catch-error-name.js',
		],
		rules: {
			// Internal fallback expressions intentionally handle null and other falsy values.
			'unicorn/prefer-default-parameters': 'off',
		},
	},
	{
		files: [
			'test/package.js',
			'test/unit/boolean.js',
		],
		rules: {
			// These tests intentionally use module-scoped capture variables across setup callbacks.
			'unicorn/no-top-level-assignment-in-function': 'off',
		},
	},
	{
		files: [
			'test/prefer-add-event-listener.js',
			'test/prefer-dom-node-html-methods.js',
			'test/prefer-location-assign.js',
		],
		rules: {
			// Runtime DOM doubles use `this` to verify receiver binding.
			'unicorn/no-this-outside-of-class': 'off',
		},
	},
	{
		files: ['test/expiring-todo-comments.js'],
		rules: {
			// This test creates its temporary resource directory at runtime.
			'unicorn/no-missing-local-resource': 'off',
		},
	},
	{
		files: [
			'rules/no-unnecessary-default-arguments.js',
			'test/catch-error-name.js',
			'test/no-array-method-this-argument.js',
			'test/no-null.js',
			'test/no-unnecessary-nested-ternary.js',
			'test/no-useless-fallback-in-spread.js',
			'test/unit/get-primitive-literal-value.js',
			'test/unit/has-write-after-initialization.js',
			'test/prefer-continue.js',
			'test/prefer-early-return.js',
			'test/prefer-export-from.js',
			'test/prefer-response-static-json.js',
			'test/prefer-simplified-conditions.js',
			'test/prefer-string-starts-ends-with.js',
			'test/prefer-ternary-readability.js',
			'test/prefer-ternary.js',
			'test/prefer-ternary-destructuring.js',
			'test/require-module-attributes.js',
			'test/require-module-specifiers.js',
			'test/string-content.js',
		],
		rules: {
			// Literal readers and runtime fixtures test JavaScript's `null` value, and RuleTester uses it to assert that a problem is not autofixable.
			'unicorn/no-null': 'off',
		},
	},
	{
		files: [
			'.eslint-doc-generatorrc.js',
		],
		rules: {
			// Keep the conventional eslint-doc-generator config filename.
			'unicorn/name-replacements': 'off',
		},
	},
	{
		files: [
			'rules/no-unused-properties.js',
		],
		rules: {
			// `specialProtoPropertyKey` intentionally spells out `__proto__` as `Proto`, not `Prototype`.
			'unicorn/name-replacements': 'off',
		},
	},
	{
		files: [
			'rules/comment-content.js',
			'rules/consistent-assert.js',
			'rules/no-for-each.js',
			'rules/no-array-reduce.js',
			'rules/no-declarations-before-early-exit.js',
			'rules/no-error-property-assignment.js',
			'rules/no-redundant-comparison.js',
			'rules/no-unnecessary-polyfills.js',
			'rules/prefer-math-min-max.js',
			'rules/prefer-private-class-fields.js',
			'scripts/internal-rules/fix-snapshot-test.js',
			'test/utils/snapshot-rule-tester.js',
		],
		rules: {
			// Existing implementations intentionally use nested control flow in a few places.
			'unicorn/no-break-in-nested-loop': 'off',
		},
	},
	{
		files: [
			'rules/no-url-in-search-params.js',
			'test/no-url-in-search-params.js',
		],
		rules: {
			// The public rule name uses the URLSearchParams API spelling.
			'unicorn/name-replacements': ['error', {checkFilenames: false}],
		},
	},
	{
		files: ['test/no-url-in-search-params.js'],
		rules: {
			// The runtime test deliberately demonstrates parsing a full URL incorrectly.
			'unicorn/no-url-in-search-params': 'off',
		},
	},
	{
		// Intentional HTTP examples are used in tests.
		files: [
			'test/prefer-https.js',
			'test/no-url-in-search-params.js',
			'test/string-content.js',
		],
		rules: {
			'unicorn/prefer-https': 'off',
		},
	},
	{
		files: [
			'**/*.js',
		],
		rules: {
			'unicorn/prefer-module': 'off',
			'unicorn/prefer-import-meta-properties': 'off', // Internal scripts still use `fileURLToPath(import.meta.url)`.
		},
	},
	{
		files: [
			'test/**/*.js',
		],
		rules: {
			// Test files contain source-code fixtures in template literals.
			'unicorn/no-incorrect-template-string-interpolation': 'off',
		},
	},
	{
		files: ['rules/string-content.js', 'test/**/*.js'],
		rules: {
			// String matching uses a fresh RegExp to preserve lastIndex. Tests use short-lived Linter instances directly.
			'unicorn/no-unreadable-new-expression': 'off',
		},
	},
	{
		files: ['test/consistent-function-scoping.js'],
		rules: {
			// The instrumented rule follows ESLint's create(context) convention.
			'unicorn/prefer-short-arrow-method': 'off',
		},
	},
	{
		files: [
			'rules/fix/replace-string-raw.js',
			'rules/string-content.js',
			'test/**/*.js',
		],
		rules: {
			// JSX apostrophe encoding and source-code fixtures require numeric references.
			'unicorn/prefer-named-character-references': ['error', {checkStrings: false}],
		},
	},
	{
		files: [
			'scripts/rename-rule.js',
		],
		rules: {
			// Exports are intentionally kept for unit tests.
			'unicorn/no-exports-in-scripts': 'off',
		},
	},
	{
		files: [
			'rules/prefer-bigint-literals.js',
		],
		rules: {
			// `Number.isInteger` is intentional here: large integers beyond the safe range are exactly what bigint literals are for.
			'unicorn/prefer-number-is-safe-integer': 'off',
		},
	},
	{
		files: [
			'rules/ast/call-or-new-expression.js',
			'rules/ast/is-member-expression.js',
			'rules/no-static-only-class.js',
		],
		rules: {
			// These files have a few multi-condition guard clauses where `prefer-boolean-return` produces harder-to-read double negatives.
			'unicorn/prefer-boolean-return': 'off',
		},
	},
];

// Create rule to allow inline config to disable
function disableExternalRules(rules) {
	const plugins = {};
	for (const rule of rules) {
		const [pluginName, ...rest] = rule.split('/');
		const ruleName = rest.join('/');
		plugins[pluginName] ??= {rules: {}};
		plugins[pluginName].rules[ruleName] ??= {};
	}

	return {plugins};
}

export default config;
