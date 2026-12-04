/**
 * Toko Technologies authorship appears in exactly two places: a small footer
 * on the dashboard sign-in page, and Settings → About this software. Never on
 * the public website or anywhere else inside the dashboard.
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MakerFooter from '../admin/MakerFooter';
import AboutPage from '../admin/pages/AboutPage';
import { parseRelease, releaseLabel } from '../admin/release';

describe('release from git describe', () => {
  it('reads a build made after a release', () => {
    const r = parseRelease('v1.2.0-22-g60f212d', '2026-12-03');
    expect(r).toEqual({ version: 'v1.2.0', changesSince: 22, commit: '60f212d', date: '2026-12-03' });
    expect(releaseLabel(r)).toBe('v1.2.0 + 22 changes (60f212d)');
  });

  it('shows a tagged release as just its number', () => {
    expect(releaseLabel(parseRelease('v1.3.0-0-gabc1234', '2026-12-04'))).toBe('v1.3.0');
  });

  it('falls back to the commit, then says it does not know', () => {
    expect(releaseLabel(parseRelease('60f212d', ''))).toBe('build 60f212d');
    expect(releaseLabel(parseRelease('', ''))).toBe('unknown version');
  });
});

describe('maker footer', () => {
  it('has the four lines, with the current year', () => {
    render(<MakerFooter />);
    expect(screen.getByText(String(new Date().getFullYear()))).toBeInTheDocument();
    expect(screen.getByText('Secure, Fast and Reliable Software')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo').textContent).toContain('Developed by Toko Technologies (a division of Toko Academy Ltd)');
    expect(screen.getByText('Made in Nigeria')).toBeInTheDocument();
  });
});

describe('about this software', () => {
  it('names the maker, the licence and who owns the data', () => {
    render(<MemoryRouter><AboutPage /></MemoryRouter>);
    const text = document.body.textContent || '';
    expect(text).toContain('Developed by Toko Technologies, a division of Toko Academy Ltd');
    expect(text).toContain('remain the intellectual property of Toko Technologies');
    expect(text).toContain('AICTiG holds a licence to use it');
    expect(text).toContain('The data belongs to AICTiG and nobody else');
  });
});

describe('placement', () => {
  it('mentions Toko only in the sign-in footer and the About page', () => {
    const root = path.resolve(__dirname, '..');
    const allowed = new Set([
      path.join(root, 'admin', 'MakerFooter.tsx'),
      path.join(root, 'admin', 'pages', 'AboutPage.tsx'),
      path.join(root, '__tests__', 'authorship.test.tsx'),
    ]);
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(tsx?|json|css|html)$/.test(entry.name) && !allowed.has(full) && /toko/i.test(fs.readFileSync(full, 'utf8'))) {
          offenders.push(path.relative(root, full));
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });

  it('puts the footer on the sign-in page', () => {
    const login = fs.readFileSync(path.resolve(__dirname, '../admin/pages/LoginPage.tsx'), 'utf8');
    expect(login).toContain('<MakerFooter');
  });
});
