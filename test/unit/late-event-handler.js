import test from 'node:test';
import {Linter} from 'eslint';
import unicorn from '../../index.js';

const linter = new Linter();

// `trackEventHandlerSuspension()` needs the Unicorn rule context, so test it through a rule that uses it
const getMessageIds = (code, rule = 'no-late-event-control') => linter.verify(code, {
	plugins: {unicorn},
	rules: {[`unicorn/${rule}`]: 'error'},
}).map(message => message.messageId);

test('an event control call before a suspension point in a loop runs late on the next iteration', t => {
	t.assert.deepStrictEqual(getMessageIds('async function onClick(event) { for (const key in object) { event.preventDefault(); await foo(); } }'), ['after-suspension']);
	t.assert.deepStrictEqual(getMessageIds('async function onClick(event) { do { event.preventDefault(); await foo(); } while (bar); }'), ['after-suspension']);
});

test('the right side of a `for…in` loop runs once', t => {
	t.assert.deepStrictEqual(getMessageIds('async function onClick(event) { for (const key in event.preventDefault()) { await foo(); } }'), []);
});

test('a top-level `await` does not suspend a handler', t => {
	t.assert.deepStrictEqual(getMessageIds('await foo; function onClick(event) { event.preventDefault(); }'), []);
});

test('asynchronous disposal suspends after leaving the resource scope', t => {
	t.assert.deepStrictEqual(getMessageIds('async function onClick(event) { { await using resource = open(); } event.preventDefault(); }'), ['after-suspension']);
	t.assert.deepStrictEqual(getMessageIds('async function onClick(event) { { await using resource = open(); event.preventDefault(); } }'), []);
	t.assert.deepStrictEqual(getMessageIds('async function onClick(event) { { using resource = open(); } event.preventDefault(); }'), []);
	t.assert.deepStrictEqual(getMessageIds('async function onClick(event) { async function openLater() { await using resource = open(); } event.preventDefault(); }'), []);
	t.assert.deepStrictEqual(getMessageIds('async function onClick(event) { { await using resource = open(); } return event.currentTarget; }', 'no-late-current-target-access'), ['after-suspension']);
	const passiveRule = 'no-prevent-default-in-passive-listener';
	const lateCall = 'element.addEventListener("wheel", async event => { { await using resource = open(); } event.preventDefault(); }, {passive: true});';
	const earlyCall = 'element.addEventListener("wheel", async event => { { await using resource = open(); event.preventDefault(); } }, {passive: true});';
	t.assert.deepStrictEqual(getMessageIds(lateCall, passiveRule), []);
	t.assert.deepStrictEqual(getMessageIds(earlyCall, passiveRule), [`${passiveRule}/error`]);
});

test('loop resource lifetime determines when disposal suspends', t => {
	t.assert.deepStrictEqual(getMessageIds('async function onClick(event) { for (await using resource = open(); more(); advance()) {} event.preventDefault(); }'), ['after-suspension']);
	t.assert.deepStrictEqual(getMessageIds('async function onClick(event) { for (await using resource = open(); more(); advance()) { event.preventDefault(); } }'), []);
	const iterationResources = 'async function onClick(event) { for (await using resource of resources) { event.preventDefault(); } event.preventDefault(); }';
	t.assert.deepStrictEqual(getMessageIds(iterationResources), ['after-suspension', 'after-suspension']);
	t.assert.deepStrictEqual(getMessageIds('async function onClick(event) { while (more()) { event.preventDefault(); await using resource = open(); } }'), ['after-suspension']);
});
