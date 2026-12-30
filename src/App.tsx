import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { useEffect, useRef, useState, lazy, Suspense, type ComponentType } from 'react';
import './i18n';
import { UiProvider } from './context/UiContext';
import Header from './components/Header';
import Footer from './components/Footer';
import Toast from './components/Toast';
import Home from './pages/Home';
import NotFound from './pages/NotFound';
import { pageLoaders, prefetchAllPages, readyPage, type PageName } from './pages/loaders';
import { setPageData } from './ssr/pageData';
import { trackPageView } from './utils/analytics';
import ErrorBoundary from './components/ErrorBoundary';

// Pages are loaded on demand; see pages/loaders.ts for the prefetching.
function onDemand(name: PageName) {
  const Lazy = lazy(pageLoaders[name]);
  return function Page() {
    // Decided once per visit to the page: switching later would start it over.
    const [Component] = useState<ComponentType>(() => readyPage(name) ?? Lazy);
    return <Component />;
  };
}
const Repository = onDemand('repository');
const PolicyDetail = onDemand('policyDetail');
const Publications = onDemand('publications');
const PublicationDetail = onDemand('publicationDetail');
const Gallery = onDemand('gallery');
const News = onDemand('news');
const NewsDetail = onDemand('newsDetail');
const About = onDemand('about');
const Expert = onDemand('expert');
const FocusAreas = onDemand('focusAreas');
const Consultancy = onDemand('consultancy');
const Contact = onDemand('contact');
const Legal = onDemand('legal');
const AdminApp = lazy(() => import('./admin/AdminApp'));

const isAdminPath = (pathname: string) => pathname === '/admin' || pathname.startsWith('/admin/');

function ScrollToTop() {
  const { pathname } = useLocation();
  const shown = useRef(pathname);

  useEffect(() => {
    // Not on the first page: the visitor may already be reading (and scrolling)
    // the HTML the server sent.
    if (shown.current !== pathname) {
      shown.current = pathname;
      window.scrollTo(0, 0);
      setPageData({}); // the content sent with the first page is used up
    }
    // The private dashboard is not counted in the website statistics.
    if (!isAdminPath(pathname)) trackPageView(pathname, pathname);
  }, [pathname]);

  return null;
}

/** Once the first page has fully loaded, fetch the other pages' code in the background. */
function PrefetchPages() {
  useEffect(() => {
    if (document.readyState === 'complete') {
      prefetchAllPages();
      return;
    }
    window.addEventListener('load', prefetchAllPages, { once: true });
    return () => window.removeEventListener('load', prefetchAllPages);
  }, []);
  return null;
}

/** Shown only when a page is opened directly and its code is still downloading. */
function LoadingFallback() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center" role="status" aria-label="Loading">
      <div className="h-10 w-10 animate-spin rounded-full border-2 border-neutral-200 border-t-primary-600" />
    </div>
  );
}

function AppRoutes() {
  const { pathname } = useLocation();

  // The admin dashboard has its own layout (no public header or footer).
  if (isAdminPath(pathname)) {
    return (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <Routes>
            <Route path="/admin/*" element={<AdminApp />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <div className="flex flex-col min-h-screen">
      <PrefetchPages />
      <Header />
      <div id="main-content" className="flex-grow">
        <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/about" element={<About />} />
            <Route path="/experts/:slug" element={<Expert />} />
            <Route path="/focus-areas" element={<FocusAreas />} />
            <Route path="/consultancy" element={<Consultancy />} />
            <Route path="/repository" element={<Repository />} />
            <Route path="/repository/:id" element={<PolicyDetail />} />
            <Route path="/publications" element={<Publications />} />
            <Route path="/publications/:slug" element={<PublicationDetail />} />
            <Route path="/gallery" element={<Gallery />} />
            <Route path="/news" element={<News />} />
            <Route path="/news/:slug" element={<NewsDetail />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/legal/:page" element={<Legal />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
        </ErrorBoundary>
      </div>
      <Footer />
      <Toast />
    </div>
  );
}

/** Everything inside the router; the server wraps this in a StaticRouter instead. */
export function AppShell() {
  return (
    <UiProvider>
      <ScrollToTop />
      <AppRoutes />
    </UiProvider>
  );
}

export default function App() {
  return (
    // React Router 7 wraps navigation in startTransition (the v6 opt-in flag
    // v7_startTransition is now the default): when a link is clicked, the
    // current page stays on screen until the next one is ready, instead of
    // flashing a spinner.
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
