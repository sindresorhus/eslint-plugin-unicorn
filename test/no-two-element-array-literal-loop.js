import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test.snapshot({
	valid: [
		'for (const value of []) use(value);',
		'for (const value of [first]) use(value);',
		'for (const value of [first, second, third]) use(value);',
		'const values = [first, second]; for (const value of values) use(value);',
		'for (const value of "ab") use(value);',
		'for (const value of [first, ,]) use(value);',
		'for (const value of [first, ...values]) use(value);',
		'for await (const value of [first, second]) use(value);',
		'for (using resource of [first, second]) use(resource);',
		'async function run() { for (await using resource of [first, second]) use(resource); }',
		'for (const key in [first, second]) use(key);',
		'for (const value of [first, second]) {}',
		'for (const value of [first, second]) if (value) use(value);',
		'for (const value of [first, second]) { if (value) use(value); }',
		'for (const type of ["pointerup", "pointercancel"]) { document.addEventListener(type, stop); document.removeEventListener(type, move); }',
	],
	invalid: [
		'for (const type of ["pointerup", "pointercancel"]) { document.addEventListener(type, stop, {signal}); }',
		'for (const key of ["width", "height"]) { delete options[key]; }',
		'for (const value of ([first, second,])) use?.(value);',
		'for (const value of [first(), second()]) use(value);',
		{code: 'for (const value of ([first, second] as const)) use(value);', languageOptions: {parser: parsers.typescript}},
		'for (target.value of [first, second]) use(target.value);',
	],
});
