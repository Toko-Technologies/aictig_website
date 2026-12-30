/**
 * Production server for AICTiG website.
 *
 * Serves the Vite-built SPA from dist/ and proxies WordPress API
 * requests internally so Apache never has to proxy to itself.
 *
 * Apache only needs:  ProxyPass / http://localhost:3001/
 */
const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const path = require('path');
const fs = require('fs');
const { createBackend, injectSiteData } = require('./server/backend.cjs');
const { createShareMeta, applyShareMeta } = require('./server/share-meta.cjs');
const { createSsr } = require('./server/ssr.cjs');
const { canonicalHost } = require('./server/canonical-host.cjs');

const app = express();
const PORT = process.env.PORT || 3001;
const DIST_DIR = path.join(__dirname, 'dist');

// Apache forwards requests from the same machine; trust it for the visitor's IP
// (used to rate-limit dashboard sign-in attempts).
app.set('trust proxy', 'loopback');
app.disable('x-powered-by');

// aictig.org -> www.aictig.org
app.use(canonicalHost);

// ─── WordPress backend ────────────────────────────────────────────
// be.aictig.org resolves to the server's own IP via /etc/hosts
// (77.237.243.210) so the connection stays local — no Cloudflare
// round-trip, no SNI mismatch.
// AICTIG_WP_BACKEND is only for testing against another WordPress.
const WP_BACKEND = process.env.AICTIG_WP_BACKEND || 'https://be.aictig.org';

// ─── GraphQL proxy: /wp-graphql → WordPress WPGraphQL ────────────
app.use('/wp-graphql', createProxyMiddleware({
  target: WP_BACKEND + '/index.php?graphql',
  changeOrigin: true,
  secure: false,
  ignorePath: true,
}));

// ─── Documents proxy: /documents/* → wp-content/uploads/* ────────
app.use('/documents', createProxyMiddleware({
  target: WP_BACKEND,
  changeOrigin: true,
  secure: false,
  pathRewrite: { '^/': '/wp-content/uploads/' },
}));

// ─── Matomo analytics proxy: /m/* → analytics.aictig.org ─────────
// Proxying through the main domain avoids ad-blocker interference.
const MATOMO_BACKEND = 'https://analytics.aictig.org';

app.use('/m/matomo.js', createProxyMiddleware({
  target: MATOMO_BACKEND + '/matomo.js',
  changeOrigin: true,
  secure: false,
  ignorePath: true,
}));

app.use('/m/matomo.php', createProxyMiddleware({
  target: MATOMO_BACKEND + '/matomo.php',
  changeOrigin: true,
  secure: false,
  ignorePath: false,
  pathRewrite: { '^/m/matomo.php': '/matomo.php' },
}));

// --- Backend: dashboard API, public content API, uploaded images ---
// See server/backend.cjs. Data lives in AICTIG_DATA_DIR (default ./data).
// If the backend cannot start (for example the data folder is missing or not
// writable), the public website keeps working with its built-in texts and
// only the dashboard reports the problem.
let backend = null;
try {
  backend = createBackend();
  app.use(backend.router);
} catch (err) {
  console.error('[backend] Could not start the dashboard backend. The public site runs with built-in texts.', err);
  app.use('/api/admin', (req, res) => res.status(503).json({
    error: 'The dashboard is not available right now: the server could not open its data folder. Please contact the website administrator.',
  }));
}
// Older articles still live in WordPress; ask for them through the proxy above.
const shareMeta = backend && createShareMeta({
  library: backend.library,
  wpGraphqlUrl: `http://127.0.0.1:${PORT}/wp-graphql`,
});
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Complete pages and the sitemap; see server/ssr.cjs.
const ssr = createSsr({
  distDir: DIST_DIR,
  backend,
  wpGraphqlUrl: `http://127.0.0.1:${PORT}/wp-graphql`,
});

app.get('/sitemap.xml', async (req, res) => {
  let xml = null;
  try {
    xml = await ssr.sitemap();
  } catch (err) {
    console.error('[sitemap]', err);
  }
  // Never a partial list: search engines keep the previous one and ask again.
  if (!xml) return res.status(503).set('Retry-After', '300').type('text').send('The sitemap is not available right now.');
  res.setHeader('Cache-Control', 'no-cache');
  return res.type('application/xml').send(xml);
});

// Server code for rendering, not a public file.
app.use('/server', (req, res) => res.status(404).end());

// --- Static files from Vite build ---
// index: false so "/" goes through the SPA handler below, which adds the
// edited texts to the page.
// Files in /assets have a content hash in their name and never change, so
// browsers may keep them for a year without asking again. Other files (flags,
// team photos, logos) are kept for a day.
app.use(express.static(DIST_DIR, {
  index: false,
  setHeaders(res, filePath) {
    const rel = path.relative(DIST_DIR, filePath).split(path.sep).join('/');
    let value = 'public, max-age=86400';
    if (rel.startsWith('assets/')) value = 'public, max-age=31536000, immutable';
    else if (rel.endsWith('.html')) value = 'no-cache';
    res.setHeader('Cache-Control', value);
  },
}));

// ─── Pages ───────────────────────────────────────────────────────
const INDEX_FILE = path.join(DIST_DIR, 'index.html');
let indexCache = { mtimeMs: 0, html: '' };
function readIndexHtml() {
  const { mtimeMs } = fs.statSync(INDEX_FILE);
  if (mtimeMs !== indexCache.mtimeMs) {
    indexCache = { mtimeMs, html: fs.readFileSync(INDEX_FILE, 'utf8') };
  }
  return indexCache.html;
}

app.get('*', async (req, res) => {
  // Don't serve index.html for missing static assets
  if (/\.\w+$/.test(req.path)) {
    return res.status(404).end();
  }
  const isAdmin = /^\/admin(\/|$)/i.test(req.path);
  if (isAdmin) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Frame-Options', 'DENY');
  }
  res.setHeader('Cache-Control', 'no-cache');

  if (!isAdmin) {
    try {
      const search = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
      const page = await ssr.page(req.path, search);
      if (page.html) return res.status(page.status).type('html').send(page.html);
      // WordPress is down and there is no copy: "try again later", with the
      // page below, which keeps trying in the browser.
      res.status(page.status).set('Retry-After', '120');
    } catch (err) {
      console.error('[ssr]', req.path, err);
    }
  }

  // The dashboard, or a page that could not be rendered: the browser draws it.
  let html = readIndexHtml();
  // Link previews (WhatsApp, LinkedIn, ...) for a news article or publication
  // show its own title, summary and cover image.
  try {
    const meta = shareMeta && await shareMeta.metaFor(req.path);
    if (meta) html = applyShareMeta(html, meta);
  } catch (err) {
    console.error('[share-meta]', err);
  }
  return res.type('html').send(backend ? injectSiteData(html, backend.siteData()) : html);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`AICTiG server running on http://0.0.0.0:${PORT}`);
  // Have the WordPress lists ready before the first visitor asks.
  ssr.warmUp().catch((err) => console.error('[ssr] warm-up', err));
});
