import path from 'node:path';

/**
Whether the filename has a TypeScript extension (`.ts`, `.mts`, `.cts`, `.tsx`).

@param {string} filename
@returns {boolean}
*/
export default function isTypeScriptFile(filename) {
	return /\.(?:ts|mts|cts|tsx)$/i.test(filename);
}

/**
Whether a node belongs to TypeScript source, including TypeScript parsed inside a component file.

@param {import('estree').Node} node
@param {import('eslint').Rule.RuleContext} context
@returns {boolean}
*/
export function isTypeScriptSource(node, context) {
	if (isTypeScriptFile(context.physicalFilename)) {
		return true;
	}

	const scriptKind = context.sourceCode.parserServices?.esTreeNodeToTSNodeMap?.get(node)?.getSourceFile().scriptKind;
	// TypeScript's public `ScriptKind.TS` and `ScriptKind.TSX` values.
	return scriptKind === 3 || scriptKind === 4;
}

/**
Whether a Svelte component explicitly declares a TypeScript script.

@param {import('eslint').Rule.RuleContext} context
@returns {boolean}
*/
export function hasTypeScriptSvelteScript(context) {
	const {sourceCode} = context;
	return sourceCode.parserServices?.isSvelte === true
		&& sourceCode.ast.body.some(node => node.type === 'SvelteScriptElement' && node.startTag.attributes.some(attribute =>
			attribute.type === 'SvelteAttribute'
			&& attribute.key.name === 'lang'
			&& ['ts', 'typescript'].includes(attribute.value[0]?.value),
		));
}

function hasTypeScriptVueScript(context) {
	const documentFragment = context.sourceCode.parserServices?.getDocumentFragment?.();
	return documentFragment?.children.some(node =>
		node.type === 'VElement'
		&& node.name === 'script'
		&& node.startTag.attributes.some(attribute =>
			!attribute.directive
			&& attribute.key.name === 'lang'
			&& (attribute.value?.value === 'ts' || attribute.value?.value === 'tsx'),
		),
	) ?? false;
}

/**
Whether the file, virtual file, or component explicitly uses TypeScript.

@param {import('eslint').Rule.RuleContext} context
@returns {boolean}
*/
export function isTypeScriptFileOrComponent(context) {
	return isTypeScriptFile(context.filename)
		|| isTypeScriptFile(context.physicalFilename)
		|| hasTypeScriptVueScript(context)
		|| hasTypeScriptSvelteScript(context);
}

/**
Whether the path names a TypeScript declaration file, including asset declarations such as `styles.d.css.ts`.

@param {string} filename
@returns {boolean}
*/
export function isTypeScriptDeclarationFile(filename) {
	return filename.endsWith('.d.mts')
		|| filename.endsWith('.d.cts')
		|| (filename.endsWith('.ts') && path.win32.basename(filename).includes('.d.'));
}
