/*
Based on https://github.com/eslint/eslint/pull/20132
Workaround for https://github.com/typescript-eslint/typescript-eslint/issues/11762
*/

import {createRequire} from 'node:module';
import {Variable} from 'eslint-scope';

// Every rule test imports these wrappers, but each parser package is only needed when a test uses it.
const loadModule = createRequire(import.meta.url);

function addGlobals(scopeManager, names) {
	const globalScope = scopeManager.scopes[0];
	for (const name of names) {
		let variable = globalScope.set.get(name);

		if (variable) {
			continue;
		}

		variable = new Variable(name, globalScope);

		globalScope.variables.push(variable);
		globalScope.set.set(name, variable);
	}

	/*
	 * "through" contains all references which definitions cannot be found.
	 * Since we augment the global scope we need to update references
	 * and remove the ones that were added.
	 *
	 * Also, typescript-eslint's scope manager doesn't resolve references
	 * to global `var` and `function` variables, so we'll resolve _all_
	 * references to variables that exist in the global scope.
	 */
	globalScope.through = globalScope.through.filter(reference => {
		const {name} = reference.identifier;
		const variable = globalScope.set.get(name);

		if (variable) {
			/*
			 * Links the variable and the reference.
			 * And this reference is removed from `Scope#through`.
			 */
			reference.resolved = variable;
			variable.references.push(reference);

			return false;
		}

		return true;
	});

	/*
	 * "implicit" contains information about implicit global variables (those created
	 * implicitly by assigning values to undeclared variables in non-strict code).
	 * Since we augment the global scope, we need to remove the ones that were added.
	 */
	const {implicit} = globalScope;
	implicit.variables = implicit.variables.filter(variable => {
		const {name} = variable;
		if (globalScope.set.has(name)) {
			implicit.set.delete(name);
			return false;
		}

		return true;
	});

	// The typescript-eslint scope manager doesn't produce "implicit.left"
}

function fixParse(parse) {
	return function (...arguments_) {
		const result = parse(...arguments_);

		if (result.scopeManager) {
			result.scopeManager.addGlobals ??= names => {
				addGlobals(result.scopeManager, names);
			};
		}

		return result;
	};
}

function loadParser(packageName) {
	const parserModule = loadModule(packageName);
	const parser = parserModule.default ?? parserModule;

	// Some parser packages expose parseForESLint directly on the module, others only on parse.
	const parserForESLint = parser.parseForESLint ?? parser.parse;
	if (typeof parserForESLint !== 'function') {
		throw new TypeError(`Expected ${packageName} to expose parseForESLint.`);
	}

	return {
		meta: parser.meta,
		parseForESLint: fixParse(parserForESLint),
	};
}

function createLazyParser(packageName) {
	let parser;
	const getParser = () => {
		parser ??= loadParser(packageName);
		return parser;
	};

	return {
		get meta() {
			return getParser().meta;
		},
		parseForESLint(...arguments_) {
			return getParser().parseForESLint(...arguments_);
		},
	};
}

export const typescriptEslintParser = createLazyParser('@typescript-eslint/parser');

export const vueEslintParser = createLazyParser('vue-eslint-parser');

export const htmlEslintParser = createLazyParser('@html-eslint/parser');

export const svelteEslintParser = createLazyParser('svelte-eslint-parser');
