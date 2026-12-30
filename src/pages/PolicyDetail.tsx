import { useState, useEffect } from 'react';
import { useLocation, useParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowDownTrayIcon,
  BuildingLibraryIcon,
  CalendarIcon,
  DocumentTextIcon,
  EyeIcon,
  GlobeAltIcon,
  TagIcon,
} from '@heroicons/react/24/outline';
import Seo from '../components/Seo';
import Breadcrumbs from '../components/Breadcrumbs';
import CountryFlag from '../components/CountryFlag';
import Tag from '../components/Tag';
import PolicyCard from '../components/PolicyCard';
import { TextSkeleton } from '../components/Skeleton';
import { fetchDocumentById, fetchAllDocuments, relatedDocuments } from '../utils/content';
import { getPageData } from '../ssr/pageData';
import { documentDescription, documentJsonLd, documentTitle } from '../utils/seo';
import type { Policy } from '../types';

export default function PolicyDetail() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation(['repo', 'common']);
  const { pathname } = useLocation();
  const [sent] = useState(() => getPageData(pathname).document);
  const [policy, setPolicy] = useState<Policy | null>(sent?.item ?? null);
  const [relatedPolicies, setRelatedPolicies] = useState<Policy[]>(sent?.related ?? []);
  const [loading, setLoading] = useState(!sent);

  useEffect(() => {
    if (!id || getPageData(pathname).document) return;
    fetchDocumentById(id)
      .then((found) => {
        setPolicy(found);
        if (found) {
          // Fetch related policies by same country or themes
          fetchAllDocuments().then((data) => {
            setRelatedPolicies(relatedDocuments(found, data));
          });
        }
      })
      .catch((err) => console.error('Failed to fetch document:', err))
      .finally(() => setLoading(false));
  }, [id, pathname]);

  if (loading) {
    return (
      <main className="bg-neutral-50 min-h-screen py-16">
        <div className="container-custom">
          <TextSkeleton lines={10} />
        </div>
      </main>
    );
  }

  if (!policy) {
    return (
      <main className="bg-neutral-50 min-h-screen py-16">
        <Seo title="Document not found" description="This document does not exist." notFound />
        <div className="container-custom text-center">
          <DocumentTextIcon className="w-16 h-16 text-neutral-400 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-neutral-900 mb-2">
            {t('common:notFound')}
          </h1>
          <p className="text-neutral-600 mb-6">
            The policy you're looking for doesn't exist.
          </p>
          <Link to="/repository" className="btn-primary">
            {t('common:backToRepository')}
          </Link>
        </div>
      </main>
    );
  }

  return (
    <>
      <Seo
        title={documentTitle(policy)}
        description={documentDescription(policy)}
        path={`/repository/${policy.id}`}
        crumbs={[{ name: 'Repository', path: '/repository' }]}
        crumbName={policy.title}
        jsonLd={documentJsonLd(policy)}
        keywords={['policy', policy.country, ...policy.themes].filter(Boolean)}
        type="article"
      />
      <main className="bg-neutral-50 min-h-screen py-16">
        <div className="container-custom">
          <Breadcrumbs />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mt-8">
            {/* Main content */}
            <div className="lg:col-span-2">
              <article className="bg-white rounded-lg shadow-md p-8">
                {/* Header */}
                <div className="mb-6">
                  <div className="flex items-center gap-3 mb-4">
                    <CountryFlag countryCode={policy.countryCode} size="lg" />
                    <div>
                      <p className="text-sm text-neutral-600">{policy.country}</p>
                      <p className="text-xs text-neutral-500">{policy.region}</p>
                    </div>
                  </div>
                  <h1 className="text-2xl md:text-3xl font-bold text-neutral-900 mb-4">
                    {policy.title}
                  </h1>
                  <div className="flex flex-wrap gap-2 mb-4">
                    {policy.themes.map((theme) => (
                      <Tag key={theme} variant="primary">
                        {theme}
                      </Tag>
                    ))}
                  </div>
                </div>

                {/* Summary */}
                <section className="mb-8">
                  <h2 className="text-xl font-semibold text-neutral-900 mb-4">
                    {t('repo:detail.summary')}
                  </h2>
                  <p className="text-neutral-700 leading-relaxed">{policy.summary}</p>
                </section>

                {/* Tags */}
                {policy.tags.length > 0 && (
                  <section>
                    <h2 className="text-xl font-semibold text-neutral-900 mb-4">
                      {t('repo:detail.tags')}
                    </h2>
                    <div className="flex flex-wrap gap-2">
                      {policy.tags.map((tag) => (
                        <Tag key={tag}>{tag}</Tag>
                      ))}
                    </div>
                  </section>
                )}
              </article>
            </div>

            {/* Sidebar */}
            <div className="lg:col-span-1">
              <div className="bg-white rounded-lg shadow-md p-6 sticky top-24">
                <h2 className="text-lg font-semibold text-neutral-900 mb-4">
                  {t('repo:detail.metadata')}
                </h2>

                {/* Preview & Download buttons */}
                {policy.fileUrl && (
                  <div className="space-y-3 mb-6">
                    <a
                      href={policy.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary w-full inline-flex items-center justify-center gap-2"
                    >
                      <EyeIcon className="w-5 h-5" />
                      Preview Document
                    </a>
                    <a
                      href={policy.fileUrl}
                      download
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-primary-600 px-4 py-2.5 text-sm font-semibold text-primary-600 transition hover:bg-primary-50"
                    >
                      <ArrowDownTrayIcon className="w-5 h-5" />
                      {t('repo:detail.downloadPdf')}
                    </a>
                  </div>
                )}

                {/* Metadata */}
                <dl className="space-y-4 text-sm">
                  {policy.organization && (
                    <div>
                      <dt className="flex items-center gap-2 text-neutral-600 mb-1">
                        <BuildingLibraryIcon className="w-4 h-4" />
                        {t('repo:detail.organization', { defaultValue: 'Organization' })}
                      </dt>
                      <dd className="font-medium text-neutral-900">{policy.organization}</dd>
                    </div>
                  )}

                  {policy.level && policy.level !== 'national' && (
                    <div>
                      <dt className="flex items-center gap-2 text-neutral-600 mb-1">
                        <GlobeAltIcon className="w-4 h-4" />
                        {t('repo:detail.level', { defaultValue: 'Document Level' })}
                      </dt>
                      <dd className="font-medium text-neutral-900 capitalize">{policy.level}</dd>
                    </div>
                  )}

                  {policy.year && (
                    <div>
                      <dt className="flex items-center gap-2 text-neutral-600 mb-1">
                        <CalendarIcon className="w-4 h-4" />
                        {t('repo:detail.year')}
                      </dt>
                      <dd className="font-medium text-neutral-900">{policy.year}</dd>
                    </div>
                  )}

                  <div>
                    <dt className="flex items-center gap-2 text-neutral-600 mb-1">
                      <DocumentTextIcon className="w-4 h-4" />
                      {t('repo:detail.type')}
                    </dt>
                    <dd className="font-medium text-neutral-900">{policy.type}</dd>
                  </div>

                  <div>
                    <dt className="flex items-center gap-2 text-neutral-600 mb-1">
                      <GlobeAltIcon className="w-4 h-4" />
                      {t('repo:detail.languages')}
                    </dt>
                    <dd className="font-medium text-neutral-900">
                      {policy.languages.map((lang) => lang.toUpperCase()).join(', ')}
                    </dd>
                  </div>

                  <div>
                    <dt className="flex items-center gap-2 text-neutral-600 mb-1">
                      <TagIcon className="w-4 h-4" />
                      {t('repo:detail.themes')}
                    </dt>
                    <dd className="space-y-1">
                      {policy.themes.map((theme) => (
                        <div key={theme} className="text-neutral-900">
                          {theme}
                        </div>
                      ))}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>

          {/* Related policies */}
          {relatedPolicies.length > 0 && (
            <section className="mt-12">
              <h2 className="text-2xl font-bold text-neutral-900 mb-6">
                {t('repo:detail.relatedDocuments')}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {relatedPolicies.map((relatedPolicy) => (
                  <PolicyCard key={relatedPolicy.id} policy={relatedPolicy} />
                ))}
              </div>
            </section>
          )}
        </div>
      </main>
    </>
  );
}
