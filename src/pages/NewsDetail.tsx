import { useState, useEffect } from 'react';
import { useLocation, useParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  CalendarIcon,
  ShareIcon,
  ArrowLeftIcon,
} from '@heroicons/react/24/outline';
import dayjs from 'dayjs';
import Seo from '../components/Seo';
import Breadcrumbs from '../components/Breadcrumbs';
import Tag from '../components/Tag';
import { useToast } from '../context/UiContext';
import { TextSkeleton } from '../components/Skeleton';
import { fetchNewsArticleBySlug, fetchNewsArticles, relatedNews } from '../utils/content';
import { getPageData } from '../ssr/pageData';
import { newsJsonLd } from '../utils/seo';
import type { NewsArticle } from '../types';

export default function NewsDetail() {
  const { slug } = useParams<{ slug: string }>();
  const { t } = useTranslation(['news', 'common']);
  const { showToast } = useToast();
  const { pathname } = useLocation();
  const [sent] = useState(() => getPageData(pathname).article);
  const [article, setArticle] = useState<NewsArticle | null>(sent?.item ?? null);
  const [relatedArticles, setRelatedArticles] = useState<NewsArticle[]>(sent?.related ?? []);
  const [loading, setLoading] = useState(!sent);

  useEffect(() => {
    if (!slug || getPageData(pathname).article) return;

    // Fetch the single article and related articles in parallel
    Promise.all([
      fetchNewsArticleBySlug(slug),
      fetchNewsArticles(),
    ])
      .then(([found, allArticles]) => {
        setArticle(found);

        // Find related articles by tags
        if (found) {
          setRelatedArticles(relatedNews(found, allArticles));
        }
      })
      .catch((err) => console.error('Failed to fetch article:', err))
      .finally(() => setLoading(false));
  }, [slug, pathname]);

  const handleShare = () => {
    if (navigator.share) {
      navigator
        .share({
          title: article?.title,
          text: article?.excerpt,
          url: window.location.href,
        })
        .catch(() => {});
    } else {
      navigator.clipboard.writeText(window.location.href);
      showToast(t('news:shareCopied'), 'success');
    }
  };

  if (loading) {
    return (
      <main className="bg-neutral-50 min-h-screen py-16">
        <div className="container-custom max-w-5xl">
          <TextSkeleton lines={15} />
        </div>
      </main>
    );
  }

  if (!article) {
    return (
      <main className="bg-neutral-50 min-h-screen py-16">
        <Seo title="Article not found" description="This article does not exist." notFound />
        <div className="container-custom text-center">
          <h1 className="text-2xl font-bold text-neutral-900 mb-2">
            {t('common:notFound')}
          </h1>
          <p className="text-neutral-600 mb-6">
            The article you're looking for doesn't exist.
          </p>
          <Link to="/news" className="btn-primary">
            {t('common:backToNews')}
          </Link>
        </div>
      </main>
    );
  }

  return (
    <>
      <Seo
        title={article.title}
        description={article.excerpt || `News from AICTiG: ${article.title}`}
        image={article.image}
        type="article"
        path={`/news/${encodeURIComponent(article.slug)}`}
        crumbs={[{ name: 'News', path: '/news' }]}
        crumbName={article.title}
        jsonLd={newsJsonLd(article)}
      />
      <main className="bg-neutral-50 min-h-screen py-8 md:py-12">
        <div className="container-custom max-w-5xl">
          <Breadcrumbs />

          {/* Back button */}
          <Link
            to="/news"
            className="inline-flex items-center gap-2 text-neutral-600 hover:text-neutral-900 mb-6 mt-6"
          >
            <ArrowLeftIcon className="w-4 h-4" />
            {t('news:backToNews')}
          </Link>

          <article className="bg-white rounded-lg shadow-md overflow-hidden">
            {/* Featured image */}
            {article.image && (
              <div className="aspect-[16/9] lg:aspect-[2/1] overflow-hidden bg-neutral-200">
                <img
                  src={article.image}
                  alt={`Featured image for ${article.title}`}
                  loading="eager"
                  decoding="async"
                  width="1200"
                  height="600"
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            {/* Content */}
            <div className="p-5 sm:p-8 lg:p-12">
              {/* Meta */}
              <div className="flex flex-wrap items-center gap-4 text-sm text-neutral-600 mb-4 md:mb-6">
                <div className="flex items-center gap-2">
                  <CalendarIcon className="w-4 h-4" />
                  <time dateTime={article.date}>
                    {dayjs(article.date).format('MMMM D, YYYY')}
                  </time>
                </div>
                <button
                  onClick={handleShare}
                  className="flex items-center gap-2 hover:text-primary-600 transition-colors"
                >
                  <ShareIcon className="w-4 h-4" />
                  {t('news:share')}
                </button>
              </div>

              {/* Title */}
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold leading-tight text-neutral-900 mb-4 md:mb-6">
                {article.title}
              </h1>

              {/* Tags */}
              <div className="flex flex-wrap gap-2 mb-6 md:mb-8">
                {article.tags.map((tag) => (
                  <Tag key={tag} variant="primary">
                    {tag}
                  </Tag>
                ))}
              </div>

              {/* Excerpt */}
              <p className="text-lg md:text-xl text-neutral-700 leading-relaxed mb-6 md:mb-8 font-medium">
                {article.excerpt}
              </p>

              {/* Body: HTML authored in WordPress (same trust model as publications) */}
              <div
                className="wp-content"
                dangerouslySetInnerHTML={{ __html: article.body }}
              />
            </div>
          </article>

          {/* Related articles */}
          {relatedArticles.length > 0 && (
            <section className="mt-12">
              <h2 className="text-xl md:text-2xl font-bold text-neutral-900 mb-6">
                {t('news:relatedArticles')}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {relatedArticles.map((relatedArticle) => (
                  <article
                    key={relatedArticle.id}
                    className="bg-white rounded-lg shadow-md overflow-hidden hover:shadow-xl transition-shadow"
                  >
                    <Link to={`/news/${relatedArticle.slug}`}>
                      <div className="aspect-[16/9] overflow-hidden bg-neutral-200">
                        <img
                          src={relatedArticle.image}
                          alt={`Related article: ${relatedArticle.title}`}
                          loading="lazy"
                          decoding="async"
                          width="400"
                          height="225"
                          className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                    </Link>
                    <div className="p-4">
                      <Link to={`/news/${relatedArticle.slug}`}>
                        <h3 className="font-semibold text-neutral-900 mb-2 hover:text-primary-600 transition-colors line-clamp-2">
                          {relatedArticle.title}
                        </h3>
                      </Link>
                      <p className="text-sm text-neutral-600 line-clamp-2">
                        {relatedArticle.excerpt}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>
    </>
  );
}
