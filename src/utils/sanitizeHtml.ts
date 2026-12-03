/**
 * The one allowlist for article HTML written in the dashboard.
 *
 * Used by the dashboard editor (on everything typed or pasted) and by the
 * public news and publication pages (on dashboard items, right before they are
 * shown). The server applies the same list with a parser of its own
 * (server/library.cjs), so a request sent past the editor is cleaned too.
 *
 * Elements are rebuilt from scratch: only the tags below survive, and only
 * href/src/alt are copied after their URL is checked. Anything else is
 * unwrapped (its text kept) or, for script-like elements, dropped whole.
 */
const ALLOWED_TAGS = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'A', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'IMG', 'FIGURE', 'FIGCAPTION']);
const DROP_WITH_CONTENT = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'META', 'LINK', 'TEMPLATE', 'NOSCRIPT', 'TEXTAREA', 'TITLE']);
const RENAME: Record<string, string> = { B: 'strong', I: 'em', H1: 'h2', DIV: 'p' };
export const SAFE_URL = /^(https?:\/\/|mailto:|\/(?!\/))/i;

/** Keep only safe tags and attributes; unwrap anything else. */
export function sanitizeRichHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const clean = (node: Node, into: Node) => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        into.appendChild(doc.createTextNode(child.textContent || ''));
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      const el = child as Element;
      // Upper-cased so SVG/MathML elements (lower-case tagName) are matched too.
      const name = el.tagName.toUpperCase();
      if (DROP_WITH_CONTENT.has(name) || name === 'SVG' || name === 'MATH') return;
      const tag = RENAME[name] ? RENAME[name].toUpperCase() : name;
      if (!ALLOWED_TAGS.has(tag) || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
        clean(el, into); // unwrap: keep the text, drop the tag
        return;
      }
      const out = doc.createElement(tag.toLowerCase());
      if (tag === 'A') {
        const href = el.getAttribute('href') || '';
        if (SAFE_URL.test(href)) out.setAttribute('href', href);
        if (/^https?:\/\//i.test(href)) {
          out.setAttribute('target', '_blank');
          out.setAttribute('rel', 'noopener noreferrer');
        }
      }
      if (tag === 'IMG') {
        const src = el.getAttribute('src') || '';
        if (!SAFE_URL.test(src)) return;
        out.setAttribute('src', src);
        out.setAttribute('alt', el.getAttribute('alt') || '');
      }
      clean(el, out);
      into.appendChild(out);
    });
  };
  const container = doc.createElement('div');
  clean(doc.body, container);

  // Loose text at the top level (typically the first line typed) goes into a
  // paragraph, so it gets the same spacing as the rest of the article.
  const BLOCKS = new Set(['P', 'H2', 'H3', 'H4', 'UL', 'OL', 'BLOCKQUOTE', 'FIGURE']);
  const normalized = doc.createElement('div');
  let paragraph: HTMLElement | null = null;
  Array.from(container.childNodes).forEach((node) => {
    if (node.nodeType === Node.ELEMENT_NODE && BLOCKS.has((node as HTMLElement).tagName)) {
      paragraph = null;
      normalized.appendChild(node);
      return;
    }
    if (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim() && !paragraph) return;
    if ((node as HTMLElement).tagName === 'BR' && !paragraph) return;
    if (!paragraph) {
      paragraph = doc.createElement('p');
      normalized.appendChild(paragraph);
    }
    paragraph.appendChild(node);
  });
  return normalized.innerHTML.replace(/<p>(\s|<br>)*<\/p>/g, '').trim();
}
