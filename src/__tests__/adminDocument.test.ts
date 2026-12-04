/**
 * The dashboard is English only. It must not inherit the public website's
 * language (Arabic would lay it out right to left), and the browser must not
 * offer to translate it: Chrome's translation crashes React pages.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { claimDocumentForDashboard } from '../admin/document';

const html = document.documentElement;

afterEach(() => {
  html.setAttribute('lang', 'en');
  html.setAttribute('dir', 'ltr');
  html.removeAttribute('translate');
});

describe('dashboard document', () => {
  it('marks the page English, left to right and not to be translated, even after the site was in Arabic', () => {
    html.setAttribute('lang', 'ar');
    html.setAttribute('dir', 'rtl');
    document.title = 'AICTiG';

    const release = claimDocumentForDashboard();

    expect(html.getAttribute('lang')).toBe('en');
    expect(html.getAttribute('dir')).toBe('ltr');
    expect(html.getAttribute('translate')).toBe('no');
    expect(document.querySelector('meta[name="google"]')?.getAttribute('content')).toBe('notranslate');
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');
    expect(document.title).toBe('AICTiG Dashboard');

    release();
  });

  it('puts the public website back as it was when the dashboard closes', () => {
    html.setAttribute('lang', 'ar');
    html.setAttribute('dir', 'rtl');
    html.removeAttribute('translate');
    document.title = 'AICTiG';

    claimDocumentForDashboard()();

    expect(html.getAttribute('lang')).toBe('ar');
    expect(html.getAttribute('dir')).toBe('rtl');
    expect(html.hasAttribute('translate')).toBe(false);
    expect(document.querySelector('meta[name="google"]')).toBeNull();
    expect(document.querySelector('meta[name="robots"]')).toBeNull();
    expect(document.title).toBe('AICTiG');
  });
});
