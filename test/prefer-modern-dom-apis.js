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

const typescript = code => ({
	code,
	languageOptions: {parser: parsers.typescript},
});

test({
	valid: [
		'oldChildNode.replaceWith(newChildNode);',
		'referenceNode.before(newNode);',
		'referenceNode.before("text");',
		'referenceNode.prepend(newNode);',
		'referenceNode.prepend("text");',
		'referenceNode.append(newNode);',
		'referenceNode.append("text");',
		'referenceNode.after(newNode);',
		'referenceNode.after("text");',
		'while (node.firstElementChild) { node.firstElementChild.remove(); }',
		'while (node.lastElementChild) { node.lastElementChild.remove(); }',
		'while (node.firstChild) { node.lastChild.remove(); }',
		'while (node.lastChild) { otherNode.lastChild.remove(); }',
		'while (node.firstChild) { child = node.firstChild; child.remove(); }',
		'while (node.firstChild) { node.firstChild.remove(); node.normalize(); }',
		'while (getNode().firstChild) { getNode().firstChild.remove(); }',
		'while (nodes[getIndex()].lastChild) { nodes[getIndex()].lastChild.remove(); }',
		'while ((node?.parent).firstChild) { (node?.parent).firstChild.remove(); }',
		'while (node.firstChild) { node.firstChild?.remove(); }',
		'while (node.firstChild) { node.firstChild["remove"](); }',
		'while (node.firstChild) { node.removeChild(node.firstChild); }',
		'while (node.firstChild) { const child = node.firstChild; child.remove(); }',
		// A `Window` does not implement `ParentNode`, `window.replaceChildren` does not exist
		'while (window.firstChild) { window.firstChild.remove(); }',
		'while (self.firstChild) { self.firstChild.remove(); }',
		'while (globalThis.firstChild) { globalThis.firstChild.remove(); }',

		// The `replaceChildren` pattern only matches `while`, not `do…while` or `for`
		'do { node.firstChild.remove(); } while (node.firstChild)',
		'for (; node.firstChild;) { node.firstChild.remove(); }',
		'while ("x".firstChild) { "x".firstChild.remove(); }',
		'while (undefined.firstChild) { undefined.firstChild.remove(); }',
		typeAware('function foo(node: string) { while (node.firstChild) { node.firstChild.remove(); } }'),
		typescript('function foo(node: Node) { while (node.firstChild) { node.firstChild.remove(); } }'),
		typescript('function foo(node: Element | Node) { while (node.firstChild) { node.firstChild.remove(); } }'),
		typescript('class NodeSubclass extends Node { method() { while (this.firstChild) { this.firstChild.remove(); } } }'),
		typescript('class NodeSubclass extends Node { method() { while (super.firstChild) { super.firstChild.remove(); } } }'),
		typescript('class ElementSubclass extends Element { static method() { while (super.firstChild) { super.firstChild.remove(); } } }'),
		typeAware('function foo(node: Node) { while (node.firstChild) { node.firstChild.remove(); } }'),
		typeAware('function foo(node: Element | Node) { while (node.firstChild) { node.firstChild.remove(); } }'),
		typeAware('function foo(node: Element | {firstChild: {remove(): void} | undefined}) { while (node.firstChild) { node.firstChild.remove(); } }'),
		typeAware('function foo(node: {firstChild: {remove(): void} | undefined}) { while (node.firstChild) { node.firstChild.remove(); } }'),
		typeAware('function foo(node: {firstChild: {remove(): void} | undefined; replaceChildren: string}) { while (node.firstChild) { node.firstChild.remove(); } }'),
		typeAware('function foo(node: {firstChild: {remove(): void} | undefined; replaceChildren(value: string): void}) { while (node.firstChild) { node.firstChild.remove(); } }'),
		typeAware('function foo(node: {firstChild: {remove(): void} | undefined; replaceChildren(...values: [string]): void}) { while (node.firstChild) { node.firstChild.remove(); } }'),
		// Argument is `Identifier` but is `undefined`
		'oldChildNode.replaceWith(undefined, oldNode);',
		'oldChildNode.replaceWith(newNode, undefined);',
		// Not `CallExpression`
		'new parentNode.replaceChild(newNode, oldNode);',
		'new parentNode.insertBefore(newNode, referenceNode);',
		'new referenceNode.insertAdjacentText(\'beforebegin\', \'text\');',
		'new referenceNode.insertAdjacentElement(\'beforebegin\', newNode);',
		// Position must be a static string
		'referenceNode.insertAdjacentText(`before${position}`, \'text\');', // eslint-disable-line no-template-curly-in-string
		'referenceNode.insertAdjacentElement(`before${position}`, newNode);', // eslint-disable-line no-template-curly-in-string
		// Text content must be a literal or identifier, not an interpolated template literal
		'referenceNode.insertAdjacentText(\'beforebegin\', `text${value}`);', // eslint-disable-line no-template-curly-in-string
		// Not `MemberExpression`
		'replaceChild(newNode, oldNode);',
		'insertBefore(newNode, referenceNode);',
		'insertAdjacentText(\'beforebegin\', \'text\');',
		'insertAdjacentElement(\'beforebegin\', newNode);',
		// `callee.property` is not a `Identifier`
		'parentNode[\'replaceChild\'](newNode, oldNode);',
		'parentNode[\'insertBefore\'](newNode, referenceNode);',
		'referenceNode[\'insertAdjacentText\'](\'beforebegin\', \'text\');',
		'referenceNode[\'insertAdjacentElement\'](\'beforebegin\', newNode);',
		// Computed
		'parentNode[replaceChild](newNode, oldNode);',
		'parentNode[insertBefore](newNode, referenceNode);',
		'referenceNode[insertAdjacentText](\'beforebegin\', \'text\');',
		'referenceNode[insertAdjacentElement](\'beforebegin\', newNode);',
		// Not a legacy API
		'parent.foo(a, b);',
		// Less arguments
		'parentNode.replaceChild(newNode);',
		'parentNode.insertBefore(newNode);',
		'referenceNode.insertAdjacentText(\'beforebegin\');',
		'referenceNode.insertAdjacentElement(\'beforebegin\');',
		// More arguments
		'parentNode.replaceChild(newNode, oldNode, extra);',
		'parentNode.insertBefore(newNode, referenceNode, extra);',
		'referenceNode.insertAdjacentText(\'beforebegin\', \'text\', extra);',
		'referenceNode.insertAdjacentElement(\'beforebegin\', newNode, extra);',
		// `SpreadElement` arguments
		'parentNode.replaceChild(...argumentsArray1, ...argumentsArray2);',
		'parentNode.insertBefore(...argumentsArray1, ...argumentsArray2);',
		'referenceNode.insertAdjacentText(...argumentsArray1, ...argumentsArray2);',
		'referenceNode.insertAdjacentElement(...argumentsArray1, ...argumentsArray2);',
		// `position` argument is not listed
		'referenceNode.insertAdjacentText(\'foo\', \'text\');',
		'referenceNode.insertAdjacentElement(\'foo\', newNode);',
	],
	invalid: [
		// Tests for .replaceChild()
		// `replaceChild()` throws when the explicit parent is wrong, while `replaceWith()` does not. The fix only removes that error, so it is still an autofix.
		{
			code: 'parentNode.replaceChild(newChildNode, oldChildNode);',
			errors: [
				{
					message:
						'Prefer `oldChildNode.replaceWith(newChildNode)` over `parentNode.replaceChild(newChildNode, oldChildNode)`.',
				},
			],
			output: 'oldChildNode.replaceWith(newChildNode);',
		},
		{
			code: outdent`
				parentNode.replaceChild(
					newChildNode,
					oldChildNode
				);
			`,
			errors: [
				{
					message:
						'Prefer `oldChildNode.replaceWith(newChildNode)` over `parentNode.replaceChild(newChildNode, oldChildNode)`.',
				},
			],
			output: 'oldChildNode.replaceWith(newChildNode);',
		},
		{
			code: outdent`
				parentNode.replaceChild( // inline comments
					newChildNode, // inline comments
					oldChildNode // inline comments
				);
			`,
			errors: [
				{
					message:
						'Prefer `oldChildNode.replaceWith(newChildNode)` over `parentNode.replaceChild(newChildNode, oldChildNode)`.',
				},
			],
		},
		{
			code: 'const foo = parentNode.replaceChild(newChildNode, oldChildNode);',
			errors: [
				{
					message:
						'Prefer `oldChildNode.replaceWith(newChildNode)` over `parentNode.replaceChild(newChildNode, oldChildNode)`.',
				},
			],
		},
		{
			code: 'foo = parentNode.replaceChild(newChildNode, oldChildNode);',
			errors: [
				{
					message:
						'Prefer `oldChildNode.replaceWith(newChildNode)` over `parentNode.replaceChild(newChildNode, oldChildNode)`.',
				},
			],
		},
		// Tests for .insertBefore()
		// `insertBefore(child, null)` appends, but `null.before(child)` throws, so the `.before()` rewrite can only be a suggestion
		{
			code: 'parentNode.insertBefore(newNode, referenceNode);',
			errors: [
				{
					message:
						'Prefer `referenceNode.before(newNode)` over `parentNode.insertBefore(newNode, referenceNode)`.',
					suggestions: [
						{
							messageId: 'replaceChildOrInsertBeforeSuggestion',
							output: 'referenceNode.before(newNode);',
						},
					],
				},
			],
		},
		{
			code: 'parentNode.insertBefore(/* comment */ newNode, referenceNode);',
			errors: [
				{
					message:
						'Prefer `referenceNode.before(newNode)` over `parentNode.insertBefore(newNode, referenceNode)`.',
					suggestions: [],
				},
			],
		},
		{
			code: 'parentNode.insertBefore(alfa, beta).insertBefore(charlie, delta);',
			errors: [
				{
					message:
						'Prefer `beta.before(alfa)` over `parentNode.insertBefore(alfa, beta)`.',
				},
			],
		},
		{
			code: 'const foo = parentNode.insertBefore(alfa, beta);',
			errors: [
				{
					message:
						'Prefer `beta.before(alfa)` over `parentNode.insertBefore(alfa, beta)`.',
				},
			],
		},
		{
			code: 'foo = parentNode.insertBefore(alfa, beta);',
			errors: [
				{
					message:
						'Prefer `beta.before(alfa)` over `parentNode.insertBefore(alfa, beta)`.',
				},
			],
		},
		{
			code: 'new Dom(parentNode.insertBefore(alfa, beta))',
			errors: [
				{
					message:
					'Prefer `beta.before(alfa)` over `parentNode.insertBefore(alfa, beta)`.',
				},
			],
		},
		{
			/* eslint-disable no-template-curly-in-string */
			code: '`${parentNode.insertBefore(alfa, beta)}`',
			errors: [
				{
					message:
					'Prefer `beta.before(alfa)` over `parentNode.insertBefore(alfa, beta)`.',
				},
			],
			/* eslint-enable no-template-curly-in-string */
		},
		// Tests for .insertAdjacentText()
		{
			code: 'referenceNode.insertAdjacentText("beforebegin", "text");',
			errors: [
				{
					message:
						'Prefer `referenceNode.before("text")` over `referenceNode.insertAdjacentText("beforebegin", "text")`.',
				},
			],
			output: 'referenceNode.before("text");',
		},
		{
			code: 'referenceNode.insertAdjacentText("afterbegin", "text");',
			errors: [
				{
					message:
						'Prefer `referenceNode.prepend("text")` over `referenceNode.insertAdjacentText("afterbegin", "text")`.',
				},
			],
			output: 'referenceNode.prepend("text");',
		},
		{
			code: 'referenceNode.insertAdjacentText("beforeend", "text");',
			errors: [
				{
					message:
						'Prefer `referenceNode.append("text")` over `referenceNode.insertAdjacentText("beforeend", "text")`.',
				},
			],
			output: 'referenceNode.append("text");',
		},
		{
			code: 'referenceNode.insertAdjacentText("afterend", "text");',
			errors: [
				{
					message:
						'Prefer `referenceNode.after("text")` over `referenceNode.insertAdjacentText("afterend", "text")`.',
				},
			],
			output: 'referenceNode.after("text");',
		},
		{
			code: 'const foo = referenceNode.insertAdjacentText("beforebegin", "text");',
			errors: [
				{
					message:
						'Prefer `referenceNode.before("text")` over `referenceNode.insertAdjacentText("beforebegin", "text")`.',
				},
			],
			output: 'const foo = referenceNode.before("text");',
		},
		{
			code: 'foo = referenceNode.insertAdjacentText("beforebegin", "text");',
			errors: [
				{
					message:
						'Prefer `referenceNode.before("text")` over `referenceNode.insertAdjacentText("beforebegin", "text")`.',
				},
			],
			output: 'foo = referenceNode.before("text");',
		},
		// Tests for .insertAdjacentElement()
		{
			code: 'referenceNode.insertAdjacentElement("beforebegin", newNode);',
			errors: [
				{
					message:
						'Prefer `referenceNode.before(newNode)` over `referenceNode.insertAdjacentElement("beforebegin", newNode)`.',
				},
			],
			output: 'referenceNode.before(newNode);',
		},
		{
			code: 'referenceNode.insertAdjacentElement("afterbegin", "text");',
			errors: [
				{
					message:
						'Prefer `referenceNode.prepend("text")` over `referenceNode.insertAdjacentElement("afterbegin", "text")`.',
				},
			],
			output: 'referenceNode.prepend("text");',
		},
		{
			code: 'referenceNode.insertAdjacentElement("beforeend", "text");',
			errors: [
				{
					message:
						'Prefer `referenceNode.append("text")` over `referenceNode.insertAdjacentElement("beforeend", "text")`.',
				},
			],
			output: 'referenceNode.append("text");',
		},
		{
			code: 'referenceNode.insertAdjacentElement("afterend", newNode);',
			errors: [
				{
					message:
						'Prefer `referenceNode.after(newNode)` over `referenceNode.insertAdjacentElement("afterend", newNode)`.',
				},
			],
			output: 'referenceNode.after(newNode);',
		},
		{
			code: outdent`
				referenceNode.insertAdjacentElement(
					"afterend",
					newNode
				);
			`,
			errors: [
				{
					message:
						'Prefer `referenceNode.after(newNode)` over `referenceNode.insertAdjacentElement("afterend", newNode)`.',
				},
			],
			output: 'referenceNode.after(newNode);',
		},
		{
			code: outdent`
				referenceNode.insertAdjacentElement( // inline comments
					"afterend", // inline comments
					newNode  // inline comments
				); // inline comments
			`,
			errors: [
				{
					message:
						'Prefer `referenceNode.after(newNode)` over `referenceNode.insertAdjacentElement("afterend", newNode)`.',
				},
			],
		},
		{
			code: 'const foo = referenceNode.insertAdjacentElement("beforebegin", newNode);',
			errors: [
				{
					message:
					'Prefer `referenceNode.before(newNode)` over `referenceNode.insertAdjacentElement("beforebegin", newNode)`.',
				},
			],
		},
		{
			code: 'foo = referenceNode.insertAdjacentElement("beforebegin", newNode);',
			errors: [
				{
					message:
					'Prefer `referenceNode.before(newNode)` over `referenceNode.insertAdjacentElement("beforebegin", newNode)`.',
				},
			],
		},
		{
			code: 'const foo = [referenceNode.insertAdjacentElement("beforebegin", newNode)]',
			errors: [
				{
					message:
					'Prefer `referenceNode.before(newNode)` over `referenceNode.insertAdjacentElement("beforebegin", newNode)`.',
				},
			],
		},
		{
			code: 'foo(bar = referenceNode.insertAdjacentElement("beforebegin", newNode))',
			errors: [
				{
					message:
					'Prefer `referenceNode.before(newNode)` over `referenceNode.insertAdjacentElement("beforebegin", newNode)`.',
				},
			],
		},
		{
			code: 'const foo = () => { return referenceNode.insertAdjacentElement("beforebegin", newNode); }',
			errors: [
				{
					message:
					'Prefer `referenceNode.before(newNode)` over `referenceNode.insertAdjacentElement("beforebegin", newNode)`.',
				},
			],
		},
		{
			code: 'if (referenceNode.insertAdjacentElement("beforebegin", newNode)) {}',
			errors: [
				{
					message:
					'Prefer `referenceNode.before(newNode)` over `referenceNode.insertAdjacentElement("beforebegin", newNode)`.',
				},
			],
		},
		{
			code: 'const foo = { bar: referenceNode.insertAdjacentElement("beforebegin", newNode) }',
			errors: [
				{
					message:
					'Prefer `referenceNode.before(newNode)` over `referenceNode.insertAdjacentElement("beforebegin", newNode)`.',
				},
			],
		},
		// Tests for .replaceChildren()
		{
			code: 'while (node.firstChild) { node.firstChild.remove(); }',
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'node.replaceChildren();',
		},
		{
			code: 'while (node.lastChild) { node.lastChild.remove(); }',
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.lastChild` in a loop.',
				},
			],
			output: 'node.replaceChildren();',
		},
		{
			code: 'while (node.firstChild) node.firstChild.remove();',
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'node.replaceChildren();',
		},
		{
			code: 'while (node.lastChild) node.lastChild.remove();',
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.lastChild` in a loop.',
				},
			],
			output: 'node.replaceChildren();',
		},
		{
			code: 'while (this.firstChild) { this.firstChild.remove(); }',
			errors: [
				{
					message: 'Prefer `this.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'this.replaceChildren();',
		},
		{
			code: 'class Foo extends Element { method() { while (super.firstChild) { super.firstChild.remove(); } } }',
			errors: [
				{
					message: 'Prefer `super.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'class Foo extends Element { method() { super.replaceChildren(); } }',
		},
		{
			code: 'while (parent.node.firstChild) { parent.node.firstChild.remove(); }',
			errors: [
				{
					message: 'Prefer `parent.node.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'parent.node.replaceChildren();',
		},
		{
			code: 'function foo(node: Element) { while (node.firstChild) { node.firstChild.remove(); } }',
			languageOptions: {parser: parsers.typescript},
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'function foo(node: Element) { node.replaceChildren(); }',
		},
		{
			...typeAware('function foo(node: Element) { while (node.firstChild) { node.firstChild.remove(); } }'),
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'function foo(node: Element) { node.replaceChildren(); }',
		},
		{
			...typeAware('function foo(node: DocumentFragment) { while (node.lastChild) { node.lastChild.remove(); } }'),
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.lastChild` in a loop.',
				},
			],
			output: 'function foo(node: DocumentFragment) { node.replaceChildren(); }',
		},
		{
			...typeAware('function foo(node: Document) { while (node.firstChild) { node.firstChild.remove(); } }'),
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'function foo(node: Document) { node.replaceChildren(); }',
		},
		{
			...typeAware('function foo(node: Element | undefined) { while (node.firstChild) { node.firstChild.remove(); } }'),
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'function foo(node: Element | undefined) { node.replaceChildren(); }',
		},
		{
			...typescript('function foo(node: Element | undefined) { while (node.firstChild) { node.firstChild.remove(); } }'),
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'function foo(node: Element | undefined) { node.replaceChildren(); }',
		},
		{
			...typeAware('function foo<T extends Element>(node: T) { while (node.firstChild) { node.firstChild.remove(); } }'),
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'function foo<T extends Element>(node: T) { node.replaceChildren(); }',
		},
		{
			code: 'function foo(node: Element) { while ((node as Element).firstChild) { (node as Element).firstChild.remove(); } }',
			languageOptions: {parser: parsers.typescript},
			errors: [
				{
					message: 'Prefer `(node as Element).replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'function foo(node: Element) { (node as Element).replaceChildren(); }',
		},
		{
			code: outdent`
				foo()
				while ((node as Element).firstChild) {
					(node as Element).firstChild.remove();
				}
			`,
			languageOptions: {parser: parsers.typescript},
			errors: [
				{
					message: 'Prefer `(node as Element).replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: outdent`
				foo()
				;(node as Element).replaceChildren();
			`,
		},
		{
			code: 'function foo(node: Element) { while ((<Element>node).lastChild) { (<Element>node).lastChild.remove(); } }',
			languageOptions: {parser: parsers.typescript},
			errors: [
				{
					message: 'Prefer `(<Element>node).replaceChildren()` over directly removing `.lastChild` in a loop.',
				},
			],
			output: 'function foo(node: Element) { (<Element>node).replaceChildren(); }',
		},
		{
			...typeAware('function foo(node: any) { while (node.firstChild) { node.firstChild.remove(); } }'),
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'function foo(node: any) { node.replaceChildren(); }',
		},
		{
			...typeAware('function foo(node: {firstChild: {remove(): void} | undefined; replaceChildren(): void}) { while (node.firstChild) { node.firstChild.remove(); } }'),
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'function foo(node: {firstChild: {remove(): void} | undefined; replaceChildren(): void}) { node.replaceChildren(); }',
		},
		{
			...typeAware('function foo(node: {firstChild: {remove(): void} | undefined; replaceChildren(value?: string): void}) { while (node.firstChild) { node.firstChild.remove(); } }'),
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: 'function foo(node: {firstChild: {remove(): void} | undefined; replaceChildren(value?: string): void}) { node.replaceChildren(); }',
		},
		{
			...typeAware('class Container { firstChild?: {remove(): void}; replaceChildren(value = "") {} } const node = new Container(); while (node.firstChild) { node.firstChild.remove(); }'),
			errors: 1,
			output: 'class Container { firstChild?: {remove(): void}; replaceChildren(value = "") {} } const node = new Container(); node.replaceChildren();',
		},
		{
			code: outdent`
				const array = []
				while ((node).firstChild) {
					(node).firstChild.remove();
				}
			`,
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
			output: outdent`
				const array = []
				node.replaceChildren();
			`,
		},
		{
			code: outdent`
				while (node.firstChild) {
					// Keep this comment.
					node.firstChild.remove();
				}
			`,
			errors: [
				{
					message: 'Prefer `node.replaceChildren()` over directly removing `.firstChild` in a loop.',
				},
			],
		},
		{
			// A local binding is not the global `window`
			code: 'function f(window) { while (window.firstChild) { window.firstChild.remove(); } }',
			output: 'function f(window) { window.replaceChildren(); }',
			errors: 1,
		},
	],
});

test({
	valid: [
		'parent.insertBefore(child, other.firstChild);',
		'parent.insertBefore(child, parent.firstElementChild);',
		'parent.insertBefore(child, parent[(log(), "firstChild")]);',
		'parents.list.insertBefore(child, parents[(log(), "list")].firstChild);',
		'parents[(log(), "list")].insertBefore(child, parents.list.firstChild);',
		'getParent().insertBefore(child, getParent().firstChild);',
		'parent?.insertBefore(child, parent.firstChild);',
		'parent.insertBefore?.(child, null);',
		'(object?.list).insertBefore(child, object.list.firstChild);',
		'object.list.insertBefore(child, (object?.list).firstChild);',
		'parent.insertBefore(...children, parent.firstChild);',
		'parent.insertBefore("text", parent.firstChild);',
		typeAware('function insert(parent: Node, child: Node) { parent.insertBefore(child, parent.firstChild!); }'),
		typeAware('function insert(parent: Node, child: Node) { const reference = null; parent.insertBefore(child, reference); }'),
	],
	invalid: [
		{
			code: 'parent.insertBefore(child, parent.firstChild);',
			errors: [{
				messageId: 'preferParentInsertion',
				data: {preferredMethod: 'prepend'},
				suggestions: [{
					messageId: 'preferParentInsertionSuggestion',
					output: 'parent.prepend(child);',
				}],
			}],
		},
		{
			code: 'parent.insertBefore(child, null);',
			errors: [{
				messageId: 'preferParentInsertion',
				data: {preferredMethod: 'append'},
				suggestions: [{
					messageId: 'preferParentInsertionSuggestion',
					output: 'parent.append(child);',
				}],
			}],
		},
		{
			code: 'const reference = null; parent.insertBefore(child, reference);',
			errors: [{
				messageId: 'preferParentInsertion',
				data: {preferredMethod: 'append'},
				suggestions: [{
					messageId: 'preferParentInsertionSuggestion',
					output: 'const reference = null; parent.append(child);',
				}],
			}],
		},
		{
			code: 'let reference = null; reference = sibling; parent.insertBefore(child, reference);',
			errors: [{
				messageId: 'replaceChildOrInsertBefore',
				suggestions: [{
					messageId: 'replaceChildOrInsertBeforeSuggestion',
					output: 'let reference = null; reference = sibling; reference.before(child);',
				}],
			}],
		},
		{
			code: 'const reference = null; function insert(reference) { parent.insertBefore(child, reference); }',
			errors: [{
				messageId: 'replaceChildOrInsertBefore',
				suggestions: [{
					messageId: 'replaceChildOrInsertBeforeSuggestion',
					output: 'const reference = null; function insert(reference) { reference.before(child); }',
				}],
			}],
		},
		{
			code: outdent`
				this.list.insertBefore(
					/* Keep this. */ document.createElement('li'),
					(this.list['firstChild']),
				);
			`,
			errors: [{
				messageId: 'preferParentInsertion',
				suggestions: [{
					messageId: 'preferParentInsertionSuggestion',
					output: outdent`
						this.list.prepend(
							/* Keep this. */ document.createElement('li'),
						);
					`,
				}],
			}],
		},
		{
			...typeAware('function insert(parent: Element, child: Node) { parent.insertBefore(child, parent.firstChild!); }'),
			errors: [{
				messageId: 'preferParentInsertion',
				suggestions: [{
					messageId: 'preferParentInsertionSuggestion',
					output: 'function insert(parent: Element, child: Node) { parent.prepend(child); }',
				}],
			}],
		},
		{
			...typeAware('function insert(parent: DocumentFragment, child: Node, shouldInsert: boolean) { const reference = null; if (shouldInsert) { parent.insertBefore(child, reference); } }'),
			errors: [{
				messageId: 'preferParentInsertion',
				data: {preferredMethod: 'append'},
				suggestions: [{
					messageId: 'preferParentInsertionSuggestion',
					output: 'function insert(parent: DocumentFragment, child: Node, shouldInsert: boolean) { const reference = null; if (shouldInsert) { parent.append(child); } }',
				}],
			}],
		},
		{
			code: 'parent.insertBefore(child, /* Keep this. */ parent.firstChild);',
			errors: [{messageId: 'preferParentInsertion', suggestions: []}],
		},
		{
			code: 'parent.insertBefore(child, parent.firstChild /* May be null. */);',
			errors: [{messageId: 'preferParentInsertion', suggestions: []}],
		},
		{
			code: outdent`
				parent.insertBefore(
					child,
					null, // Insert at the end.
				);
			`,
			errors: [{messageId: 'preferParentInsertion', suggestions: []}],
		},
		{
			code: 'const inserted = parent.insertBefore(child, parent.firstChild);',
			errors: [{messageId: 'preferParentInsertion', suggestions: []}],
		},
		{
			...typescript('parent.insertBefore<HTMLElement>(child, null);'),
			errors: [{messageId: 'preferParentInsertion', suggestions: []}],
		},
	],
});

test.snapshot({
	valid: [
		'referenceNode.insertAdjacentElement(``, newNode);',
		'referenceNode.insertAdjacentElement(`before${position}`, newNode);', // eslint-disable-line no-template-curly-in-string
		'referenceNode.insertAdjacentElement(tag`beforebegin`, newNode);',
		'referenceNode.insertAdjacentText(`beforebegin`, tag`text`);',
		'referenceNode.insertAdjacentText(`beforebegin`, `text${value}`);', // eslint-disable-line no-template-curly-in-string
	],
	invalid: [
		'referenceNode.insertAdjacentElement(`beforebegin`, newNode);',
		'referenceNode.insertAdjacentText(`afterbegin`, `text`);',
		'referenceNode.insertAdjacentText("beforeend", `text`);',
		'referenceNode.insertAdjacentText(`beforebegin`, ``);',
		'referenceNode.insertAdjacentElement(`before\\u{62}egin`, newNode);',
		'referenceNode.insertAdjacentText(/* keep */ `afterend`, `text`);',
		'const result = referenceNode.insertAdjacentElement(`beforebegin`, newNode);',
		{code: 'referenceNode.insertAdjacentText(`beforebegin`, `text`);', languageOptions: {parser: parsers.typescript}},
	],
});
