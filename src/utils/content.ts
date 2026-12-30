/**
 * Website content from both sources, as one list:
 *  - items added in the admin dashboard (stored in the site's own database,
 *    read from /api/content/...), and
 *  - older items published through WordPress (read from WordPress exactly as
 *    before, see ./graphql.ts, which is not changed).
 *
 * Pages import from here instead of ./graphql. If one source is unavailable,
 * the other is still shown. Dashboard items have ids starting with "local-".
 */
import type { NewsArticle, Policy, Publication } from '../types';
import places from '../../shared/places.json';
import * as wordpress from './graphql';
import { sanitizeRichHtml } from './sanitizeHtml';

const LOCAL_PREFIX = 'local-';

export interface LocalPost {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  image: string;
  tags: string[];
  type: string;
  authors: string[];
  fileUrl: string;
  date: string;
  updatedAt?: number;
}

export interface LocalDocument {
  id: number;
  title: string;
  summary: string;
  fileUrl: string;
  year: number;
  country: string;
  organization: string;
  languages: string[];
  themes: string[];
  updatedAt?: number;
}

async function local<T>(path: string): Promise<T> {
  const res = await fetch(`/api/content${path}`);
  if (!res.ok) throw new Error(`Content request failed (${res.status})`);
  return res.json();
}

const orEmpty = <T>(promise: Promise<T[]>) => promise.catch(() => [] as T[]);

// ── Shared cache for the full lists ────────────────────────────────
//
// Loading the repository from WordPress takes several requests, and the
// header, home page, search and list pages all need the same lists. Each
// list is fetched once and shared: in memory while the tab is open, and in
// sessionStorage so a reload is instant too. After LIST_TTL the next request
// fetches fresh data. Detail pages first look in the cached lists, so opening
// an item from a list shows it immediately.

const LIST_TTL = 5 * 60 * 1000;
const SESSION_PREFIX = 'aictig_list_v2:';

interface ListEntry {
  ts: number;
  promise: Promise<unknown[]>;
  data?: unknown[];
}
const lists = new Map<string, ListEntry>();

function readSession<T>(key: string): { ts: number; data: T[] } | null {
  try {
    const raw = sessionStorage.getItem(SESSION_PREFIX + key);
    return raw ? (JSON.parse(raw) as { ts: number; data: T[] }) : null;
  } catch {
    return null;
  }
}

function writeSession(key: string, data: unknown[]) {
  try {
    sessionStorage.setItem(SESSION_PREFIX + key, JSON.stringify({ ts: Date.now(), data }));
  } catch { /* storage full: the memory cache still works */ }
}

function cachedList<T>(key: string, loader: () => Promise<T[]>): Promise<T[]> {
  const now = Date.now();
  let entry = lists.get(key);

  if (!entry || now - entry.ts >= LIST_TTL) {
    const stored = readSession<T>(key);
    if (stored && now - stored.ts < LIST_TTL) {
      entry = { ts: stored.ts, promise: Promise.resolve(stored.data), data: stored.data };
    } else {
      const fresh: ListEntry = { ts: now, promise: Promise.resolve([]) };
      fresh.promise = loader().then((data) => {
        if (data.length) {
          fresh.data = data;
          writeSession(key, data);
        } else {
          // Nothing came back (both sources down?): try again next time.
          lists.delete(key);
        }
        return data;
      }).catch((err) => {
        lists.delete(key);
        throw err;
      });
      entry = fresh;
    }
    lists.set(key, entry);
  }
  // A copy, so a page that sorts its list does not reorder it for others.
  return entry.promise.then((data) => (data as T[]).slice());
}

/** An already-loaded list, without starting a request. */
function peekList<T>(key: string): T[] | null {
  const entry = lists.get(key);
  if (entry?.data && Date.now() - entry.ts < LIST_TTL) return entry.data as T[];
  const stored = readSession<T>(key);
  return stored && Date.now() - stored.ts < LIST_TTL ? stored.data : null;
}

/** Keep a list that came with the page (see ssr/pageData.ts), so it is not downloaded again. */
export function seedDocuments(data: Policy[]): void {
  if (data.length) lists.set('documents', { ts: Date.now(), promise: Promise.resolve(data), data });
}

// ── Mapping dashboard items to the shapes the pages already use ────
//
// `clean` is the HTML filter: the browser's own by default. The server, which
// has no DOM, passes the one in server/library.cjs (the same allowlist).

const isoTime = (ms?: number) => (ms ? new Date(ms).toISOString() : undefined);

export function toNewsArticle(p: LocalPost, clean: (html: string) => string = sanitizeRichHtml): NewsArticle {
  return {
    id: `${LOCAL_PREFIX}${p.id}`,
    title: p.title,
    slug: p.slug,
    date: p.date,
    updatedAt: isoTime(p.updatedAt),
    excerpt: p.excerpt,
    // Shown with dangerouslySetInnerHTML: cleaned here as well as on the server.
    body: clean(p.content),
    image: p.image,
    author: 'AICTiG',
    tags: p.tags,
  };
}

export function toPublication(p: LocalPost, clean: (html: string) => string = sanitizeRichHtml): Publication {
  return {
    id: `${LOCAL_PREFIX}${p.id}`,
    title: p.title,
    slug: p.slug,
    authors: p.authors.length ? p.authors : ['AICTiG'],
    date: p.date,
    updatedAt: isoTime(p.updatedAt),
    year: Number(p.date.slice(0, 4)),
    type: p.type || 'Article',
    abstract: p.excerpt,
    // Shown with dangerouslySetInnerHTML: cleaned here as well as on the server.
    content: clean(p.content),
    fileUrl: p.fileUrl,
    cover: p.image,
    tags: p.tags,
  };
}

export function toPolicy(d: LocalDocument): Policy {
  const country = places.countries.find((c) => c.name === d.country);
  const org = places.organizations.find((o) => o.key === d.organization);
  const level = (org ? org.level : 'national') as Policy['level'];
  return {
    id: `${LOCAL_PREFIX}${d.id}`,
    title: d.title,
    country: country ? country.name : '',
    countryCode: country ? country.iso2 : '',
    region: country ? country.region : '',
    year: d.year,
    type: level,
    level,
    organization: org ? org.label : undefined,
    organizationKey: org ? org.key : undefined,
    languages: d.languages.length ? d.languages : ['en'],
    summary: d.summary,
    themes: d.themes,
    fileUrl: d.fileUrl,
    tags: d.themes.map((t) => t.toLowerCase().replace(/\s+/g, '-')),
    updatedAt: isoTime(d.updatedAt),
  };
}

// ── Combining both sources (used by the browser and the server) ────

export const mergeNews = (mine: NewsArticle[], theirs: NewsArticle[]) => (
  [...mine, ...theirs].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
);

/** One list, with documents that share a title marked so their pages can be told apart. */
export function mergeDocuments(mine: Policy[], theirs: Policy[]): Policy[] {
  const all = [...mine, ...theirs];
  const key = (d: Policy) => d.title.trim().toLowerCase();
  const seen = new Map<string, number>();
  all.forEach((d) => seen.set(key(d), (seen.get(key(d)) || 0) + 1));
  return all.map((d) => (seen.get(key(d))! > 1 ? { ...d, sharedTitle: true } : d));
}

export const relatedDocuments = (found: Policy, all: Policy[]) => all.filter(
  (p) => p.id !== found.id
    && (p.countryCode === found.countryCode || p.themes.some((theme) => found.themes.includes(theme))),
).slice(0, 3);

export const relatedNews = (found: NewsArticle, all: NewsArticle[]) => all.filter(
  (a) => a.slug !== found.slug && a.tags.some((tag) => found.tags.includes(tag)),
).slice(0, 3);

export function latestUpdates(news: NewsArticle[], pubs: Publication[], docs: Policy[], count: number) {
  // Documents without a year come last: their age is not known.
  const yearStart = (year: number | null) => (year ? new Date(`${year}-01-01`).getTime() : 0);
  return [
    ...news.map((a) => ({ text: a.title, link: `/news/${a.slug}`, date: new Date(a.date).getTime() })),
    ...pubs.map((p) => ({ text: p.title, link: `/publications/${p.slug}`, date: yearStart(p.year) })),
    ...docs.map((d) => ({ text: d.title, link: `/repository/${d.id}`, date: yearStart(d.year) })),
  ].sort((a, b) => b.date - a.date).slice(0, count).map(({ text, link }) => ({ text, link }));
}

// ── News ───────────────────────────────────────────────────────────

export function fetchNewsArticles(): Promise<NewsArticle[]> {
  return cachedList('news', async () => {
    const [mine, theirs] = await Promise.all([
      orEmpty(local<LocalPost[]>('/news').then((list) => list.map((p) => toNewsArticle(p)))),
      orEmpty(wordpress.fetchNewsArticles()),
    ]);
    return mergeNews(mine, theirs);
  });
}

export async function fetchNewsArticleBySlug(slug: string): Promise<NewsArticle | null> {
  const known = peekList<NewsArticle>('news')?.find((a) => a.slug === slug);
  if (known?.body) return known;
  try {
    return toNewsArticle(await local<LocalPost>(`/news/${encodeURIComponent(slug)}`));
  } catch {
    return wordpress.fetchNewsArticleBySlug(slug);
  }
}

// ── Publications ───────────────────────────────────────────────────

export function fetchPublications(): Promise<Publication[]> {
  return cachedList('publications', async () => {
    const [mine, theirs] = await Promise.all([
      orEmpty(local<LocalPost[]>('/publications').then((list) => list.map((p) => toPublication(p)))),
      orEmpty(wordpress.fetchPublications()),
    ]);
    return [...mine, ...theirs];
  });
}

export async function fetchPublicationBySlug(slug: string): Promise<Publication | null> {
  const known = peekList<Publication>('publications')?.find((p) => p.slug === slug);
  if (known?.content) return known;
  try {
    return toPublication(await local<LocalPost>(`/publications/${encodeURIComponent(slug)}`));
  } catch {
    return wordpress.fetchPublicationBySlug(slug);
  }
}

// ── Repository documents ───────────────────────────────────────────

export function fetchAllDocuments(): Promise<Policy[]> {
  return cachedList('documents', async () => {
    const [mine, theirs] = await Promise.all([
      orEmpty(local<LocalDocument[]>('/documents').then((list) => list.map(toPolicy))),
      orEmpty(wordpress.fetchAllDocuments()),
    ]);
    return mergeDocuments(mine, theirs);
  });
}

export async function fetchDocumentById(id: string): Promise<Policy | null> {
  const known = peekList<Policy>('documents')?.find((d) => d.id === id);
  if (known) return known;
  if (id.startsWith(LOCAL_PREFIX)) {
    try {
      return toPolicy(await local<LocalDocument>(`/documents/${encodeURIComponent(id.slice(LOCAL_PREFIX.length))}`));
    } catch {
      return null;
    }
  }
  return wordpress.fetchDocumentById(id);
}

// ── Latest updates bar (same behaviour as before, both sources) ────

const UPDATES_CACHE_KEY = 'aictig_updates_v3';
const UPDATES_CACHE_TTL = 15 * 60 * 1000;

export async function fetchLatestUpdates(count = 10): Promise<{ text: string; link: string }[]> {
  try {
    const raw = sessionStorage.getItem(UPDATES_CACHE_KEY);
    if (raw) {
      const cached = JSON.parse(raw) as { ts: number; items: { text: string; link: string }[] };
      if (Date.now() - cached.ts < UPDATES_CACHE_TTL) return cached.items;
    }
  } catch { /* ignore a broken cache */ }

  const [news, pubs, docs] = await Promise.all([fetchNewsArticles(), fetchPublications(), fetchAllDocuments()]);
  const items = latestUpdates(news, pubs, docs, count);
  try {
    sessionStorage.setItem(UPDATES_CACHE_KEY, JSON.stringify({ ts: Date.now(), items }));
  } catch { /* storage full: not important */ }
  return items;
}
