import { useLocation, useParams } from 'react-router-dom';
import { useState, useEffect } from 'react';
import Seo from '../components/Seo';
import Markdown from '../components/Markdown';
import { getPageData } from '../ssr/pageData';

export default function Legal() {
  const { page } = useParams<{ page: string }>();
  const { pathname } = useLocation();
  const [loadedContent, setContent] = useState(() => getPageData(pathname).legal ?? '');
  const [stillLoading, setLoading] = useState(!loadedContent);

  const validPages = ['privacy', 'terms'];
  const isValidPage = page && validPages.includes(page);
  const content = isValidPage ? loadedContent : '# Not Found\n\nThe page you requested does not exist.';
  const loading = isValidPage ? stillLoading : false;

  useEffect(() => {
    if (!isValidPage || getPageData(pathname).legal) return;

    const loadContent = async () => {
      try {
        const response = await fetch(`/content/${page}.md`);
        const text = await response.text();
        setContent(text);
      } catch (error) {
        console.error('Error loading content:', error);
        setContent('# Error\n\nContent not found.');
      } finally {
        setLoading(false);
      }
    };
    
    loadContent();
  }, [page, isValidPage, pathname]);
  
  const title = page === 'privacy' ? 'Privacy Policy' : 'Terms of Service';
  
  return (
    <>
      {isValidPage ? (
        <Seo
          title={title}
          description={`${title} for the African Institute for Cybersecurity & Tele-Informatics Governance (AICTiG).`}
          path={`/legal/${page}`}
          crumbName={title}
        />
      ) : (
        <Seo title="Page not found" description="This page does not exist." notFound />
      )}
      <main className="container-custom py-16">
        <div className="max-w-4xl mx-auto">
          {loading ? (
            <div className="text-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 mx-auto"></div>
            </div>
          ) : (
            <Markdown content={content} />
          )}
        </div>
      </main>
    </>
  );
}
