import {isInTypeQuery} from '../ast/index.js';
import {getFunctionOrClassFromDefinition} from './get-function-from-identifier.js';
import {hasWriteAfterInitialization} from './scope.js';
import trackDynamicScope from './track-dynamic-scope.js';
import {getOutermostTypeScriptExpression} from './unwrap-typescript-expression.js';

/**
@import {TSESTree} from '@typescript-eslint/types';
@import {ScopeDefinition} from './get-const-variable-initializer.js';
*/

const isRuntimeReference = reference =>
	reference.isValueReference !== false
	&& !isInTypeQuery(reference.identifier);

function getCall(node) {
	node = getOutermostTypeScriptExpression(node);
	const {parent} = node;
	if ((parent.type === 'CallExpression' || parent.type === 'NewExpression') && parent.callee === node) {
		return parent;
	}
}

/**
@param {ScopeDefinition} definition
*/
function getTrackedFunctionFromDefinition(definition) {
	const node = getFunctionOrClassFromDefinition(definition);
	if (node?.type !== 'ClassDeclaration' && node?.type !== 'ClassExpression') {
		return node;
	}

	const {decorators} = /** @type {typeof node & {decorators?: readonly TSESTree.Decorator[]}} */ (node);
	if (definition.type === 'Variable' && node.type === 'ClassExpression' && decorators?.length) {
		return;
	}

	for (const member of node.body.body) {
		if (member.type === 'MethodDefinition' && member.kind === 'constructor') {
			return member.value;
		}
	}
}

function isExportedDefinition(definition) {
	let {node} = definition;
	if (node.type === 'VariableDeclarator') {
		node = node.parent;
	}

	return node.parent?.type === 'ExportNamedDeclaration' || node.parent?.type === 'ExportDefaultDeclaration';
}

function getPrivateMethodFunction(member) {
	for (let ancestor = member.parent; ancestor; ancestor = ancestor.parent) {
		if (ancestor.type !== 'ClassBody') {
			continue;
		}

		const definition = ancestor.body.find(element => element.key?.type === 'PrivateIdentifier' && element.key.name === member.property.name);
		if (definition) {
			return definition.type === 'MethodDefinition' && definition.kind === 'method' ? definition.value : undefined;
		}
	}
}

function getTarget(targets, node) {
	if (!targets.has(node)) {
		targets.set(node, {
			node,
			calls: new Set(),
			excluded: false,
		});
	}

	return targets.get(node);
}

function addVariableTarget(variable, scope, targets) {
	if (variable.defs.length !== 1) {
		return;
	}

	const [definition] = variable.defs;
	const node = getTrackedFunctionFromDefinition(definition);
	if (!node?.body) {
		return;
	}

	const target = getTarget(targets, node);
	const {parent} = /** @type {typeof node & {parent: {decorators?: readonly TSESTree.Decorator[]}}} */ (node);
	if (scope.type === 'global' || hasWriteAfterInitialization(variable) || isExportedDefinition(definition) || definition.node.decorators?.length || parent.decorators?.length) {
		target.excluded = true;
	}

	for (const reference of variable.references) {
		if (reference.init) {
			continue;
		}

		if (!isRuntimeReference(reference)) {
			continue;
		}

		const call = getCall(reference.identifier);
		if (!call || (definition.type === 'ClassName' && call.type !== 'NewExpression')) {
			target.excluded = true;
		} else {
			target.calls.add(call);
		}
	}
}

function getTargets(privateMembers, context) {
	const targets = new Map();
	for (const scope of context.sourceCode.scopeManager.scopes) {
		for (const variable of scope.variables) {
			addVariableTarget(variable, scope, targets);
		}
	}

	for (const member of privateMembers) {
		const node = getPrivateMethodFunction(member);
		if (!node?.body) {
			continue;
		}

		const target = getTarget(targets, node);
		const call = getCall(member);
		if (!call || node.parent.decorators?.length) {
			target.excluded = true;
		} else {
			target.calls.add(call);
		}
	}

	return targets;
}

/**
Track local functions whose runtime references are all direct calls. Query the returned function at Program exit. Exported functions, reassigned bindings, unknown callers, and files with dynamic scope are excluded. Explicit constructors and private methods are included.

@param {import('eslint').Rule.RuleContext} context
@returns {() => Iterable<{node: import('estree').Node, calls: Set<import('estree').Node>}>}
*/
export default function trackLocalFunctionCalls(context) {
	const privateMembers = [];
	const hasDynamicScope = trackDynamicScope(context);
	context.on('MemberExpression', node => {
		if (node.property.type === 'PrivateIdentifier') {
			privateMembers.push(node);
		}
	});

	return function * () {
		if (hasDynamicScope()) {
			return;
		}

		for (const target of getTargets(privateMembers, context).values()) {
			if (!target.excluded) {
				yield target;
			}
		}
	};
}
