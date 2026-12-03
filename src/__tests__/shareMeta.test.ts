// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
// CommonJS server module
import { createShareMeta, applyShareMeta, plainText } from '../../server/share-meta.cjs';

const HTML = `<html><head>
    <title>AICTiG - Home</title>
    <meta name="description" content="General description" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="https://www.aictig.org/" />
    <meta property="og:title" content="AICTiG" />
    <meta property="og:description" content="General" />
    <meta property="og:image" content="https://www.aictig.org/logo-aictig.png" />
    <link rel="canonical" href="https://www.aictig.org/" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="AICTiG" />
    <meta name="twitter:description" content="General" />
    <meta name="twitter:image" content="https://www.aictig.org/logo-aictig.png" />
  </head><body></body></html>`;

const notFound = () => { throw new Error('Not found.'); };

function wpReply(post: unknown) {
  return vi.fn(async () => ({ ok: true, json: async () => ({ data: { post } }) }));
}

describe('link previews', () => {
  it('uses a dashboard article’s title, summary and cover image', async () => {
    const library = {
      getPublishedBySlug: vi.fn((kind: string, slug: string) => (kind === 'news' && slug === 'africas-5g'
        ? { title: 'Africa’s 5G Moment', excerpt: 'Dr Orji spoke about 5G & "leapfrogging".', image: '/uploads/abc.jpg', content: '' }
        : notFound())),
    };
    const fetch = vi.fn();
    const share = createShareMeta({ library, wpGraphqlUrl: 'http://wp', fetch });
    const meta = await share.metaFor('/news/africas-5g');
    expect(meta).toEqual({
      type: 'article',
      url: 'https://www.aictig.org/news/africas-5g',
      title: 'Africa’s 5G Moment | AICTiG',
      description: 'Dr Orji spoke about 5G & "leapfrogging".',
      image: 'https://www.aictig.org/uploads/abc.jpg',
    });
    expect(fetch).not.toHaveBeenCalled();

    const html = applyShareMeta(HTML, meta);
    expect(html).toContain('<title>Africa’s 5G Moment | AICTiG</title>');
    expect(html).toContain('<meta property="og:image" content="https://www.aictig.org/uploads/abc.jpg" />');
    expect(html).toContain('<meta name="twitter:image" content="https://www.aictig.org/uploads/abc.jpg" />');
    expect(html).toContain('<meta property="og:description" content="Dr Orji spoke about 5G &amp; &quot;leapfrogging&quot;." />');
    expect(html).toContain('<meta name="description" content="Dr Orji spoke about 5G &amp; &quot;leapfrogging&quot;." />');
    expect(html).toContain('<meta property="og:type" content="article" />');
    expect(html).toContain('<link rel="canonical" href="https://www.aictig.org/news/africas-5g" />');
    expect(html).toContain('<meta property="og:site_name" content="AICTiG" />');
    expect(html).not.toContain('General');
  });

  it('falls back to WordPress, with the image on this site and a clean summary', async () => {
    const fetch = wpReply({
      title: 'Old &#8220;news&#8221;',
      excerpt: '<p>An older story&#8217;s summary [&hellip;]</p>\n',
      featuredImage: { node: { sourceUrl: 'https://be.aictig.org/wp-content/uploads/2024/01/pic.jpg' } },
      categories: { nodes: [{ name: 'News' }] },
    });
    const share = createShareMeta({ library: { getPublishedBySlug: notFound }, wpGraphqlUrl: 'http://wp', fetch });
    const meta = await share.metaFor('/news/old-news');
    expect(meta).toMatchObject({
      title: 'Old “news” | AICTiG',
      description: 'An older story’s summary',
      image: 'https://www.aictig.org/documents/2024/01/pic.jpg',
    });
    // Remembered: a second share does not ask WordPress again.
    await share.metaFor('/news/old-news');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('uses the site logo when an article has no cover image', async () => {
    const share = createShareMeta({
      library: { getPublishedBySlug: () => ({ title: 'Report', excerpt: 'Summary', image: '', content: '' }) },
      wpGraphqlUrl: 'http://wp',
      fetch: vi.fn(),
    });
    expect((await share.metaFor('/publications/report'))?.image).toBe('https://www.aictig.org/logo-aictig.png');
  });

  it('keeps the general preview for other pages, wrong categories and WordPress failures', async () => {
    const library = { getPublishedBySlug: notFound };
    const other = createShareMeta({ library, wpGraphqlUrl: 'http://wp', fetch: vi.fn() });
    expect(await other.metaFor('/about')).toBeNull();
    expect(await other.metaFor('/news')).toBeNull();

    const wrongCategory = createShareMeta({
      library, wpGraphqlUrl: 'http://wp',
      fetch: wpReply({ title: 'A paper', excerpt: '', featuredImage: null, categories: { nodes: [{ name: 'Publications' }] } }),
    });
    expect(await wrongCategory.metaFor('/news/a-paper')).toBeNull();

    const down = createShareMeta({ library, wpGraphqlUrl: 'http://wp', fetch: vi.fn(async () => { throw new Error('timeout'); }) });
    expect(await down.metaFor('/news/anything')).toBeNull();
  });

  it('shortens long summaries at a word', () => {
    const text = plainText(`<p>${'word '.repeat(100)}</p>`);
    expect(text.length).toBeLessThanOrEqual(200);
    expect(text.endsWith('word…')).toBe(true);
  });

  it('cannot break out of the meta tags', () => {
    const html = applyShareMeta(HTML, {
      type: 'article', url: 'https://www.aictig.org/news/x', title: '"><script>alert(1)</script> $& $1',
      description: 'd', image: 'https://www.aictig.org/i.jpg',
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt; $&amp; $1');
  });
});
