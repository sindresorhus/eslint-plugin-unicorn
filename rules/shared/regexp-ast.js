import regjsparser from 'regjsparser';

/**
@import {Alternative, AstNode, CharacterClass, CharacterClassBody, CharacterClassRange, Disjunction, Group, Quantifier, Value} from 'regjsparser';
*/

/**
@typedef {{namedGroups: true, lookbehind: true, unicodePropertyEscape: boolean, unicodeSet: boolean}} RegExpFeatures
*/

/**
Replace the child type while preserving the original variants of a node such as a group.

@template Node
@typedef {Node extends {body: unknown} ? Omit<Node, 'body'> & {body: RegExpRoot[]} : never} WithSequenceBody
*/

/**
Preserve the nested classes and strings that `regjsparser` emits under the `v` flag throughout the tree.

@typedef {Pick<Value, 'range' | 'raw'>} Location
@typedef {Location & {type: 'classString', characters: Value[]}} ClassString
@typedef {Location & {type: 'classStrings', strings: ClassString[]}} ClassStrings
@typedef {Omit<CharacterClass<RegExpFeatures>, 'body'> & {body: (CharacterClassBody | RegExpCharacterClass | ClassStrings)[]}} RegExpCharacterClass
@typedef {WithSequenceBody<Alternative<RegExpFeatures> | Group<RegExpFeatures>>} RegExpSequence
@typedef {Omit<Disjunction<RegExpFeatures>, 'body'> & {body: [RegExpRoot, RegExpRoot, ...RegExpRoot[]]}} RegExpDisjunction
@typedef {Omit<Quantifier<RegExpFeatures>, 'body'> & {body: [RegExpRoot]}} RegExpQuantifier
@typedef {Exclude<AstNode<RegExpFeatures>, {body: unknown} | CharacterClassRange> | RegExpCharacterClass | RegExpSequence | RegExpDisjunction | RegExpQuantifier} RegExpRoot
@typedef {RegExpRoot | CharacterClassRange | ClassStrings} RegExpNode
*/

/**
Parse a regular expression for rule analysis. Returns `undefined` if the parser rejects the pattern.

@param {string} pattern
@param {string} flags
@returns {RegExpRoot | undefined}
*/
export function parseRegExp(pattern, flags) {
	const unicodeSet = flags.includes('v');
	try {
		return regjsparser.parse(pattern, flags, {
			// Property escapes like `\p{L}` are valid with both the `u` and the `v` flag.
			unicodePropertyEscape: flags.includes('u') || unicodeSet,
			unicodeSet,
			namedGroups: true,
			lookbehind: true,
		});
	} catch {
		// Inline modifiers and other unsupported syntax must stay out of these rewrites.
	}
}

/**
Get the value node of a literal character or a positive class containing a single literal character.

@param {RegExpNode} node
@returns {Value | undefined}
*/
export function getSingleRegExpValue(node) {
	if (node.type === 'value') {
		return node;
	}

	if (node.type === 'characterClass' && !node.negative && node.body.length === 1 && node.body[0].type === 'value') {
		return node.body[0];
	}
}

/**
Check whether a pattern can consume zero characters. Backreferences and lookarounds are treated conservatively. Unicode set operations do not rule out an empty class string found in one of their operands.

@param {RegExpNode} node
@param {{assumeClassStringsCanMatchEmpty?: boolean}} [options]
@returns {boolean}
*/
export function canRegExpMatchEmpty(node, {assumeClassStringsCanMatchEmpty = false} = {}) {
	/**
	@param {RegExpNode} node
	@returns {boolean}
	*/
	const canMatchEmpty = node => {
		switch (node.type) {
			case 'alternative': {
				return node.body.every(child => canMatchEmpty(child));
			}

			case 'characterClass':
			case 'disjunction': {
				return node.body.some(child => canMatchEmpty(child));
			}

			case 'classStrings': {
				return assumeClassStringsCanMatchEmpty || node.strings.some(string => string.characters.length === 0);
			}

			case 'group': {
				return !['normal', 'ignore'].includes(node.behavior) || node.body.every(child => canMatchEmpty(child));
			}

			case 'quantifier': {
				return node.min === 0 || node.body.every(child => canMatchEmpty(child));
			}

			case 'value':
			case 'characterClassRange':
			case 'characterClassEscape':
			case 'unicodePropertyEscape':
			case 'dot': {
				return false;
			}

			default: {
				return true;
			}
		}
	};

	return canMatchEmpty(node);
}
