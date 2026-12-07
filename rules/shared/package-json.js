import fs from 'node:fs';
import {findUpSync} from 'find-up-simple';

/**
Finds the closest package.json file to the given directory and returns its path and contents.

Reads the current contents on each call.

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
		const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
		if (!packageJson || typeof packageJson !== 'object' || Array.isArray(packageJson)) {
			return;
		}

		return {path: packageJsonPath, packageJson};
	} catch {
		// This can happen if package.json files have comments in them etc.
	}
}
