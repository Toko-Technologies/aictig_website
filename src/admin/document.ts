/**
 * The dashboard is written in English only, but it shares <html> with the
 * public website, which marks the page with the visitor's chosen language
 * (lang="ar" dir="rtl" for Arabic). Left alone, an English dashboard is then
 * laid out right to left and the browser offers to "translate" it. Chrome's
 * translation rewrites text nodes that React owns, and the next update crashes
 * the dashboard with "Something went wrong".
 *
 * While the dashboard is open, mark the page as English, left to right and
 * not to be translated. Returns a function that puts back what was there.
 */
export function claimDocumentForDashboard(doc: Document = document) {
  const html = doc.documentElement;
  const previous = {
    title: doc.title,
    lang: html.getAttribute('lang'),
    dir: html.getAttribute('dir'),
    translate: html.getAttribute('translate'),
  };

  doc.title = 'AICTiG Dashboard';
  html.setAttribute('lang', 'en');
  html.setAttribute('dir', 'ltr');
  html.setAttribute('translate', 'no');

  const added = [
    addMeta(doc, 'robots', 'noindex, nofollow'),
    // Chrome reads this to switch off its translate offer for the page.
    addMeta(doc, 'google', 'notranslate'),
  ];

  return () => {
    doc.title = previous.title;
    restore(html, 'lang', previous.lang);
    restore(html, 'dir', previous.dir);
    restore(html, 'translate', previous.translate);
    added.forEach((meta) => meta.remove());
  };
}

function addMeta(doc: Document, name: string, content: string) {
  const meta = doc.createElement('meta');
  meta.name = name;
  meta.content = content;
  doc.head.appendChild(meta);
  return meta;
}

function restore(el: Element, name: string, value: string | null) {
  if (value === null) el.removeAttribute(name);
  else el.setAttribute(name, value);
}
