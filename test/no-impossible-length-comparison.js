import outdent from 'outdent';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

const MESSAGE_ID = 'no-impossible-length-comparison';
const error = {messageId: MESSAGE_ID};
const createError = (property, result) => ({
	messageId: MESSAGE_ID,
	data: {property, result},
});
const lengthAlwaysFalseError = createError('length', 'false');
const lengthAlwaysTrueError = createError('length', 'true');
const sizeAlwaysFalseError = createError('size', 'false');
const sizeAlwaysTrueError = createError('size', 'true');

test({
	valid: [
		// A getter or setter in the object literal is an accessor, not a fixed value
		'const object = {get length() { return -1; }};\nif (object.length < 0) {}',
		'const object = {get size() { return -1; }};\nif (object.size < 0) {}',
		'const object = {set length(value) {}};\nif (object.length < 0) {}',
		'const object = {get length() { return 1; }};\nif (object.length < 0) {}',
		'const object = {get [\'length\']() { return -1; }};\nif (object.length < 0) {}',
		'if (array.length === 0) {}',
		'if (array.length <= 0) {}',
		'if (array.length > 0) {}',
		'if (array.length >= 1) {}',
		'if (array.length < 0.5) {}',
		'if (array.length >= 0.5) {}',
		'const dimensions = {length: 1.5}; if (dimensions.length === 1.5) {}',
		'if (array.length < minimumLength) {}',
		'if (array.length < Number.POSITIVE_INFINITY) {}',
		'if (array?.length >= 0) {}',
		'if ((array?.items).length >= 0) {}',
		'if ((array?.items).metadata.length >= 0) {}',
		'if (array["length"] < 0) {}',
		'if (this.length < 0) {}',
		'if (this.size < 0) {}',
		'class Foo extends Bar { method() { if (super.length < 0) {} } }',
		'class Foo extends Bar { method() { if (super.size < 0) {} } }',
		{
			code: 'if ((this as Foo).length < 0) {}',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'if ((<Foo>this).size === -1) {}',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'if ((array?.length as number) >= 0) {}',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'if ((array?.items as Items).length >= 0) {}',
			languageOptions: {parser: parsers.typescript},
		},
		'const value = {length: -1}; if (value.length < 0) {}',
		'const value = {size: "small"}; if (value.size < 0) {}',
		'const value = {length: NaN}; if (value.length < 0) {}',
		'const value = {length: Infinity}; if (value.length < 0) {}',
		'const value = {length: -1}; value.length; if (value.length < 0) {}',
		'if (dimensions.width && dimensions.length < 0) {}',
		'if ((dimensions.width && dimensions.length < 0) || fallback) {}',
		'if (dimensions.height && dimensions.size === -1) {}',
		'if (dimensions.depth && -1 < dimensions.length) {}',
		'if (array.length !== 0) {}',
		outdent`
			const modes = new Set();
			modes.add('foo');
			if (array.length < modes.size) {}
		`,
		'const modes = new Set(["foo"]); modes.clear(); if (array.length < (modes.size ? -1 : 1)) {}',
		'const modes = new Set(["foo"]); modes.clear(); if (array.length < (modes.size && -1)) {}',
		'let condition = true; condition = false; if (array.length < (condition ? -1 : lowerBound)) {}',
		'const alias = condition; var condition = true; if (array.length < (alias ? -1 : lowerBound)) {}',
		'const alias = condition; var condition = true; if (array.length < (0, alias ? -1 : lowerBound)) {}',
		outdent`
			const object = {value: true};
			Object.defineProperty(object, 'value', {get() { return false; }});
			if (array.length < (object.value ? -1 : lowerBound)) {}
		`,
		`const object = {length: 1};
Object.defineProperty(object, 'length', {get() { return -1; }});
if (object.length >= 0) {}`,
		`const object = {length: 1};
Object.defineProperties(object, {length: {get() { return -1; }}});
if (object.length >= 0) {}`,
		`const key = 'length';
const object = {length: 1};
Object.defineProperty(object, key, {get() { return -1; }});
if (object.length >= 0) {}`,
		`const object = {length: 1};
Object.defineProperties(object, {['length']: {get() { return -1; }}});
if (object.length >= 0) {}`,
		`const key = 'length';
const object = {length: 1};
Object.defineProperties(object, {[key]: {get() { return -1; }}});
if (object.length >= 0) {}`,
		'if (array.length < 1) {}',
		'if (array.length + 1 < 0) {}',
		'if ((foo?.bar).array.length < 0) {}',
		'if ((foo?.bar).getArray().length < 0) {}',
		// A computed key makes the assigned property unknown
		'const foo = {length: 1}; Object.assign(foo, {[key]: -1}); if (foo.length < 0) {}',
	],
	invalid: [
		{
			code: 'if ([].length === 0.5) {}',
			errors: [lengthAlwaysFalseError],
		},
		{
			code: 'if (1.5 != new Set().size) {}',
			errors: [sizeAlwaysTrueError],
		},
		{
			code: 'const fraction = 1.5; if (new Map().size == fraction) {}',
			errors: [sizeAlwaysFalseError],
		},
		{
			code: 'if ((array.length as number) !== 1.5) {}',
			languageOptions: {parser: parsers.typescript},
			errors: [lengthAlwaysTrueError],
		},
		{
			code: 'if (array.length < 0) {}',
			errors: [lengthAlwaysFalseError],
		},
		{
			code: 'if (array.length <= -1) {}',
			errors: [error],
		},
		{
			code: 'if (array.length === -1) {}',
			errors: [error],
		},
		{
			code: 'if (array.length == -1) {}',
			errors: [error],
		},
		{
			code: 'if (array.length !== -1) {}',
			errors: [error],
		},
		{
			code: 'if (array.length != -1) {}',
			errors: [error],
		},
		{
			code: 'if (array.length > -1) {}',
			errors: [error],
		},
		{
			code: 'if (array.length >= 0) {}',
			errors: [lengthAlwaysTrueError],
		},
		{
			code: 'if ((array.length) >= 0) {}',
			errors: [error],
		},
		{
			code: 'if (array.length < -Number.EPSILON) {}',
			errors: [error],
		},
		{
			code: 'if (array.length < +Number.MIN_SAFE_INTEGER) {}',
			errors: [error],
		},
		{
			code: 'if (array.length < Number[\'MIN_SAFE_INTEGER\']) {}',
			errors: [error],
		},
		{
			code: 'if (array.length < -Math[\'PI\']) {}',
			errors: [error],
		},
		{
			code: 'if (array.length > -Number.EPSILON) {}',
			errors: [lengthAlwaysTrueError],
		},
		{
			code: 'if (0 > array.length) {}',
			errors: [error],
		},
		{
			code: 'if (0 <= array.length) {}',
			errors: [error],
		},
		{
			code: 'if (-1 >= array.length) {}',
			errors: [error],
		},
		{
			code: 'if (-1 !== array.length) {}',
			errors: [error],
		},
		{
			code: 'if (string.length === -1) {}',
			errors: [error],
		},
		{
			code: 'if (set.size <= -1) {}',
			errors: [sizeAlwaysFalseError],
		},
		{
			code: 'if (set.size >= 0) {}',
			errors: [sizeAlwaysTrueError],
		},
		{
			code: 'if (-1 === set.size) {}',
			errors: [error],
		},
		{
			code: 'const negativeOne = -1; if (array.length === negativeOne) {}',
			errors: [error],
		},
		{
			code: 'if (array.length! < 0) {}',
			languageOptions: {parser: parsers.typescript},
			errors: [error],
		},
		{
			code: 'if ((array.length as number) < 0) {}',
			languageOptions: {parser: parsers.typescript},
			errors: [error],
		},
		{
			code: 'if (<number>array.length < 0) {}',
			languageOptions: {parser: parsers.typescript},
			errors: [error],
		},
		{
			code: 'if ((array.length satisfies number) === -1) {}',
			languageOptions: {parser: parsers.typescript},
			errors: [error],
		},
		{
			code: outdent`
				if (
					array.length >= 0
					&& isArray(array)
				) {}
			`,
			errors: [error],
		},
		{
			code: 'if (dimensions.width && (dimensions.length < 0 || fallback)) {}',
			errors: [error],
		},
	],
});
