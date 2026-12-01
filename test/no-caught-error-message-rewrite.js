import {getTester, parsers} from './utils/test.js';

const {test} = getTester(import.meta);

test.snapshot({
	valid: [
		'try { work(); } catch (error) { throw error; }',
		'try { work(); } catch (error) { throw new Error("context", {cause: error}); }',
		'try { work(); } catch (error) { error.message = "context"; log(error); }',
		'try { work(); } catch (error) { error.code = "ERR_WORK"; throw error; }',
		'try { work(); } catch (error) { error[key] = "context"; throw error; }',
		'const field = "code"; const key = field; try { work(); } catch (error) { const field = "message"; error[key] = "context"; throw error; }',
		'const fields = {name: "message"}; const alias = fields; alias.name = "code"; const key = fields.name; try { work(); } catch (error) { error[key] = "context"; throw error; }',
		'try { work(); } catch (error) { Object.assign(error, {message: "context"}); throw error; }',
		'try { work(); } catch (error) { error.message = "context"; throw otherError; }',
		'try { work(); } catch (error) { const alias = error; alias.message = "context"; throw alias; }',
		'try { work(); } catch ({error}) { error.message = "context"; throw error; }',
		'try { work(); } catch { error.message = "context"; throw error; }',
		'try { work(); } catch (error) { { const error = new Error("other"); error.message = "context"; throw error; } }',
		'try { work(); } catch (error) { error = new Error("other"); error.message = "context"; throw error; }',
		'try { work(); } catch (error) { var error = replacement; error.message = "context"; throw error; }',
		'try { work(); } catch (error) { error.message = (error = replacement).message; throw error; }',
		'try { work(); } catch (error) { for (error of replacements) {} error.message = "context"; throw error; }',
		'try { work(); } catch (error) { runLater(() => { error.message = "context"; throw error; }); }',
		'try { work(); } catch (error) { class Wrapper { static { error.message = "context"; throw error; } } }',
		'promise.catch(error => { error.message = "context"; throw error; });',
		'try { work(); } catch (error) { switch (kind) { case 0: error.message = "context"; case 1: throw error; } }',
		'try { work(); } catch (error) { if (error instanceof Error) { error.message = "context"; } throw error; }',
		'function run() { try { work(); } catch (error) { error.message = "context"; return; throw error; } }',
		'try { work(); } catch (error) { error.message = "context"; throw replacement; throw error; }',
		'try { work(); } catch (error) { switch (kind) { case 0: error.message = "context"; break; throw error; } }',
		'try { work(); } catch (error) { for (const item of items) { error.message = item; continue; throw error; } }',
		{
			code: 'try { work(); } catch (error) { ((error!) as Error) = replacement; (error as Error).message = "context"; throw error; }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'try { work(); } catch (error) { (error satisfies unknown) = replacement; (error as Error).message = "context"; throw error; }',
			languageOptions: {parser: parsers.typescript},
		},
	],
	invalid: [
		'try { work(); } catch (error) { error.message = "context"; throw error; }',
		'try { work(); } catch (failure) { (failure)["message"] += " context"; /* Keep this context. */ throw (failure); }',
		'try { work(); } catch (error) { error[`message`] ||= "context"; throw error; }',
		'try { work(); } catch (failure) { if (failure instanceof Error) { failure.message = "context"; throw failure; } }',
		'try { work(); } catch (error) { switch (kind) { case 0: error.message = "context"; throw error; } }',
		{
			code: 'try { work(); } catch (error) { (error as Error).message = "context"; throw error!; }',
			languageOptions: {parser: parsers.typescript},
		},
		{
			code: 'try { work(); } catch (failure) { type failure = Error; (failure as failure).message = "context"; throw failure; }',
			languageOptions: {parser: parsers.typescript},
		},
		'try { work(); } catch (error) { error.message = "Loading failed: " + error.message; throw error; }',
		'try { work(); } catch (error) { error["mes" + "sage"] = "context"; throw error; }',
		'class Wrapper { static { try { work(); } catch (error) { error.message = "context"; throw error; } } }',
		{
			code: 'try { work(); } catch (error) { if (error instanceof Error) { error["message" as const] = "context"; throw error; } }',
			languageOptions: {parser: parsers.typescript},
		},
		'try { work(); } catch (error) { error.message = "context"; if (!error.code) { error.code = "ERR_WORK"; } throw error; }',
		'try { work(); } catch (error) { error.message = "context"; log(error); throw error; }',
		'try { work(); } catch (error) { error.message = "first"; log(error); error.message += " context"; log(error); throw error; throw error; }',
	],
});
