import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import url from 'node:url';
import test from 'node:test';
import {Linter} from 'eslint';
import css from '@eslint/css';
import json from '@eslint/json';
import markdown from '@eslint/markdown';
import htmlEslintPlugin from '@html-eslint/eslint-plugin';
import toml from 'eslint-plugin-toml';
import yml from 'eslint-plugin-yml';
import unicorn from '../index.js';
import {getTester, languages} from './utils/test.js';

const {test: ruleTest} = getTester(import.meta);

const expiredTodoError = (expirationDate, message) => ({
	message: `Past due date: ${expirationDate}. ${message}`,
});

const avoidMultipleDatesError = (expirationDates, message) => ({
	message: `Avoid using multiple expiration dates: ${expirationDates}. ${message}`,
});

const havePackageError = (package_, message) => ({
	message: `Due since ${package_} was installed. ${message}`,
});

const dontHavePackageError = (package_, message) => ({
	message: `Due since ${package_} was removed. ${message}`,
});

const versionMatchesError = (comparison, message) => ({
	message: `Due since package version matched: ${comparison}. ${message}`,
});

const peerVersionMatchesError = (comparison, message) => ({
	message: `Due since peer dependency version matched: ${comparison}. ${message}`,
});

const unsupportedCatalogProtocolError = (dependencyType, package_, message) => ({
	message: `Cannot check ${dependencyType} version because ${package_} uses the unsupported \`catalog:\` protocol. ${message}`,
});

const engineMatchesError = (comparison, message) => ({
	message: `Due since Node.js version matched: ${comparison}. ${message}`,
});

const reachedPackageVersionError = (version, message) => ({
	message: `Past due package version: ${version}. ${message}`,
});

const avoidMultiplePackageVersionsError = (versions, message) => ({
	message: `Avoid using multiple package versions: ${versions}. ${message}`,
});

const removeWhitespaceError = (argument, message) => ({
	message: `Avoid using whitespace on TODO argument. On '${argument}' use '${argument.replaceAll(' ', '')}'. ${message}`,
});

const missingAtSymbolError = (bad, good, message) => ({
	message: `Missing '@' on TODO argument. On '${bad}' use '${good}'. ${message}`,
});

const noWarningCommentError = comment => ({
	message: `Unexpected 'todo': '${comment}'.`,
});

ruleTest({
	valid: [
		'// TODO [2200-12-12]: Too long... Can you feel it?',
		'// FIXME [2200-12-12]: Too long... Can you feel it?',
		'// XXX [2200-12-12]: Too long... Can you feel it?',
		'// TODO (lubien) [2200-12-12]: Too long... Can you feel it?',
		'// FIXME [2200-12-12] (lubien): Too long... Can you feel it?',
		{
			code: '// Expire Condition [2200-12-12]: new term name',
			options: [{terms: ['Expire Condition']}],
		},
		'// Expire Condition [2000-01-01]: new term name',
		'// TODO [>2000]: We sure didn\'t past this version',
		// Partial versions should use semver range semantics (#1132)
		// `>1` means `>=2.0.0`, not `>1.0.0`; `>1000` means `>=1001.0.0`, not `>1000.0.0`
		'// TODO [>1000]: partial version with > should use semver range semantics',
		'// TODO [find-up-simple@>1]: find-up-simple is 1.0.1 so >1 should not trigger',
		// Keep these synced with this package.json: engines.node >=22 and
		// peerDependencies.eslint >=10.
		'// TODO [engine:node@>22]: node engine is 22.x so >22 should not trigger',
		'// TODO [peer:eslint@>=11]: peer eslint floor is 10.x so >=11 should not trigger',
		'// TODO [peer:eslint@>10]: `>10` means `>=11.0.0`, so the 10.x floor should not trigger',
		'// TODO [peer:does-not-exist@>=1]: a peer dependency we don\'t declare never triggers',
		'// TODO [peer:find-up-simple@>=1]: `find-up-simple` is a dependency but not a peer dependency, so `peer:` never triggers',
		'// TODO [-find-up-simple]: We actually use this.',
		'// TODO [+popura]: I think we won\'t need a broken package.',
		// A dependency name that contains a date must not be misclassified as a date
		{
			code: '// TODO [+popura-2000-01-01]: A broken package with a date-like name.',
			options: [{checkDates: true}],
		},
		'// TODO [semver@>1000]: Welp hopefully we won\'t get at that.',
		'// TODO [semver@>=1000]: Welp hopefully we won\'t get at that.',
		'// TODO [@lubien/fixture-beta-package@>=1.0.0]: we are using a pre-release',
		'// TODO [@lubien/fixture-beta-package@>=1.0.0-gamma.1]: beta comes first from gamma',
		'// TODO [@lubien/fixture-beta-package@>=1.0.0-beta.2]: we are in beta.1',
		'// TODO [2200-12-12, -find-up-simple]: Combo',
		'// TODO [2200-12-12, -find-up-simple, +popura]: Combo',
		'// TODO [2200-12-12, -find-up-simple, +popura, semver@>=1000]: Combo',
		'// TODO [engine:node@>=100]: When we start supporting only >= 10',
		'// TODO [2000-01-01]: Expired dates are ignored by default',
		`// TODO [2200-12-12]: Multiple
		// TODO [2200-12-12]: Lines`,
		`/*
		  * TODO [2200-12-12]: Yet
		  * TODO [engine:node@>=100]: Another
		  * TODO [+popura]: Way
		  */`,
		{
			code: '// TODO',
		},
		{
			code: '// TODO [invalid]',
		},
		{
			code: '// TODO [] might have [some] that [try [to trick] me]',
		},
		{
			code: '// TODO [but [it will]] [fallback] [[[ to the default ]]] rule [[',
		},
		{
			code: '// TODO ISSUE-123 fix later',
			options: [{allowWarningComments: false, ignore: [String.raw`ISSUE-\d+`]}],
		},
		{
			code: '// TODO [ISSUE-123] fix later',
			options: [{allowWarningComments: false, ignore: [String.raw`ISSUE-\d+`]}],
		},
		{
			code: '// TODO [1999-01-01, ISSUE-123] fix later',
			options: [{allowWarningComments: false, ignore: [String.raw`ISSUE-\d+`]}],
		},
		{
			code: '// TODO [Issue-123] fix later',
			options: [{allowWarningComments: false, ignore: [/issue-\d+/i]}],
		},
		{
			// A `g` flag makes `RegExp#test()` stateful, every comment must still be ignored
			code: '// TODO: a\n// TODO: b\n// TODO: c',
			options: [{allowWarningComments: false, ignore: [/TODO/gu]}],
		},
		{
			code: '// TODO [2001-01-01]: quite old',
			options: [{date: '2000-01-01'}],
		},
		{
			code: '// TODO [2000-01-01]: too old but ignored in all environments',
			options: [{checkDates: false, checkDatesOnPullRequests: true}],
		},
		{
			code: `// eslint-disable-next-line rule-to-test/expiring-todo-comments
				   // TODO without a date`,
			options: [{allowWarningComments: false}],
		},
		{
			code: `/* eslint-disable rule-to-test/expiring-todo-comments */
				   // TODO without a date
				   // fixme [2000-01-01]: too old'
				   /* eslint-enable rule-to-test/expiring-todo-comments */`,
			options: [{allowWarningComments: false}],
		},
		{
			// Not due in any environment, whether or not it is a pull request
			code: '// TODO [3000-01-01]: not due yet',
			options: [{checkDates: true}],
		},
	],
	invalid: [
		{
			code: '// TODO [2000-01-01]: too old',
			errors: [expiredTodoError('2000-01-01', 'too old')],
			options: [{checkDates: true, checkDatesOnPullRequests: true}],
		},
		{
			code: `/*
			* TODO [2000-01-01]: Yet
			* TODO [2000-01-01]: Another
			* TODO [2000-01-01] Way
			*/`,
			errors: [
				expiredTodoError('2000-01-01', 'Yet'),
				expiredTodoError('2000-01-01', 'Another'),
				expiredTodoError('2000-01-01', 'Way'),
			],
			options: [{checkDates: true, checkDatesOnPullRequests: true}],
		},
		{
			code: `/*
			* TODO [2000-01-01]: Invalid
			* TODO [2200-01-01]: Valid
			* TODO [2000-01-01]: Invalid
			*/`,
			errors: [
				expiredTodoError('2000-01-01', 'Invalid'),
				expiredTodoError('2000-01-01', 'Invalid'),
			],
			options: [{checkDates: true, checkDatesOnPullRequests: true}],
		},
		{
			code: `/*
			* Something here
			* TODO [engine:node@>=8]: Invalid
			* Also something here
			*/`,
			errors: [
				engineMatchesError('node>=8', 'Invalid'),
			],
		},
		{
			code: '// fixme [2000-01-01]: too old',
			errors: [expiredTodoError('2000-01-01', 'too old')],
			options: [{checkDates: true, checkDatesOnPullRequests: true}],
		},
		{
			code: '// xxx [2000-01-01]: too old',
			errors: [expiredTodoError('2000-01-01', 'too old')],
			options: [{checkDates: true, checkDatesOnPullRequests: true}],
		},
		{
			code: '// ToDo [2000-01-01]: too old',
			errors: [expiredTodoError('2000-01-01', 'too old')],
			options: [{checkDates: true, checkDatesOnPullRequests: true}],
		},
		{
			code: '// fIxME [2000-01-01]: too old',
			errors: [expiredTodoError('2000-01-01', 'too old')],
			options: [{checkDates: true, checkDatesOnPullRequests: true}],
		},
		{
			code: '// Todoist [2000-01-01]: too old',
			errors: [expiredTodoError('2000-01-01', 'too old')],
			options: [{checkDates: true, checkDatesOnPullRequests: true, terms: ['Todoist']}],
		},
		{
			code: '// Expire Condition [2000-01-01]: too old',
			errors: [expiredTodoError('2000-01-01', 'too old')],
			options: [{checkDates: true, checkDatesOnPullRequests: true, terms: ['Expire Condition']}],
		},
		{
			code: '// XxX [2000-01-01]: too old',
			errors: [expiredTodoError('2000-01-01', 'too old')],
			options: [{checkDates: true, checkDatesOnPullRequests: true}],
		},
		{
			code: '// TODO [2200-12-12, 2200-12-12]: Multiple dates',
			errors: [avoidMultipleDatesError('2200-12-12, 2200-12-12', 'Multiple dates')],
		},
		{
			code: '// TODO [2200-12-12, 2200-12-12]: Multiple dates are still invalid',
			errors: [avoidMultipleDatesError('2200-12-12, 2200-12-12', 'Multiple dates are still invalid')],
			options: [{checkDates: false}],
		},
		{
			code: '// TODO [>1]: if your package.json version is >1',
			errors: [reachedPackageVersionError('>1', 'if your package.json version is >1')],
		},
		{
			code: '// TODO [>1, >2]: multiple package versions',
			errors: [avoidMultiplePackageVersionsError('>1, >2', 'multiple package versions')],
		},
		{
			code: '// TODO [>=1]: if your package.json version is >=1',
			errors: [reachedPackageVersionError('>=1', 'if your package.json version is >=1')],
		},
		{
			code: '// TODO [+find-up-simple]: when you install `find-up-simple`',
			errors: [havePackageError('find-up-simple', 'when you install `find-up-simple`')],
		},
		{
			code: '// TODO [-popura]: when you uninstall `popura`',
			errors: [dontHavePackageError('popura', 'when you uninstall `popura`')],
		},
		{
			code: '// TODO [find-up-simple@>=1]: when `find-up-simple` version is >= 1',
			errors: [versionMatchesError('find-up-simple >= 1', 'when `find-up-simple` version is >= 1')],
		},
		{
			code: '// TODO [engine:node@>=8]: when support is for node >= 8',
			errors: [engineMatchesError('node>=8', 'when support is for node >= 8')],
		},
		{
			code: '// TODO [peer:eslint@>=9]: when the peer eslint floor reaches >= 9',
			errors: [peerVersionMatchesError('eslint >= 9', 'when the peer eslint floor reaches >= 9')],
		},
		{
			code: '// TODO [peer:eslint@>8]: when the peer eslint floor reaches > 8',
			errors: [peerVersionMatchesError('eslint > 8', 'when the peer eslint floor reaches > 8')],
		},
		{
			code: '// TODO [find-up-simple@>0.2.0]: when `find-up-simple` version is > 0.2.0',
			errors: [versionMatchesError('find-up-simple > 0.2.0', 'when `find-up-simple` version is > 0.2.0')],
		},
		{
			code: '// TODO [@lubien/fixture-beta-package@>=1.0.0-alfa.1]: when `@lubien/fixture-beta-package` version is >= 1.0.0-alfa.1',
			errors: [versionMatchesError('@lubien/fixture-beta-package >= 1.0.0-alfa.1', 'when `@lubien/fixture-beta-package` version is >= 1.0.0-alfa.1')],
		},
		{
			code: '// TODO [@lubien/fixture-beta-package@>=1.0.0-beta.1]: when `@lubien/fixture-beta-package` version is >= 1.0.0-beta.1',
			errors: [versionMatchesError('@lubien/fixture-beta-package >= 1.0.0-beta.1', 'when `@lubien/fixture-beta-package` version is >= 1.0.0-beta.1')],
		},
		{
			code: '// TODO [@lubien/fixture-beta-package@>=1.0.0-beta.0]: when `@lubien/fixture-beta-package` version is >= 1.0.0-beta.0',
			errors: [versionMatchesError('@lubien/fixture-beta-package >= 1.0.0-beta.0', 'when `@lubien/fixture-beta-package` version is >= 1.0.0-beta.0')],
		},
		{
			code: '// TODO [@lubien/fixture-beta-package@>0.9]: when `@lubien/fixture-beta-package` prerelease version is > 0.9',
			errors: [versionMatchesError('@lubien/fixture-beta-package > 0.9', 'when `@lubien/fixture-beta-package` prerelease version is > 0.9')],
		},
		{
			code: '// TODO [semver>1]: Missing @.',
			errors: [missingAtSymbolError('semver>1', 'semver@>1', 'Missing @.')],
		},
		{
			code: '// TODO [> 1]: Remove whitespace when it can fix.',
			errors: [removeWhitespaceError('> 1', 'Remove whitespace when it can fix.')],
		},
		{
			code: '// TODO [semver@> 1]: Remove whitespace when it can fix.',
			errors: [removeWhitespaceError('semver@> 1', 'Remove whitespace when it can fix.')],
		},
		{
			code: '// TODO [semver @>1]: Remove whitespace when it can fix.',
			errors: [removeWhitespaceError('semver @>1', 'Remove whitespace when it can fix.')],
		},
		{
			code: '// TODO [semver@>= 1]: Remove whitespace when it can fix.',
			errors: [removeWhitespaceError('semver@>= 1', 'Remove whitespace when it can fix.')],
		},
		{
			code: '// TODO [semver @>=1]: Remove whitespace when it can fix.',
			errors: [removeWhitespaceError('semver @>=1', 'Remove whitespace when it can fix.')],
		},
		{
			code: '// TODO [engine:node @>=1]: Remove whitespace when it can fix.',
			errors: [removeWhitespaceError('engine:node @>=1', 'Remove whitespace when it can fix.')],
		},
		{
			code: '// TODO [engine:node@>= 1]: Remove whitespace when it can fix.',
			errors: [removeWhitespaceError('engine:node@>= 1', 'Remove whitespace when it can fix.')],
		},
		{
			code: '// TODO',
			errors: [noWarningCommentError('TODO')],
			options: [{allowWarningComments: false}],
		},
		{
			code: '// TODO []',
			errors: [noWarningCommentError('TODO []')],
			options: [{allowWarningComments: false}],
		},
		{
			code: '// TODO [no meaning at all]',
			errors: [noWarningCommentError('TODO [no meaning at all]')],
			options: [{allowWarningComments: false}],
		},
		{
			code: '// TODO [] might have [some] that [try [to trick] me]',
			errors: [noWarningCommentError('TODO [] might have [some] that [try [to...')],
			options: [{allowWarningComments: false}],
		},
		{
			code: '// TODO [but [it will]] [fallback] [[[ to the default ]]] rule [[[',
			errors: [noWarningCommentError('TODO [but [it will]] [fallback] [[[ to...')],
			options: [{allowWarningComments: false}],
		},
		{
			code: '// TODO [engine:npm@>=10000]: Unsupported engine',
			errors: [noWarningCommentError('TODO [engine:npm@>=10000]: Unsupported...')],
			options: [{allowWarningComments: false}],
		},
		{
			code: '// TODO [engine:somethingrandom@>=10000]: Unsupported engine',
			errors: [noWarningCommentError('TODO [engine:somethingrandom@>=10000]:...')],
			options: [{allowWarningComments: false}],
		},
		{
			code: '// TODO [2000-01-01, >1]: Combine date with package version',
			errors: [
				expiredTodoError('2000-01-01', 'Combine date with package version'),
				reachedPackageVersionError('>1', 'Combine date with package version'),
			],
			options: [{checkDates: true, checkDatesOnPullRequests: true}],
		},
		{
			code: '// TODO [2200-12-12, >1, 2200-12-12, >2]: Multiple dates and package versions',
			errors: [
				avoidMultipleDatesError('2200-12-12, 2200-12-12', 'Multiple dates and package versions'),
				avoidMultiplePackageVersionsError('>1, >2', 'Multiple dates and package versions'),
			],
		},
		{
			code: '// TODO [-popura, find-up-simple@>=1]: Combine not having a package with version match',
			errors: [
				dontHavePackageError('popura', 'Combine not having a package with version match'),
				versionMatchesError('find-up-simple >= 1', 'Combine not having a package with version match'),
			],
		},
		{
			code: '// TODO [+find-up-simple, -popura]: Combine presence/absence of packages',
			errors: [
				havePackageError('find-up-simple', 'Combine presence/absence of packages'),
				dontHavePackageError('popura', 'Combine presence/absence of packages'),
			],
		},
		{
			code: '// Expire Condition [2000-01-01, semver>1]: Expired TODO and missing symbol',
			errors: [
				expiredTodoError('2000-01-01', 'Expired TODO and missing symbol'),
				missingAtSymbolError('semver>1', 'semver@>1', 'Expired TODO and missing symbol'),
			],
			options: [{checkDates: true, checkDatesOnPullRequests: true, terms: ['Expire Condition']}],
		},
		{
			code: '// TODO [semver @>=1, -popura]: Package uninstalled and whitespace error',
			errors: [
				dontHavePackageError('popura', 'Package uninstalled and whitespace error'),
				removeWhitespaceError('semver @>=1', 'Package uninstalled and whitespace error'),
			],
		},
		{
			code: '// HUGETODO [semver @>=1, engine:node@>=8, 2000-01-01, -popura, >1, +find-up-simple, find-up-simple@>=1, peer:eslint@>=9]: Big mix',
			errors: [
				expiredTodoError('2000-01-01', 'Big mix'),
				reachedPackageVersionError('>1', 'Big mix'),
				dontHavePackageError('popura', 'Big mix'),
				havePackageError('find-up-simple', 'Big mix'),
				versionMatchesError('find-up-simple >= 1', 'Big mix'),
				peerVersionMatchesError('eslint >= 9', 'Big mix'),
				engineMatchesError('node>=8', 'Big mix'),
				removeWhitespaceError('semver @>=1', 'Big mix'),
			],
			options: [{checkDates: true, checkDatesOnPullRequests: true, terms: ['HUGETODO']}],
		},
		{
			code: '// TODO [ISSUE-123] fix later',
			options: [{allowWarningComments: false, ignore: []}],
			errors: [
				noWarningCommentError('TODO [ISSUE-123] fix later'),
			],
		},
		{
			code: `
			// TODO fix later
			// TODO ISSUE-123 fix later
			`,
			options: [{allowWarningComments: false, ignore: [/issue-\d+/i]}],
			errors: [
				noWarningCommentError('TODO fix later'),
			],
		},
		{
			code: `/*
			TODO Invalid
			TODO ISSUE-123 Valid
			*/`,
			options: [{allowWarningComments: false, ignore: [/issue-\d+/i]}],
			errors: [
				noWarningCommentError('TODO Invalid'),
			],
		},
		{
			code: '// TODO [2999-12-01]: Y3K bug',
			options: [{date: '3000-01-01', checkDates: true, checkDatesOnPullRequests: true}],
			errors: [expiredTodoError('2999-12-01', 'Y3K bug')],
		},
	],
});

test('supports JSONC comments with @eslint/json', t => {
	const linter = new Linter({configType: 'flat'});
	const messages = linter.verify(`
		// TODO [2000-01-01]: Drop
		// TODO: Update config
		{"key": "value"}
	`, {
		files: ['**/*.jsonc'],
		language: 'json/jsonc',
		plugins: {
			json,
			unicorn,
		},
		rules: {
			'unicorn/expiring-todo-comments': [
				'error',
				{
					date: '2026-05-29',
					checkDates: true,
					checkDatesOnPullRequests: true,
					allowWarningComments: false,
				},
			],
		},
	}, {
		filename: 'fixture.jsonc',
	});

	t.assert.deepStrictEqual(
		messages.map(({message, ruleId}) => ({message, ruleId})),
		[
			{
				message: 'Past due date: 2000-01-01. Drop',
				ruleId: 'unicorn/expiring-todo-comments',
			},
			{
				message: 'Unexpected \'todo\': \'TODO: Update config\'.',
				ruleId: 'unicorn/expiring-todo-comments',
			},
		],
	);
});

test('reports unsupported catalog protocol for dependency version conditions', t => {
	const temporaryDirectoryUrl = new URL('../.ai-temporary/expiring-todo-comments/', import.meta.url);
	const fixtureDirectoryUrl = new URL('catalog-package/', temporaryDirectoryUrl);

	fs.mkdirSync(fixtureDirectoryUrl, {recursive: true});
	fs.writeFileSync(new URL('package.json', fixtureDirectoryUrl), `${JSON.stringify({
		name: 'catalog-package',
		dependencies: {
			eslint: 'catalog:',
		},
		devDependencies: {
			prettier: 'catalog:',
		},
		peerDependencies: {
			eslint: 'catalog:peer',
		},
	}, undefined, '\t')}\n`);
	t.after(() => {
		fs.rmSync(temporaryDirectoryUrl, {
			recursive: true,
			force: true,
		});
	});

	const linter = new Linter({configType: 'flat'});
	const messages = linter.verify(`
		// TODO [eslint@>9]: Drop fallback.
		// TODO [prettier@>3]: Drop dev fallback.
		// TODO [peer:eslint@>9]: Drop peer fallback.
		// TODO [+eslint]: Presence checks still work.
	`, {
		plugins: {
			unicorn,
		},
		rules: {
			'unicorn/expiring-todo-comments': 'error',
		},
	}, {
		filename: url.fileURLToPath(new URL('index.js', fixtureDirectoryUrl)),
	});

	t.assert.deepStrictEqual(
		messages.map(({message, ruleId}) => ({message, ruleId})),
		[
			{
				message: unsupportedCatalogProtocolError('dependency', 'eslint', 'Drop fallback.').message,
				ruleId: 'unicorn/expiring-todo-comments',
			},
			{
				message: unsupportedCatalogProtocolError('dependency', 'prettier', 'Drop dev fallback.').message,
				ruleId: 'unicorn/expiring-todo-comments',
			},
			{
				message: unsupportedCatalogProtocolError('peer dependency', 'eslint', 'Drop peer fallback.').message,
				ruleId: 'unicorn/expiring-todo-comments',
			},
			{
				message: havePackageError('eslint', 'Presence checks still work.').message,
				ruleId: 'unicorn/expiring-todo-comments',
			},
		],
	);
});

test('ignores peer dependency ranges that are not semver ranges', t => {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'unicorn-expiring-todo-comments-workspace-'));
	t.after(() => {
		fs.rmSync(directory, {recursive: true, force: true});
	});

	fs.writeFileSync(path.join(directory, 'package.json'), `${JSON.stringify({
		name: 'workspace-package',
		peerDependencies: {
			eslint: 'workspace:*',
		},
	}, undefined, '\t')}\n`);

	const linter = new Linter({configType: 'flat', cwd: directory});
	const messages = linter.verify('// TODO [peer:eslint@>=0]: Drop peer fallback.', {
		plugins: {
			unicorn,
		},
		rules: {
			'unicorn/expiring-todo-comments': 'error',
		},
	}, {
		filename: path.join(directory, 'index.js'),
	});

	t.assert.deepStrictEqual(messages, []);
});

test('works without a package.json', t => {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'unicorn-expiring-todo-comments-without-package-'));
	t.after(() => {
		fs.rmSync(directory, {recursive: true, force: true});
	});

	const linter = new Linter({configType: 'flat', cwd: directory});
	const messages = linter.verify('// TODO [peer:eslint@>=0]: Drop peer fallback.\n// TODO [>=0]: Drop fallback.\n// TODO [-not-installed]: Drop removed dependency fallback.', {
		plugins: {
			unicorn,
		},
		rules: {
			'unicorn/expiring-todo-comments': 'error',
		},
	}, {
		filename: path.join(directory, 'index.js'),
	});

	t.assert.deepStrictEqual(messages.map(({message}) => message), []);
});

test('ignores JSONC eslint directive comments with @eslint/json', t => {
	const linter = new Linter({configType: 'flat'});
	const messages = linter.verify(`
		// eslint-disable-next-line unicorn/expiring-todo-comments -- TODO reason
		// TODO: Update config
		{"key": "value"}
	`, {
		files: ['**/*.jsonc'],
		language: 'json/jsonc',
		plugins: {
			json,
			unicorn,
		},
		rules: {
			'unicorn/expiring-todo-comments': [
				'error',
				{
					allowWarningComments: false,
				},
			],
		},
	}, {
		filename: 'fixture.jsonc',
	});

	t.assert.deepStrictEqual(messages, []);
});

test('preserves the full TODO message in a JSONC block comment with CRLF', t => {
	const linter = new Linter({configType: 'flat'});
	const messages = linter.verify('/*\r\nTODO [2000-01-01]: Drop*/\r\n{"key": "value"}', {
		files: ['**/*.jsonc'],
		language: 'json/jsonc',
		plugins: {
			json,
			unicorn,
		},
		rules: {
			'unicorn/expiring-todo-comments': [
				'error',
				{
					date: '2026-05-29',
					checkDates: true,
					checkDatesOnPullRequests: true,
					allowWarningComments: false,
				},
			],
		},
	}, {
		filename: 'fixture.jsonc',
	});

	t.assert.deepStrictEqual(
		messages.map(({message, ruleId}) => ({message, ruleId})),
		[
			{
				message: 'Past due date: 2000-01-01. Drop',
				ruleId: 'unicorn/expiring-todo-comments',
			},
		],
	);
});

test('supports HTML comments with @html-eslint', t => {
	const linter = new Linter({configType: 'flat'});
	const messages = linter.verify(
		'<!-- TODO [2000-01-01]:\rDrop -->\n\n<!-- TODO: Update markup -->\n<div></div>',
		{
			files: ['**/*.html'],
			language: 'html/html',
			plugins: {
				html: htmlEslintPlugin,
				unicorn,
			},
			rules: {
				'unicorn/expiring-todo-comments': [
					'error',
					{
						date: '2026-05-29',
						checkDates: true,
						checkDatesOnPullRequests: true,
						allowWarningComments: false,
					},
				],
			},
		},
		{filename: 'fixture.html'},
	);

	t.assert.deepStrictEqual(
		messages.map(({message, ruleId}) => ({message, ruleId})),
		[
			{
				message: 'Past due date: 2000-01-01. Drop',
				ruleId: 'unicorn/expiring-todo-comments',
			},
			{
				message: 'Unexpected \'todo\': \'TODO: Update markup\'.',
				ruleId: 'unicorn/expiring-todo-comments',
			},
		],
	);
});

test('supports Markdown HTML comments with @eslint/markdown', t => {
	const linter = new Linter({configType: 'flat'});
	const messages = linter.verify(
		'<!-- TODO [2000-01-01]: Drop -->\n\n<!-- TODO: Update docs -->\n\n# Hello',
		{
			files: ['**/*.md'],
			language: 'markdown/commonmark',
			plugins: {
				markdown,
				unicorn,
			},
			rules: {
				'unicorn/expiring-todo-comments': [
					'error',
					{
						date: '2026-05-29',
						checkDates: true,
						checkDatesOnPullRequests: true,
						allowWarningComments: false,
					},
				],
			},
		},
		{filename: 'fixture.md'},
	);

	t.assert.deepStrictEqual(
		messages.map(({message, ruleId}) => ({message, ruleId})),
		[
			{
				message: 'Past due date: 2000-01-01. Drop',
				ruleId: 'unicorn/expiring-todo-comments',
			},
			{
				message: 'Unexpected \'todo\': \'TODO: Update docs\'.',
				ruleId: 'unicorn/expiring-todo-comments',
			},
		],
	);
});

// Lint Markdown source and return the simplified messages for the expiring-todo-comments rule.
function lintMarkdown(code, filename = 'fixture.md', language = 'markdown/commonmark') {
	const linter = new Linter({configType: 'flat'});
	const messages = linter.verify(
		code,
		{
			files: [filename],
			language,
			plugins: {
				markdown,
				unicorn,
			},
			rules: {
				'unicorn/expiring-todo-comments': [
					'error',
					{
						date: '2026-05-29',
						checkDates: true,
						checkDatesOnPullRequests: true,
						allowWarningComments: false,
					},
				],
			},
		},
		{filename},
	);

	return messages.map(({message, ruleId}) => ({message, ruleId}));
}

for (const language of ['markdown/commonmark', 'markdown/gfm']) {
	test(`supports ${language} independently of the file extension`, t => {
		t.assert.deepStrictEqual(lintMarkdown('<!-- TODO [2000-01-01]: Update -->', 'fixture.txt', language), [{
			message: 'Past due date: 2000-01-01. Update',
			ruleId: 'unicorn/expiring-todo-comments',
		}]);
	});
}

test('ignores HTML comments inside Markdown fenced code blocks', t => {
	t.assert.deepStrictEqual(
		lintMarkdown('```html\n<!-- TODO [2000-01-01]: Inside fence -->\n```\n\n<!-- TODO [2000-01-01]: Outside fence -->'),
		[
			{
				message: 'Past due date: 2000-01-01. Outside fence',
				ruleId: 'unicorn/expiring-todo-comments',
			},
		],
	);
});

test('ignores HTML comments inside Markdown tilde fenced code blocks', t => {
	t.assert.deepStrictEqual(
		lintMarkdown('~~~\n<!-- TODO [2000-01-01]: Inside fence -->\n~~~\n\n<!-- TODO [2000-01-01]: Outside fence -->'),
		[
			{
				message: 'Past due date: 2000-01-01. Outside fence',
				ruleId: 'unicorn/expiring-todo-comments',
			},
		],
	);
});

test('ignores HTML comments inside Markdown code', t => {
	t.assert.deepStrictEqual(
		lintMarkdown('`<!-- TODO [2000-01-01]: Inline code -->`\n\n    <!-- TODO [2000-01-01]: Indented code -->\n\n<!-- TODO [2000-01-01]: Outside code -->'),
		[
			{
				message: 'Past due date: 2000-01-01. Outside code',
				ruleId: 'unicorn/expiring-todo-comments',
			},
		],
	);
});

test('reports every TODO line inside a multi-line Markdown HTML comment', t => {
	t.assert.deepStrictEqual(
		lintMarkdown('<!--\nTODO [2000-01-01]: First\nTODO [2000-01-01]: Second\n-->'),
		[
			{
				message: 'Past due date: 2000-01-01. First',
				ruleId: 'unicorn/expiring-todo-comments',
			},
			{
				message: 'Past due date: 2000-01-01. Second',
				ruleId: 'unicorn/expiring-todo-comments',
			},
		],
	);
});

test('handles an unterminated Markdown HTML comment without truncating its text', t => {
	t.assert.deepStrictEqual(
		lintMarkdown('<!-- TODO [2000-01-01]: Unterminated'),
		[
			{
				message: 'Past due date: 2000-01-01. Unterminated',
				ruleId: 'unicorn/expiring-todo-comments',
			},
		],
	);
});

test('matches ignore patterns against the logical Markdown comment text', t => {
	const linter = new Linter({configType: 'flat'});
	const messages = linter.verify('> <!--\n> TODO: Ignore this.\n> -->\n\n<!-- FIXME: Keep this. -->', {
		files: ['fixture.md'],
		language: 'markdown/commonmark',
		plugins: {markdown, unicorn},
		rules: {'unicorn/expiring-todo-comments': ['error', {allowWarningComments: false, ignore: [/^TODO:/u]}]},
	}, {filename: 'fixture.md'});
	t.assert.deepStrictEqual(messages.map(({message}) => message), ['Unexpected \'fixme\': \'FIXME: Keep this.\'.']);
});

test('supports CSS comments with @eslint/css', t => {
	const linter = new Linter({configType: 'flat'});
	const messages = linter.verify(`
		/* TODO [2000-01-01]: Drop */
		/* TODO: Add styles */
		.outdated { color: hotpink; }
	`, {
		files: ['**/*.css'],
		language: 'css/css',
		plugins: {
			css,
			unicorn,
		},
		rules: {
			'unicorn/expiring-todo-comments': [
				'error',
				{
					date: '2026-05-29',
					checkDates: true,
					checkDatesOnPullRequests: true,
					allowWarningComments: false,
				},
			],
		},
	}, {
		filename: 'fixture.css',
	});

	t.assert.deepStrictEqual(
		messages.map(({message, ruleId}) => ({message, ruleId})),
		[
			{
				message: 'Past due date: 2000-01-01. Drop',
				ruleId: 'unicorn/expiring-todo-comments',
			},
			{
				message: 'Unexpected \'todo\': \'TODO: Add styles\'.',
				ruleId: 'unicorn/expiring-todo-comments',
			},
		],
	);
});

test('supports YAML comments with eslint-plugin-yml', t => {
	const linter = new Linter({configType: 'flat'});
	const messages = linter.verify('key: value # TODO [2000-01-01]: Drop\n# TODO: Update config', {
		files: ['**/*.yml'],
		language: 'yml/yaml',
		plugins: {
			yml,
			unicorn,
		},
		rules: {
			'unicorn/expiring-todo-comments': [
				'error',
				{
					date: '2026-05-29',
					checkDates: true,
					checkDatesOnPullRequests: true,
					allowWarningComments: false,
				},
			],
		},
	}, {
		filename: 'fixture.yml',
	});

	t.assert.deepStrictEqual(
		messages.map(({message, ruleId, line, column, endLine, endColumn}) => ({
			message,
			ruleId,
			line,
			column,
			endLine,
			endColumn,
		})),
		[
			{
				message: 'Past due date: 2000-01-01. Drop',
				ruleId: 'unicorn/expiring-todo-comments',
				line: 1,
				column: 12,
				endLine: 1,
				endColumn: 37,
			},
			{
				message: 'Unexpected \'todo\': \'TODO: Update config\'.',
				ruleId: 'unicorn/expiring-todo-comments',
				line: 2,
				column: 1,
				endLine: 2,
				endColumn: 22,
			},
		],
	);
});

test('supports ESLint disable directives in YAML', t => {
	const linter = new Linter({configType: 'flat'});
	const messages = linter.verify('# eslint-disable-next-line unicorn/expiring-todo-comments -- TODO reason\n# TODO: Update config\nkey: value', {
		files: ['**/*.yaml'],
		language: 'yml/yaml',
		plugins: {
			yml,
			unicorn,
		},
		rules: {
			'unicorn/expiring-todo-comments': [
				'error',
				{
					allowWarningComments: false,
				},
			],
		},
	}, {
		filename: 'fixture.yaml',
	});

	t.assert.deepStrictEqual(messages, []);
});

test('supports TOML comments with eslint-plugin-toml', t => {
	const linter = new Linter({configType: 'flat'});
	const messages = linter.verify('key = "value" # TODO [2000-01-01]: Drop\n# TODO: Update config\n# TODO [2999-01-01]: Later\ntext = "# TODO [2000-01-01]: String"', {
		files: ['**/*.toml'],
		language: 'toml/toml',
		plugins: {
			toml,
			unicorn,
		},
		rules: {
			'unicorn/expiring-todo-comments': [
				'error',
				{
					date: '2026-05-29',
					checkDates: true,
					checkDatesOnPullRequests: true,
					allowWarningComments: false,
				},
			],
		},
	}, {
		filename: 'fixture.toml',
	});

	t.assert.deepStrictEqual(
		messages.map(({message, ruleId, line, column, endLine, endColumn}) => ({
			message,
			ruleId,
			line,
			column,
			endLine,
			endColumn,
		})),
		[
			{
				message: 'Past due date: 2000-01-01. Drop',
				ruleId: 'unicorn/expiring-todo-comments',
				line: 1,
				column: 15,
				endLine: 1,
				endColumn: 40,
			},
			{
				message: 'Unexpected \'todo\': \'TODO: Update config\'.',
				ruleId: 'unicorn/expiring-todo-comments',
				line: 2,
				column: 1,
				endLine: 2,
				endColumn: 22,
			},
		],
	);
});

test('supports ESLint disable directives in TOML', t => {
	const linter = new Linter({configType: 'flat'});
	const messages = linter.verify('# eslint-disable-next-line unicorn/expiring-todo-comments -- TODO reason\n# TODO: Update config\nkey = "value"', {
		files: ['**/*.toml'],
		language: 'toml/toml',
		plugins: {
			toml,
			unicorn,
		},
		rules: {
			'unicorn/expiring-todo-comments': [
				'error',
				{
					allowWarningComments: false,
				},
			],
		},
	}, {
		filename: 'fixture.toml',
	});

	t.assert.deepStrictEqual(messages, []);
});

ruleTest.snapshot({
	valid: [
		'# TODO [2999-01-01]: later\n{}',
		'/* TODO [2999-01-01]: later */\n{}',
		'value: \'TODO [2000-01-01]: text\'',
	].map(testCase => ({language: languages.soml, ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
	invalid: [
		{code: '# TODO [2000-01-01]: expired\n{}', options: [{checkDates: true, checkDatesOnPullRequests: true}]},
		{code: '/* TODO [2000-01-01]: expired */\n{}', options: [{checkDates: true, checkDatesOnPullRequests: true}]},
	].map(testCase => ({language: languages.soml, ...(typeof testCase === 'string' ? {code: testCase} : testCase)})),
});

ruleTest({
	valid: [
		{
			code: '// TODO []: Remove old [2000-01-01] fixtures.',
			options: [{checkDates: true, checkDatesOnPullRequests: true}],
		},
	],
	invalid: [
		{
			code: '// TODO [2000-01-01]: Remove [fallback] once stable.',
			options: [{checkDates: true, checkDatesOnPullRequests: true}],
			errors: [expiredTodoError('2000-01-01', 'Remove [fallback] once stable.')],
		},
		{
			code: '// TODO [>=1]: Remove the fallback for [browser, node].',
			errors: [reachedPackageVersionError('>=1', 'Remove the fallback for [browser, node].')],
		},
	],
});

ruleTest({
	valid: [
		'// TODO [engine:node@>=1.2.3.4]: Invalid version syntax.',
		'// TODO [peer:eslint@>=1.2.3 (notes)]: An annotated condition is not a version.',
		'// TODO [find-up-simple@>=0.0.1.2]: Invalid dependency comparison.',
	],
	invalid: [],
});

ruleTest({
	valid: [
		{code: '// See Todoist [2000-01-01] release notes.'},
		{code: '// The mytodo [2000-01-01] example uses a date.'},
		{code: '/* keep_fixme [2000-01-01] examples */\na {}', ...languages.css},
		{code: '// Track Expire ConditionAndMore [2000-01-01].', terms: ['Expire Condition']},
	].map(({terms, ...testCase}) => ({...testCase, options: [{checkDates: true, checkDatesOnPullRequests: true, ...(terms && {terms})}]})),
	invalid: [
		{code: '// A reminder, FIX+ME [2000-01-01]: Update.', terms: ['fix+me']},
		{code: '// Workaround. ToDo [2000-01-01]: Update.'},
		{code: '// A reminder, FIX!now [2000-01-01]: Update.', terms: ['fix!']},
	].map(({terms, ...testCase}) => ({
		...testCase,
		options: [{checkDates: true, checkDatesOnPullRequests: true, ...(terms && {terms})}],
		errors: [expiredTodoError('2000-01-01', 'Update.')],
	})),
});
