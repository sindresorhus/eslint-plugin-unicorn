import loopTypes from './loop-types.js';

export default function isLoop(node) {
	return loopTypes.includes(node.type);
}

export const isRepeatedLoopPart = (loop, child) => {
	switch (loop.type) {
		case 'ForStatement': {
			return [
				loop.test,
				loop.update,
				loop.body,
			].includes(child);
		}

		case 'ForInStatement':
		case 'ForOfStatement': {
			return child !== loop.right;
		}

		case 'DoWhileStatement':
		case 'WhileStatement': {
			return true;
		}

		default: {
			return false;
		}
	}
};
