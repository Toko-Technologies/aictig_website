/**
 * Content the server already looked up for the page it is sending.
 *
 * On the server it is set just before a page is rendered (rendering is
 * synchronous, so requests cannot mix). The browser reads the same data from
 * window.__AICTIG_PAGE__, so the first render matches the HTML and nothing is
 * downloaded twice. It only describes the first page: App.tsx clears it when
 * the visitor moves on, and pages then load their content as usual.
 */
import type { GalleryImage, NewsArticle, Policy, Publication } from '../types';
import type { TeamMember } from '../content/team';

export interface PageData {
  /** The page this belongs to, without a trailing slash. */
  path?: string;
  updates?: { text: string; link: string }[];
  team?: TeamMember[];
  home?: {
    policies: Policy[]; publications: Publication[]; news: NewsArticle[];
    totalPolicies: number; totalPublications: number;
  };
  documents?: Policy[];
  news?: NewsArticle[];
  publications?: Publication[];
  document?: { item: Policy | null; related: Policy[] };
  article?: { item: NewsArticle | null; related: NewsArticle[] };
  publication?: { item: Publication | null };
  gallery?: GalleryImage[];
  legal?: string;
}

declare global {
  interface Window {
    __AICTIG_PAGE__?: PageData;
  }
}

let current: PageData = {};

export const cleanPath = (pathname: string) => pathname.replace(/\/+$/, '') || '/';

export function setPageData(data: PageData): void {
  current = data;
}

/** Data for this page, or an empty object when the page must load its own. */
export function getPageData(pathname: string): PageData {
  return current.path === cleanPath(pathname) ? current : {};
}
