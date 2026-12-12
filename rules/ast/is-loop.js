import loopTypes from './loop-types.js';

export default function isLoop(node) {
	return loopTypes.includes(node.type);
}

// Only the initializer of a classic `for` and the right side of `for…in` or `for…of` run once.
export const isRepeatedLoopPart = (loop, child) => isLoop(loop) && child !== loop.init && child !== loop.right;
