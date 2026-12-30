import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../i18n';
import Pagination from '../components/Pagination';
import { hasWhatsAppNumber } from '../utils/socialLinks';

describe('Pagination with addresses', () => {
  it('uses real links, and a disabled button past the end', () => {
    render(
      <MemoryRouter>
        <Pagination currentPage={1} totalPages={3} onPageChange={vi.fn()} hrefFor={(p) => (p > 1 ? `/repository?page=${p}` : '/repository')} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: /next/i })).toHaveAttribute('href', '/repository?page=2');
    expect(screen.getByRole('link', { name: '1' })).toHaveAttribute('href', '/repository');
    expect(screen.getByRole('link', { name: '1' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled();
  });
});

describe('WhatsApp link', () => {
  it.each(['', 'https://wa.me/', 'https://wa.me/0000000000', 'https://api.whatsapp.com/send?phone=0000000000'])('is hidden for %j', (url) => {
    expect(hasWhatsAppNumber(url)).toBe(false);
  });
  it.each(['https://wa.me/2348012345678', 'https://api.whatsapp.com/send?phone=2348012345678', 'https://chat.whatsapp.com/AbCd', 'https://wa.me/message/ABC'])('is shown for %s', (url) => {
    expect(hasWhatsAppNumber(url)).toBe(true);
  });
});
