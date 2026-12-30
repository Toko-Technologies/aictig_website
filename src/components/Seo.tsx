import { useContext, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HeadCollector } from '../context/HeadCollector';
import { cleanPath } from '../ssr/pageData';
import { buildHead, JSONLD_ID, type Head, type HeadInput } from '../utils/seo';

interface SeoProps extends Partial<Pick<HeadInput, 'keywords' | 'image' | 'type' | 'crumbs' | 'crumbName' | 'jsonLd' | 'noindex' | 'notFound'>> {
  /** Page title; the site name is added. Left out on the home page. */
  title?: string;
  description?: string;
  /** Canonical path. Default: the current address without a trailing slash. */
  path?: string;
}

const DEFAULT_KEYWORDS = ['cybersecurity', 'Africa', 'policy', 'governance', 'research'];

export default function Seo({
  title,
  description = 'African Institute for Cybersecurity & Tele-Informatics Governance - Research, policies, and publications on cybersecurity governance across Africa.',
  keywords = DEFAULT_KEYWORDS,
  path,
  ...rest
}: SeoProps) {
  const { t, i18n } = useTranslation('common');
  const { pathname } = useLocation();
  const collect = useContext(HeadCollector);

  const head = buildHead({
    ...rest,
    title: title ? `${title} | ${t('siteName')}` : `${t('siteName')} - ${t('siteFullName')}`,
    siteName: t('siteFullName'),
    description,
    keywords,
    path: path ?? cleanPath(pathname),
    lang: i18n.language,
  });
  collect?.(head);

  const serialized = JSON.stringify(head);
  useEffect(() => applyHead(JSON.parse(serialized)), [serialized]);

  return null;
}

function applyHead(head: Head) {
  document.title = head.title;

  for (const { attr, key, content } of head.metas) {
    let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  }
  if (!head.metas.some((m) => m.key === 'robots')) document.querySelector('meta[name="robots"]')?.remove();

  let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!head.canonical) {
    canonical?.remove();
  } else {
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', head.canonical);
  }

  let script = document.getElementById(JSONLD_ID) as HTMLScriptElement | null;
  if (!head.jsonLd) {
    script?.remove();
  } else {
    if (!script) {
      script = document.createElement('script');
      script.id = JSONLD_ID;
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }
    script.textContent = head.jsonLd;
  }
}
