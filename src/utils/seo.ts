/**
 * Everything a page puts in <head>, as plain data.
 *
 * The server writes these tags into the HTML it sends (src/entry-server.tsx)
 * and the browser keeps them up to date while visitors move between pages
 * (components/Seo.tsx). Both use buildHead(), so the title, canonical address
 * and structured data can never differ between the two.
 */
import type { NewsArticle, Policy, Publication } from '../types';
import type { TeamMember } from '../content/team';

export const SITE_URL = 'https://www.aictig.org';
const DEFAULT_IMAGE = '/logo-aictig.png';
const DESCRIPTION_MAX = 200;
export const JSONLD_ID = 'seo-jsonld';

type Json = Record<string, unknown>;
export interface Crumb { name: string; path: string }

export interface HeadInput {
  title: string;
  siteName: string;
  description: string;
  /** Canonical path, including ?page=N where it applies. */
  path: string;
  keywords?: string[];
  image?: string;
  type?: string;
  lang: string;
  /** Pages above this one, for BreadcrumbList (Home and the page itself are added). */
  crumbs?: Crumb[];
  crumbName?: string;
  jsonLd?: Json;
  noindex?: boolean;
  notFound?: boolean;
}

export interface Head {
  title: string;
  metas: { attr: 'name' | 'property'; key: string; content: string }[];
  /** null on error pages, which have no canonical address. */
  canonical: string | null;
  jsonLd: string | null;
  notFound: boolean;
}

/** Cut to a search-result length at a word boundary. */
export function shorten(text: string, max = DESCRIPTION_MAX): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, '')}…`;
}

export function absoluteUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

/** "?page=3" -> 3. Anything that is not a whole number above 0 is page 1. */
export function parsePage(value: string | null): number {
  return value && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : 1;
}

/** The address of page N of a list; page 1 is the list itself. */
export function pagePath(base: string, page: number): string {
  return page > 1 ? `${base}?page=${page}` : base;
}

const LOCALES: Record<string, string> = {
  en: 'en_US', ar: 'ar_SA', sw: 'sw_KE', fr: 'fr_FR', ru: 'ru_RU', zh: 'zh_CN', pt: 'pt_PT',
};

export function buildHead(input: HeadInput): Head {
  const url = absoluteUrl(input.path);
  const image = absoluteUrl(input.image || DEFAULT_IMAGE);
  const description = shorten(input.description);
  const metas: Head['metas'] = [
    { attr: 'name', key: 'description', content: description },
    { attr: 'property', key: 'og:type', content: input.type || 'website' },
    { attr: 'property', key: 'og:url', content: url },
    { attr: 'property', key: 'og:title', content: input.title },
    { attr: 'property', key: 'og:description', content: description },
    { attr: 'property', key: 'og:image', content: image },
    { attr: 'property', key: 'og:image:alt', content: input.title },
    { attr: 'property', key: 'og:site_name', content: input.siteName },
    { attr: 'property', key: 'og:locale', content: LOCALES[input.lang] || 'en_US' },
    { attr: 'name', key: 'twitter:card', content: 'summary_large_image' },
    { attr: 'name', key: 'twitter:title', content: input.title },
    { attr: 'name', key: 'twitter:description', content: description },
    { attr: 'name', key: 'twitter:image', content: image },
  ];
  if (input.keywords?.length) metas.push({ attr: 'name', key: 'keywords', content: input.keywords.join(', ') });
  if (input.notFound || input.noindex) metas.push({ attr: 'name', key: 'robots', content: 'noindex' });
  if (input.notFound) return { title: input.title, metas, canonical: null, jsonLd: null, notFound: true };

  const graph: Json[] = [{
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name: input.title,
    description,
    inLanguage: input.lang,
    primaryImageOfPage: { '@type': 'ImageObject', url: image },
    isPartOf: { '@id': `${SITE_URL}/#website` },
  }];
  if (input.crumbName) {
    const trail = [{ name: 'Home', path: '/' }, ...(input.crumbs || []), { name: input.crumbName, path: input.path }];
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: trail.map((crumb, i) => ({
        '@type': 'ListItem', position: i + 1, name: crumb.name, item: absoluteUrl(crumb.path),
      })),
    });
  }
  if (input.jsonLd) graph.push({ ...input.jsonLd, mainEntityOfPage: { '@id': `${url}#webpage` } });
  return {
    title: input.title,
    metas,
    canonical: url,
    jsonLd: JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }),
    notFound: false,
  };
}

// ── Structured data for each kind of content ───────────────────────
// Only facts AICTiG entered are used; anything unknown is left out.

const ORGANIZATION = { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: 'AICTiG', url: SITE_URL };

const author = (name: string) => (name === 'AICTiG' ? ORGANIZATION : { '@type': 'Person', name });

/** Drop empty values, so nothing is claimed that is not known. */
function known(node: Json): Json {
  return Object.fromEntries(Object.entries(node).filter(([, v]) => (
    v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0)
  )));
}

// Legal instruments, by the words in the title AICTiG gave the document.
// Strategies, policies, studies and the like are described as documents.
const LEGAL_WORDS = /\b(acts?|laws?|bill|decree|regulations?|code|ordinance|order|directive|convention|protocol|constitution|loi|lei|d[ée]cret)\b/i;
const NOT_LEGAL_WORDS = /\b(strategy|strat[ée]gie|policy|politique|plan|guidelines?|guide|study|report|review|framework|roadmap|declaration)\b/i;
export const isLegislation = (title: string) => LEGAL_WORDS.test(title) && !NOT_LEGAL_WORDS.test(title);

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export function documentJsonLd(doc: Policy): Json {
  const place = doc.country || doc.organization;
  const law = isLegislation(doc.title);
  return known({
    '@type': law ? 'Legislation' : 'DigitalDocument',
    '@id': `${SITE_URL}/repository/${doc.id}#document`,
    name: doc.title,
    url: `${SITE_URL}/repository/${doc.id}`,
    description: doc.summary && shorten(doc.summary, 5000),
    ...(law
      ? { legislationJurisdiction: place, legislationDate: doc.year?.toString() }
      : { spatialCoverage: doc.country, sourceOrganization: doc.organization && { '@type': 'Organization', name: doc.organization }, datePublished: doc.year?.toString() }),
    inLanguage: doc.languageUnknown ? undefined : doc.languages,
    keywords: doc.themes,
    encoding: doc.fileUrl && known({
      '@type': 'MediaObject',
      contentUrl: absoluteUrl(encodeURI(decodeSafely(doc.fileUrl))),
      encodingFormat: MIME[doc.fileUrl.split('.').pop()?.toLowerCase() || ''],
    }),
  });
}

function decodeSafely(url: string): string {
  try { return decodeURI(url); } catch { return url; }
}

export function newsJsonLd(article: NewsArticle): Json {
  return known({
    '@type': 'NewsArticle',
    headline: article.title,
    description: shorten(article.excerpt),
    url: `${SITE_URL}/news/${encodeURIComponent(article.slug)}`,
    datePublished: article.date,
    dateModified: article.updatedAt,
    image: article.image && [absoluteUrl(article.image)],
    author: author(article.author),
    publisher: ORGANIZATION,
    keywords: article.tags,
  });
}

export function publicationJsonLd(pub: Publication): Json {
  return known({
    '@type': 'Article',
    headline: pub.title,
    description: shorten(pub.abstract),
    url: `${SITE_URL}/publications/${encodeURIComponent(pub.slug)}`,
    datePublished: pub.date || pub.year.toString(),
    dateModified: pub.updatedAt,
    image: pub.cover && [absoluteUrl(pub.cover)],
    author: pub.authors.map(author),
    publisher: ORGANIZATION,
    keywords: pub.tags,
  });
}

export function personJsonLd(member: TeamMember): Json {
  return known({
    '@type': 'Person',
    '@id': `${SITE_URL}/experts/${member.slug}#person`,
    name: member.name,
    jobTitle: member.role,
    description: member.summary,
    url: `${SITE_URL}/experts/${member.slug}`,
    image: member.photo && absoluteUrl(member.photo),
    email: member.email && `mailto:${member.email}`,
    worksFor: ORGANIZATION,
    knowsAbout: member.expertise,
    sameAs: [member.linkedin, member.googleScholar].filter(Boolean),
  });
}

/** Browser and share title of a document. Three pairs share a title, so those get their number too. */
export function documentTitle(doc: Policy): string {
  return doc.sharedTitle ? `${doc.title} (document ${doc.id})` : doc.title;
}

/** AICTiG's summary, or the document's own details when there is none. */
export function documentDescription(doc: Policy): string {
  const place = doc.country || doc.organization;
  const details = [place, doc.year].filter(Boolean).join(', ');
  const text = doc.summary || `${doc.title}${details ? ` — ${details}` : ''}`;
  return doc.sharedTitle ? `${shorten(text, 170)} (document ${doc.id})` : text;
}
