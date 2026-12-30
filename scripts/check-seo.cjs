/**
 * Check what search engines receive, without running JavaScript.
 *
 *   node scripts/check-seo.cjs                          the live site
 *   node scripts/check-seo.cjs http://localhost:3001    another server
 *
 * Reads the sitemap, opens every address in it plus the list pages, and checks
 * status codes, headings, body text, unique titles and descriptions, canonical
 * addresses and structured data. Read-only. Exits with an error if anything fails.
 */
const base = (process.argv[2] || 'https://www.aictig.org').replace(/\/$/, '');
const SITE = 'https://www.aictig.org';
const problems = [];
const fail = (page, text) => problems.push(`${page}: ${text}`);

const get = (page, options) => fetch(base + page, { redirect: 'manual', signal: AbortSignal.timeout(30000), ...options });
const first = (html, pattern) => (pattern.exec(html) || [])[1];
const textOf = (html) => html.replace(/<(script|style|header|footer|noscript)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

async function checkPage(page, seen) {
  const res = await get(page);
  if (res.status !== 200) return fail(page, `status ${res.status}`);
  const html = await res.text();
  const body = html.slice(html.indexOf('<body'));
  const h1 = textOf(first(body, /<h1[^>]*>([\s\S]*?)<\/h1>/) || '');
  if (!h1) fail(page, 'no main heading');
  if (textOf(body).length < h1.length + 40) fail(page, 'no body text');
  for (const [what, value] of [
    ['title', first(html, /<title>([^<]*)<\/title>/)],
    ['description', first(html, /<meta name="description" content="([^"]*)"/)],
  ]) {
    if (!value) fail(page, `no ${what}`);
    else if (seen[what].has(value)) fail(page, `same ${what} as ${seen[what].get(value)}`);
    else seen[what].set(value, page);
  }
  const canonical = first(html, /<link rel="canonical" href="([^"]*)"/);
  if (canonical !== SITE + page) fail(page, `canonical is ${canonical}`);
  if (first(html, /<meta property="og:url" content="([^"]*)"/) !== canonical) fail(page, 'og:url differs from canonical');
  if (/__cf_email__|\/email-protection/.test(html)) fail(page, 'Cloudflare hides its email addresses');
  if (/hreflang=/.test(html)) fail(page, 'has hreflang');
  if (/wa\.me\/0+"/.test(html)) fail(page, 'has the placeholder WhatsApp link');
  const types = [];
  for (const [, json] of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const data = JSON.parse(json);
      (data['@graph'] || [data]).forEach((node) => types.push(node['@type']));
    } catch { fail(page, 'structured data is not valid JSON'); }
  }
  const wanted = [
    [/^\/experts\/./, ['Person']], [/^\/news\/./, ['NewsArticle']], [/^\/publications\/./, ['Article']],
    [/^\/repository\/./, ['Legislation', 'DigitalDocument']],
  ].find(([pattern]) => pattern.test(page));
  if (wanted && !wanted[1].some((t) => types.includes(t))) fail(page, `no ${wanted[1].join(' or ')} structured data`);
  if (page !== '/' && !types.includes('BreadcrumbList')) fail(page, 'no BreadcrumbList');
  return html;
}

async function main() {
  const sitemap = await get('/sitemap.xml');
  if (sitemap.status !== 200) throw new Error(`sitemap.xml: status ${sitemap.status}`);
  const pages = [...(await sitemap.text()).matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1].replace(SITE, '') || '/');
  if (new Set(pages).size !== pages.length) fail('/sitemap.xml', 'lists a page twice');

  // The list pages are followed through their links, like a crawler would.
  const seen = { title: new Map(), description: new Map() };
  const linked = new Set();
  const queue = [...pages, '/gallery'];
  const known = new Set(queue);
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const page = queue.shift();
      const html = await checkPage(page, seen).catch((err) => fail(page, err.message));
      if (!html || !/^\/(repository|news|publications)(\?|$)/.test(page)) continue;
      for (const [, href] of html.matchAll(/<a [^>]*?href="(\/[^"]*)"/g)) {
        linked.add(href);
        if (/\?page=\d+$/.test(href) && !known.has(href)) { known.add(href); queue.push(href); }
      }
    }
  }));
  const documents = pages.filter((p) => /^\/(repository|news|publications)\/./.test(p));
  documents.filter((p) => !linked.has(p)).forEach((p) => fail(p, 'not linked from any list page'));

  for (const page of ['/no-such-page', '/repository/999999999', '/news/no-such-article', '/publications/no-such-item', '/legal/no-such-page', '/experts/nobody', '/repository?page=99999']) {
    const { status } = await get(page);
    if (status !== 404) fail(page, `status ${status}, expected 404`);
  }
  if (base === SITE) {
    const res = await fetch('https://aictig.org/repository?page=2', { redirect: 'manual' });
    if (res.status !== 301 || res.headers.get('location') !== `${SITE}/repository?page=2`) fail('https://aictig.org', `status ${res.status} to ${res.headers.get('location')}`);
  }

  console.log(`${base}: ${pages.length} addresses in the sitemap (${documents.length} documents and articles), ${known.size} pages checked`);
  if (problems.length) {
    console.log(problems.join('\n'));
    process.exitCode = 1;
  } else console.log('All checks passed.');
}

main().catch((err) => { console.error(err.message); process.exitCode = 1; });
