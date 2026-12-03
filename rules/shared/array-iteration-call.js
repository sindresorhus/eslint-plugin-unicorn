import {isMethodCall} from '../ast/index.js';
import {isKnownNonIndexedCollection} from '../utils/index.js';
import {isIteratorExpression} from './iterator-helpers.js';

/**
Identify `.map()` and `.filter()` calls that can allocate an array before a loop runs.
*/
export default function isArrayIterationCall(node, context) {
	if (!isMethodCall(node, {
		methods: ['filter', 'map'],
		minimumArguments: 1,
		optionalCall: false,
		optionalMember: false,
		computed: false,
	})) {
		return false;
	}

	const {object} = node.callee;
	return !isIteratorExpression(object, context) && !isKnownNonIndexedCollection(object, context);
}
