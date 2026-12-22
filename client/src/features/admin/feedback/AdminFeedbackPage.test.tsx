import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { AdminFeedbackPage } from './AdminFeedbackPage';
import type { AdminFeedbackItem, AdminFeedbackPage as PageData } from './types';

function item(n: number, overrides: Partial<AdminFeedbackItem> = {}): AdminFeedbackItem {
  return {
    id: `f${n}`,
    userId: `u${n}`,
    senderName: `Sender ${n}`,
    avatarUrl: null,
    message: `Message ${n}`,
    pagePath: `/page/${n}`,
    createdAt: '2026-12-22T07:05:00Z',
    ...overrides,
  };
}

function pageOf(
  content: AdminFeedbackItem[],
  number: number,
  totalPages: number,
  totalElements = content.length,
): PageData {
  return {
    content,
    totalElements,
    totalPages,
    number,
    size: 20,
    first: number === 0,
    last: number === totalPages - 1,
  };
}

function reply(data: PageData) {
  return { data: { success: true, message: 'ok', data, timestamp: '' } };
}

function Where() {
  return <span data-testid="search">{useLocation().search}</span>;
}

function renderPage(initial = '/admin/feedback') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initial]}>
        <AdminFeedbackPage />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminFeedbackPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('lists the rows in the served order with name, message and page path', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(reply(pageOf([item(1), item(2)], 0, 1)));
    renderPage();
    const rows = await screen.findAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('Sender 1')).toBeInTheDocument();
    expect(within(rows[0]).getByText('Message 1')).toBeInTheDocument();
    expect(within(rows[0]).getByText('/page/1')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Sender 2')).toBeInTheDocument();
  });

  it('asks for page 0 with size 20 first', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValueOnce(reply(pageOf([item(1)], 0, 1)));
    renderPage();
    await screen.findByText('Sender 1');
    expect(get).toHaveBeenCalledWith('/admin/feedback', { params: { page: 0, size: 20 } });
  });

  it('shows "Unknown user" when the sender is gone, and the page path is not a link', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(
      reply(pageOf([item(1, { senderName: null })], 0, 1)),
    );
    renderPage();
    expect(await screen.findByText('Unknown user')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('keeps the line breaks of a message', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(
      reply(pageOf([item(1, { message: 'line one\nline two' })], 0, 1)),
    );
    renderPage();
    const text = await screen.findByText(/line one/);
    expect(text).toHaveClass('whitespace-pre-wrap');
    expect(text.textContent).toBe('line one\nline two');
  });

  it('shows the time as an absolute date and time', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(reply(pageOf([item(1)], 0, 1)));
    renderPage();
    const time = await screen.findByText(/Dec 2[12], 2026/);
    expect(time.tagName).toBe('TIME');
    expect(time.textContent).not.toContain('T07:05');
    expect(time).toHaveAttribute('datetime', '2026-12-22T07:05:00Z');
  });

  it('disables Previous on the first page and Next on the last', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(reply(pageOf([item(1)], 0, 1)));
    renderPage();
    await screen.findByText('Sender 1');
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.getByText(/Page 1 of 1/)).toBeInTheDocument();
  });

  it('Next requests page 1, puts ?page=2 in the URL and shows the new rows', async () => {
    const user = userEvent.setup();
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(reply(pageOf([item(1)], 0, 2, 25)))
      .mockResolvedValueOnce(reply(pageOf([item(21)], 1, 2, 25)));
    renderPage();
    await screen.findByText('Sender 1');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Sender 21')).toBeInTheDocument();
    expect(get).toHaveBeenLastCalledWith('/admin/feedback', { params: { page: 1, size: 20 } });
    expect(screen.getByTestId('search')).toHaveTextContent('?page=2');
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.getByText(/Page 2 of 2/)).toBeInTheDocument();
  });

  it('Previous goes back one page and drops ?page= on the first page', async () => {
    const user = userEvent.setup();
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(reply(pageOf([item(21)], 1, 2, 25)))
      .mockResolvedValueOnce(reply(pageOf([item(1)], 0, 2, 25)));
    renderPage('/admin/feedback?page=2');
    await screen.findByText('Sender 21');
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Sender 1')).toBeInTheDocument();
    expect(get).toHaveBeenLastCalledWith('/admin/feedback', { params: { page: 0, size: 20 } });
    expect(screen.getByTestId('search')).toHaveTextContent('');
    expect(screen.getByTestId('search').textContent).toBe('');
  });

  it('keeps the previous rows on screen while the next page loads', async () => {
    const user = userEvent.setup();
    let release: (value: ReturnType<typeof reply>) => void = () => {};
    vi.spyOn(apiClient, 'get')
      .mockResolvedValueOnce(reply(pageOf([item(1)], 0, 2, 25)))
      .mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    renderPage();
    await screen.findByText('Sender 1');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Sender 1')).toBeInTheDocument();
    expect(screen.queryByText('Loading feedback…')).not.toBeInTheDocument();
    release(reply(pageOf([item(21)], 1, 2, 25)));
    expect(await screen.findByText('Sender 21')).toBeInTheDocument();
    expect(screen.queryByText('Sender 1')).not.toBeInTheDocument();
  });

  it('opens on the page named by ?page= (1-based)', async () => {
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(reply(pageOf([item(41)], 2, 3, 41)));
    renderPage('/admin/feedback?page=3');
    await screen.findByText('Sender 41');
    expect(get).toHaveBeenCalledWith('/admin/feedback', { params: { page: 2, size: 20 } });
  });

  it.each(['abc', '0', '-2', '1.5'])('a bad ?page=%s is the first page', async (raw) => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValueOnce(reply(pageOf([item(1)], 0, 1)));
    renderPage(`/admin/feedback?page=${raw}`);
    await screen.findByText('Sender 1');
    expect(get).toHaveBeenCalledWith('/admin/feedback', { params: { page: 0, size: 20 } });
  });

  it('shows the empty state', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(reply(pageOf([], 0, 0, 0)));
    renderPage();
    expect(await screen.findByText('No feedback yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
  });

  it('shows a fixed error line with Retry, and Retry loads the rows', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'get')
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(reply(pageOf([item(1)], 0, 1)));
    renderPage();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load feedback.');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.getByText('Sender 1')).toBeInTheDocument());
  });
});
