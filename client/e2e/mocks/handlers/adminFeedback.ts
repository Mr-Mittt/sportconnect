import { http, HttpResponse, type HttpHandler } from 'msw';

/** The number of synthetic feedback rows the stand-in holds: 45, so the list has 3 pages of 20 (20 + 20 + 5). */
export const mockFeedbackTotal = 45;

/**
 * CLIENT-FEEDBACK-2: stands in for FEEDBACK-1's `GET /api/admin/feedback`. Newest first, paged for real with the server's rules
 * (size 20 by default, 50 at most). Row `n` (1 = newest) says "Feedback message n"; every fifth row has no sender name (a
 * sender whose row is gone) and every seventh holds a line break. The server also answers 403 for a non-admin; the e2e guard
 * keeps a non-admin off the page, so the stand-in does not model it.
 */
export const adminFeedbackHandlers: HttpHandler[] = [
  http.get('/api/admin/feedback', ({ request }) => {
    const url = new URL(request.url);
    const page = Math.max(Number(url.searchParams.get('page') ?? 0) || 0, 0);
    const requested = Number(url.searchParams.get('size') ?? 20) || 20;
    const size = Math.min(Math.max(requested, 1), 50);
    const first = page * size;
    const base = Date.parse('2026-12-20T10:00:00Z');
    const content = [];
    for (let n = first + 1; n <= Math.min(first + size, mockFeedbackTotal); n += 1) {
      content.push({
        id: `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`,
        userId: `10000000-0000-0000-0000-${String(n).padStart(12, '0')}`,
        senderName: n % 5 === 0 ? null : `Sender ${n}`,
        avatarUrl: null,
        message: n % 7 === 0 ? `Feedback message ${n}\nsecond line` : `Feedback message ${n}`,
        pagePath: `/groups/${n}`,
        createdAt: new Date(base - n * 3_600_000).toISOString(),
      });
    }
    const totalPages = Math.ceil(mockFeedbackTotal / size);
    return HttpResponse.json({
      success: true,
      message: 'Feedback retrieved',
      data: {
        content,
        totalElements: mockFeedbackTotal,
        totalPages,
        number: page,
        size,
        first: page === 0,
        last: page >= totalPages - 1,
      },
      timestamp: new Date().toISOString(),
    });
  }),
];
