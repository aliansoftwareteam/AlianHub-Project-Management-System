import { codedError } from './shared';

const escapeText = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (value) => escapeText(value).replace(/"/g, '&quot;');

function parse(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const error = doc.getElementsByTagName('parsererror')[0];
    if (error) {
        const reason = (error.textContent || '').replace(/\s+/g, ' ').trim();
        throw codedError('xml_invalid', { reason }, reason);
    }
    return doc;
}

function serialize(node, depth, unit, lines) {
    const pad = unit.repeat(depth);
    switch (node.nodeType) {
        case 1: {
            const attrs = Array.from(node.attributes).map((attr) => ` ${attr.name}="${escapeAttr(attr.value)}"`).join('');
            const children = Array.from(node.childNodes).filter((child) => !(child.nodeType === 3 && !child.nodeValue.trim()));
            if (!children.length) lines.push(`${pad}<${node.nodeName}${attrs}/>`);
            else if (children.length === 1 && children[0].nodeType === 3) lines.push(`${pad}<${node.nodeName}${attrs}>${escapeText(children[0].nodeValue.trim())}</${node.nodeName}>`);
            else {
                lines.push(`${pad}<${node.nodeName}${attrs}>`);
                children.forEach((child) => serialize(child, depth + 1, unit, lines));
                lines.push(`${pad}</${node.nodeName}>`);
            }
            break;
        }
        case 3: lines.push(`${pad}${escapeText(node.nodeValue.trim())}`); break;
        case 4: lines.push(`${pad}<![CDATA[${node.nodeValue}]]>`); break;
        case 7: lines.push(`${pad}<?${node.target} ${node.data}?>`); break;
        case 8: lines.push(`${pad}<!--${node.nodeValue}-->`); break;
        case 10: lines.push(`${pad}<!DOCTYPE ${node.name}${node.publicId ? ` PUBLIC "${node.publicId}"` : ''}${node.systemId ? `${node.publicId ? '' : ' SYSTEM'} "${node.systemId}"` : ''}>`); break;
        default: break;
    }
}

/* DOMParser drops the XML declaration, so it is carried over from the input. */
export function formatXml(text, { indent = 2, minify = false } = {}) {
    const source = String(text || '').trim();
    if (!source) throw codedError('empty_input');
    const doc = parse(source);
    const declaration = /^<\?xml[^?]*\?>/.exec(source);
    const lines = declaration ? [declaration[0]] : [];
    const unit = minify ? '' : (indent === 'tab' ? '\t' : ' '.repeat(Number(indent) || 2));
    Array.from(doc.childNodes).forEach((node) => serialize(node, 0, unit, lines));
    return lines.join(minify ? '' : '\n');
}

export function validateXml(text) {
    parse(String(text || '').trim());
    return true;
}
