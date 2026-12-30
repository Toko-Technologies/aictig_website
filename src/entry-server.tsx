/**
 * Server rendering. Built to dist/server/entry-server.js by vite.config.ts and
 * used by server/ssr.cjs, which looks up the content and sends the page.
 *
 * It renders the same components as the browser, in English, so search engines
 * and visitors get the same page.
 */
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { AppShell } from './App';
import { HeadCollector } from './context/HeadCollector';
import { applySiteData, type SiteData } from './content/siteContent';
import type { TeamMember } from './content/team';
import i18n from './i18n';
import { pageLoaders, preparePage, type PageName } from './pages/loaders';
import { cleanPath, setPageData, type PageData } from './ssr/pageData';
import type { GalleryImage, NewsArticle, Policy, Publication } from './types';
import { latestUpdates, relatedDocuments, relatedNews } from './utils/content';
import type { Head } from './utils/seo';

export { mergeDocuments, mergeNews, toNewsArticle, toPolicy, toPublication } from './utils/content';
export { configureGraphql, fetchAllDocuments, fetchNewsArticles, fetchPublications } from './utils/graphql';

/** `complete` is false while one of the two sources has never answered. */
interface Source<T> { items: T[]; complete: boolean }
export interface Content {
  documents: Source<Policy>;
  news: Source<NewsArticle>;
  publications: Source<Publication>;
  team: TeamMember[];
  gallery: GalleryImage[];
  legal: Record<string, string>;
}

/**
 * 'ok'          the content is known (the page itself reports a missing item)
 * 'missing'     not in the lists; worth asking WordPress again before saying 404
 * 'unavailable' WordPress has not answered, so nobody can tell
 */
export interface Resolved { state: 'ok' | 'missing' | 'unavailable'; data: PageData }

const HOME_ITEMS = 3;
const withoutBody = (a: NewsArticle): NewsArticle => ({ ...a, body: '' });
const withoutContent = (p: Publication): Publication => ({ ...p, content: '' });

function decode(segment: string): string | null {
  try { return decodeURIComponent(segment); } catch { return null; }
}

export function resolvePage(pathname: string, content: Content): Resolved {
  const { documents, news, publications, team } = content;
  const path = cleanPath(pathname);
  const data: PageData = { path };
  if (documents.complete) {
    data.updates = latestUpdates(news.items, publications.items, documents.items, 10);
  }
  const ok: Resolved = { state: 'ok', data };
  const unavailable: Resolved = { state: 'unavailable', data };
  const [, section = '', item, extra] = path.split('/');
  if (extra !== undefined) return ok; // no such page: the router shows "not found"
  const id = item === undefined ? undefined : decode(item);

  switch (section.toLowerCase()) {
    case '':
      if (documents.complete) {
        data.home = {
          policies: documents.items.slice(0, HOME_ITEMS),
          publications: publications.items.slice(0, HOME_ITEMS).map(withoutContent),
          news: news.items.slice(0, HOME_ITEMS).map(withoutBody),
          totalPolicies: documents.items.length,
          totalPublications: publications.items.length,
        };
      }
      return ok;
    case 'about':
    case 'experts':
      data.team = team;
      return ok;
    case 'gallery':
      data.gallery = content.gallery;
      return ok;
    case 'legal':
      if (id && Object.keys(content.legal).includes(id)) data.legal = content.legal[id];
      return ok;

    case 'repository': {
      if (id === undefined) {
        if (!documents.complete) return unavailable;
        data.documents = documents.items;
        return ok;
      }
      const found = documents.items.find((d) => d.id === id) ?? null;
      data.document = { item: found, related: found ? relatedDocuments(found, documents.items) : [] };
      // An id that could never exist needs no second look.
      if (found || !id || !/^(local-)?\d+$/.test(id)) return ok;
      return documents.complete ? { state: 'missing', data } : unavailable;
    }
    case 'news': {
      if (id === undefined) {
        if (!news.complete && !news.items.length) return unavailable;
        data.news = news.items.map(withoutBody);
        return ok;
      }
      const found = news.items.find((a) => a.slug === id) ?? null;
      data.article = { item: found, related: found ? relatedNews(found, news.items).map(withoutBody) : [] };
      if (found) return ok;
      return news.complete ? { state: 'missing', data } : unavailable;
    }
    case 'publications': {
      if (id === undefined) {
        if (!publications.complete && !publications.items.length) return unavailable;
        data.publications = publications.items.map(withoutContent);
        return ok;
      }
      const found = publications.items.find((p) => p.slug === id) ?? null;
      data.publication = { item: found };
      if (found) return ok;
      return publications.complete ? { state: 'missing', data } : unavailable;
    }
    default:
      return ok;
  }
}

// ── Texts edited in the dashboard ──────────────────────────────────

// The built-in English texts, copied before any edit is applied to them.
const ENGLISH = structuredClone(i18n.getDataByLanguage('en')) as Record<string, object>;
let appliedSite = '';

/** Start from the built-in texts each time, so "Restore original" works without a restart. */
function applyTexts(site: SiteData) {
  const english = { texts: { en: site.texts?.en || {} }, settings: site.settings };
  const key = JSON.stringify(english);
  if (key === appliedSite) return;
  for (const [ns, texts] of Object.entries(ENGLISH)) {
    i18n.removeResourceBundle('en', ns);
    i18n.addResourceBundle('en', ns, structuredClone(texts));
  }
  applySiteData(english);
  appliedSite = key;
}

/** Load every page's code. Call once before the first render(). */
export async function prepare(): Promise<void> {
  await Promise.all((Object.keys(pageLoaders) as PageName[]).map(preparePage));
}

/** The page's HTML and <head>. Synchronous, so two requests can never mix. */
export function render(url: string, data: PageData, site: SiteData): { html: string; head: Head } {
  let head: Head | null = null;
  applyTexts(site);
  setPageData(data);
  try {
    const html = renderToString(
      <HeadCollector.Provider value={(h) => { head = h; }}>
        <StaticRouter location={url}>
          <AppShell />
        </StaticRouter>
      </HeadCollector.Provider>,
    );
    if (!head) throw new Error(`The page at ${url} did not describe itself with <Seo>.`);
    return { html, head };
  } finally {
    setPageData({});
  }
}
