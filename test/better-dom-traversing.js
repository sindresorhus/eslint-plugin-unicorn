import outdent from 'outdent';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester} from './utils/test.js';
import notDomNodeTypes from './utils/not-dom-node-types.js';

const {test} = getTester(import.meta);

const jsxLanguageOptions = {
	parserOptions: {
		ecmaFeatures: {
			jsx: true,
		},
	},
};

const typeAwareOptions = {
	filename: 'file.ts',
	languageOptions: {parserOptions: {projectService: {allowDefaultProject: ['*.ts']}}},
};

test.snapshot({
	valid: [
		// Writing to the indexed access is not a traversal
		'element.childNodes[0] = node;',
		'element.children[0] = node;',
		'element.childNodes[0] += node;',
		'element.childNodes[0] ||= node;',
		'element.childNodes[0]++;',
		'delete element.childNodes[0];',
		'for (element.childNodes[0] of nodes) {}',
		'for (element.childNodes[0] in nodes) {}',
		'[element.childNodes[0]] = nodes;',
		'({node: element.childNodes[0]} = object);',
		'element.children[1] = node;',
		// Already preferred APIs
		'element.firstChild;',
		'element.firstElementChild;',
		'element.querySelector("li");',
		'element.closest("form");',

		// Not a `MemberExpression`
		'children[0];',
		'parentElement.parentElement;',

		// Non-literal and unsupported indexes
		'element.children[index];',
		'element.children["0"];',
		'element.children[-1];',
		'element.children[1.5];',
		'element.childNodes[index];',
		'element.childNodes[1];',

		// Computed collection names
		'element["children"][0];',
		'element[children][0];',
		'element["childNodes"][0];',
		'element[childNodes][0];',
		'element["parentElement"].parentElement;',
		'element.parentElement["parentElement"];',

		// Optional chaining
		'element?.children[0];',
		'element.children?.[0];',
		'element?.parentElement.parentElement;',
		'element.parentElement?.parentElement;',
		'element.querySelector?.("a").querySelector("b");',
		'element.querySelector("a")?.querySelector("b");',
		'element.querySelector?.("a").querySelector("b").querySelector("c");',
		'element.querySelector("a")?.querySelector("b").querySelector("c");',
		'element.querySelector("a").querySelector("b")?.querySelector("c");',
		'element.querySelector("a").querySelector("b")?.foo;',
		'element.querySelector("a").querySelector("b").foo?.querySelector("c");',
		'(element?.querySelector("a")).querySelector("b").querySelector("c");',

		// Wrong selector methods or arguments
		'element.querySelector();',
		'element.querySelector("a", root).querySelector("b");',
		'element.querySelector("a").querySelector();',
		'element.querySelector("a").querySelector("b", root);',
		'element.querySelectorAll("a").querySelector("b");',
		'element.querySelector("a").querySelectorAll("b");',

		// Non-static selectors
		'element.querySelector(selector).querySelector("b");',
		'element.querySelector("a").querySelector(selector);',
		'element.querySelector(`${selector}`).querySelector("b");', // eslint-disable-line no-template-curly-in-string
		'element.querySelector("a").querySelector(`${selector}`);', // eslint-disable-line no-template-curly-in-string
		'element.querySelector(tag`a`).querySelector("b");',

		// `callee.object` is not a DOM Node
		...notDomNodeTypes.map(data => `(${data}).children[0];`),
		...notDomNodeTypes.map(data => `(${data}).childNodes[0];`),
		...notDomNodeTypes.map(data => `(${data}).parentElement.parentElement;`),
		...notDomNodeTypes.map(data => `(${data}).querySelector("a").querySelector("b");`),
		'const tree = {children: []}; tree.children[0];',

		// Component `props.children` is not DOM traversal
		{
			code: 'class Component { render() { return <div>{this.props.children[0]}</div>; } }',
			languageOptions: jsxLanguageOptions,
		},
		{
			code: 'const Component = props => <div>{props.children[0]}</div>;',
			languageOptions: jsxLanguageOptions,
		},
		{
			code: 'const child = props.children[1];',
		},
		{
			code: 'const child = component.props.children[0];',
		},
	],
	invalid: [
		'element.childNodes[0];',
		'(element.childNodes)[0];',
		'(element.children)[0];',
		'element.children[0];',
		'element.children[1];',
		'element.children[10];',
		'element.children[1].children[2];',
		'element.parentElement.parentElement;',
		'element.parentElement.parentElement.parentElement;',
		'element.querySelector("a").querySelector("b");',
		'document.querySelector("a").querySelector("b");',
		'document.body.querySelector("a").querySelector("b");',
		'element.querySelector(\'a\').querySelector(\'b\');',
		'element.querySelector(`a`).querySelector(`b`);',
		'element.querySelector("a").querySelector(`b`);',
		'element.querySelector("a > b").querySelector(".c");',
		'element.querySelector(".a, .b").querySelector(".c");',
		'element.querySelector(".a").querySelector(".b, .c");',
		'element.querySelector(":scope a").querySelector("b");',
		'element.querySelector("a").querySelector("b").querySelector("c");',
		'element.querySelector("a").querySelector("b").querySelector(selector);',
		'element.querySelector(selector).querySelector("b").querySelector("c");',
		'(getElement()).querySelector("a").querySelector("b");',
		'(foo || bar).querySelector("a").querySelector("b");',

		// Report, but do not suggest fixes that would drop comments.
		'element.childNodes[/* comment */ 0];',
		'element.children[/* comment */ 0];',
		'element.querySelector(/* comment */ "a").querySelector("b");',
		'element.querySelector("a").querySelector(/* comment */ "b");',

		outdent`
			const item = element
				.children[0];
		`,
		outdent`
			const item = element
				.querySelector("a")
				.querySelector("b");
		`,
		// Reading the child to write one of its properties is still a traversal
		'element.childNodes[0].textContent = text;',
		// `window.document` is the document, so `:scope` is not needed
		'window.document.querySelector("a").querySelector("b");',
		'globalThis.document.querySelector("a").querySelector("b");',
		'window.frame.querySelector("a").querySelector("b");',
		'window[document].querySelector("a").querySelector("b");',
	],
});

test({
	valid: [
		'/** @param {{parentElement: object}} node */ function visit(node) { node.parentElement.parentElement; }',
	],
	invalid: [
		{
			code: '/** @param {{parentElement: object}} node */ function visit(node) { node = document.body; node.parentElement.parentElement; }',
			errors: [{messageId: 'closest'}],
		},
	],
});

test({
	testerOptions: {languageOptions: {parser: typescriptEslintParser}},
	valid: [
		outdent`
			type Tree = {
				children: Tree[];
				childNodes: Tree[];
				parentElement: Tree;
				querySelector(selector: string): Tree;
			};
			declare const tree: Tree;
			tree.children[0];
			tree.children[2];
			tree.childNodes[0];
			tree.parentElement.parentElement;
			tree.querySelector('a').querySelector('b');
		`,
		{
			...typeAwareOptions,
			code: outdent`
				export {};
				declare const root: {tree: {parentElement: {parentElement: object}}};
				root.tree.parentElement.parentElement;

				interface Node {children: readonly Node[]; childNodes: readonly [Node]}
				declare const tree: Node;
				tree.children[0];
				tree.childNodes[0];

				(class Node { static parentElement = {parentElement: {}}; }).parentElement.parentElement;
			`,
		},
	],
	invalid: [
		...[
			['type Root = Document | DocumentFragment; declare const root: Root; root', 'a b'],
			['const root = node.getRootNode() as Element; root', ':scope a b'],
			['const root: HTMLDivElement = view.shadowRoot; root', ':scope a b'],
			['const root: HTMLElement | ShadowRoot = view.shadowRoot; root', ':scope a b'],
			['const root = node.getRootNode() as ParentNode; root', 'a b'],
			['declare const template: HTMLTemplateElement; template.content', 'a b', typeAwareOptions],
			['declare const view: {shadowRoot: HTMLElement}; view.shadowRoot', ':scope a b', typeAwareOptions],
			['declare const view: {shadowRoot: ShadowRoot | Element}; view.shadowRoot', ':scope a b', typeAwareOptions],
		].map(([receiver, selector, options]) => ({
			...options,
			code: `${receiver}.querySelector("a").querySelector("b");`,
			errors: [{
				messageId: 'merge-query-selector',
				suggestions: [{messageId: 'suggestion-merge-query-selector', output: `${receiver}.querySelector("${selector}");`}],
			}],
		})),
		{
			code: 'this.shadowRoot!.querySelector(`a`).querySelector("b");',
			errors: [{
				messageId: 'merge-query-selector',
				suggestions: [{messageId: 'suggestion-merge-query-selector', output: 'this.shadowRoot!.querySelector(\'a b\');'}],
			}],
		},
		{
			code: 'import type {Element as DOMElement} from "./test/fixtures/better-dom-traversing/receivers.js"; declare const element: DOMElement; element.children[1];',
			errors: [{messageId: 'query-selector'}],
		},
		{
			...typeAwareOptions,
			code: outdent`
				import type {Element as DOMElement, QueryTree} from './test/fixtures/better-dom-traversing/receivers.js';

				function visit(receiver: DOMElement | QueryTree) {
					if ('kind' in receiver) {
						receiver.querySelector('a').querySelector('b');
					} else {
						receiver.children[1];
					}
				}
			`,
			errors: [{messageId: 'query-selector', line: 7}],
		},
		{
			...typeAwareOptions,
			code: 'declare const node: ParentNode; node.children[0];',
			errors: [{
				messageId: 'first-element-child',
				suggestions: [{messageId: 'suggestion-first-element-child', output: 'declare const node: ParentNode; node.firstElementChild;'}],
			}],
		},
		{
			...typeAwareOptions,
			code: outdent`
				declare const mixed: HTMLElement | {children: Element[]};
				declare const untyped: any;
				mixed.children[1];
				untyped.children[1];
				(document.body as HTMLElement & {children: Element[]}).children[1];
			`,
			errors: [
				{messageId: 'query-selector', line: 3},
				{messageId: 'query-selector', line: 4},
				{messageId: 'query-selector', line: 5},
			],
		},
		{
			...typeAwareOptions,
			code: outdent`
				interface Widget {name: string}
				declare class Widget extends HTMLElement {}
				declare const widget: Widget;
				widget.children[1];
			`,
			errors: [{messageId: 'query-selector'}],
		},
		{
			...typeAwareOptions,
			code: outdent`
				function visit(node: {children: ArrayLike<Element>}) {
					if (node instanceof HTMLElement && node.parentElement) {
						node.children[1];
						node.parentElement.parentElement;
					}
				}
			`,
			errors: [{messageId: 'query-selector'}, {messageId: 'closest'}],
		},
	],
});

test({
	valid: [],
	invalid: [
		['this.shadowRoot.querySelector("#toolbar").querySelector(".button");', 'this.shadowRoot.querySelector("#toolbar .button");'],
		['const root = this.shadowRoot; root.querySelector("a").querySelector("b");', 'const root = this.shadowRoot; root.querySelector("a b");'],
		['let root = this.shadowRoot; root = element; root.querySelector("a").querySelector("b");', 'let root = this.shadowRoot; root = element; root.querySelector(":scope a b");'],
		['document.createDocumentFragment().querySelector("a").querySelector("b");', 'document.createDocumentFragment().querySelector("a b");'],
		['iframe.contentDocument.querySelector("html").querySelector("body");', 'iframe.contentDocument.querySelector("html body");'],
		['this.shadowRoot.host.querySelector("#toolbar").querySelector(".button");', 'this.shadowRoot.host.querySelector(":scope #toolbar .button");'],
		['({element}.element.querySelector("a")).querySelector("b");', '({element}.element).querySelector(":scope a b");'],
		['const result = ({element}.element.querySelector("a")).querySelector("b");', 'const result = {element}.element.querySelector(":scope a b");'],
		['const read = () => ({element}.element.querySelector("a")).querySelector("b");', 'const read = () => ({element}.element).querySelector(":scope a b");'],
		['({element}.element).querySelector("a").querySelector("b");', '({element}.element).querySelector(":scope a b");'],
	].map(([code, output]) => ({
		code,
		errors: [{messageId: 'merge-query-selector', suggestions: [{messageId: 'suggestion-merge-query-selector', output}]}],
	})),
});
