import outdent from 'outdent';
import {typescriptEslintParser} from '../scripts/parsers.js';
import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

const typeAware = code => ({
	code,
	filename: 'file.ts',
	languageOptions: {
		parser: typescriptEslintParser,
		parserOptions: {projectService: {allowDefaultProject: ['*.ts']}},
	},
});

test.snapshot({
	valid: [
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					switch (value) {
						case 1:
							if (false) {
								break;
							}

							process.exit(1);
						default:
							process.exit(2);
					}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					switch (value) {
						case 1:
							if (true) {
								return;
							}
							break;
						default:
							process.exit(1);
					}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					label: {
						if (false) {
							break label;
						}

						process.exit(1);
					}
				}

				return result.value;
			});
		`,
		outdent`
			async function mapResult(condition) {
				return (await Promise.allSettled(promises)).map(result => {
					if (result.status !== 'fulfilled') {
						condition ? process.exit(1) : process.exit(2);
					}

					return result.value;
				});
			}
		`,
		outdent`
			async function mapResult(condition) {
				return (await Promise.allSettled(promises)).map(result => {
					if (result.status !== 'fulfilled') {
						if (condition) {
							process.exit(1);
						} else {
							process.exit(2);
						}
					}

					return result.value;
				});
			}
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					while (true) {
						process.exit(1);
					}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					process.exit(1);
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					true && process.exit(1);
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					false || process.exit(1);
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					true ? process.exit(1) : cleanup();
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					[...process.exit(1)];
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						class Example {
							static {}
							static { process.exit(1); }
						}
					} catch {}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					const value = 1;
					try {
						switch (value) {
							case 1:
								process.exit(1);
							default:
								process.exit(2);
						}
					} catch {}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					class Example {
						static {
							process.exit(1);
						}
					}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					label: {
						process.exit(1);
					}
				}

				return result.value;
			});
		`,
		outdent`
			const report = () => {};
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					report(process.exit(1));
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					const exitCode = process.exit(1);
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					new (process.exit(1))();
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					({})[process.exit(1)];
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					(cleanup(), process.exit(1));
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						throw error;
					} catch {
						if (condition) {
							process.exit(1);
						} else {
							throw error;
						}
					}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					process.exit(1);
					cleanup();
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						process.exit(1);
					} finally {
						cleanup();
					}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						cleanup();
					} finally {
						process.exit(1);
					}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					switch (result.reason.code) {
						case 'fatal':
							process.exit(1);
						default:
							throw result.reason;
					}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					switch (result.reason.code) {
						case 'fatal':
							process.exit(1);
							cleanup();
						default:
							throw result.reason;
					}
				}

				return result.value;
			});
		`,
		'const values = (await Promise.all(promises)).map(result => result.value);',
		'const values = results.map(result => result.value);',
		'const values = await Promise.allSettled(promises);',
		'const reasons = (await Promise.allSettled(promises)).map(result => result.reason);',
		'const values = (await Promise.allSettled(promises)).filter(result => result.status === "fulfilled").map(result => result.value);',
		'const values = (await Promise.allSettled(promises)).filter(result => "fulfilled" === result.status).map(result => result.value);',
		'const values = (await Promise.allSettled(promises)).filter(result => result.status === "fulfilled").filter(() => true).map(result => result.value);',
		'const values = (await Promise.allSettled(promises)).filter(result => result.status !== "rejected").map(result => result.value);',
		'const values = (await Promise.allSettled(promises)).filter(result => result.status === "fulfilled" && result.value !== undefined).map(result => result.value);',
		'const values = (await Promise.allSettled(promises)).filter(result => result.value !== undefined && result.status === "fulfilled").map(result => result.value);',
		'const values = (await Promise.allSettled(promises)).filter(({status}) => status === "fulfilled").map(({value}) => value);',
		'const values = (await Promise.allSettled(promises)).filter(({status: state}) => state === "fulfilled").map(({value}) => value);',
		'const values = (await Promise.allSettled(promises)).filter(function (result) { return result.status === "fulfilled"; }).map(function (result) { return result.value; });',
		'const values = (await Promise.allSettled(promises)).map(result => result.status === "fulfilled" ? result.value : undefined);',
		'const values = (await Promise.allSettled(promises)).map(result => result.status !== "fulfilled" ? undefined : result.value);',
		'const values = (await Promise.allSettled(promises)).map(result => result.status === "fulfilled" && result.value);',
		'const values = (await Promise.allSettled(promises)).map(result => result.status === "fulfilled" && condition && result.value);',
		'const values = (await Promise.allSettled(promises)).map(result => result.status !== "fulfilled" || result.value);',
		'const values = (await Promise.allSettled(promises)).map(result => result.status !== "fulfilled" || condition || result.value);',
		'const values = (await Promise.allSettled(promises)).map(result => result.status === "rejected" || result.value);',
		'const values = (await Promise.allSettled(promises)).map(result => result.status !== "rejected" && result.value);',
		'const values = (await Promise.allSettled(promises)).map(({status, value}) => status === "fulfilled" ? value : undefined);',
		'const values = (await Promise.allSettled(promises)).map(result => result.status === "fulfilled" && condition ? result.value : undefined);',
		'const values = (await Promise.allSettled(promises)).map(({status: state, value}) => state === "fulfilled" ? value : undefined);',
		'const values = (await Promise.allSettled(promises)).map(({status, value}) => status === "fulfilled" && value);',
		'const values = (await Promise.allSettled(promises)).map(result => result.status === "fulfilled" ? transform(result.value) : undefined);',
		'const values = (await Promise.allSettled(promises)).map(result => result.status === "fulfilled" && transform(result.value));',
		'const values = (await Promise.allSettled(promises)).map(result => { if (result.status === "fulfilled") { return result.value; } });',
		'const values = (await Promise.allSettled(promises)).map(result => { if (result.status === "fulfilled" && condition) { return result.value; } });',
		'const values = (await Promise.allSettled(promises)).map(result => { if (result.status !== "fulfilled") { return undefined; } else { return result.value; } });',
		'const values = (await Promise.allSettled(promises)).map(result => { if (result.status !== "fulfilled") { return undefined; } return result.value; });',
		'const values = (await Promise.allSettled(promises)).map(result => { if (result.status !== "fulfilled" || condition) { return undefined; } return result.value; });',
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== "fulfilled") {
					console.warn(result.reason);
					return undefined;
				}

				return result.value;
			});
		`,
		'const values = (await Promise.allSettled(promises)).map(result => { if (result.status === "rejected") { throw result.reason; } return result.value; });',
		'const values = Promise.allSettled(promises).then(results => results.filter(result => result.status === "fulfilled").map(result => result.value));',
		'const values = Promise.allSettled(promises).then(results => results.map(result => result.status === "fulfilled" ? result.value : undefined));',
		'const fulfilled = (await Promise.allSettled(promises)).filter(result => result.status === "fulfilled"); const values = fulfilled.map(result => result.value);',
		'const values = Promise.allSettled?.(promises).then(results => results.map(result => result.value));',
		'const values = Promise["allSettled"](promises).then(results => results.map(result => result.value));',
		'const values = NotPromise.allSettled(promises).then(results => results.map(result => result.value));',
		'const values = Promise.allSettled(promises).then((results = []) => results.map(result => result.value));',
		'const values = Promise.allSettled(promises).then(({results}) => results.map(result => result.value));',
		'const values = Promise.allSettled(promises).then(results => { { const results = [{value: 1}]; return results.map(result => result.value); } });',
		'const values = (await Promise.allSettled(promises)).map(result => { { const result = {value: 1}; return result.value; } });',
		'const values = Promise.allSettled(promises).then(results => results.flatMap(result => result.value));',
		'const values = (await Promise.allSettled(promises)).map(getValue);',
		'const values = (await Promise.allSettled(promises)).map(({value}) => ((value) => value)(fallback));',
		'const values = (await Promise.allSettled(promises)).map(({value}) => other.value);',
		'const values = (await Promise.allSettled(promises)).map(({value}) => ({value: fallback}));',
		'const values = (await Promise.allSettled(promises)).map(result => condition || result.status !== "fulfilled" ? undefined : result.value);',
		'const statuses = (await Promise.allSettled(promises)).map(({status}) => status);',
		'Promise.allSettled(promises).then(handleResults);',
		'Promise.allSettled(promises).then(() => {});',
	],
	invalid: [
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						process.exit((maybeThrow(), 1));
					} catch {
						cleanup();
					}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					const process = customProcess;
					process.exit(1);
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						const [value] = 1;
						process.exit(1);
					} catch {}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						null.value = process.exit(1);
					} catch {}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						object.method(process.exit(1));
					} catch {}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					false && process.exit(1);
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					while (condition) {
						process.exit(1);
					}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						const value = 1;
						switch (value) {
							default:
								break;
							case process.exit(1):
								{}
						}
					} catch {}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						const value = 1;
						switch (value) {
							case 2:
								process.exit(1);
						}
					} catch {}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						const value = 1;
						switch (value) {
							default:
								process.exit(1);
							case 1:
						}
					} catch {}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						class Example {
							static {
								maybeThrow();
								process.exit(1);
							}
						}
					} catch {}
				}

				return result.value;
			});
		`,
		{
			code: outdent`
				import process from 'node:process';

				const values = (await Promise.allSettled(promises)).map(result => {
					if (result.status !== 'fulfilled') {
						process.exit(1);
					}

					return result.value;
				});
			`,
			languageOptions: {sourceType: 'module'},
		},
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					label: {
						break label;
						process.exit(1);
					}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					report(() => process.exit(1));
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						(maybeThrow(), process.exit(1));
					} catch {
						cleanup();
					}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						((maybeThrow(), process.exit(1)));
					} catch {
						cleanup();
					}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						throw error;
						process.exit(1);
					} catch {
						cleanup();
					}
				}

				return result.value;
			});
		`,
		'const values = (await Promise.allSettled(promises)).map(result => result.value);',
		'const values = (await Promise.allSettled(promises)).map(result => (result.value));',
		'const values = (await Promise.allSettled(promises)).map(result => result["value"]);',
		'const values = (await Promise.allSettled(promises)).map(result => result?.value);',
		'const values = await Promise.allSettled(promises).then(results => results.map(result => result.value));',
		'const values = Promise.allSettled(promises).then(results => results.map(result => result.value));',
		'const values = Promise.allSettled(promises).then(function (results) { return results.map(function (result) { return result.value; }); });',
		'const results = await Promise.allSettled(promises); const values = results.map(result => result.value);',
		'const results = (await Promise.allSettled(promises)); const values = results.map(result => result.value);',
		'const first = await Promise.allSettled(promises); const results = first; const values = results.map(result => result.value);',
		'const values = (await Promise.allSettled(promises)).map(({value}) => value);',
		'const values = (await Promise.allSettled(promises)).map(({value: settledValue}) => settledValue);',
		'const values = (await Promise.allSettled(promises)).map(({value = fallback}) => value);',
		'const values = (await Promise.allSettled(promises)).map(({value: {name}}) => name);',
		'const values = (await Promise.allSettled(promises)).map(({status, value = fallback}) => status === "fulfilled" ? value : undefined);',
		'const values = (await Promise.allSettled(promises)).map(({status, value: {name}}) => status === "fulfilled" ? name : undefined);',
		'const values = (await Promise.allSettled(promises)).map(({status, value}) => { { const status = "fulfilled"; return status === "fulfilled" ? value : undefined; } });',
		'const values = (await Promise.allSettled(promises)).filter(() => true).map(result => result.value);',
		'const values = Promise.allSettled(promises).then(results => results.filter(() => true).map(result => result.value));',
		'const values = (await Promise.allSettled(promises)).map(({value}) => ({value}));',
		'const values = (await Promise.allSettled(promises)).map(({value}) => ({[value]: fallback}));',
		'const values = (await Promise.allSettled(promises)).map(result => result.status === "fulfilled" || result.value);',
		'const values = (await Promise.allSettled(promises)).map(result => result.status !== "rejected" || result.value);',
		'const values = (await Promise.allSettled(promises)).map(result => result.status !== "fulfilled" && result.value);',
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				console.log(result.status);
				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (condition) {
					return result.value;
				}
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				console.log(result.value);
				return result;
			});
		`,
		outdent`
			const values = Promise.allSettled(promises).then(results => {
				return results.map(result => {
					return result.value;
				});
			});
		`,
		outdent`
			const values = Promise.allSettled(promises).then(results => {
				if (condition) {
					return results.map(result => result.value);
				}

				return [];
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				switch (result.status) {
					case "rejected":
						console.log(result.reason);
					case "fulfilled":
						return result.value;
				}
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						const value = maybeThrow(), exitCode = process.exit(1);
					} catch {}
				}

				return result.value;
			});
		`,
		outdent`
			const values = (await Promise.allSettled(promises)).map(result => {
				if (result.status !== 'fulfilled') {
					try {
						(maybeThrow(), {})[process.exit(1)];
					} catch {}
				}

				return result.value;
			});
		`,
	],
});

test.snapshot({
	testerOptions: {
		languageOptions: {
			parser: parsers.typescript,
		},
	},
	valid: [
		'const values = (results as PromiseFulfilledResult<string>[]).map(result => result.value);',
		'const values = (results as Array<PromiseFulfilledResult<string>>).map(result => result.value);',
		'const values = (results as PromiseFulfilledResult<{name: string}>[]).map(({value: {name}}) => name);',
		'const values = (results as PromiseSettledResult<string>[]).filter((result): result is PromiseFulfilledResult<string> => result.status === "fulfilled").map(result => result.value);',
		outdent`
			const values = (results as PromiseSettledResult<{name: string}>[])
				.filter((result): result is PromiseFulfilledResult<{name: string}> => result.status === "fulfilled")
				.map(({value: {name}}) => name);
		`,
		'const values = (results as PromiseSettledResult<string>[]).filter(result => result.status === "fulfilled").map(result => result.value);',
		'const values = (results as PromiseSettledResult<string>[]).map(result => result.status === "fulfilled" ? result.value : undefined);',
		'declare const results: PromiseSettledResult<string>[]; const values = (results as PromiseFulfilledResult<string>[]).map(result => result.value);',
		'declare const results: Array; const values = results.map(result => result.value);',
	],
	invalid: [
		'const values = (results as PromiseSettledResult<string>[]).map(result => result.value);',
		'const values = (results as Array<PromiseSettledResult<string>>).map(result => result.value);',
		'const values = (results as ReadonlyArray<PromiseSettledResult<string>>).map(result => result.value);',
		'const values = (results as (PromiseFulfilledResult<string> | PromiseRejectedResult)[]).map(result => result.value);',
		'declare const results: Types.PromiseSettledResult<string>[]; const values = results.map(result => result.value);',
		'declare const results: readonly PromiseSettledResult<string>[]; const values = results.map(result => result.value);',
	],
});

test.snapshot({
	valid: [
		typeAware('declare const results: PromiseFulfilledResult<string>[]; const values = results.map(result => result.value);'),
		typeAware('type Job = {status: string; value: string; reason: string}; declare const jobs: Job[]; const values = jobs.map(job => job.value);'),
		typeAware(outdent`
			declare const results: PromiseSettledResult<string>[];
			const values = results
				.filter((result): result is PromiseFulfilledResult<string> => result.status === "fulfilled")
				.map(result => result.value);
		`),
		typeAware(outdent`
			declare function isFulfilled<T>(result: PromiseSettledResult<T>): result is PromiseFulfilledResult<T>;
			declare const results: PromiseSettledResult<string>[];
			const values = results.filter(isFulfilled).map(result => result.value);
		`),
		typeAware('declare const results: PromiseSettledResult<string>[]; const values = results.filter(result => result.status === "fulfilled").map(result => result.value);'),
		typeAware('declare const results: {map(callback: (result: PromiseSettledResult<string>) => unknown): unknown[]}; const values = results.map(result => result.value);'),
		typeAware('declare const results: PromiseSettledResult<string>[]; const values = results.map((result: PromiseFulfilledResult<string>) => result.value);'),
		typeAware('declare const results: [PromiseFulfilledResult<string>, PromiseFulfilledResult<number>]; const values = results.map(result => result.value);'),
		typeAware('declare const results: PromiseSettledResult<string>[] | {map(callback: (result: PromiseSettledResult<string>) => unknown): unknown[]}; const values = results.map(result => result.value);'),
	],
	invalid: [
		typeAware('declare const results: PromiseSettledResult<string>[]; const values = results.map(result => result.value);'),
		typeAware('declare const results: Array<PromiseSettledResult<string>>; const values = results.map(result => result.value);'),
		typeAware('declare const results: PromiseSettledResult<string>[] | PromiseSettledResult<number>[]; const values = results.map(result => result.value);'),
		typeAware('declare const results: [PromiseFulfilledResult<string>, PromiseRejectedResult]; const values = results.map(result => result.value);'),
	],
});

test.snapshot({
	valid: [
		'(await Promise.allSettled(promises)).filter(result => result.status === `fulfilled`).map(result => result.value);',
		'(await Promise.allSettled(promises)).filter(result => result.status !== `rejected`).map(result => result.value);',
		'(await Promise.allSettled(promises)).map(result => result.status === `ful\\u{66}illed` ? result.value : undefined);',
		'(await Promise.allSettled(promises)).map(result => { if (result.status === `rejected`) { return; } return result.value; });',
		'Promise.allSettled(promises).then(results => results.filter(result => result.status === `fulfilled`).map(result => result.value));',
		{code: '(results as PromiseSettledResult<string>[]).map(result => result.status === `fulfilled` ? result.value : undefined);', languageOptions: {parser: parsers.typescript}},
	],
	invalid: [
		'(await Promise.allSettled(promises)).filter(result => result.status === `rejected`).map(result => result.value);',
		'(await Promise.allSettled(promises)).filter(result => result.status === `ful${name}`).map(result => result.value);', // eslint-disable-line no-template-curly-in-string
		'(await Promise.allSettled(promises)).filter(result => result.status === tag`fulfilled`).map(result => result.value);',
	],
});
