import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {Linter} from 'eslint';
import outdent from 'outdent';
import unicorn from '../index.js';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, avoidTestTitleConflict} from './utils/test.js';

const {test: ruleTest, rule} = getTester(import.meta);

const invalidClassNameError = {message: 'Invalid class name, use `FooError`.'};
const invalidNameError = name => ({message: `The \`name\` property should be set to \`${name}\`.`});
const noSuperCallError = {message: 'Missing call to `super()` in constructor.'};
const passMessageToSuperError = {message: 'Pass the error message to `super()` instead of setting `this.message`.'};
const doNotPassMessageToSuperError = {messageId: 'doNotPassMessageToSuper'};
const doNotAssignMessageWithoutSetterError = {messageId: 'doNotAssignMessageWithoutSetter'};
const missingOptionsParameterError = {messageId: 'missingOptionsParameter'};
const invalidOptionsParameterError = {messageId: 'invalidOptionsParameter'};
const passMessageArgumentToSuperError = {messageId: 'passMessageToSuper'};
const passOptionsToSuperError = {messageId: 'passOptionsToSuper'};
const invalidExportError = {
	messageId: 'invalidExport',
};

ruleTest({
	valid: [
		'class CustomError extends Error { get name() { return "CustomError"; } }',
		'class CustomError extends Error { get name() { return "CustomError"; } set name(value) {} }',
		'class CustomError extends Error { name() {} get name() { return "CustomError"; } }',
		'class CustomError extends Error { get ["name"]() { return "CustomError"; } constructor(message, options) { super(message, options); } }',
		'class CustomError extends Error { get name() { return "CustomError"; } static { Object.defineProperty(this.prototype, "name", {enumerable: true}); } }',
		'class CustomError extends Error { get name() { return "CustomError"; } static { Object.defineProperty(this.prototype, "name", {set(value) { consume(value); }}); } }',
		'class CustomError extends Error { static { Object.defineProperty(this.prototype, "name", {get() { return "CustomError"; }}); } }',
		'class CustomError extends Error { static { Object.defineProperty(this.prototype, "name", {get: () => "CustomError"}); Object.defineProperty(this.prototype, "name", {set: consume}); } }',
	],
	invalid: [
		'class CustomError extends Error { get name() { return getName(); } }',
		'class CustomError extends Error { get name() { return "CustomError"; } name() {} }',
		'class CustomError extends Error { get name() { return "CustomError"; } name() {} set name(value) {} }',
		'class CustomError extends Error { static { Object.defineProperty(this.prototype, "name", {get: () => "OtherError"}); } get name() { return "CustomError"; } }',
		'class CustomError extends Error { get name() { return "CustomError"; } static { Object.defineProperties(this.prototype, {name: {get: () => "OtherError"}}); } }',
		'class CustomError extends Error { get name() { return "CustomError"; } static { delete this.prototype.name; } }',
		'class CustomError extends Error { get name() { return "CustomError"; } static { Object.defineProperty(this.prototype, "name", {writable: true}); } }',
		'class CustomError extends Error { static { this.prototype.name = "CustomError"; Object.defineProperty(this.prototype, "name", {set: consume}); } }',
		'class CustomError extends Error { static { Object.defineProperty(this.prototype, "name", {get: async () => "CustomError"}); } }',
	].map(code => ({code, errors: [invalidNameError('CustomError')]})),
});

const tests = {
	valid: [
		// `options` is already forwarded inline, so a dedicated parameter is not needed
		outdent`
			class FooError extends Error {
				constructor(message) {
					super('Fixed message', {cause: message});
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends Error {
				name = 'FooError';
				constructor(message, options) {
					super(message, {cause: options.cause});
				}
			}
		`,
		'class Foo { }',
		'class Foo extends Bar { }',
		'class Foo extends Bar() { }',
		'const Foo = class { }',
		outdent`
			const FooError = class extends Error {
				constructor(message) {
					super(message);
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			exports['FooError'] = class FooError extends Error {
				constructor(message, options) {
					super(message, options);
					this.name = 'FooError';
				}
			};
		`,
		outdent`
			const exportName = 'FooError';
			exports[exportName] = class FooError extends Error {
				constructor(message, options) {
					super(message, options);
					this.name = 'FooError';
				}
			};
		`,
		outdent`
			class FooError extends Http.ProtocolError {
				constructor(message, options) {
					super(message, options);
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends Error {
				constructor(message, options) {
					super(message, options);
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends Error {
				constructor(message, options) {
					super(message, options);
					this.details = options?.details;
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends Error {
				constructor(filePath, options) {
					super(\`File not found: \${filePath}\`, options);
					this.name = 'FooError';
				}
			}
		`,
		// Rest parameters: the `options` requirement is not enforced
		outdent`
			class FooError extends Error {
				constructor(...args) {
					super(...args);
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends Error {
				constructor(options) {
					super('Fixed message', options);
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends Error {
				constructor(message, options = {}) {
					super(message, options);
					this.name = 'FooError';
				}
			}
		`,
		// `options` is forwarded to `super()` inline, so no dedicated `options` parameter is needed
		outdent`
			class FooError extends Error {
				constructor(cause) {
					super('The request timed out', {cause});
					this.name = 'FooError';
				}
			}
		`,
		// Inline options with a non-shorthand `cause` property
		outdent`
			class FooError extends Error {
				constructor(error) {
					super('The request timed out', {cause: error});
					this.name = 'FooError';
				}
			}
		`,
		// Inline options with a string-literal `cause` key
		outdent`
			class FooError extends Error {
				constructor(error) {
					super('The request timed out', {'cause': error});
					this.name = 'FooError';
				}
			}
		`,
		// Inline options with a hard-coded message provided as a no-substitution template literal
		outdent`
			class FooError extends Error {
				constructor(cause) {
					super(\`The request timed out\`, {cause});
					this.name = 'FooError';
				}
			}
		`,
		// Inline options forwarded to a custom `*Error` superclass (the reported real-world case)
		outdent`
			class TimeoutError extends FetchError {
				constructor(cause) {
					super('The request timed out', {cause});
					this.name = 'TimeoutError';
				}
			}
		`,
		// The second argument of a custom error base class is not necessarily `ErrorOptions`
		outdent`
			class UserNotFoundError extends GraphQLError {
				constructor(userId) {
					super(\`User "\${userId}" does not exist\`, {extensions: {code: 'NOT_FOUND'}});
					this.name = 'UserNotFoundError';
				}
			}
		`,
		outdent`
			class FooError extends GraphQLError {
				constructor(message, extensions) {
					super(message, extensions);
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends GraphQLError {
				constructor(message, details) {
					super(message);
					this.details = details;
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends Custom.Error {
				constructor(message) {
					super(message);
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends AggregateError {
				constructor(errors, message, options) {
					super(errors, message, options);
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends SuppressedError {
				constructor(error, suppressed, message) {
					super(error, suppressed, message);
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends globalThis.AggregateError {
				constructor(errors, message, options) {
					super(errors, message, options);
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends Error {
				constructor() {
					super('My super awesome Foo Error');
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends TypeError {
				constructor() {
					super();
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends Error {
				name = 'FooError';
			}
		`,
		outdent`
			export class FooError extends TypeError {
				constructor() {
					super();
					this.name = 'FooError';
				}
			};
		`,
		outdent`
			export default class FooError extends TypeError {
				constructor() {
					super();
					this.name = 'FooError';
				}
			};
		`,
		outdent`
			module.exports = class FooError extends TypeError {
				constructor() {
					super();
					this.name = 'FooError';
				}
			};
		`,
		outdent`
			exports.FooError = class FooError extends TypeError {
				constructor() {
					super();
					this.name = 'FooError';
				}
			};
		`,
		outdent`
			exports.FooError = class extends Error {
				constructor(error) {
					super(error);
				}
			};
		`,
		outdent`
			exports.fooError = class extends Error {
				constructor(error) {
					super(error);
					this.name = 'fooError';
				}
			};
		`,
		`
			exports.whatever = class Whatever {};
		`,
		outdent`
			class FooError extends Error {
				constructor(error, options) {
					super(error, options);
					this.name = 'FooError';
				}
			};
			exports.fooError = FooError;
		`,
		outdent`
			class FooError extends Error {
				constructor() {
					super();
					this.name = 'FooError';
					someThingNotThis.message = 'My custom message';
				}
			}
		`,
		outdent`
			class FooError extends Error {
				#message;

				constructor(message, options) {
					super(undefined, options);
					this.#message = message;
					this.name = 'FooError';
				}

				get message() {
					return this.#message;
				}
			}
		`,
		outdent`
			class FooError extends Error {
				#message;

				constructor(message, options) {
					super(undefined, options);
					this.message = message;
					this.name = 'FooError';
				}

				get message() {
					return this.#message;
				}

				set message(message) {
					this.#message = message;
				}
			}
		`,
		outdent`
			class FooError extends Error {
				constructor(message, options) {
					super(undefined, options);
					this.message = message;
					this.name = 'FooError';
				}

				set message(message) {
					this._message = message;
				}
			}
		`,
		outdent`
			class FooError extends Error {
				constructor(message, options) {
					super(message, options);
					this.message += message;
					this.name = 'FooError';
				}
			}
		`,
		// No-substitution template literal for `name` is equivalent to a string literal
		outdent`
			class FooError extends Error {
				constructor(message, options) {
					super(message, options);
					this.name = \`FooError\`;
				}
			}
		`,
		outdent`
			class FooError extends Error {
				name = \`FooError\`;
				constructor(message, options) {
					super(message, options);
				}
			}
		`,
		outdent`
			class FooError extends Error {
				name = \`FooError\`;
			}
		`,
	],
	invalid: [
		{
			code: outdent`
				class FooError extends Error {}
			`,
			errors: [
				invalidNameError('FooError'),
			],
			output: outdent`
				class FooError extends Error {
					name = 'FooError';
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					name = 'BadError';
				}
			`,
			errors: [
				invalidNameError('FooError'),
			],
			output: outdent`
				class FooError extends Error {
					name = 'FooError';
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					static name = 'FooError';
				}
			`,
			errors: [
				invalidNameError('FooError'),
			],
			output: outdent`
				class FooError extends Error {
					name = 'FooError';
					static name = 'FooError';
				}
			`,
		},
		{
			code: outdent`
				class fooError extends Error {
					constructor(message) {
						super(message);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				invalidClassNameError,
				invalidNameError('fooError'),
			],
		},
		{
			code: outdent`
				class fooError extends Error {
					constructor(message) {
						super(message);
						this.name = 'fooError';
					}
				}
			`,
			errors: [
				invalidClassNameError,
			],
		},
		{
			code: outdent`
				class Foo extends Error {
					constructor(message) {
						super(message);
						this.name = 'Foo';
					}
				}
			`,
			errors: [
				invalidClassNameError,
			],
		},
		{
			code: outdent`
				class fooerror extends Error {
					constructor(message) {
						super(message);
						this.name = 'fooerror';
					}
				}
			`,
			errors: [
				invalidClassNameError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor() { }
				}
			`,
			errors: [
				noSuperCallError,
				invalidNameError('FooError'),
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor() {
						super();
						this.message = 'My custom message';
					}
				}
			`,
			errors: [
				invalidNameError('FooError'),
				passMessageToSuperError,
			],
			output: outdent`
				class FooError extends Error {
					constructor() {
						super('My custom message');
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor() {
						super();
					}
				}
			`,
			errors: [
				invalidNameError('FooError'),
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor() {
						super('My awesome Foo Error');
						this.name = this.constructor.name;
					}
				}
			`,
			errors: [
				invalidNameError('FooError'),
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message) {
						super(message);
						this.message = message;
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message) {
						super('Fallback message');
						this.message = message;
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, options) {
						this.message = message;
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(message);
						this.message = message; /* Keep this attached */
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(message /* Keep this attached */);
						this.message = message;
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super((message));
						this.message = message;
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message) {
						super();
						this.message = message;
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message) {
						super();
						this.message = message;
					}
				}
			`,
			errors: [
				invalidNameError('FooError'),
				passMessageToSuperError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(message, options);
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message) {
						super();
						this.name = 'FooError';
						this.message = message;
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Http.ProtocolError {
					constructor() {
						super();
						this.name = 'foo';
					}
				}
			`,
			errors: [
				invalidNameError('FooError'),
			],
		},
		// A no-substitution template literal whose value does not match the class name is still reported
		{
			code: outdent`
				class FooError extends Error {
					constructor(message) {
						super(message);
						this.name = \`foo\`;
					}
				}
			`,
			errors: [
				invalidNameError('FooError'),
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					name = \`foo\`;
				}
			`,
			errors: [
				invalidNameError('FooError'),
			],
			output: outdent`
				class FooError extends Error {
					name = 'FooError';
				}
			`,
		},
		// A template literal with a substitution is not a static string and is still reported
		{
			code: outdent`
				class FooError extends Error {
					constructor(message) {
						super(message);
						this.name = \`\${'FooError'}\`;
					}
				}
			`,
			errors: [
				invalidNameError('FooError'),
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					name = \`\${'FooError'}\`;
				}
			`,
			errors: [
				invalidNameError('FooError'),
			],
			output: outdent`
				class FooError extends Error {
					name = 'FooError';
				}
			`,
		},
		{
			code: outdent`
				module.exports = class FooError extends TypeError {
					constructor() {
						super();
						this.name = 'foo';
					}
				};
			`,
			errors: [
				invalidNameError('FooError'),
			],
		},
		{
			code: outdent`
				exports.fooError = class FooError extends Error {
					constructor(error, options) {
						super(error, options);
						this.name = 'FooError';
					}
				};
			`,
			errors: [invalidExportError],
			output: outdent`
				exports.FooError = class FooError extends Error {
					constructor(error, options) {
						super(error, options);
						this.name = 'FooError';
					}
				};
			`,
		},
		{
			code: outdent`
				exports['fooError'] = class FooError extends Error {
					constructor(error, options) {
						super(error, options);
						this.name = 'FooError';
					}
				};
			`,
			errors: [invalidExportError],
			output: outdent`
				exports['FooError'] = class FooError extends Error {
					constructor(error, options) {
						super(error, options);
						this.name = 'FooError';
					}
				};
			`,
		},
		{
			code: outdent`
				exports.FooError = class FooError extends TypeError {
					constructor() {
						super();
						this.name = 'foo';
					}
				};
			`,
			errors: [
				invalidNameError('FooError'),
			],
		},
		{
			code: outdent`
				export class FooError extends TypeError {
					constructor() {
						super();
						this.name = 'foo';
					}
				};
			`,
			errors: [
				invalidNameError('FooError'),
			],
		},
		{
			code: outdent`
				export default class FooError extends TypeError {
					constructor() {
						super();
						this.name = 'foo';
					}
				};
			`,
			errors: [
				invalidNameError('FooError'),
			],
		},

		// #90
		{
			code: outdent`
				class AbortError extends Error {
					constructor(message) {
						if (message instanceof Error) {
							this.originalError = message;
							message = message.message;
						}

						super();
						this.name = 'AbortError';
						this.message = message;
					}
				}
			`,
			errors: [passMessageToSuperError],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message) {
						super();
						this.message = this.format(message);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message) {
						super(message);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message = 'Default message') {
						super(message);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message = 'Default message', options) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message) {
						super(undefined);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(filePath) {
						super(undefined);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(filePath, options) {
						super(undefined, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(cause) {
						super('Fixed message', cause);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(details) {
						super('Fixed message', {details});
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
		},
		// The inline options object has more than just `cause`, so `options` should be a parameter
		{
			code: outdent`
				class FooError extends Error {
					constructor(cause) {
						super('Fixed message', {cause, code: 1});
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
		},
		// Extra arguments after the inline options are not a recognized forwarding pattern
		{
			code: outdent`
				class FooError extends Error {
					constructor(cause) {
						super('Fixed message', {cause}, cause);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
		},
		// The message is computed, not hard-coded, so `options` should be a parameter
		{
			code: outdent`
				class FooError extends Error {
					constructor(cause) {
						super(getMessage(), {cause});
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
		},
		// The inline `cause` has nothing to do with the caller's `options`, so `options` is not forwarded
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super('Fixed message', {cause: new TypeError('other')});
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageArgumentToSuperError,
			],
		},
		// Only `cause` is forwarded, the caller's `options` is dropped
		{
			code: outdent`
				class FooError extends Error {
					constructor(message) {
						super(message, {cause});
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(message);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passOptionsToSuperError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(message /* Preserve this note */);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passOptionsToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super((message));
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passOptionsToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super();
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageArgumentToSuperError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(undefined, options);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageArgumentToSuperError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super((undefined), options);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageArgumentToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(undefined /* Preserve this note */, options);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageArgumentToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(undefined);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageArgumentToSuperError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(options) {
						super(options);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passOptionsToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(options) {
						super();
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passOptionsToSuperError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(options) {
						super(undefined, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(options) {
						super(undefined /* Preserve this note */);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passOptionsToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(options) {
						super('Fixed message');
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passOptionsToSuperError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(options) {
						super('Fixed message', options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, details) {
						super(message);
						this.details = details;
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				invalidOptionsParameterError,
			],
		},
		{
			code: outdent`
				class FooError extends globalThis.Error {
					constructor(message, details) {
						super(message, details);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				invalidOptionsParameterError,
			],
		},
		{
			code: outdent`
				class FooError extends TypeError {
					constructor(message, details) {
						super(message, details);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				invalidOptionsParameterError,
			],
		},
		{
			// Second parameter named `opts` instead of `options`
			code: outdent`
				class FooError extends Error {
					constructor(message, opts) {
						super(message, opts);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				invalidOptionsParameterError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor() {
						super();
						this.message = foo.error;
						this.name = 'FooError';
					}
				}
			`,
			output: outdent`
				class FooError extends Error {
					constructor() {
						super(foo.error);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor() {
						super ( );
						this.message = foo.error;
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
			output: outdent`
				class FooError extends Error {
					constructor() {
						super (foo.error );
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor() {
						super();
						// Explain why this message is customized.
						this.message = foo.error;
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					#message;

					constructor(message) {
						super();
						this.#message = message;
						this.name = 'FooError';
					}

					get message() {
						return this.#message;
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
			output: outdent`
				class FooError extends Error {
					#message;

					constructor(message, options) {
						super(undefined, options);
						this.#message = message;
						this.name = 'FooError';
					}

					get message() {
						return this.#message;
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					#message;

					constructor(message) {
						super(message);
						this.#message = message;
						this.name = 'FooError';
					}

					get message() {
						return this.#message;
					}
				}
			`,
			errors: [
				doNotPassMessageToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					#message;

					constructor(message, options) {
						super(message, options);
						this.#message = message;
						this.name = 'FooError';
					}

					get message() {
						return this.#message;
					}
				}
			`,
			errors: [
				doNotPassMessageToSuperError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message) {
						super();
						this.message = message;
						this.name = 'FooError';
					}

					get message() {
						return 'Custom message';
					}
				}
			`,
			errors: [
				doNotAssignMessageWithoutSetterError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message) {
						super(message);
						this.name = 'FooError';
					}

					set message(message) {
						this._message = message;
					}
				}
			`,
			errors: [
				doNotPassMessageToSuperError,
			],
		},
	],
};

ruleTest(tests);
ruleTest.typescript(avoidTestTitleConflict(tests, 'typescript'));

ruleTest({
	valid: [
		// #130
		outdent`
			export class ValidationError extends Error {
				name = 'ValidationError';
				constructor(message, options) {
					super(message, options);
				}
			}
		`,
	],
	invalid: [
		// #130
		{
			code: outdent`
				export class ValidationError extends Error {
					name = 'FOO';
					constructor(message) {
						super(message);
					}
				}
			`,
			errors: [invalidNameError('ValidationError')],
		},
		// `computed`
		{
			code: outdent`
				const name = 'computed-name';
				class FooError extends Error {
					[name] = 'FooError';
					constructor(message) {
						super(message);
					}
				}
			`,
			errors: [invalidNameError('FooError')],
		},
	],
});

ruleTest.typescript({
	valid: [
		'abstract class AppError extends Error {}',
		'export abstract class HttpError extends Error { public abstract readonly status: number; }',
		'export default abstract class BaseFailure extends Error {}',
		outdent`
			abstract class AppError extends Error {
				protected constructor(message: string) {
					super(message);
				}
			}
		`,
		outdent`
			abstract class AppError extends Error {}
			export abstract class HttpError extends AppError {
				public abstract readonly status: number;
			}
			export class NotFoundError extends HttpError {
				name = 'NotFoundError';
				public readonly status = 404;
			}
		`,
		outdent`
			abstract class AppError extends Error {
				name = 'AppError';
				constructor(message: string) {
					super(message);
				}
			}
		`,
		outdent`
			class CustomError extends Error {
				constructor(type: string, text: string, reply?: any);
			}
		`,
		outdent`
			class FooError extends Error {
				constructor(message: string, options: ErrorOptions) {
					super(message, options);
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class UserNotFoundError extends GraphQLError {
				constructor(userId: string) {
					super(\`User "\${userId}" does not exist\`, {extensions: {code: 'NOT_FOUND'}});
					this.name = 'UserNotFoundError';
				}
			}
		`,
		outdent`
			class FooError extends Error {
				constructor(message: string, public readonly options: ErrorOptions) {
					super(message, options);
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends Error {
				constructor(message: string, public options: ErrorOptions = {}) {
					super(message, options);
					this.name = 'FooError';
				}
			}
		`,
		outdent`
			class FooError extends Error {
				name = 'FooError' as const;
			}
		`,
		outdent`
			class FooError extends Error {
				constructor(message: string, options: ErrorOptions) {
					super(message!, options!);
					this.name = 'FooError' as const;
				}
			}
		`,
		outdent`
			class FooError extends Error {
				constructor(cause: unknown) {
					super('Fixed message' as string, ({cause} as ErrorOptions));
					this.name = 'FooError' as const;
				}
			}
		`,
		outdent`
			class FooError extends Error {
				constructor(cause: unknown) {
					super('Fixed message' satisfies string, ({cause} satisfies ErrorOptions));
					this.name = 'FooError' as const;
				}
			}
		`,
	],
	invalid: [
		{
			code: outdent`
				abstract class AppError extends Error {
					static create() {
						class InnerError extends Error {
							constructor() {
								super();
							}
						}
						return new InnerError();
					}
				}
			`,
			errors: [invalidNameError('InnerError')],
		},
		{
			code: outdent`
				abstract class HttpError extends Error {
					public abstract readonly status: number;
				}
				export class NotFoundError extends HttpError {
					public readonly status = 404;
				}
			`,
			errors: [invalidNameError('NotFoundError')],
			output: outdent`
				abstract class HttpError extends Error {
					public abstract readonly status: number;
				}
				export class NotFoundError extends HttpError {
					name = 'NotFoundError';
					public readonly status = 404;
				}
			`,
		},
		{
			code: outdent`
				export class ValidationError extends Error {
					'name': SomeType;
					constructor(message) {
						super(message);
					}
				}
			`,
			errors: [invalidNameError('ValidationError')],
		},
		{
			code: outdent`
				exports[('fooError' as const)] = class FooError extends Error {
					constructor(message, options) {
						super(message, options);
						this.name = 'FooError';
					}
				};
			`,
			errors: [invalidExportError],
			output: outdent`
				exports[('FooError' as const)] = class FooError extends Error {
					constructor(message, options) {
						super(message, options);
						this.name = 'FooError';
					}
				};
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					name: string;
				}
			`,
			errors: [invalidNameError('FooError')],
		},
		{
			code: outdent`
				class FooError extends Error {
					name = ('Wrong' /* Keep this note */ as const);
				}
			`,
			errors: [invalidNameError('FooError')],
			output: outdent`
				class FooError extends Error {
					name = ('FooError' /* Keep this note */ as const);
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message: string) {
						super(message);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message: string, options?: ErrorOptions) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message?: string) {
						super(message);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message?: string, options?: ErrorOptions) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			filename: 'error.ts',
			code: outdent`
				class FooError extends (globalThis.Error as typeof Error) {
					constructor(message) {
						super(message);
						this.name = 'FooError';
					}
				}
			`,
			errors: [missingOptionsParameterError],
			output: outdent`
				class FooError extends (globalThis.Error as typeof Error) {
					constructor(message, options?: ErrorOptions) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message: string) {
						super(undefined as string);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message: string, options?: ErrorOptions) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message: string) {
						super((message as string));
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message: string) {
						super(undefined /* Preserve this note */ as string);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message: string) {
						super(message satisfies string);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message: string, options?: ErrorOptions) {
						super(message satisfies string, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message: string) {
						super(<string>message);
						this.name = 'FooError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
			output: outdent`
				class FooError extends Error {
					constructor(message: string, options?: ErrorOptions) {
						super(<string>message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class ParameterPropertyError extends Error {
					constructor(public readonly requestId: string) {
						super(\`Result for id "\${requestId}" does not exist\`);
						this.name = 'ParameterPropertyError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
			output: outdent`
				class ParameterPropertyError extends Error {
					constructor(public readonly requestId: string, options?: ErrorOptions) {
						super(\`Result for id "\${requestId}" does not exist\`, options);
						this.name = 'ParameterPropertyError';
					}
				}
			`,
		},
		{
			code: outdent`
				class ParameterPropertyError extends Error {
					constructor(public readonly requestId: string, options: ErrorOptions) {
						super(\`Result for id "\${requestId}" does not exist\`, options);
					}
				}
			`,
			errors: [
				invalidNameError('ParameterPropertyError'),
			],
		},
		{
			code: outdent`
				class ParameterPropertyError extends Error {
					constructor(public readonly requestId: string /* Request ID */) {
						super(\`Result for id "\${requestId}" does not exist\`);
						this.name = 'ParameterPropertyError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
		},
		{
			code: outdent`
				class ParameterPropertyError extends Error {
					constructor(message: string, public readonly options: ErrorOptions) {
						super(message);
						this.name = 'ParameterPropertyError';
					}
				}
			`,
			errors: [
				passOptionsToSuperError,
			],
			output: outdent`
				class ParameterPropertyError extends Error {
					constructor(message: string, public readonly options: ErrorOptions) {
						super(message, options);
						this.name = 'ParameterPropertyError';
					}
				}
			`,
		},
		{
			code: outdent`
				class ParameterPropertyError extends Error {
					constructor(public message: string) {
						super(message!);
						this.message = message;
						this.name = 'ParameterPropertyError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
			output: outdent`
				class ParameterPropertyError extends Error {
					constructor(public message: string, options?: ErrorOptions) {
						super(message!, options);
						this.name = 'ParameterPropertyError';
					}
				}
			`,
		},
		{
			code: outdent`
				class ParameterPropertyError extends Error {
					constructor(message: string, options: ErrorOptions) {
						super(message);
						this.message = /* Preserve this note */ message!;
						this.name = 'ParameterPropertyError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
		},
		{
			code: outdent`
				class ParameterPropertyError extends Error {
					constructor(public message: string /* Message */) {
						super();
						this.message = message;
						this.name = 'ParameterPropertyError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
		},
		{
			code: outdent`
				class ParameterPropertyError extends Error {
					constructor(public readonly requestId?: string) {
						super(\`Result for id "\${requestId}" does not exist\`);
						this.name = 'ParameterPropertyError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
			output: outdent`
				class ParameterPropertyError extends Error {
					constructor(public readonly requestId?: string, options?: ErrorOptions) {
						super(\`Result for id "\${requestId}" does not exist\`, options);
						this.name = 'ParameterPropertyError';
					}
				}
			`,
		},
		{
			code: outdent`
				class ParameterPropertyError extends Error {
					constructor(public readonly requestId: string = 'unknown') {
						super(\`Result for id "\${requestId}" does not exist\`);
						this.name = 'ParameterPropertyError';
					}
				}
			`,
			errors: [
				missingOptionsParameterError,
			],
			output: outdent`
				class ParameterPropertyError extends Error {
					constructor(public readonly requestId: string = 'unknown', options?: ErrorOptions) {
						super(\`Result for id "\${requestId}" does not exist\`, options);
						this.name = 'ParameterPropertyError';
					}
				}
			`,
		},
		{
			code: outdent`
				class ParameterPropertyError extends Error {
					constructor(public options: ErrorOptions) {
						super();
						this.name = 'ParameterPropertyError';
					}
				}
			`,
			errors: [
				passOptionsToSuperError,
			],
			output: outdent`
				class ParameterPropertyError extends Error {
					constructor(public options: ErrorOptions) {
						super(undefined, options);
						this.name = 'ParameterPropertyError';
					}
				}
			`,
		},
		{
			code: outdent`
				class ParameterPropertyError extends Error {
					constructor(public message: string) {
						super();
						this.message = message;
						this.name = 'ParameterPropertyError';
					}
				}
			`,
			errors: [
				passMessageToSuperError,
			],
			output: outdent`
				class ParameterPropertyError extends Error {
					constructor(public message: string, options?: ErrorOptions) {
						super(message, options);
						this.name = 'ParameterPropertyError';
					}
				}
			`,
		},
		{
			filename: 'error.ts',
			code: outdent`
				class FooError extends (Error satisfies typeof Error) {
					constructor(message) {
						super(message);
						this.name = 'FooError';
					}
				}
			`,
			errors: [missingOptionsParameterError],
			output: outdent`
				class FooError extends (Error satisfies typeof Error) {
					constructor(message, options?: ErrorOptions) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: outdent`
				class ParameterPropertyError extends Error {
					constructor(message: string, public readonly details: ErrorOptions) {
						super(message, details);
						this.name = 'ParameterPropertyError';
					}
				}
			`,
			errors: [
				invalidOptionsParameterError,
			],
		},
		{
			code: outdent`
				class OverloadedError extends Error {
					constructor(message: string);
					constructor(message: string, options?: ErrorOptions) {
						super(message);
						this.name = 'OverloadedError';
					}
				}
			`,
			errors: [
				passOptionsToSuperError,
			],
			output: outdent`
				class OverloadedError extends Error {
					constructor(message: string);
					constructor(message: string, options?: ErrorOptions) {
						super(message, options);
						this.name = 'OverloadedError';
					}
				}
			`,
		},
		{
			filename: 'error.ts',
			code: outdent`
				class FooError extends (Error!) {
					constructor(message) {
						super(message);
						this.name = 'FooError';
					}
				}
			`,
			errors: [missingOptionsParameterError],
			output: outdent`
				class FooError extends (Error!) {
					constructor(message, options?: ErrorOptions) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			filename: 'error.ts',
			code: outdent`
				class FooError extends (<typeof Error>Error) {
					constructor(message) {
						super(message);
						this.name = 'FooError';
					}
				}
			`,
			errors: [missingOptionsParameterError],
			output: outdent`
				class FooError extends (<typeof Error>Error) {
					constructor(message, options?: ErrorOptions) {
						super(message, options);
						this.name = 'FooError';
					}
				}
			`,
		},
		{
			code: 'class FooError extends (GraphQLError as typeof GraphQLError) { name = \'WrongError\'; }',
			errors: [invalidNameError('FooError')],
			output: 'class FooError extends (GraphQLError as typeof GraphQLError) { name = \'FooError\'; }',
		},
		{
			code: outdent`
				exports.fooError = class FooError extends (GraphQLError as typeof GraphQLError) {
					constructor(message) {
						super(message);
						this.name = 'FooError';
					}
				};
			`,
			errors: [invalidExportError],
			output: outdent`
				exports.FooError = class FooError extends (GraphQLError as typeof GraphQLError) {
					constructor(message) {
						super(message);
						this.name = 'FooError';
					}
				};
			`,
		},
	],
});

// `options` may appear in any non-rest constructor parameter position, but must be the second `super()` argument.
ruleTest({
	valid: [
		'class ApiError extends Error { constructor(status, message, options) { super(message, options); this.name = \'ApiError\'; } }',
		outdent`
			class HttpError extends Error {
				constructor(response, request, options) {
					super(\`Request failed: \${request.method} \${request.url}\`, options);
					this.name = 'HttpError';
				}
			}
		`,
		'class FooError extends Error { constructor(status, options, message) { super(message, options); this.name = \'FooError\'; } }',
		'class FooError extends Error { constructor(status, message, options = {}) { super(message, options); this.name = \'FooError\'; } }',
		'class FooError extends Error { constructor(options, status, message) { super(message, options); this.name = \'FooError\'; } }',
	],
	invalid: [
		{
			code: 'class FooError extends Error { constructor(status, message, options) { super(message); this.name = \'FooError\'; } }',
			errors: [passOptionsToSuperError],
			output: 'class FooError extends Error { constructor(status, message, options) { super(message, options); this.name = \'FooError\'; } }',
		},
		{
			code: 'class FooError extends Error { constructor(status, options, message) { super(message); this.name = \'FooError\'; } }',
			errors: [passOptionsToSuperError],
			output: 'class FooError extends Error { constructor(status, options, message) { super(message, options); this.name = \'FooError\'; } }',
		},
		{
			code: 'class FooError extends Error { constructor(status, message, options) { super(); this.name = \'FooError\'; } }',
			errors: [passOptionsToSuperError],
			output: 'class FooError extends Error { constructor(status, message, options) { super(undefined, options); this.name = \'FooError\'; } }',
		},
		{
			code: 'class FooError extends Error { constructor(message, status, options) { super(); this.name = \'FooError\'; } }',
			errors: [passMessageArgumentToSuperError],
			output: 'class FooError extends Error { constructor(message, status, options) { super(message, options); this.name = \'FooError\'; } }',
		},
		{
			code: 'class FooError extends Error { constructor(status, message, options) { super(message, status); this.name = \'FooError\'; } }',
			errors: [passOptionsToSuperError],
		},
		{
			code: 'class FooError extends Error { constructor(status, message, options) { super(message, undefined, options); this.name = \'FooError\'; } }',
			errors: [passOptionsToSuperError],
		},
		{
			code: 'class FooError extends Error { constructor(status, message, options) { super(options); this.name = \'FooError\'; } }',
			errors: [passOptionsToSuperError],
		},
		{
			code: 'class FooError extends Error { constructor(status, message, ...options) { super(message, options); this.name = \'FooError\'; } }',
			errors: [invalidOptionsParameterError],
		},
		{
			code: 'class FooError extends Error { constructor(status, message, opts) { super(message, opts); this.name = \'FooError\'; } }',
			errors: [{
				...invalidOptionsParameterError,
				column: 32,
				endColumn: 43,
			}],
		},
		{
			code: 'class FooError extends Error { constructor(status, message, options) { super(message /* Preserve this note */); this.name = \'FooError\'; } }',
			errors: [passOptionsToSuperError],
		},
		{
			code: 'class FooError extends Error { constructor(options, status, message) { super(options); this.name = \'FooError\'; } }',
			errors: [passOptionsToSuperError],
		},
		{
			code: 'class FooError extends Error { constructor(status, message, options) { super(); this.message = message; this.name = \'FooError\'; } }',
			errors: [passMessageToSuperError],
			output: 'class FooError extends Error { constructor(status, message, options) { super(message); this.name = \'FooError\'; } }',
		},
		{
			code: 'const options = {}; class FooError extends Error { constructor(message) { super(message, options); this.name = \'FooError\'; } }',
			errors: [missingOptionsParameterError],
		},
		{
			code: 'class FooError extends Error { constructor(message) { super(); this.message = [, message].join(\'\'); this.name = \'FooError\'; } }',
			errors: [passMessageToSuperError],
			output: 'class FooError extends Error { constructor(message, options) { super([, message].join(\'\'), options); this.name = \'FooError\'; } }',
		},
		// `this` cannot be used before `super()`
		{
			code: 'class FooError extends Error { constructor(message) { super(); this.message = format(message, this.code); this.name = \'FooError\'; } }',
			errors: [passMessageToSuperError],
		},
		{
			code: 'class FooError extends Error { name = getName(/* comment */); }',
			errors: [invalidNameError('FooError')],
		},
	],
});

ruleTest.typescript({
	valid: [
		'class FooError extends Error { constructor(status: number, message: string, options?: ErrorOptions) { super(message, options); this.name = \'FooError\'; } }',
	],
	invalid: [
		{
			code: 'class FooError extends Error { constructor(status: number, message: string, public readonly options: ErrorOptions) { super(message); this.name = \'FooError\'; } }',
			errors: [passOptionsToSuperError],
			output: 'class FooError extends Error { constructor(status: number, message: string, public readonly options: ErrorOptions) { super(message, options); this.name = \'FooError\'; } }',
		},
		{
			code: 'class FooError extends Error { constructor(status: number, public options: ErrorOptions, message: string) { super(message); this.name = \'FooError\'; } }',
			errors: [passOptionsToSuperError],
			output: 'class FooError extends Error { constructor(status: number, public options: ErrorOptions, message: string) { super(message, options); this.name = \'FooError\'; } }',
		},
	],
});

test('forwards options after fixing the message assignment in multiple passes', t => {
	const linter = new Linter();
	const result = linter.verifyAndFix('class FooError extends Error { constructor(status, message, options) { super(); this.message = message; this.name = \'FooError\'; } }', {
		plugins: {
			test: {
				rules: {
					'custom-error-definition': rule,
				},
			},
		},
		rules: {
			'test/custom-error-definition': 'error',
		},
	});

	t.assert.strictEqual(result.output, 'class FooError extends Error { constructor(status, message, options) { super(message, options); this.name = \'FooError\'; } }');
	t.assert.deepStrictEqual(result.messages, []);
});

const fixCode = (code, options = []) => {
	const linter = new Linter();
	return linter.verifyAndFix(code, {
		plugins: {
			test: {
				rules: {
					'custom-error-definition': rule,
				},
			},
		},
		rules: {
			'test/custom-error-definition': ['error', ...options],
		},
	});
};

const namePlacementOptions = [{checkNamePlacement: true}];
const instanceNameError = {messageId: 'preferPrototypeName'};

ruleTest({
	valid: [
		{
			code: 'class FooError extends Error { constructor() { super(); this.name = \'FooError\'; } }',
			options: namePlacementOptions,
			languageOptions: {ecmaVersion: 2021},
		},
		...[
			'class FooError extends CustomError { name = \'FooError\'; }',
			'const Error = CustomError; class FooError extends Error { name = \'FooError\'; }',
			'function create(globalThis) { class FooError extends globalThis.Error { name = \'FooError\'; } }',
			'class FooError extends Error { get name() { return \'FooError\'; } }',
			'class FooError extends Error { static { Object.defineProperty(this.prototype, \'name\', {value: \'FooError\'}); } }',
			'class FooError extends Error { static { Object.defineProperties(this.prototype, {name: {value: \'FooError\'}}); } }',
			'class FooError extends Error { name = \'FooError\'; static { register(this); } }',
			'class FooError extends Error { name = \'FooError\'; constructor() { super(); this.name = \'FooError\'; } }',
			'class FooError extends Error { constructor() { super(); report(this); this.name = \'FooError\'; } }',
			'class FooError extends Error { label = this.name; name = \'FooError\'; }',
			'class FooError extends Error { label = this.name; constructor() { super(); this.name = \'FooError\'; } }',
			'class FooError extends Error { constructor() { super(); this.name = \'FooError\'; Object.defineProperty(this, \'name\', {enumerable: false}); } }',
			'class FooError extends Error { constructor() { super(); this.name = \'FooError\'; this.info = Object.defineProperty(this, \'name\', {enumerable: false}); } }',
		].map(code => ({code, options: namePlacementOptions})),
	],
	invalid: [
		{
			code: outdent`
				class FooError extends globalThis.TypeError {
				  ['name'] = 'FooError';
				}
			`.replaceAll('\n', '\r\n'),
			errors: [{
				...instanceNameError,
				suggestions: [{
					messageId: 'moveNameToPrototype',
					output: outdent`
						class FooError extends globalThis.TypeError {
						  static {
						    Object.defineProperty(this.prototype, 'name', {value: 'FooError', writable: true, configurable: true});
						  }
						}
					`.replaceAll('\n', '\r\n'),
				}],
			}],
		},
		{
			code: outdent`
				class FooError extends Error {
					constructor(message, options) {
						super(message, options);
						this.name = \`FooError\`;
						this.code = 'ERR_FOO';
					}
				}
			`,
			errors: [{
				...instanceNameError,
				suggestions: [{
					messageId: 'moveNameToPrototype',
					output: outdent`
						class FooError extends Error {
							static {
								Object.defineProperty(this.prototype, 'name', {value: 'FooError', writable: true, configurable: true});
							}
							constructor(message, options) {
								super(message, options);
								this.code = 'ERR_FOO';
							}
						}
					`,
				}],
			}],
		},
		{
			code: 'class FooError extends Error { name = /* keep this note */ \'FooError\'; }',
			errors: [{...instanceNameError, suggestions: []}],
		},
		{
			code: 'class FooError extends Error { name = \'FooError\'; } // eslint-disable-line no-unused-vars',
			errors: [{...instanceNameError, suggestions: []}],
		},
	].map(testCase => ({...testCase, options: namePlacementOptions})),
});

ruleTest.typescript({
	valid: [
		'class FooError extends Error { override readonly name: \'FooError\' = \'FooError\'; }',
		'class FooError extends Error { name = \'FooError\'; static accessor capturedName = new this().name; }',
	].map(code => ({code, options: namePlacementOptions})),
	invalid: [],
});

test('inserts the opted-in prototype name with the file line ending and indentation', t => {
	const descriptor = 'Object.defineProperty(this.prototype, \'name\', {value: \'FooError\', writable: true, configurable: true});';
	const output = `class FooError extends Error {\n\tstatic {\n\t\t${descriptor}\n\t}\n}`;
	t.assert.strictEqual(fixCode('class FooError extends Error {\r\n}', namePlacementOptions).output, output.replaceAll('\n', '\r\n'));
	t.assert.strictEqual(fixCode('class FooError extends Error {\n}', namePlacementOptions).output, output);
	const result = fixCode('class FooError extends Error {}', namePlacementOptions);
	t.assert.strictEqual(result.output, output);
	t.assert.deepStrictEqual(result.messages, []);
	t.assert.strictEqual(
		fixCode('class FooError extends Error {\n  bar() {}\n}', namePlacementOptions).output,
		`class FooError extends Error {\n  static {\n    ${descriptor}\n  }\n  bar() {}\n}`,
	);
});

test('uses an instance field when a prototype name cannot be inserted', t => {
	const result = fixCode(outdent`
		const key = 'name';
		class ComputedError extends Error {
			get [key]() { return 'Label'; }
		}
		function create(Object) {
			class ShadowedError extends Error {}
			return ShadowedError;
		}
	`, namePlacementOptions);
	t.assert.strictEqual(result.output, outdent`
		const key = 'name';
		class ComputedError extends Error {
			name = 'ComputedError';
			get [key]() { return 'Label'; }
		}
		function create(Object) {
			class ShadowedError extends Error {
				name = 'ShadowedError';
			}
			return ShadowedError;
		}
	`);
	t.assert.deepStrictEqual(result.messages, []);
});

test('fixes a missing name on a subclass of a shadowed Error', t => {
	const result = fixCode(outdent`
		const Error = class extends globalThis.Error {
			name = 'BaseError';
		};
		class FooError extends Error {}
	`, namePlacementOptions);
	t.assert.deepStrictEqual(result.messages, []);
	const error = runInNewContext(`${result.output}\nnew FooError()`);
	t.assert.strictEqual(error.name, 'FooError');
	t.assert.strictEqual(Object.hasOwn(error, 'name'), true);
});

ruleTest({
	valid: [
		'class FooError extends Error { static { this.prototype.name = \'FooError\'; } }',
		'class FooError extends Error { static { this.prototype[\'name\'] = \'FooError\'; } }',
		'class FooError extends Error { static { Object.defineProperty(this.prototype, \'name\', {value: \'FooError\', writable: true, configurable: true}); } }',
		'class FooError extends Error { static { this.prototype.name = \'FooError\'; Object.defineProperty(this.prototype, \'name\', {enumerable: false}); } }',
		'class FooError extends Error { static { this.prototype.name = \'WrongError\'; } static { this.prototype.name = \'FooError\'; } }',
		'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor(message, options) { super(message, options); } }',
		'class FooError extends Error { static { this.prototype.name = \'FooError\'; } \'name\' = \'WrongError\'; label = this.name; name = \'FooError\'; }',
		'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor() { super(); this[\'name\'] = \'WrongError\'; this.name = \'FooError\'; } }',
	],
	invalid: [
		{
			code: 'class FooError extends Error { static { this.prototype.name = \'WrongError\'; } }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: 'class FooError extends Error { static { Object.defineProperty(this.prototype, \'name\', {value: \'WrongError\'}); } }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: 'class FooError extends Error { static { Object.defineProperty(this.prototype, \'name\', {enumerable: false}); } }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: outdent`
				class FooError extends Error {
					static {
						this.prototype.name = 'FooError';
						Object.defineProperties(this.prototype, {name: {value: 'WrongError'}});
					}
				}
			`,
			errors: [{...invalidNameError('FooError'), line: 4}],
		},
		{
			code: 'class FooError extends Error { static { Object.defineProperty(this.prototype, \'name\', {value: \'FooError\', ...descriptor}); } }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: 'class FooError extends Error { static { Object.defineProperty(this.prototype, \'name\', {__proto__: null, value: \'FooError\'}); } }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: 'class FooError extends Error { static { if (enabled) { this.prototype.name = \'FooError\'; } } constructor() { super(); } }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: 'class FooError extends Error { constructor() { super(); FooError.prototype.name = \'FooError\'; } }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: 'class FooError extends Error { name; static { this.prototype.name = \'FooError\'; } constructor() { super(); } }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: 'class FooError extends Error { \'name\' = \'WrongError\'; static { this.prototype.name = \'FooError\'; } }',
			errors: [invalidNameError('FooError')],
			output: 'class FooError extends Error { \'name\' = \'FooError\'; static { this.prototype.name = \'FooError\'; } }',
		},
		{
			code: 'class FooError extends Error { static { this.prototype.name = \'FooError\'; } \'name\' = \'FooError\'; name = \'WrongError\'; }',
			errors: [invalidNameError('FooError')],
			output: 'class FooError extends Error { static { this.prototype.name = \'FooError\'; } \'name\' = \'FooError\'; name = \'FooError\'; }',
		},
		{
			code: 'class FooError extends Error { \'name\' = record(); static { this.prototype.name = \'FooError\'; } }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: 'class FooError extends Error { [\'name\' /* Keep this note */]; static { this.prototype.name = \'FooError\'; } }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: 'class FooError extends Error { [(register(), \'name\')]; static { this.prototype.name = \'WrongError\'; } }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: 'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor() { super(); this[\'name\'] = \'WrongError\'; } }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: 'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor() { super(); this[\'name\'] = \'FooError\'; this.name = \'WrongError\'; } }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: 'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor(message) { super(message); } }',
			errors: [missingOptionsParameterError],
			output: 'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor(message, options) { super(message, options); } }',
		},
		{
			code: 'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor(messages) { super(...messages); } }',
			errors: [missingOptionsParameterError],
		},
		{
			code: 'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor(messages, options) { super(...messages); } }',
			errors: [passOptionsToSuperError],
		},
		{
			code: 'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor(message) { const options = {}; super(message); use(options); } }',
			errors: [missingOptionsParameterError],
		},
		{
			code: 'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor(message = options) { super(message); } }',
			errors: [missingOptionsParameterError],
		},
		{
			code: 'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor(message) { const options = {}; super(); this.message = message; use(options); } }',
			errors: [passMessageToSuperError],
		},
	],
});

ruleTest.typescript({
	valid: [
		'class FooError extends Error { static { Object.defineProperty(this.prototype, `name`, {value: `FooError` as const}); } }',
		'class FooError extends Error { declare name: \'FooError\'; static { this.prototype.name = \'FooError\'; } }',
		'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor(name: string, options?: ErrorOptions) { super(name, options); } }',
		outdent`
			class FooError extends Error {
				static { this.prototype.name = 'FooError'; }
				constructor(public name: string, options?: ErrorOptions) {
					super(name, options);
					this.name = 'FooError';
				}
			}
		`,
	],
	invalid: [
		{
			filename: 'error.ts',
			code: outdent`
				class FooError extends Error {
					static { this.prototype.name = 'FooError'; }
					constructor(message = 'failure') {
						super(message);
					}
				}
				new FooError();
			`,
			errors: [missingOptionsParameterError],
			output: outdent`
				class FooError extends Error {
					static { this.prototype.name = 'FooError'; }
					constructor(message = 'failure', options?: ErrorOptions) {
						super(message, options);
					}
				}
				new FooError();
			`,
		},
		{
			filename: 'error.js',
			code: 'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor(message = \'failure\') { super(message); } }',
			errors: [missingOptionsParameterError],
			output: 'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor(message = \'failure\', options) { super(message, options); } }',
		},
		{
			code: 'class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor(public name: string, options?: ErrorOptions) { super(name, options); } }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: 'class FooError extends Error { declare name: string; }',
			errors: [invalidNameError('FooError')],
		},
		{
			code: 'class FooError extends Error { @decorate \'name\'; static { this.prototype.name = \'FooError\'; } }',
			errors: [invalidNameError('FooError')],
		},
	],
});

ruleTest.vue({
	valid: [],
	invalid: [
		{
			filename: 'error.vue',
			languageOptions: {parserOptions: {parser: typescriptEslintParser}},
			code: '<script>class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor(message) { super(message); } }</script>',
			errors: [missingOptionsParameterError],
			output: '<script>class FooError extends Error { static { this.prototype.name = \'FooError\'; } constructor(message, options) { super(message, options); } }</script>',
		},
	],
});

test('keeps the name on the prototype when merging property definitions', t => {
	const linter = new Linter();
	const result = linter.verifyAndFix(outdent`
		const codeKey = 'code';
		class FooError extends Error {
			static {
				Object.defineProperty(this.prototype, 'name', {value: 'FooError'});
				Object.defineProperty(this.prototype, codeKey, {value: 'FOO'});
			}
		}
	`, {
		plugins: {unicorn},
		rules: {
			'unicorn/custom-error-definition': 'error',
			'unicorn/prefer-object-define-properties': 'error',
		},
	});

	t.assert.deepStrictEqual(result.messages, []);
	t.assert.match(result.output, /Object\.defineProperties\(/);
	const error = runInNewContext(`${result.output}\nnew FooError('message')`);
	t.assert.strictEqual(error.name, 'FooError');
	t.assert.strictEqual(Object.hasOwn(error, 'name'), false);
	t.assert.strictEqual(error.code, 'FOO');
});

test('inserts the name property with the line ending and indentation of the file', t => {
	t.assert.strictEqual(fixCode('class FooError extends Error {\r\n}').output, 'class FooError extends Error {\r\n\tname = \'FooError\';\r\n}');
	t.assert.strictEqual(fixCode('class FooError extends Error {\n}').output, 'class FooError extends Error {\n\tname = \'FooError\';\n}');
	t.assert.strictEqual(fixCode('class FooError extends Error {}').output, 'class FooError extends Error {\n\tname = \'FooError\';\n}');
	t.assert.strictEqual(
		fixCode('class FooError extends Error {\n  bar() {}\n}').output,
		'class FooError extends Error {\n  name = \'FooError\';\n  bar() {}\n}',
	);
});

// A `globalThis` error base gets the options too
ruleTest({
	valid: [],
	invalid: [
		{
			code: outdent`
				class MyError extends Error {
					name = 'MyError';
					constructor(message) {
						super(message);
					}
				}
			`,
			output: outdent`
				class MyError extends Error {
					name = 'MyError';
					constructor(message, options) {
						super(message, options);
					}
				}
			`,
			errors: 1,
		},
		{
			code: outdent`
				class MyError extends globalThis.Error {
					name = 'MyError';
					constructor(message) {
						super(message);
					}
				}
			`,
			output: outdent`
				class MyError extends globalThis.Error {
					name = 'MyError';
					constructor(message, options) {
						super(message, options);
					}
				}
			`,
			errors: 1,
		},
	],
});

test('keeps the closing brace of an empty class body at the class indentation', t => {
	t.assert.strictEqual(fixCode('if (a) {\n\tclass FooError extends Error {}\n}').output, 'if (a) {\n\tclass FooError extends Error {\n\t\tname = \'FooError\';\n\t}\n}');
});

// `super()` forwards the `cause` of the `options` parameter
ruleTest({
	valid: [
		'class FooError extends Error { name = \'FooError\'; constructor(message, options = {}) { super(message, {cause: options.cause}); } }',
		'class FooError extends Error { name = \'FooError\'; constructor(message, options) { super(message, {cause: options?.cause}); } }',
		// A fixed message with an inline cause needs no `options` parameter, even with more parameters
		'class FooError extends Error { name = \'FooError\'; constructor(code, cause) { super(\'Fixed message\', {cause}); } }',
	],
	invalid: [
		// The `options` object itself is not its `cause`
		{
			code: 'class FooError extends Error { name = \'FooError\'; constructor(message, options) { super(message, {cause: options}); } }',
			errors: [passOptionsToSuperError],
		},
		{
			code: 'class FooError extends Error { name = \'FooError\'; constructor(message, options) { super(message, {cause: other.cause}); } }',
			errors: [passOptionsToSuperError],
		},
		// Forwarding the cause does not exempt the message
		{
			code: 'class FooError extends Error { name = \'FooError\'; constructor(message, options) { super(\'Fixed\', {cause: options.cause}); } }',
			errors: [passMessageArgumentToSuperError],
		},
	],
});

ruleTest.typescript({
	valid: [
		'class FooError extends Error { name = \'FooError\'; constructor(message: string, options?: ErrorOptions) { super(message, {cause: options?.cause}); } }',
		'class FooError extends Error { name = \'FooError\'; constructor(message: string, private readonly options: ErrorOptions) { super(message, {cause: options.cause}); } }',
	],
	invalid: [],
});

ruleTest({
	valid: [],
	invalid: [
		{
			code: 'class FooError extends Error {name = "FooError"; constructor(message, options) {super(message, options)\nthis.message = message;\n[1].forEach(use)}}',
			output: 'class FooError extends Error {name = "FooError"; constructor(message, options) {super(message, options);\n[1].forEach(use)}}',
			errors: [passMessageToSuperError],
		},
	],
});

test('preserves the boundary after super when removing a message assignment', t => {
	const code = outdent`
		const calls = [];
		class FooError extends Error {
			name = "FooError";
			constructor(message, options) {
				super(message, options)
				this.message = message;
				[1].forEach(value => calls.push(value));
			}
		}
		new FooError("message");
		JSON.stringify(calls);
	`;
	const result = fixCode(code);
	t.assert.strictEqual(result.fixed, true);
	t.assert.deepStrictEqual(result.messages, []);
	t.assert.strictEqual(runInNewContext(code), '[1]');
	t.assert.strictEqual(runInNewContext(result.output), '[1]');
});
