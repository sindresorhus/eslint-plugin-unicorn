import {fixSpaceAroundKeyword} from './fix/index.js';
import {GlobalReferenceTracker} from './utils/global-reference-tracker.js';
import {isLeftHandSide} from './utils/index.js';

const MESSAGE_ID = 'prefer-global-number-constants';
const messages = {
	[MESSAGE_ID]: 'Prefer `{{replacement}}` over `Number.{{property}}`.',
};

const replacements = {
	NaN: 'NaN',
	POSITIVE_INFINITY: 'Infinity',
	NEGATIVE_INFINITY: '-Infinity',
};

function getPropertyProblem(reference, context) {
	const {node, path} = reference;
	const [, property] = path;
	const replacement = replacements[property];

	const name = property === 'NaN' ? 'NaN' : 'Infinity';
	// An import alias can hide the value from TypeScript even when the import is erased.
	for (let scope = context.sourceCode.getScope(node); scope; scope = scope.upper) {
		if (scope.set.get(name)?.defs.some(definition => definition.type !== 'Type')) {
			return;
		}
	}

	const problem = {
		node,
		messageId: MESSAGE_ID,
		data: {
			property,
			replacement,
		},
	};

	if (
		property !== 'NEGATIVE_INFINITY'
		&& context.sourceCode.getCommentsInside(node).length === 0
	) {
		problem.fix = function * (fixer) {
			yield fixSpaceAroundKeyword(fixer, node, context);
			yield fixer.replaceText(node, replacement);
		};
	}

	return problem;
}

/**
@param {import('eslint').Rule.RuleContext} context
*/
const create = context => {
	for (const object of [
		'Number.NaN',
		'Number.POSITIVE_INFINITY',
		'Number.NEGATIVE_INFINITY',
	]) {
		const tracker = new GlobalReferenceTracker({
			object,
			context,
			handle: getPropertyProblem,
			filter: ({node}) => !isLeftHandSide(node),
		});

		tracker.listen();
	}
};

/**
@type {import('eslint').Rule.RuleModule}
*/
const config = {
	create,
	meta: {
		type: 'suggestion',
		docs: {
			description: 'Prefer global numeric constants over `Number` static properties.',
			recommended: 'unopinionated',
		},
		fixable: 'code',
		messages,
		languages: [
			'js/js',
		],
	},
};

export default config;
