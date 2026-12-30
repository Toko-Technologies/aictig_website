// @vitest-environment node
/** Complete pages, status codes and the sitemap, as sent by the server (no JavaScript). */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import request from 'supertest';
import { createBackend } from '../../server/backend.cjs';
import { createUser } from '../../server/auth.cjs';
import { createSsr, createWordPressLists } from '../../server/ssr.cjs';
import { canonicalHost } from '../../server/canonical-host.cjs';

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

const SITE = 'https://www.aictig.org';
const wpDocument = (id: number, title: string, categories: string[], description = '') => ({
  databaseId: id, title, description, mediaItemUrl: `https://be.aictig.org/wp-content/uploads/${id}.pdf`,
  modifiedGmt: '2026-03-23T19:11:42', categories: { nodes: categories.map((name) => ({ name })) },
});
const DOCUMENTS = [
  wpDocument(1, 'Benin Data Protection Act', ['2018', 'Benin', 'French', 'Data Protection']),
  wpDocument(2, 'Kenya Digital Strategy', ['Kenya', 'English']), // no year
  wpDocument(3, 'Same Title Law', ['2017', 'Togo', 'French']),
  wpDocument(4, 'Same Title Law', ['2017', 'Togo', 'French']),
  ...Array.from({ length: 16 }, (_, i) => wpDocument(100 + i, `Paper ${i}`, ['2020', 'Ghana', 'English'])),
];

let root: string;
let backend: ReturnType<typeof createBackend>;
let ssr: ReturnType<typeof createSsr>;
let user: { id: number; name: string };
let wordpressUp = true;

const meta = (html: string, pattern: RegExp) => pattern.exec(html)?.[1];
const canonical = (html: string) => meta(html, /<link rel="canonical" href="([^"]*)"/);
const title = (html: string) => meta(html, /<title>([^<]*)<\/title>/);
const graph = (html: string) => JSON.parse(meta(html, /id="seo-jsonld">([\s\S]*?)<\/script>/)!)['@graph'] as Record<string, unknown>[];
const visible = (html: string) => html.slice(html.indexOf('<div id="root">')).replace(/<script[\s\S]*?<\/script>/g, '');

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'aictig-ssr-test-'));
  const dist = path.join(root, 'dist');
  fs.cpSync('public/content', path.join(dist, 'content'), { recursive: true });
  fs.cpSync('public/data', path.join(dist, 'data'), { recursive: true });
  fs.copyFileSync('index.html', path.join(dist, 'index.html'));

  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string }) => {
    if (!wordpressUp) return new Response('', { status: 502 });
    const { query } = JSON.parse(init.body);
    const list = { pageInfo: { hasNextPage: false, endCursor: null }, nodes: query.includes('mediaItems') ? DOCUMENTS : [] };
    return Response.json({ data: { mediaItems: list, posts: list } });
  }));

  backend = createBackend({ dataDir: path.join(root, 'data'), env: 'test', scheduleTranslation: false });
  user = createUser(backend.db, { name: 'Owner', email: 'owner@example.org', password: 'correct horse battery' });
  backend.library.savePost('news', null, {
    title: 'Africa & 5G', excerpt: 'A "short" summary.', content: '<p>The full $& story.</p>', date: '2025-12-19', tags: ['5G'],
  }, user);
  backend.library.savePost('news', null, { title: 'Secret draft', status: 'draft' }, user);
  ssr = createSsr({ distDir: dist, backend, wpGraphqlUrl: 'http://wp.test/', loadBundle: () => import('../entry-server') });
});

afterAll(() => {
  backend.db.close();
  fs.rmSync(root, { recursive: true, force: true });
  vi.unstubAllGlobals();
});

beforeEach(() => { wordpressUp = true; });

describe('server-rendered pages', () => {
  it('gives every page its own heading, title, description and canonical', async () => {
    const seen = new Set<string>();
    const paths = ['/', '/about', '/experts/uchenna-jerome-orji', '/focus-areas', '/consultancy', '/repository',
      '/repository/1', '/repository/3', '/repository/4', '/publications', '/gallery', '/news', '/news/africa-5g',
      '/contact', '/legal/privacy', '/legal/terms'];
    for (const p of paths) {
      const { status, html } = await ssr.page(p);
      expect(status, p).toBe(200);
      expect(visible(html!), p).toMatch(/<h1[^>]*>[^<]/);
      expect(canonical(html!), p).toBe(SITE + p);
      expect(html, p).not.toMatch(/hreflang|JavaScript is required/);
      for (const value of [title(html!)!, meta(html!, /name="description" content="([^"]*)"/)!]) {
        expect(value, p).toBeTruthy();
        expect(seen.has(value), `${p}: ${value}`).toBe(false);
        seen.add(value);
      }
    }
  });

  it('sends the article text and NewsArticle data, safely escaped', async () => {
    const { html } = await ssr.page('/news/africa-5g');
    expect(visible(html!)).toContain('<p>The full $&amp; story.</p>');
    expect(html).toContain('content="A &quot;short&quot; summary."');
    const node = graph(html!).find((n) => n['@type'] === 'NewsArticle')!;
    expect(node).toMatchObject({ headline: 'Africa & 5G', datePublished: '2025-12-19' });
    expect(graph(html!).some((n) => n['@type'] === 'BreadcrumbList')).toBe(true);
  });

  it('keeps Cloudflare from rewriting the email addresses', async () => {
    const { html } = await ssr.page('/legal/privacy');
    const page = /<!--email_off--><div id="root">([\s\S]*)<\/div><!--\/email_off-->/.exec(html!)![1];
    expect(page).toMatch(/[\w.]+@[\w.]+/);
  });

  it('describes experts as Person, including closed profile sections', async () => {
    const { html } = await ssr.page('/experts/uchenna-jerome-orji');
    expect(graph(html!).find((n) => n['@type'] === 'Person')).toMatchObject({ name: 'Dr Uchenna Jerome Orji' });
    const member = backend.publicTeam().find((m: { slug: string }) => m.slug === 'uchenna-jerome-orji');
    expect((visible(html!).match(/<ol class="mt-4/g) || []).length).toBe(
      [member.projects, member.publications, member.conferences].filter((l) => l?.length).length,
    );
  });

  it('uses Legislation only for laws and never invents a year or key points', async () => {
    const law = graph((await ssr.page('/repository/1')).html!);
    expect(law.find((n) => n['@type'] === 'Legislation')).toMatchObject({ legislationDate: '2018', legislationJurisdiction: 'Benin' });

    const { html } = await ssr.page('/repository/2');
    const node = graph(html!).find((n) => n['@type'] === 'DigitalDocument')!;
    expect(node).not.toHaveProperty('datePublished');
    expect(visible(html!).split('<footer')[0]).not.toContain(String(new Date().getFullYear()));
    expect(html).not.toContain('Establishes regulatory framework');
  });

  it('links list pages, each with its own canonical', async () => {
    const one = (await ssr.page('/repository')).html!;
    expect(one).toContain('href="/repository?page=2"');
    const two = (await ssr.page('/repository', '?page=2')).html!;
    expect(canonical(two)).toBe(`${SITE}/repository?page=2`);
    expect(title(two)).not.toBe(title(one));
    expect(canonical((await ssr.page('/repository', '?page=1')).html!)).toBe(`${SITE}/repository`);
    expect(canonical((await ssr.page('/about/', '?utm_source=x')).html!)).toBe(`${SITE}/about`);
  });

  it('answers 404 for anything that does not exist', async () => {
    for (const [p, search] of [['/nope'], ['/a/b/c'], ['/repository/999'], ['/repository/local-9'], ['/repository/abc'],
      ['/news/secret-draft'], ['/publications/none'], ['/experts/nobody'], ['/legal/none'], ['/repository', '?page=9']]) {
      const { status, html } = await ssr.page(p, search);
      expect(status, p + (search || '')).toBe(404);
      expect(html, p).toContain('content="noindex"');
      expect(canonical(html!), p).toBeUndefined();
    }
  });

  it('shows dashboard edits at once, and the original again after a restore', async () => {
    const h1 = async () => /<h1[^>]*>([^<]*)/.exec(visible((await ssr.page('/contact')).html!))![1];
    const original = await h1();
    const edited = createSsr({ distDir: path.join(root, 'dist'), backend: { ...backend, siteData: () => ({ texts: { en: { 'contact:title': 'Write to us' } }, settings: {} }) }, wpGraphqlUrl: '', loadBundle: () => import('../entry-server') });
    expect((await edited.page('/contact')).html).toContain('Write to us');
    expect(await h1()).toBe(original);
  });
});

describe('sitemap', () => {
  it('lists every published item with its real change date, and nothing else', async () => {
    const xml = (await ssr.sitemap())!;
    const urls = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1].replace(SITE, ''));
    expect(urls.filter((u) => u.startsWith('/repository/'))).toHaveLength(DOCUMENTS.length);
    expect(urls).toContain('/news/africa-5g');
    expect(urls.join()).not.toMatch(/secret-draft|gallery|admin/);
    expect(xml).toContain(`<loc>${SITE}/repository/1</loc>\n    <lastmod>2026-03-23</lastmod>`);
    expect(xml).toContain(`<loc>${SITE}/legal/privacy</loc>\n    <lastmod>2025-10-23</lastmod>`);
    expect(xml).toContain(`<loc>${SITE}/focus-areas</loc>\n  </url>`); // never edited: no made-up date
    for (const url of urls) expect((await ssr.page(url)).status, url).toBe(200);
  });
});

describe('when WordPress is down', () => {
  const start = (saved: boolean) => {
    const dataDir = path.join(root, saved ? 'data' : 'empty');
    return createSsr({
      distDir: path.join(root, 'dist'), backend: { ...backend, config: { ...backend.config, dataDir } },
      wpGraphqlUrl: 'http://wp.test/', loadBundle: () => import('../entry-server'),
    });
  };

  it('says "try later" instead of 404 when nothing is known', async () => {
    wordpressUp = false;
    const cold = start(false);
    expect(await cold.page('/repository/1')).toEqual({ status: 503, html: null });
    expect((await cold.page('/repository')).status).toBe(503);
    expect(await cold.sitemap()).toBeNull();
    expect((await cold.page('/about')).status).toBe(200);
    expect((await cold.page('/news/africa-5g')).status).toBe(200);
  });

  it('uses the saved copy after a restart', async () => {
    wordpressUp = false;
    const restarted = start(true);
    expect((await restarted.page('/repository/1')).status).toBe(200);
    expect((await restarted.page('/repository/999')).status).toBe(503); // may be new: cannot tell
  });

  it('keeps the last list when WordPress suddenly returns nothing, and finds new items', async () => {
    let now = 1e12;
    let documents = [{ id: '1' }];
    const lists = createWordPressLists({ fetchLists: async () => ({ documents, news: [], publications: [] }), now: () => now });
    expect((await lists.get()).documents).toHaveLength(1);
    documents = [];
    now += 60_000;
    expect(await lists.confirm()).toBe(false);
    expect((await lists.get()).documents).toHaveLength(1);
    documents = [{ id: '1' }, { id: '2' }];
    now += 60_000;
    expect(await lists.confirm()).toBe(true);
    expect((await lists.get()).documents).toHaveLength(2);
  });
});

describe('aictig.org redirect', () => {
  const app = express();
  app.use(canonicalHost);
  app.use((req, res) => res.send('page'));

  it('sends pages to www with a 301, keeping path and query', async () => {
    for (const header of ['Host', 'X-Forwarded-Host']) {
      const res = await request(app).get('/repository?page=2').set(header, 'aictig.org');
      expect(res.status).toBe(301);
      expect(res.headers.location).toBe(`${SITE}/repository?page=2`);
    }
  });

  it('leaves www, health checks, form posts and background requests alone', async () => {
    expect((await request(app).get('/').set('X-Forwarded-Host', 'www.aictig.org')).status).toBe(200);
    expect((await request(app).get('/')).status).toBe(200);
    expect((await request(app).post('/api/contact').set('Host', 'aictig.org')).status).toBe(200);
    expect((await request(app).get('/api/site').set('Host', 'aictig.org')).status).toBe(200);
    expect((await request(app).get('/.well-known/acme-challenge/x').set('Host', 'aictig.org')).status).toBe(200);
  });
});
