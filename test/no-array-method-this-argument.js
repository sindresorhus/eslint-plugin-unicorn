import outdent from 'outdent';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test({
	valid: [],
	invalid: [
		...[
			['array.map(value => value, `context`);', 'array.map(value => value);'],
			['array.filter(value => value, ``);', 'array.filter(value => value);'],
			['Array.from(values, value => value, `context`);', 'Array.from(values, value => value);'],
			['Array.from(values, value => value, ``);', 'Array.from(values, value => value);'],
			['Array.fromAsync(values, value => value, `context`);', 'Array.fromAsync(values, value => value);'],
			['Array.fromAsync(values, value => value, ``);', 'Array.fromAsync(values, value => value);'],
		].map(([code, output]) => ({code, output, errors: 1})),
		...[
			['array.map(value => value, `context${value}`);', 'array.map(value => value);'], // eslint-disable-line no-template-curly-in-string
			['Array.from(values, value => value, tag``);', 'Array.from(values, value => value);'],
			['Array.fromAsync(values, value => value, `context${value}`);', 'Array.fromAsync(values, value => value);'], // eslint-disable-line no-template-curly-in-string
		].map(([code, output]) => ({
			code,
			errors: [{
				messageId: code.startsWith('array.') ? 'error-prototype-method' : 'error-static-method',
				suggestions: [{messageId: 'suggestion-remove', output}],
			}],
		})),
	],
});

const typeAware = code => ({
	code,
	filename: 'file.ts',
	languageOptions: {
		parser: typescriptEslintParser,
		parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
	},
});

// Arrow functions
test.snapshot({
	valid: [
		'array.unknownMethod(() => {}, thisArgument)',
		'new array.map(() => {}, thisArgument)',
		'array.map?.(() => {}, thisArgument)',
		'Array.unknownMethod(iterableOrArrayLike, () => {}, thisArgument)',
		'new Array.from(iterableOrArrayLike, () => {}, thisArgument)',
		'Array.from?.(iterableOrArrayLike, () => {}, thisArgument)',
		'Array?.from(iterableOrArrayLike, () => {}, thisArgument)',
		'NotArray.from(iterableOrArrayLike, () => {}, thisArgument)',
		'new Array.fromAsync(iterableOrArrayLike, () => {}, thisArgument)',
		'Array.fromAsync?.(iterableOrArrayLike, () => {}, thisArgument)',
		'Array?.fromAsync(iterableOrArrayLike, () => {}, thisArgument)',
		'NotArray.fromAsync(iterableOrArrayLike, () => {}, thisArgument)',

		// More or less arguments
		'array.map()',
		'array.map(() => {},)',
		'array.map(() => {}, ...thisArgument)',
		'array.map(...() => {}, thisArgument)',
		'array.map(() => {}, thisArgument, extraArgument)',
		'Array.from()',
		'Array.from(iterableOrArrayLike)',
		'Array.from(iterableOrArrayLike, () => {},)',
		'Array.from(iterableOrArrayLike, () => {}, ...thisArgument)',
		'Array.from(iterableOrArrayLike, ...() => {}, thisArgument)',
		'Array.from(...iterableOrArrayLike, () => {}, thisArgument)',
		'Array.from(iterableOrArrayLike, () => {}, thisArgument, extraArgument)',
		'Array.fromAsync()',
		'Array.fromAsync(iterableOrArrayLike)',
		'Array.fromAsync(iterableOrArrayLike, () => {},)',
		'Array.fromAsync(iterableOrArrayLike, () => {}, ...thisArgument)',
		'Array.fromAsync(iterableOrArrayLike, ...() => {}, thisArgument)',
		'Array.fromAsync(...iterableOrArrayLike, () => {}, thisArgument)',
		'Array.fromAsync(iterableOrArrayLike, () => {}, thisArgument, extraArgument)',

		// Ignored
		'lodash.every(array, () => {})',
		'lodash.find(array, () => {})',
		'jQuery.map(array, () => {})',
		'$.map(array, () => {})',
		'React.Children.map(children, () => {})',
		'Children.map(children, () => {})',
		'React.Children.forEach(children, () => {})',
		'Children.forEach(children, () => {})',
		'Vue.filter("capitalize", () => {})',
		'R.filter(() => {}, [])',
		'R.find(() => {}, [])',
		'R.findIndex(() => {}, [])',
		'R.forEach(() => {}, [])',
		'R.map(() => {}, [])',
		// `jQuery.find` and `jQuery.filter` don't accept second argument
		'$( "li" ).filter( ":nth-child(2n)" ).css( "background-color", "red" );',
		'$( "li.item-ii" ).find( "li" ).css( "background-color", "red" );',
		'const service = new SearchService(); service.find(dto, invoker);',
		'const map = new Map(); map.forEach(callback, thisArgument);',
		typeAware(outdent`
			export interface ErrorMapperInterface {
				map(key: string, error?: any, control?: any): string;
			}
			declare const mapperService: ErrorMapperInterface;
			declare const firstError: string;
			declare const errors: Record<string, unknown>;
			mapperService.map(firstError, errors[firstError]);
		`),
		typeAware(outdent`
			class SearchController {
				constructor(private readonly service: SearchService) {
				}

				searchHomeStream(dto: SearchHomeStreamDto, invoker: UserAuthorization) {
					return this.service.find(dto, invoker);
				}
			}
			class SearchService {
				find(dto: SearchHomeStreamDto, invoker: UserAuthorization): any[] {
					return [];
				}
			}
			interface SearchHomeStreamDto {
			}
			interface UserAuthorization {
			}
		`),
		typeAware(outdent`
			declare const iterables: {
				find<T>(collection: Iterable<T>, callback: (value: T) => boolean): T | undefined;
			};
			declare const collection: Iterable<string>;
			iterables.find(collection, value => value.length > 0);
		`),
		// Callback argument is not function
		'array.map(new Callback, thisArgument)',
		'array.map(1, thisArgument)',
		'async () => array.map(await callback, thisArgument)',
		'Array.from(iterableOrArrayLike, new Callback, thisArgument)',
		'Array.fromAsync(iterableOrArrayLike, new Callback, thisArgument)',
		'Array.from(iterableOrArrayLike, 1, thisArgument)',
		'Array.fromAsync(iterableOrArrayLike, 1, thisArgument)',
		'Array.from(iterableOrArrayLike, await callback, thisArgument)',
		'Array.fromAsync(iterableOrArrayLike, await callback, thisArgument)',
	],
	invalid: [
		'array.every(() => {}, thisArgument)',
		'array.filter(() => {}, thisArgument)',
		'array.find(() => {}, thisArgument)',
		'array.findLast(() => {}, thisArgument)',
		'array.findIndex(() => {}, thisArgument)',
		'array.findLastIndex(() => {}, thisArgument)',
		'array.flatMap(() => {}, thisArgument)',
		'array.forEach(() => {}, thisArgument)',
		'array.map(() => {}, thisArgument)',
		'array.some(() => {}, thisArgument)',
		'array?.map(() => {}, thisArgument)',
		// Parenthesized receiver
		'(array).map(() => {}, thisArgument)',
		typeAware(outdent`
			function foo(collection: string[] | {map(callback: (value: string) => string, thisArgument: unknown): string[]}) {
				collection.map(value => value, thisArgument);
			}
		`),
		'Array.from(iterableOrArrayLike, () => {}, thisArgument)',
		'Array.fromAsync(iterableOrArrayLike, () => {}, thisArgument)',
		// Comma
		'array.map(() => {}, thisArgument,)',
		'array.map(() => {}, (0, thisArgument),)',
		'Array.from(iterableOrArrayLike, () => {}, thisArgument,)',
		'Array.fromAsync(iterableOrArrayLike, () => {}, thisArgument,)',
		// Side effect
		'array.map(() => {}, thisArgumentHasSideEffect())',
		'array?.map(() => {}, thisArgumentHasSideEffect())',
		'Array.from(iterableOrArrayLike, () => {}, thisArgumentHasSideEffect())',
		'Array.fromAsync(iterableOrArrayLike, () => {}, thisArgumentHasSideEffect())',
		'array.map(() => {}, object.property)',
		'array.map(() => {}, /* comment */ thisArgument)',
		'array.map(callback, /* comment */ thisArgument)',
		typeAware('const array: string[] = []; array.map(value => value, thisArgument);'),
		typeAware('const array: [string] = [""]; array.map(value => value, thisArgument);'),
		// A typed array shares these methods, including the `thisArg` parameter
		{
			code: 'function f(foo: Int8Array) { foo.map(() => {}, thisArgument); }',
			languageOptions: {parser: parsers.typescript},
		},
		// The same, resolved through type information instead of the annotation
		typeAware('declare function getBytes(): Int8Array; getBytes().map(value => value, thisArgument);'),
		// Evaluating these is observable: the tag is called, and `in` and `instanceof` throw on a nullish operand
		'array.map(() => {}, tag`a`)',
		'array.map(() => {}, key in object)',
		'array.map(() => {}, {} instanceof Constructor)',
		// Only an identifier, a literal, or `this` is autofixed, anything else is a suggestion
		'array.map(() => {}, 1 + 2)',
		// Nested code that runs or throws
		'array.map(() => {}, !(key in object))',
		'array.map(() => {}, [tag`a`])',
		'array.map(() => {}, (key in object) || 1)',
		'Array.from(iterableOrArrayLike, () => {}, !(key in object))',
		// Simple `thisArg`
		'array.map(() => {}, this)',
		'array.map(() => {}, null)',
	],
});

// Non-arrow functions
test.snapshot({
	valid: [],
	invalid: [
		'array.map(callback, thisArgument)',
		'Array.from(iterableOrArrayLike, callback, thisArgument)',
		'Array.fromAsync(iterableOrArrayLike, callback, thisArgument)',
		'array.map(callback, (0, thisArgument))',
		'Array.from(iterableOrArrayLike, callback, (0, thisArgument))',
		'Array.fromAsync(iterableOrArrayLike, callback, (0, thisArgument))',
		'array.map(function () {}, thisArgument)',
		'Array.from(iterableOrArrayLike, function () {}, thisArgument)',
		'array.map(function callback () {}, thisArgument)',
		'Array.from(iterableOrArrayLike, function callback () {}, thisArgument)',
		'Array.fromAsync(iterableOrArrayLike, function callback () {}, thisArgument)',
		{
			code: 'array.map( foo as bar, (( thisArgument )),)',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'Array.from(iterableOrArrayLike, foo as bar, (( thisArgument )),)',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'Array.fromAsync(iterableOrArrayLike, foo as bar, (( thisArgument )),)',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'array.map( (( foo as bar )), (( thisArgument )),)',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'Array.from(iterableOrArrayLike, (( foo as bar )), (( thisArgument )),)',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'Array.fromAsync(iterableOrArrayLike, (( foo as bar )), (( thisArgument )),)',
			languageOptions: {parser: parsers.typescript},
		},
		'array.map( (( 0, callback )), (( thisArgument )),)',
		'Array.from(iterableOrArrayLike, (( 0, callback )), (( thisArgument )),)',
		'Array.fromAsync(iterableOrArrayLike, (( 0, callback )), (( thisArgument )),)',
		// This callback is actually arrow function, but we don't know
		'array.map((0, () => {}), thisArgument)',
		'Array.from(iterableOrArrayLike, (0, () => {}), thisArgument)',
		'Array.fromAsync(iterableOrArrayLike, (0, () => {}), thisArgument)',
		// This callback is a bound function, but we don't know
		'array.map(callback.bind(foo), thisArgument)',
		'Array.from(iterableOrArrayLike, callback.bind(foo), thisArgument)',
		'Array.fromAsync(iterableOrArrayLike, callback.bind(foo), thisArgument)',
		// Side effect
		'array.map(function () { return this.x; }, sideEffect())',
	],
});

test({
	valid: [],
	invalid: [
		['[1].map(((value: number) => value) satisfies (value: number) => number, context);', '[1].map(((value: number) => value) satisfies (value: number) => number);', 'error-prototype-method'],
		['Array.from([1], ((value: number) => value) as (value: number) => number, context);', 'Array.from([1], ((value: number) => value) as (value: number) => number);', 'error-static-method'],
		['Array.fromAsync([1], ((value: number) => value)!, context);', 'Array.fromAsync([1], ((value: number) => value)!);', 'error-static-method'],
	].map(([code, output, messageId]) => ({
		code, output, languageOptions: {parser: parsers.typescript}, errors: [{messageId, suggestions: null}],
	})),
});
