/**
Match an optional boolean filter. Some parsers omit a flag instead of setting it to `false`.

@param {boolean | undefined} value
@param {boolean} [option]
@returns {boolean}
*/
export default function matchesBooleanOption(value, option) {
	if (option === true) {
		return value === true;
	}

	return option !== false || !value;
}
