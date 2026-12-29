import {getPropertyName, isCommaToken} from '@eslint-community/eslint-utils';
import typedArray from './shared/typed-array.js';
import {removeParentheses, fixSpaceAroundKeyword} from './fix/index.js';
import {
	isArray,
	isKnownNonArray,
	isInUnparenthesizedNewExpressionCallee,
	isParenthesized,
	isOnSameLine,
	getUnparenthesizedKeywordArgumentParent,
	getParenthesizedRange,
	getParenthesizedText,
	getListEndTokens,
	getNegatedExpressionText,
	getIndentUnit,
	getLinebreak,
	hasJSDocumentTypeCast,
	hasMultilineToken,
	hasPossibleSideEffect,
	reindentText,
	isStrongPrecedenceNode,
	isInTypeScriptLiteralContext,
	isTypeScriptExpressionWrapper,
	shouldAddParenthesesToExpressionStart,
	unwrapTypeScriptExpression,
	containsNode,
} from './utils/index.js';
import {
	isNewExpression,
	isMethodCall,
	isCallOrNewExpression,
	isEmptyArrayExpression,
	isEmptyObjectExpression,
	getStaticStringValue,
} from './ast/index.js';

const SPREAD_IN_LIST = 'spread-in-list';
const ITERABLE_TO_ARRAY = 'iterable-to-array';
const SPREAD_IN_COLLECTION_CONSTRUCTOR = 'spread-in-collection-constructor';
const SPREAD_IN_OBJECT_ASSIGN = 'spread-in-object-assign';
const CLONE_ARRAY = 'clone-array';
const CONDITIONAL_PUSH_SPREAD = 'conditional-push-spread';
const SUGGESTION_REMOVE_OBJECT_ASSIGN_SPREAD = 'suggestion/remove-object-assign-spread';
const SUGGESTION_GUARD_PUSH = 'suggestion/guard-push';
const messages = {
	[SPREAD_IN_LIST]: 'Spread an {{argumentType}} literal in {{parentDescription}} is unnecessary.',
	[ITERABLE_TO_ARRAY]: '`{{parentDescription}}` accepts an iterable as an argument, it\'s unnecessary to convert to an array.',
	[SPREAD_IN_COLLECTION_CONSTRUCTOR]: '`{{constructorName}}` accepts a single iterable argument, spreading is misleading.',
	[SPREAD_IN_OBJECT_ASSIGN]: '`Object.assign(…)` source object with only spread properties is unnecessary.',
	[CLONE_ARRAY]: 'Unnecessarily cloning an array.',
	[CONDITIONAL_PUSH_SPREAD]: 'Use an `if` statement to pass the array elements directly.',
	[SUGGESTION_REMOVE_OBJECT_ASSIGN_SPREAD]: 'Remove the object literal wrapper.',
	[SUGGESTION_GUARD_PUSH]: 'Guard the call with an `if` statement and remove the spread.',
};

const collectionConstructors = ['Map', 'WeakMap', 'Set', 'WeakSet'];
const arrayCloneMethodNames = [
	'flat',
	'slice',
	'splice',
	'toReversed',
	'toSorted',
	'toSpliced',
	'with',
];
const typeCheckedArrayReturningMethodNames = [
	...arrayCloneMethodNames,
	'filter',
	'flatMap',
	'map',
];

const isSingleArraySpread = node =>
	node.type === 'ArrayExpression'
	&& node.elements.length === 1
	&& node.elements[0]?.type === 'SpreadElement';

function isSpreadInList(node) {
	const {parent: spread} = node;
	if (spread.type !== 'SpreadElement') {
		return false;
	}

	// Spreading an array into an object creates indexed properties, so we cannot inline its elements.
	return spread.parent.type === node.type
		|| (node.type === 'ArrayExpression' && isCallOrNewExpression(spread.parent));
}

// `__proto__: value` in an object literal sets the prototype, which the spread would drop or turn into a duplicate `__proto__`.
const isPrototypeSetterProperty = property =>
	property.type === 'Property'
	&& !property.computed
	&& !property.shorthand
	&& getPropertyName(property) === '__proto__';

const isObjectExpressionWithOnlySpreadProperties = node =>
	node.type === 'ObjectExpression'
	&& node.properties.length > 0
	&& node.properties.every(property =>
		property.type === 'SpreadElement'
		&& property.argument.type !== 'ObjectExpression');

const getObjectAssignReplacementText = (objectExpression, context) =>
	objectExpression.properties
		.map(property => getParenthesizedText(property.argument, context))
		.join(', ');

const parentDescriptions = {
	ArrayExpression: 'array literal',
	ObjectExpression: 'object literal',
	CallExpression: 'arguments',
	NewExpression: 'arguments',
};

function getCommaTokens(arrayExpression, sourceCode) {
	let startToken = sourceCode.getFirstToken(arrayExpression);

	return arrayExpression.elements.map((element, index, elements) => {
		if (index === elements.length - 1) {
			const penultimateToken = sourceCode.getLastToken(arrayExpression, {skip: 1});
			if (isCommaToken(penultimateToken)) {
				return penultimateToken;
			}

			return;
		}

		const commaToken = sourceCode.getTokenAfter(element || startToken, isCommaToken);
		startToken = commaToken;
		return commaToken;
	});
}

function * unwrapSingleArraySpread(fixer, arrayExpression, context) {
	const {sourceCode} = context;
	const [
		openingBracketToken,
		spreadToken,
		thirdToken,
	] = sourceCode.getFirstTokens(arrayExpression, 3);

	// Removing the brackets drops the array-literal grouping, so a low-precedence spread argument such as `await x` or `a || b` needs its own parentheses.
	const {argument} = arrayExpression.elements[0];
	const needsGroupingForPrecedence
		= !isParenthesized(argument, context)
			&& (
				isInUnparenthesizedNewExpressionCallee(arrayExpression, context)
				|| shouldAddParenthesesToExpressionStart(argument, context, arrayExpression)
				|| (!isStrongPrecedenceNode(argument) && !isStrongPrecedenceNode(unwrapTypeScriptExpression(argument)))
			);

	/*
	Keep line breaks inside parentheses after `return`, `throw`, or `yield`, and before TypeScript's `as` or `!`.

	```js
	function entries(object) {
		return [
			...Object.entries(object),
		];
	}
	```
	*/
	const shouldAddParentheses = needsGroupingForPrecedence
		|| (!isOnSameLine(openingBracketToken, thirdToken, context) && Boolean(getUnparenthesizedKeywordArgumentParent(arrayExpression, context)))
		|| (isTypeScriptExpressionWrapper(arrayExpression.parent) && sourceCode.getLoc(argument).end.line !== sourceCode.getLoc(arrayExpression).end.line);

	// `[...value]`
	//  ^
	yield fixer.replaceText(openingBracketToken, shouldAddParentheses ? '(' : '');

	// `[...value]`
	//   ^^^
	yield fixer.remove(spreadToken);

	const {closingToken, trailingCommaToken} = getListEndTokens(arrayExpression, context);

	// `[...value]`
	//           ^
	yield fixer.replaceText(closingToken, shouldAddParentheses ? ')' : '');

	// `[...value,]`
	//           ^
	if (trailingCommaToken) {
		yield fixer.remove(trailingCommaToken);
	}

	yield fixSpaceAroundKeyword(fixer, arrayExpression, context);
}

// Limit this check to built-ins that consume the iterable immediately, such as `new Set(items)`.
// Keep snapshots in `for…of` and `for await…of` because callbacks can mutate the source between iterations.
// Replacing `yield* [...items]` with `yield* items` would forward `next()` and `return()` to the source iterator and expose its return value.
function getIterableConsumerDescription(arrayExpression) {
	const {parent} = arrayExpression;
	if (!isCallOrNewExpression(parent, {argumentsLength: 1}) || parent.arguments[0] !== arrayExpression) {
		return;
	}

	// Typed array constructors also accept primitives and array-like objects. For example, `new Uint8Array([...'ab'])` has length 2, but `new Uint8Array('ab')` has length 0.
	if (isNewExpression(parent, {names: collectionConstructors})) {
		return `new ${parent.callee.name}(…)`;
	}

	if (
		isMethodCall(parent, {
			object: 'Promise',
			methods: ['all', 'allSettled', 'any', 'race'],
			optionalCall: false,
			optionalMember: false,
		})
		|| isMethodCall(parent, {
			objects: ['Array', ...typedArray],
			method: 'from',
			optionalCall: false,
			optionalMember: false,
		})
		|| isMethodCall(parent, {
			object: 'Object',
			method: 'fromEntries',
			optionalCall: false,
			optionalMember: false,
		})
	) {
		return `${parent.callee.object.name}.${parent.callee.property.name}(…)`;
	}
}

const isKnownNonArrayMethodReceiver = (node, context) =>
	node.type === 'CallExpression'
	&& node.callee.type === 'MemberExpression'
	&& isKnownNonArray(node.callee.object, context);

const isSliceCall = node =>
	isMethodCall(node, {
		method: 'slice',
		optionalCall: false,
		optionalMember: false,
	});

const isKnownArrayMethodClone = (node, context) => {
	if (!isMethodCall(node, {
		methods: typeCheckedArrayReturningMethodNames,
		optionalCall: false,
		optionalMember: false,
	})) {
		return false;
	}

	return isArray(node.callee.object, context) && isArray(node, context);
};

/*
Deliberately not `isKnownNonIndexedCollection`: spreading a typed array produces a plain array, so `[...typedArray.slice()]` is a real conversion rather than a useless spread.
*/
const isHeuristicArrayClone = (node, context) => {
	if (isKnownNonArray(node, context)) {
		return false;
	}

	if (
		isMethodCall(node, {
			methods: arrayCloneMethodNames,
			optionalCall: false,
			optionalMember: false,
		})
	) {
		return !isKnownNonArrayMethodReceiver(node, context);
	}

	if (
		isMethodCall(node, {
			method: 'concat',
			optionalCall: false,
			optionalMember: false,
		})
	) {
		return !(
			(node.callee.object.type === 'Identifier' && node.callee.object.name === 'Iterator')
			|| isKnownNonArrayMethodReceiver(node, context)
		);
	}

	return (
		// `String#split()`
		isMethodCall(node, {
			method: 'split',
			optionalCall: false,
			optionalMember: false,
		})
		// `Object.keys()`, `Object.values()`, and `Object.entries()`
		|| isMethodCall(node, {
			object: 'Object',
			methods: ['keys', 'values', 'entries'],
			argumentsLength: 1,
			optionalCall: false,
			optionalMember: false,
		})
		// `await Promise.all()` and `await Promise.allSettled()`
		|| (
			node.type === 'AwaitExpression'
			&& isMethodCall(node.argument, {
				object: 'Promise',
				methods: ['all', 'allSettled'],
				argumentsLength: 1,
				optionalCall: false,
				optionalMember: false,
			})
		)
		// `Array.from()`, `Array.of()`
		|| isMethodCall(node, {
			object: 'Array',
			methods: ['from', 'of'],
			optionalCall: false,
			optionalMember: false,
		})
		// `new Array()`
		|| isNewExpression(node, {name: 'Array'})
	);
};

function getConditionalPushSpreadCall(spread) {
	const call = spread.parent;
	if (
		spread.type !== 'SpreadElement'
		|| !isMethodCall(call, {
			argumentsLength: 1,
			allowSpreadElement: true,
			optionalCall: false,
			optionalMember: false,
		})
	) {
		return;
	}

	const {callee} = call;
	const method = callee.computed ? getStaticStringValue(callee.property) : getPropertyName(callee);
	if (method === 'push' || method === 'unshift') {
		return call;
	}
}

function getConditionalPushSpreadProblem(conditional, context) {
	const {parent: spread, test, consequent, alternate} = conditional;
	const call = getConditionalPushSpreadCall(spread);
	if (!call) {
		return;
	}

	const callParent = call.parent;
	const expression = callParent.type === 'UnaryExpression' && callParent.operator === 'void' ? callParent : call;
	const statement = expression.parent;
	if (
		statement.type !== 'ExpressionStatement'
		|| !['Program', 'BlockStatement', 'StaticBlock', 'SwitchCase', 'TSModuleBlock'].includes(statement.parent.type)
	) {
		return;
	}

	const isConsequentEmpty = isEmptyArrayExpression(consequent);
	const items = isConsequentEmpty ? alternate : consequent;
	const receiver = call.callee.object;
	if (
		isConsequentEmpty === isEmptyArrayExpression(alternate)
		|| items.type !== 'ArrayExpression'
		|| items.elements.some(element => !element || element.type === 'SpreadElement')
		|| unwrapTypeScriptExpression(receiver).type !== 'Identifier'
		|| !isArray(receiver, context)
		|| hasPossibleSideEffect(test, context)
		// Evaluating JSX can call a factory before the method lookup in the suggested `if`.
		|| containsNode(test, context, node => node.type === 'JSXElement' || node.type === 'JSXFragment')
	) {
		return;
	}

	const {sourceCode} = context;
	const problem = {node: spread, messageId: CONDITIONAL_PUSH_SPREAD};
	const {start, end} = sourceCode.getLoc(statement);
	const indent = sourceCode.lines[start.line - 1].slice(0, start.column);
	// Splitting the call across lines can change which code comments and directives apply to.
	if (
		indent.trim()
		|| sourceCode.lines[end.line - 1].slice(end.column).trim()
		|| sourceCode.getCommentsBefore(statement).length > 0
		|| sourceCode.getCommentsInside(statement).length > 0
	) {
		return problem;
	}

	// Guarding the call changes when the method is looked up and skips the zero-argument call.
	return {
		...problem,
		suggest: [{
			messageId: SUGGESTION_GUARD_PUSH,
			fix(fixer) {
				// Preserve explicit boolean coercion for TypeScript, including JavaScript checked with `checkJs`.
				const condition = isConsequentEmpty ? getNegatedExpressionText(test, context) : getParenthesizedText(test, context);

				const [firstItemStart] = getParenthesizedRange(items.elements[0], context);
				const [, lastItemEnd] = getParenthesizedRange(items.elements.at(-1), context);
				const [expressionStart, expressionEnd] = sourceCode.getRange(expression);
				const [spreadStart, spreadEnd] = sourceCode.getRange(spread);
				const {text} = sourceCode;
				const expressionText = `${text.slice(expressionStart, spreadStart)}${text.slice(firstItemStart, lastItemEnd)}${text.slice(spreadEnd, expressionEnd)};`;
				const linebreak = getLinebreak(context);
				const bodyIndent = indent + getIndentUnit(context);
				const body = hasMultilineToken(expression, context) ? expressionText : reindentText(expressionText, indent, bodyIndent);
				return fixer.replaceText(statement, `if (${condition}) {${linebreak}${bodyIndent}${body}${linebreak}${indent}}`);
			},
		}],
	};
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	const {sourceCode} = context;
	if (context.options[0].checkConditionalPushSpreads) {
		context.on('ConditionalExpression', conditional => getConditionalPushSpreadProblem(conditional, context));
	}

	// Useless spread in list
	context.on(['ArrayExpression', 'ObjectExpression'], node => {
		// Inlining removes the parentheses that a JSDoc cast applies to.
		if (!isSpreadInList(node) || hasJSDocumentTypeCast(node, context)) {
			return;
		}

		if (
			node.type === 'ObjectExpression'
			&& (
				node.properties.some(property => isPrototypeSetterProperty(property))
				// Flattening a method changes its home object, which determines `super` lookup.
				|| containsNode(node, context, node => node.type === 'Super')
			)
		) {
			return;
		}

		const spreadObject = node;
		const spreadElement = spreadObject.parent;
		const spreadToken = sourceCode.getFirstToken(spreadElement);
		const parentType = spreadElement.parent.type;

		const problem = {
			node: spreadToken,
			messageId: SPREAD_IN_LIST,
			data: {
				argumentType: spreadObject.type === 'ArrayExpression' ? 'array' : 'object',
				parentDescription: parentDescriptions[parentType],
			},
		};

		if (
			parentType === 'NewExpression'
			&& isSingleArraySpread(spreadObject)
			&& isNewExpression(spreadElement.parent, {
				names: collectionConstructors,
				argumentsLength: 1,
				allowSpreadElement: true,
			})
		) {
			return problem;
		}

		return {
			...problem,
			/**
			@param {import('eslint').Rule.RuleFixer} fixer
			*/
			* fix(fixer) {
				// `[...[foo]]`
				//   ^^^
				yield fixer.remove(spreadToken);

				// `[...(( [foo] ))]`
				//      ^^       ^^
				yield removeParentheses(spreadObject, fixer, context);

				// `[...[foo]]`
				//      ^
				const firstToken = sourceCode.getFirstToken(spreadObject);
				yield fixer.remove(firstToken);

				const {closingToken, trailingCommaToken} = getListEndTokens(spreadObject, context);

				// `[...[foo]]`
				//          ^
				yield fixer.remove(closingToken);

				// `[...[foo,]]`
				//          ^
				if (trailingCommaToken) {
					yield fixer.remove(trailingCommaToken);
				}

				// `[...[], 1]`
				//        ^
				if (isEmptyArrayExpression(node) || isEmptyObjectExpression(node)) {
					const nextToken = sourceCode.getTokenAfter(spreadElement);
					if (isCommaToken(nextToken)) {
						yield fixer.remove(nextToken);
					}
				}

				if (parentType !== 'CallExpression' && parentType !== 'NewExpression') {
					return;
				}

				const commaTokens = getCommaTokens(spreadObject, sourceCode);
				for (const [index, commaToken] of commaTokens.entries()) {
					if (spreadObject.elements[index] !== null) {
						continue;
					}

					// `call(...[foo, , bar])`
					//               ^ Replace holes with `undefined`
					yield fixer.insertTextBefore(commaToken, 'undefined');
				}
			},
		};
	});

	// Object.assign() source object spread
	context.on('ObjectExpression', objectExpression => {
		if (!isObjectExpressionWithOnlySpreadProperties(objectExpression)) {
			return;
		}

		const callExpression = objectExpression.parent;
		if (!isMethodCall(callExpression, {
			object: 'Object',
			method: 'assign',
			minimumArguments: 2,
			optionalMember: false,
			optionalCall: false,
		})) {
			return;
		}

		const argumentIndex = callExpression.arguments.indexOf(objectExpression);
		const hasGuaranteedTarget = callExpression.arguments
			.slice(0, argumentIndex)
			.some(argument => argument.type !== 'SpreadElement');
		if (
			argumentIndex <= 0
			|| !hasGuaranteedTarget
		) {
			return;
		}

		const problem = {
			node: sourceCode.getFirstToken(objectExpression.properties[0]),
			messageId: SPREAD_IN_OBJECT_ASSIGN,
		};

		if (sourceCode.getCommentsInside(objectExpression).length > 0) {
			return problem;
		}

		return {
			...problem,
			suggest: [
				{
					messageId: SUGGESTION_REMOVE_OBJECT_ASSIGN_SPREAD,
					fix: fixer => fixer.replaceText(objectExpression, getObjectAssignReplacementText(objectExpression, context)),
				},
			],
		};
	});

	// Spread in collection constructor
	context.on('NewExpression', node => {
		if (
			!isNewExpression(node, {
				names: collectionConstructors,
				argumentsLength: 1,
				allowSpreadElement: true,
			})
			|| node.arguments[0].type !== 'SpreadElement'
			|| node.arguments[0].argument.type === 'ArrayExpression'
		) {
			return;
		}

		return {
			node: node.arguments[0],
			messageId: SPREAD_IN_COLLECTION_CONSTRUCTOR,
			data: {constructorName: `new ${node.callee.name}(…)`},
		};
	});

	context.on('ArrayExpression', arrayExpression => {
		if (
			!isSingleArraySpread(arrayExpression)
			// The list check already handles `fn(...[...items])` and withholds the fix for collection constructors.
			|| isSpreadInList(arrayExpression)
			// A const assertion can require an array literal or make a nested array readonly.
			|| isInTypeScriptLiteralContext(arrayExpression, context)
		) {
			return;
		}

		const fix = fixer => unwrapSingleArraySpread(fixer, arrayExpression, context);
		const parentDescription = getIterableConsumerDescription(arrayExpression);
		if (parentDescription) {
			return {
				node: arrayExpression,
				messageId: ITERABLE_TO_ARRAY,
				data: {parentDescription},
				fix,
			};
		}

		// A fresh array like `Object.entries(record)` is already a snapshot, so copying it again is redundant even in a loop or `yield*`.
		const node = arrayExpression.elements[0].argument;
		const knownArrayClone = isKnownArrayMethodClone(node, context);
		if (!knownArrayClone && !isHeuristicArrayClone(node, context)) {
			return;
		}

		const problem = {
			node: arrayExpression,
			messageId: CLONE_ARRAY,
		};

		if (
			// `[...new Array(1)]` -> `new Array(1)` is not safe to fix since there are holes
			isNewExpression(node, {name: 'Array'})
			// `[...foo.slice(1)]` -> `foo.slice(1)` is not safe to fix unless `foo` is known to be an array
			|| (isSliceCall(node) && !knownArrayClone)
		) {
			return problem;
		}

		return {...problem, fix};
	});
};

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Disallow unnecessary spread.',
			recommended: 'unopinionated',
		},
		fixable: 'code',
		hasSuggestions: true,
		schema: [{
			type: 'object',
			additionalProperties: false,
			properties: {
				checkConditionalPushSpreads: {
					type: 'boolean',
					description: 'Whether to check conditional spreads of array literals in standalone `push` and `unshift` calls.',
				},
			},
		}],
		defaultOptions: [{checkConditionalPushSpreads: false}],
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
