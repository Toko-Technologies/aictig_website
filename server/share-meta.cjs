/**
 * Link previews for news and publications.
 *
 * WhatsApp, LinkedIn, Facebook and X do not run the website's JavaScript when
 * someone shares a link: they only read the <meta> tags in the HTML the server
 * sends. So for /news/<slug> and /publications/<slug> the server puts that
 * article's title, summary and cover image into those tags.
 *
 * Articles added in the dashboard are read from the database. Older articles
 * still in WordPress are fetched once through the site's own /wp-graphql
 * proxy and remembered for a while.
 */

const SITE_URL = 'https://www.aictig.org';
const SITE_NAME = 'AICTiG';
const DEFAULT_IMAGE = '/logo-aictig.png';
const WP_UPLOADS_PREFIX = /^https?:\/\/[^/]+\/wp-content\/uploads\//;
const DESCRIPTION_MAX = 200;
const WP_TIMEOUT_MS = 3000;
const CACHE_MS = 10 * 60 * 1000;
const CACHE_MAX = 500;

const ARTICLE_PATH = /^\/(news|publications)\/([^/]+)\/?$/;

const WP_POST_QUERY = `query GetPost($slug: ID!) {
  post(id: $slug, idType: SLUG) {
    title excerpt
    featuredImage { node { sourceUrl } }
    categories { nodes { name } }
  }
}`;

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** Plain text from HTML, without WordPress's trailing "[…]", cut to a preview length. */
function plainText(html, max = DESCRIPTION_MAX) {
  const text = decodeEntities(String(html || '').replace(/<[^>]*>/g, ' '))
    .replace(/\s*\[(…|\.\.\.)\]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:–—-]+$/, '')}…`;
}

function escapeAttr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function absoluteUrl(url, siteUrl) {
  if (!url) return '';
  const local = url.replace(WP_UPLOADS_PREFIX, '/documents/');
  if (/^https?:\/\//i.test(local)) return local;
  return `${siteUrl}${local.startsWith('/') ? '' : '/'}${local}`;
}

/**
 * Put the page's title, summary, image and address into the HTML's head.
 * Tags that are missing are added; existing ones get the new value.
 */
function applyShareMeta(html, meta) {
  const tags = [
    ['property', 'og:type', meta.type],
    ['property', 'og:url', meta.url],
    ['property', 'og:title', meta.title],
    ['property', 'og:description', meta.description],
    ['property', 'og:image', meta.image],
    ['property', 'og:image:alt', meta.title],
    ['property', 'og:site_name', SITE_NAME],
    ['name', 'description', meta.description],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', meta.title],
    ['name', 'twitter:description', meta.description],
    ['name', 'twitter:image', meta.image],
  ];
  let out = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escapeAttr(meta.title)}</title>`);
  const added = [];
  for (const [attr, key, value] of tags) {
    const tag = `<meta ${attr}="${key}" content="${escapeAttr(value)}" />`;
    const existing = new RegExp(`<meta\\s+${attr}="${key.replace(/[.:]/g, '\\$&')}"[^>]*>`);
    if (existing.test(out)) out = out.replace(existing, () => tag);
    else added.push(tag);
  }
  out = out.replace(/<link rel="canonical"[^>]*>/, () => `<link rel="canonical" href="${escapeAttr(meta.url)}" />`);
  if (added.length) out = out.replace('</head>', () => `${added.join('\n    ')}\n  </head>`);
  return out;
}

/**
 * @param {object} options
 * @param {object} options.library  the dashboard's library (getPublishedBySlug)
 * @param {string} options.wpGraphqlUrl  where to ask WordPress for older articles
 * @param {Function} [options.fetch]
 * @param {string} [options.siteUrl]
 */
function createShareMeta({ library, wpGraphqlUrl, fetch = globalThis.fetch, siteUrl = SITE_URL }) {
  const wpCache = new Map();

  function fromPost(kind, slug, { title, summary, image }) {
    return {
      type: 'article',
      url: `${siteUrl}/${kind}/${encodeURIComponent(slug)}`,
      title: `${plainText(title, 300)} | ${SITE_NAME}`,
      description: plainText(summary) || `${kind === 'news' ? 'News' : 'Publication'} from the African Institute for Cybersecurity & Tele-Informatics Governance.`,
      image: absoluteUrl(image || DEFAULT_IMAGE, siteUrl),
    };
  }

  async function fromWordPress(kind, slug) {
    const key = `${kind}/${slug}`;
    const hit = wpCache.get(key);
    if (hit && hit.until > Date.now()) return hit.post;

    let post = null;
    try {
      const res = await fetch(wpGraphqlUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: WP_POST_QUERY, variables: { slug } }),
        signal: AbortSignal.timeout(WP_TIMEOUT_MS),
      });
      if (!res.ok) return null; // try again next time
      const node = (await res.json())?.data?.post;
      const category = kind === 'news' ? 'news' : 'publications';
      if (node && node.categories.nodes.some((c) => c.name.toLowerCase() === category)) {
        post = { title: node.title, summary: node.excerpt, image: node.featuredImage?.node?.sourceUrl };
      }
    } catch {
      return null; // WordPress slow or down: use the general preview this time
    }
    if (wpCache.size >= CACHE_MAX) wpCache.delete(wpCache.keys().next().value);
    wpCache.set(key, { post, until: Date.now() + CACHE_MS });
    return post;
  }

  /** Preview details for this address, or null to keep the general ones. */
  async function metaFor(pathname) {
    const match = ARTICLE_PATH.exec(pathname);
    if (!match) return null;
    const kind = match[1];
    let slug;
    try { slug = decodeURIComponent(match[2]); } catch { return null; }

    try {
      const post = library.getPublishedBySlug(kind, slug);
      if (post) return fromPost(kind, slug, { title: post.title, summary: post.excerpt || post.content, image: post.image });
    } catch {
      // not in the dashboard: look in WordPress
    }
    const wp = await fromWordPress(kind, slug);
    return wp ? fromPost(kind, slug, wp) : null;
  }

  return { metaFor };
}

module.exports = { createShareMeta, applyShareMeta, plainText };
