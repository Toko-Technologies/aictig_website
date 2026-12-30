/**
 * Complete pages from the server, and the sitemap.
 *
 * Every public page is rendered here with the same React components the browser
 * uses (built to dist/server/entry-server.js from src/entry-server.tsx), so the
 * HTML contains the page's text, title, canonical address and structured data
 * without JavaScript. The browser then takes over the same HTML.
 *
 * Content comes from the dashboard's database (always current) and from
 * WordPress. The WordPress lists are kept in memory and refreshed in the
 * background every few minutes. The last good copy is also saved in the data
 * folder, so a restart while WordPress is down does not empty the website.
 */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { sanitizeHtml } = require('./library.cjs');
const { toInlineJson, injectSiteData } = require('./backend.cjs');

const SITE_URL = 'https://www.aictig.org';
const WP_FRESH_MS = 5 * 60 * 1000;
/** After a failure, or before saying 404 for something new: ask again at most this often. */
const WP_RETRY_MS = 30 * 1000;
const WP_TIMEOUT_MS = 10 * 1000;
/** Change when the saved lists change shape (see src/types/index.ts). */
const CACHE_VERSION = 1;
const KINDS = ['documents', 'news', 'publications'];

const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Visitors whose site opens in another language: keep the English HTML hidden
// for the moment it takes to draw their language (same choice of language as
// src/i18n/index.ts), so it does not flash. Shown anyway after 4 seconds.
const LANGUAGE_GUARD = `<style>.lang-pending #root{visibility:hidden}</style><script>(function(){var k=['en','ar','sw','fr','ru','zh','pt'],l=null,d=document.documentElement;try{l=localStorage.getItem('aictig-language')}catch(e){}if(k.indexOf(l)<0){l=(navigator.language||'en').split('-')[0]}if(l!=='en'&&k.indexOf(l)>0){d.classList.add('lang-pending');setTimeout(function(){d.classList.remove('lang-pending')},4000)}})()</script>`;

function headHtml(head) {
  const tags = [`<title>${escapeHtml(head.title)}</title>`];
  for (const { attr, key, content } of head.metas) tags.push(`<meta ${attr}="${key}" content="${escapeHtml(content)}" />`);
  if (head.canonical) tags.push(`<link rel="canonical" href="${escapeHtml(head.canonical)}" />`);
  if (head.jsonLd) tags.push(`<script type="application/ld+json" id="seo-jsonld">${head.jsonLd.replace(/</g, '\\u003c')}</script>`);
  return tags.join('\n    ');
}

/** Put a rendered page into the built index.html. */
function fillTemplate(template, { html, head }, pageData) {
  const parts = [
    [/<!--page-head[\s\S]*?<!--\/page-head-->/, headHtml(head)],
    [/<\/head>/, `${LANGUAGE_GUARD}<script>window.__AICTIG_PAGE__=${toInlineJson(pageData)}</script></head>`],
    // email_off: Cloudflare would replace the email addresses with
    // "[email protected]", for search engines too, and React would then find
    // different text from what it expects and draw the page again.
    [/<div id="root"><\/div>/, `<!--email_off--><div id="root">${html}</div><!--/email_off-->`],
    // "JavaScript is required" is no longer true.
    [/<!--no-script-->[\s\S]*?<!--\/no-script-->/, ''],
  ];
  return parts.reduce((out, [pattern, value]) => {
    if (!pattern.test(out)) throw new Error(`dist/index.html has no ${pattern}`);
    return out.replace(pattern, () => value);
  }, template);
}

/** The WordPress lists: in memory, refreshed in the background, saved on disk. */
function createWordPressLists({ fetchLists, cacheFile, now = Date.now }) {
  let lists = null; // { documents, news, publications }
  let fetchedAt = 0;
  let triedAt = 0;
  let running = null;

  try {
    const saved = cacheFile && JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    if (saved && saved.version === CACHE_VERSION && KINDS.every((k) => Array.isArray(saved.lists[k]))) lists = saved.lists;
  } catch { /* no saved copy yet */ }

  function save() {
    if (!cacheFile) return;
    try {
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
      fs.writeFileSync(`${cacheFile}.tmp`, JSON.stringify({ version: CACHE_VERSION, lists }));
      fs.renameSync(`${cacheFile}.tmp`, cacheFile);
    } catch (err) {
      console.error('[ssr] Could not save the copy of the WordPress lists:', err.message);
    }
  }

  function refresh() {
    if (!running) {
      triedAt = now();
      running = fetchLists().then((fresh) => {
        // An empty repository means something is wrong in WordPress, not that
        // every document was deleted.
        if (!fresh.documents.length) throw new Error('WordPress returned no documents');
        const changed = JSON.stringify(fresh) !== JSON.stringify(lists);
        lists = fresh;
        fetchedAt = now();
        if (changed) save();
      }).catch((err) => {
        console.error('[ssr] WordPress did not answer, keeping the last copy:', err.message);
      }).finally(() => { running = null; });
    }
    return running;
  }

  /** The lists, or null if WordPress has never answered. Waits only when there is nothing to show. */
  async function get({ wait = true } = {}) {
    const due = now() - fetchedAt >= WP_FRESH_MS && now() - triedAt >= WP_RETRY_MS;
    if (running || due) {
      const work = running || refresh();
      if (!lists && wait) await work;
    }
    return lists;
  }

  /** Before reporting 404: make sure the lists are recent. False = WordPress cannot be asked. */
  async function confirm() {
    if (now() - fetchedAt < WP_RETRY_MS) return true;
    if (running || now() - triedAt >= WP_RETRY_MS) await (running || refresh());
    return now() - fetchedAt < WP_RETRY_MS;
  }

  return { get, confirm, refresh };
}

/**
 * @param {object} options
 * @param {string} options.distDir  the built website
 * @param {object|null} options.backend  createBackend(); null when the dashboard could not start
 * @param {string} options.wpGraphqlUrl
 * @param {Function} [options.loadBundle]  replaces dist/server/entry-server.js in tests
 */
function createSsr({ distDir, backend, wpGraphqlUrl, loadBundle }) {
  const indexFile = path.join(distDir, 'index.html');
  const bundleFile = path.join(distDir, 'server', 'entry-server.js');
  const readJson = (file) => JSON.parse(fs.readFileSync(path.join(distDir, file), 'utf8'));

  // ── The current build. A deploy may swap dist/ without a restart. ──
  let site = null; // { version, promise }
  async function loadSite() {
    const { mtimeMs } = fs.statSync(indexFile);
    if (!site || site.version !== mtimeMs) {
      const entry = { version: mtimeMs };
      entry.promise = (async () => {
        const template = fs.readFileSync(indexFile, 'utf8');
        const bundle = await (loadBundle ? loadBundle() : import(`${pathToFileURL(bundleFile).href}?v=${mtimeMs}`));
        bundle.configureGraphql({ endpoint: wpGraphqlUrl, timeoutMs: WP_TIMEOUT_MS });
        await bundle.prepare();
        const legal = Object.fromEntries(['privacy', 'terms']
          .map((page) => [page, fs.readFileSync(path.join(distDir, 'content', `${page}.md`), 'utf8')]));
        return { template, bundle, legal, gallery: readJson('data/gallery.json') };
      })();
      entry.promise.catch(() => { if (site === entry) site = null; });
      site = entry;
    }
    return site.promise;
  }

  const wordpress = createWordPressLists({
    cacheFile: backend && path.join(backend.config.dataDir, 'cache', 'wordpress-lists.json'),
    async fetchLists() {
      const { bundle } = await loadSite();
      const [documents, news, publications] = await Promise.all([
        bundle.fetchAllDocuments(), bundle.fetchNewsArticles(), bundle.fetchPublications(),
      ]);
      return { documents, news, publications };
    },
  });

  /** Both sources together, the way the browser combines them (src/utils/content.ts). */
  async function gather({ bundle, legal, gallery }, options) {
    const wp = await wordpress.get(options);
    // Without the dashboard the repository is still nearly complete (it is mostly
    // in WordPress), but the news is not.
    const complete = !!wp && !!backend;
    const older = wp || { documents: [], news: [], publications: [] };
    const posts = (kind, map) => (backend ? backend.library.listPosts(kind, { publishedOnly: true }).map((p) => map(p, sanitizeHtml)) : []);
    const documents = backend ? backend.library.listDocuments({ visibleOnly: true }).map((d) => bundle.toPolicy(d)) : [];
    return {
      documents: { items: bundle.mergeDocuments(documents, older.documents), complete: !!wp },
      news: { items: bundle.mergeNews(posts('news', bundle.toNewsArticle), older.news), complete },
      publications: { items: [...posts('publications', bundle.toPublication), ...older.publications], complete },
      team: backend ? backend.publicTeam() : require('../shared/team.json'),
      legal,
      gallery,
    };
  }

  const NEEDS_LISTS = /^\/(repository|news|publications)?(\/|$)/i;

  /**
   * The page at this address: { status, html }, where html is null when the
   * content cannot be known right now (status 503).
   */
  async function page(pathname, search = '') {
    const current = await loadSite();
    const wait = { wait: NEEDS_LISTS.test(pathname) };
    let found = current.bundle.resolvePage(pathname, await gather(current, wait));
    if (found.state === 'missing') {
      // Perhaps it was published a minute ago.
      const certain = await wordpress.confirm() && !!backend;
      found = current.bundle.resolvePage(pathname, await gather(current, wait));
      if (found.state === 'missing' && !certain) return { status: 503, html: null };
    }
    if (found.state === 'unavailable') return { status: 503, html: null };

    const siteData = backend ? backend.siteData() : { texts: {}, settings: {} };
    const rendered = current.bundle.render(pathname + search, found.data, siteData);
    const html = fillTemplate(current.template, rendered, found.data);
    return { status: rendered.head.notFound ? 404 : 200, html: backend ? injectSiteData(html, siteData) : html };
  }

  /** sitemap.xml from the live content, or null when part of it is unknown. */
  async function sitemap() {
    const current = await loadSite();
    const content = await gather(current);
    if (!content.documents.complete || !content.news.complete) return null;
    const { documents, news, publications } = content;
    const day = (value) => (value ? new Date(value).toISOString().slice(0, 10) : '');
    const newest = (...values) => values.filter(Boolean).sort().pop() || '';
    const changed = (items) => newest(...items.map((i) => day(i.updatedAt || i.date)));
    const texts = (prefix) => day(backend.lastTextEdit(prefix));
    const team = backend.teamChanges();
    const legalDate = (text) => {
      const stated = /Last Updated:\s*([A-Z][a-z]+ \d{1,2}, \d{4})/.exec(text);
      return stated ? day(`${stated[1]} UTC`) : '';
    };
    const lists = [changed(documents.items), changed(news.items), changed(publications.items)];

    // [path, last change]. A page whose last change is not known gets no date.
    // Left out on purpose: /gallery (noindex until it has real photos).
    const urls = [
      ['/', newest(texts('home:'), ...lists)],
      ['/about', newest(texts('about:'), ...[...team.values()].map(day))],
      ...content.team.map((m) => [`/experts/${m.slug}`, day(team.get(m.slug))]),
      ['/focus-areas', texts('common:focusAreas.')],
      ['/consultancy', texts('common:consultancy.')],
      ['/repository', lists[0]],
      ...documents.items.map((d) => [`/repository/${d.id}`, day(d.updatedAt)]),
      ['/publications', lists[2]],
      ...publications.items.map((p) => [`/publications/${encodeURIComponent(p.slug)}`, day(p.updatedAt || p.date)]),
      ['/news', lists[1]],
      ...news.items.map((a) => [`/news/${encodeURIComponent(a.slug)}`, day(a.updatedAt || a.date)]),
      ['/contact', texts('contact:')],
      ...Object.entries(current.legal).map(([name, text]) => [`/legal/${name}`, legalDate(text)]),
    ];
    const entries = urls.map(([url, lastmod]) => (
      `  <url>\n    <loc>${escapeHtml(SITE_URL + url)}</loc>\n${lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : ''}  </url>`
    ));
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;
  }

  return { page, sitemap, warmUp: () => wordpress.get() };
}

module.exports = { createSsr, createWordPressLists, fillTemplate };
