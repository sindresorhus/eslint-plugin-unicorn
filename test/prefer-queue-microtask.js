import {getTester} from './utils/test.js';

const {test} = getTester(import.meta);

test.snapshot({
	valid: [
		'queueMicrotask(callback);',
		'process.nextTick?.(callback);',
		'process?.nextTick(callback);',
		'process["nextTick"](callback);',
		'const process = {nextTick: callback => callback()}; process.nextTick(callback);',
		'const process = await import("node:process"); process.nextTick(callback);',
		'const object = {process: {nextTick: callback => callback()}}; object.process.nextTick(callback);',
		'const {nextTick} = process; nextTick(callback);',
		'import {nextTick} from "node:process"; nextTick(callback);',
		'setImmediate(callback);',
		'setTimeout(callback, 0);',
		{
			code: 'setImmediate?.(callback);',
			options: [{checkSetImmediate: true}],
		},
		{
			code: 'setImmediate("callback()");',
			options: [{checkSetImmediate: true}],
		},
		{
			code: 'setImmediate(...argumentsArray);',
			options: [{checkSetImmediate: true}],
		},
		{
			code: 'const setImmediate = callback => callback(); setImmediate(callback);',
			options: [{checkSetImmediate: true}],
		},
		{
			code: 'globalThis.setImmediate(callback);',
			options: [{checkSetImmediate: true}],
		},
		{
			code: 'window.setTimeout(callback, 0);',
			options: [{checkSetTimeout: true}],
		},
		{
			code: 'setTimeout(callback);',
			options: [{checkSetTimeout: true}],
		},
		{
			code: 'setTimeout(callback, 1);',
			options: [{checkSetTimeout: true}],
		},
		{
			code: 'setTimeout("callback()", 0);',
			options: [{checkSetTimeout: true}],
		},
		{
			code: 'setTimeout(...argumentsArray);',
			options: [{checkSetTimeout: true}],
		},
		{
			code: 'setTimeout(callback, delay);',
			options: [{checkSetTimeout: true}],
		},
		{
			code: 'const timeout = setTimeout(callback, 0);',
			options: [{checkSetTimeout: true}],
		},
		{
			code: 'const immediate = setImmediate(callback);',
			options: [{checkSetImmediate: true}],
		},
		{
			code: 'const setTimeout = (callback, delay) => callback(delay); setTimeout(callback, 0);',
			options: [{checkSetTimeout: true}],
		},
	],
	invalid: [
		'process.nextTick(callback);',
		'const result = process.nextTick(callback);',
		'process /* keep */ .nextTick(callback);',
		'process.nextTick(...argumentsArray);',
		'process.nextTick(callback, value);',
		'const tick = process.nextTick;',
		'foo(process.nextTick);',
		'process.nextTick;',
		{
			code: 'setImmediate(callback);',
			options: [{checkSetImmediate: true}],
		},
		{
			code: 'setImmediate(callback, value);',
			options: [{checkSetImmediate: true}],
		},
		{
			code: 'setTimeout(callback, 0);',
			options: [{checkSetTimeout: true}],
		},
		{
			code: 'setTimeout(callback, 0, value);',
			options: [{checkSetTimeout: true}],
		},
		{
			code: 'setTimeout(callback, /* delay */ 0);',
			options: [{checkSetTimeout: true}],
		},
		{
			code: 'setTimeout(callback, 0 /* delay */);',
			options: [{checkSetTimeout: true}],
		},
		{
			code: 'setTimeout(callback, 0 // delay\n);',
			options: [{checkSetTimeout: true}],
		},
		{
			code: 'setTimeout(callback, 0,);',
			options: [{checkSetTimeout: true}],
		},
		{
			// A comment between the trailing comma and `)` is kept.
			code: 'setTimeout(callback, 0, /* trailing */);',
			options: [{checkSetTimeout: true}],
		},
		{
			// A comment before the comma is kept.
			code: 'setTimeout(callback /* keep */, 0);',
			options: [{checkSetTimeout: true}],
		},
	],
});

// `setTimeout()`/`setImmediate()` bind `this` to the timer, `queueMicrotask()` does not
test({
	valid: [],
	invalid: [
		...[
			['setTimeout(function () { this.x; }, 0);', {checkSetTimeout: true}],
			['setImmediate(function () { this.x; });', {checkSetImmediate: true}],
			['setTimeout(function (value = this.x) { consume(value); }, 0);', {checkSetTimeout: true}],
			['function callback() { this.x; } setImmediate(callback);', {checkSetImmediate: true}],
			['function callback() { this.x; } const handler = callback; setTimeout(handler, 0);', {checkSetTimeout: true}],
			['const callback = function (value = this.x) { consume(value); }; setTimeout(callback, 0);', {checkSetTimeout: true}],
			// An arrow inside the callback reads the callback's `this`
			['setTimeout(function () { return () => this.x; }, 0);', {checkSetTimeout: true}],
		].map(([code, options]) => ({code, options: [options], errors: 1})),
		// An arrow keeps the surrounding `this`, so it is interchangeable
		...[
			['setTimeout(() => { this.x; }, 0);', {checkSetTimeout: true}],
			['const callback = () => { this.x; }; const handler = callback; setTimeout(handler, 0);', {checkSetTimeout: true}],
			['setTimeout(function () { x; }, 0);', {checkSetTimeout: true}],
			// A nested function has its own `this`
			['setTimeout(function () { function inner() { return this; } }, 0);', {checkSetTimeout: true}],
		].map(([code, options]) => ({
			code,
			options: [options],
			output: code.replace('setTimeout', 'queueMicrotask').replace(', 0)', ')'),
			errors: 1,
		})),
	],
});

test({
	valid: [],
	invalid: [
		// The parentheses around the second argument are removed with it
		...[
			['setTimeout(cb, (0));', 'queueMicrotask(cb);'],
			['setTimeout(cb, (0),);', 'queueMicrotask(cb,);'],
			['setTimeout(cb, ((0)));', 'queueMicrotask(cb);'],
			['setTimeout((cb), (0));', 'queueMicrotask((cb));'],
			['setTimeout(cb, 0\n);', 'queueMicrotask(cb\n);'],
		].map(([code, output]) => ({
			code,
			options: [{checkSetTimeout: true}],
			output,
			errors: 1,
		})),
		// A comment inside the parentheses is kept
		{
			code: 'setTimeout(cb, (/* delay */ 0));',
			options: [{checkSetTimeout: true}],
			output: 'queueMicrotask(cb /* delay */);',
			errors: 1,
		},
	],
});
