/**
 * Article HTML from the dashboard is shown to every visitor, so it is cleaned
 * twice with the same allowlist: on the server when saved (server/library.cjs)
 * and in the browser right before it is shown (src/utils/sanitizeHtml.ts).
 * Every payload below got past the old pattern-matching filter.
 */
import { describe, it, expect } from 'vitest';
import { sanitizeHtml as serverSanitize } from '../../server/library.cjs';
import { sanitizeRichHtml } from '../utils/sanitizeHtml';

const BYPASSES = [
  '<img/onerror=alert(1) src=x>',
  '<img src=x onerror=alert(1)//>',
  '<a href=javascript:alert(1)>click</a>',
  '<a href="jav&#x61;script:alert(1)">click</a>',
  '<a href=" javascript:alert(1)">click</a>',
  '<svg><animate onbegin=alert(1) attributeName=x dur=1s>',
  '<svg/onload=alert(1)>',
  '<details open ontoggle=alert(1)>x</details>',
  '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>',
  '<template><img src=x onerror=alert(1)></template>',
  '<scr<script>ipt>alert(1)</script>',
  '<a href="//evil.example/x">protocol-relative</a>',
  '<img src="data:image/svg+xml;base64,PHN2Zz4=">',
  '<p style="background:url(javascript:alert(1))">styled</p>',
];

/** Parse the result the way a browser will, and look for anything executable. */
function executableBits(html: string): string[] {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const found: string[] = [];
  doc.body.querySelectorAll('*').forEach((el) => {
    if (!['P', 'BR', 'STRONG', 'EM', 'U', 'A', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'IMG', 'FIGURE', 'FIGCAPTION'].includes(el.tagName)) {
      found.push(`tag ${el.tagName}`);
    }
    for (const attr of Array.from(el.attributes)) {
      if (!['href', 'src', 'alt', 'target', 'rel'].includes(attr.name)) found.push(`attr ${attr.name}`);
      if ((attr.name === 'href' || attr.name === 'src') && !/^(https?:\/\/|mailto:|\/(?!\/))/i.test(attr.value)) {
        found.push(`url ${attr.value}`);
      }
    }
  });
  return found;
}

describe.each([
  ['server (sanitize-html)', serverSanitize as (html: string) => string],
  ['browser (DOM rebuild)', sanitizeRichHtml],
])('%s', (_name, sanitize) => {
  it.each(BYPASSES)('neutralises %s', (payload) => {
    const out = sanitize(payload);
    expect(executableBits(out)).toEqual([]);
    expect(out).not.toMatch(/onerror|onload|onbegin|ontoggle|javascript:|<script|<svg|<style/i);
  });

  it('keeps ordinary article formatting', () => {
    const html = '<h2>Title</h2><p><strong>Bold</strong> <em>it</em> <u>u</u><br><a href="https://aictig.org/x">link</a> '
      + '<a href="mailto:info@aictig.org">mail</a> <a href="/about">here</a></p>'
      + '<ul><li>One</li></ul><ol><li>Two</li></ol><blockquote>Q</blockquote>'
      + '<figure><img src="/uploads/a.jpg" alt="A"><figcaption>Cap</figcaption></figure>';
    const out = sanitize(html);
    expect(executableBits(out)).toEqual([]);
    expect(out).toContain('<h2>Title</h2>');
    expect(out).toContain('<strong>Bold</strong>');
    expect(out).toContain('<a href="https://aictig.org/x" target="_blank" rel="noopener noreferrer">link</a>');
    expect(out).toContain('<a href="mailto:info@aictig.org">mail</a>');
    expect(out).toContain('<a href="/about">here</a>');
    expect(out).toMatch(/<img src="\/uploads\/a\.jpg" alt="A"\s*\/?>/);
    expect(out).toContain('<figcaption>Cap</figcaption>');
    expect(out).toContain('<blockquote>Q</blockquote>');
  });

  it('drops scripts with their content but keeps the text of unknown tags', () => {
    const out = sanitize('<p>Hello<script>alert(1)</script> <span class="x">world</span></p>');
    expect(out).not.toContain('alert');
    expect(out).toContain('world');
    expect(out).not.toContain('span');
  });
});
