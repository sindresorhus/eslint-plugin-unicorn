import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test.snapshot({
	valid: [
		'number.toFixed(0)',
		'number.toFixed(...[])',
		'number.toFixed(2)',
		'number.toFixed(1,2,3)',
		'number[toFixed]()',
		'number["toFixed"]()',
		'number.toFixed?.()',
		'number.notToFixed();',

		// `callee` is a `NewExpression` for a custom type
		'new BigNumber(1).toFixed()',
	],
	invalid: [
		'const string = number.toFixed();',
		'const string = number?.toFixed() ?? "";',
		'const string = number.toFixed( /* comment */ );',
		'Number(1).toFixed()',

		'new Number(1).toFixed()',
	],
});

test({
	valid: [
		'const bigNumber = new BigNumber(1); const string = bigNumber.toFixed();',
		'const bigNumber = new library.Decimal(1); const alias = bigNumber; alias.toFixed();',
		'const value = {toFixed(style = "currency") { return style; }}; value.toFixed();',
		{
			code: 'function stringify(value: {toFixed(style?: string): string}) { return value.toFixed(); }',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		['const value = new Number(1); value.toFixed();', 'const value = new Number(1); value.toFixed(0);'],
		['const value = 14.25; value.toFixed();', 'const value = 14.25; value.toFixed(0);'],
	].map(([code, output]) => ({code, output, errors: 1})),
});
