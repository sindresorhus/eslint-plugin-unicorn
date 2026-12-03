import fs from 'node:fs';
import {findUpSync} from 'find-up-simple';

const dataCache = new Map();

/**
Finds the closest package.json file to the given directory and returns its path and contents.

Reuses parsed contents while the file is unchanged.

@param dirname {string}
@return {{ path: string, packageJson: Record<string, unknown> } | undefined}
*/
export function readPackageJson(dirname) {
	// Editors can add a closer package.json or move a package without restarting ESLint.
	const packageJsonPath = findUpSync('package.json', {cwd: dirname, type: 'file'});
	if (!packageJsonPath) {
		return;
	}

	try {
		const {mtimeNs, ctimeNs, ino} = fs.statSync(packageJsonPath, {bigint: true});
		let cached = dataCache.get(packageJsonPath);
		if (cached?.mtimeNs !== mtimeNs || cached.ctimeNs !== ctimeNs || cached.ino !== ino) {
			const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
			if (!packageJson || typeof packageJson !== 'object' || Array.isArray(packageJson)) {
				return;
			}

			cached = {
				mtimeNs, ctimeNs, ino, packageJson,
			};
			dataCache.set(packageJsonPath, cached);
		}

		return {path: packageJsonPath, packageJson: cached.packageJson};
	} catch {
		// This can happen if package.json files have comments in them etc.
	}
}
