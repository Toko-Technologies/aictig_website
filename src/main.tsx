import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { initAnalytics, trackWebVital } from './utils/analytics';
import { loadSiteContent } from './content/siteContent';
import { INITIAL_LANGUAGE, loadLanguage } from './i18n';
import { preparePageFor } from './pages/loaders';
import { setPageData } from './ssr/pageData';
import { seedDocuments } from './utils/content';

// Initialize Matomo analytics (once, on app boot)
initAnalytics();

const root = document.getElementById('root')!;
const app = (
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Content the server already looked up for this page.
const sent = window.__AICTIG_PAGE__;
if (sent) {
  setPageData(sent);
  if (sent.documents) seedDocuments(sent.documents);
}

// Before the first render: apply texts and settings from the admin dashboard,
// and download the visitor's language if it is not English and the code of the
// page being opened (all in parallel).
Promise.allSettled([
  loadSiteContent(),
  loadLanguage(INITIAL_LANGUAGE),
  preparePageFor(window.location.pathname),
]).finally(() => {
  if (sent && INITIAL_LANGUAGE === 'en') {
    // The server's HTML is this same page in English: keep it and make it interactive.
    ReactDOM.hydrateRoot(root, app);
  } else {
    // Another language (or a page without server HTML): draw it from scratch.
    ReactDOM.createRoot(root).render(app);
  }
  // Set by the server for other languages, so English does not flash first.
  requestAnimationFrame(() => document.documentElement.classList.remove('lang-pending'));
});

// Report Core Web Vitals to Matomo as custom events
import { onCLS, onINP, onLCP, onTTFB } from 'web-vitals';
onCLS((m) => trackWebVital('CLS', m.value));
onINP((m) => trackWebVital('INP', m.value));
onLCP((m) => trackWebVital('LCP', m.value));
onTTFB((m) => trackWebVital('TTFB', m.value));
