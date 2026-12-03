import {decodeHTMLAttribute} from 'entities';
import toLocation from '../utils/to-location.js';
import {getRawHtmlAttributeValue} from './html-attribute-value.js';
import {defaultHtmlTemplateDelimiters} from './html-template-syntax.js';

/**
Visit decoded HTML IDs and individual class names. Entity-containing values are reported as a whole because decoded offsets do not match source offsets.
*/
export default function onHtmlIdentifier(context, listener) {
	const templateDelimiters = [...defaultHtmlTemplateDelimiters, ...Object.keys(context.languageOptions?.templateEngineSyntax ?? {})];
	context.on('Attribute', function * (attribute) {
		const attributeName = attribute.key.value.toLowerCase();
		if (!['id', 'class'].includes(attributeName)) {
			return;
		}

		const attributeValue = getRawHtmlAttributeValue(attribute, context);
		if (!attributeValue?.value || templateDelimiters.some(delimiter => attributeValue.value.includes(delimiter))) {
			return;
		}

		const {node, value: raw, valueRange: range} = attributeValue;
		const name = decodeHTMLAttribute(raw);
		if (attributeName === 'id') {
			yield listener({node, name, location: toLocation(range, context)});
			return;
		}

		for (const match of name.matchAll(/[^\t\n\f\r ]+/g)) {
			const tokenRange = name === raw
				? [range[0] + match.index, range[0] + match.index + match[0].length]
				: range;
			yield listener({node, name: match[0], location: toLocation(tokenRange, context)});
		}
	});
}
