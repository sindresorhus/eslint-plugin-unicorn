import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {readPackageJson} from '../../rules/shared/package-json.js';

test('returns `undefined` without a readable `package.json`', t => {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'unicorn-package-json-'));
	t.after(() => {
		fs.rmSync(directory, {recursive: true, force: true});
	});

	const emptyDirectory = path.join(directory, 'empty');
	fs.mkdirSync(emptyDirectory);
	t.assert.strictEqual(readPackageJson(emptyDirectory), undefined);

	const invalidDirectory = path.join(directory, 'invalid');
	fs.mkdirSync(invalidDirectory);
	fs.writeFileSync(path.join(invalidDirectory, 'package.json'), '{\n\t// A comment\n}');
	t.assert.strictEqual(readPackageJson(invalidDirectory), undefined);

	const validDirectory = path.join(directory, 'valid');
	fs.mkdirSync(validDirectory);
	fs.writeFileSync(path.join(validDirectory, 'package.json'), '{"name": "foo"}');
	t.assert.deepStrictEqual(readPackageJson(validDirectory), {
		path: path.join(validDirectory, 'package.json'),
		packageJson: {name: 'foo'},
	});
});

test('reads updated and newly created package metadata in the same process', t => {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'unicorn-package-json-refresh-'));
	t.after(() => {
		fs.rmSync(directory, {recursive: true, force: true});
	});

	const nested = path.join(directory, 'nested');
	fs.mkdirSync(nested);
	const outerPackage = path.join(directory, 'package.json');
	const innerPackage = path.join(nested, 'package.json');
	const {statSync} = fs;
	// A file's timestamps can stay the same across rapid writes on Windows.
	t.mock.method(fs, 'statSync', (filename, options) => {
		const stats = statSync(filename, options);
		if (filename === outerPackage && options?.bigint) {
			stats.mtimeNs = 0n;
			stats.ctimeNs = 0n;
		}

		return stats;
	});
	const readVersion = () => readPackageJson(nested)?.packageJson.version;

	t.assert.strictEqual(readVersion(), undefined);
	fs.writeFileSync(outerPackage, '{"version": "1.0.0"}');
	t.assert.strictEqual(readVersion(), '1.0.0');
	fs.writeFileSync(outerPackage, '{"version": "2.0.0"}');
	t.assert.strictEqual(readVersion(), '2.0.0');
	fs.writeFileSync(outerPackage, '{');
	t.assert.strictEqual(readVersion(), undefined);
	fs.writeFileSync(outerPackage, '{"version": "3.0.0"}');
	t.assert.strictEqual(readVersion(), '3.0.0');
	fs.writeFileSync(innerPackage, '{"version": "4.0.0"}');
	t.assert.strictEqual(readVersion(), '4.0.0');
	fs.renameSync(innerPackage, path.join(nested, 'package.json.backup'));
	t.assert.strictEqual(readVersion(), '3.0.0');
});

test('rejects package metadata that is not an object', t => {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'unicorn-package-json-shape-'));
	t.after(() => {
		fs.rmSync(directory, {recursive: true, force: true});
	});

	const packageJson = path.join(directory, 'package.json');
	for (const value of ['null', '[]', '"name"', '42', 'true']) {
		fs.writeFileSync(packageJson, value);
		t.assert.strictEqual(readPackageJson(directory), undefined, value);
	}
});

test('returns the exact package metadata it validated', t => {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'unicorn-package-json-read-once-'));
	t.after(() => {
		fs.rmSync(directory, {recursive: true, force: true});
	});

	const packageJson = path.join(directory, 'package.json');
	fs.writeFileSync(packageJson, '{"name": "fixture"}');
	const {readFileSync} = fs;
	let reads = 0;
	t.mock.method(fs, 'readFileSync', (filename, ...arguments_) => {
		if (filename === packageJson) {
			reads++;
			if (reads > 1) {
				return 'null';
			}
		}

		return readFileSync(filename, ...arguments_);
	});

	t.assert.deepStrictEqual(readPackageJson(directory)?.packageJson, {name: 'fixture'});
	t.assert.strictEqual(reads, 1);
});
