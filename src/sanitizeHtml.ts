/**
 * Client-side strict allowlist HTML sanitizer using the browser's real DOMParser.
 * Defends against stored XSS in both server and offline/Android IndexedDB modes.
 */

const ALLOWED_TAGS = new Set([
  'div', 'p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike',
  'font', 'span', 'h1', 'h2', 'h3', 'blockquote', 'ul', 'ol', 'li',
  'hr', 'a', 'input',
]);

const DROP_WITH_CHILDREN = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'svg', 'math',
  'template', 'noscript', 'textarea', 'title', 'head', 'form',
]);

const STYLE_ALLOWED_TAGS = new Set([
  'div', 'p', 'span', 'h1', 'h2', 'h3', 'blockquote', 'li',
  'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'font',
]);

const ALLOWED_STYLE_PROPS = new Set([
  'text-align', 'color', 'background-color', 'font-weight', 'font-style', 'text-decoration',
]);

function isSafeColor(val: string): boolean {
  const s = val.trim();
  return /^(#[0-9a-fA-F]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d+)\s*\)|inherit|[a-zA-Z]{3,20})$/.test(s);
}

function sanitizeStyle(raw: string): string {
  const out: string[] = [];
  for (const part of raw.split(';')) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const prop = part.slice(0, idx).trim().toLowerCase();
    const val = part.slice(idx + 1).trim();
    if (!ALLOWED_STYLE_PROPS.has(prop) || !val) continue;
    if (/[\\<>]|url\s*\(|expression|behavior|javascript/i.test(val)) continue;
    if (prop === 'text-align' && !/^(left|right|center|justify|start|end)$/i.test(val)) continue;
    if ((prop === 'color' || prop === 'background-color') && !isSafeColor(val)) continue;
    if (prop === 'font-weight' && !/^(normal|bold|bolder|lighter|[1-9]00)$/i.test(val)) continue;
    if (prop === 'font-style' && !/^(normal|italic|oblique)$/i.test(val)) continue;
    if (prop === 'text-decoration' && !/^(none|underline|line-through)(?:\s+(underline|line-through))*$/i.test(val)) continue;
    out.push(`${prop}: ${val}`);
  }
  return out.join('; ');
}

function safeHref(raw: string | null): string {
  const cleaned = String(raw || '').replace(/[\u0000-\u0020\u007f]+/g, '');
  if (!cleaned || cleaned === '#') return '#';
  if (/^https?:\/\//i.test(cleaned) || /^mailto:/i.test(cleaned)) return cleaned;
  return '#';
}

function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(s: string): string {
  return escapeText(s).replace(/"/g, '&quot;');
}

function serializeCleanNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeText(node.nodeValue || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (DROP_WITH_CHILDREN.has(tag)) return '';

  const childrenHtml = Array.from(el.childNodes).map(serializeCleanNode).join('');
  if (!ALLOWED_TAGS.has(tag)) {
    return childrenHtml;
  }

  if (tag === 'br' || tag === 'hr') return `<${tag}>`;
  if (tag === 'input') {
    if ((el.getAttribute('type') || '').toLowerCase() !== 'checkbox') return '';
    return el.hasAttribute('checked') ? '<input type="checkbox" checked>' : '<input type="checkbox">';
  }

  const attrs: string[] = [];
  if (tag === 'a') {
    attrs.push(`href="${escapeAttr(safeHref(el.getAttribute('href')))}"`, 'target="_blank"', 'rel="noopener noreferrer"');
  }
  if (tag === 'div' && (el.getAttribute('class') || '').trim() === 'vj-check-line') {
    attrs.push('class="vj-check-line"');
  }
  if (tag === 'font') {
    const color = el.getAttribute('color');
    if (color && isSafeColor(color)) attrs.push(`color="${escapeAttr(color.trim())}"`);
  }
  if (STYLE_ALLOWED_TAGS.has(tag)) {
    const style = el.getAttribute('style');
    if (style) {
      const cleanStyle = sanitizeStyle(style);
      if (cleanStyle) attrs.push(`style="${escapeAttr(cleanStyle)}"`);
    }
  }

  return attrs.length
    ? `<${tag} ${attrs.join(' ')}>${childrenHtml}</${tag}>`
    : `<${tag}>${childrenHtml}</${tag}>`;
}

export function sanitizeEntryHtml(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') {
    return escapeText(String(html));
  }
  const doc = new DOMParser().parseFromString(String(html), 'text/html');
  return Array.from(doc.body.childNodes).map(serializeCleanNode).join('');
}
