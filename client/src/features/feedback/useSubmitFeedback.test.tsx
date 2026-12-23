import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { act, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useSubmitFeedback } from './useSubmitFeedback';

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

function rejection(status: number, errorCode: string, errorParams?: Record<string, unknown>) {
  return {
    isAxiosError: true,
    response: {
      status,
      data: { success: false, message: 'x', errorCode, errorParams, data: null, timestamp: '' },
    },
  };
}

describe('useSubmitFeedback', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('posts the trimmed message and the page path, then reports success', async () => {
    const post = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValueOnce({
        data: { success: true, message: 'ok', data: { id: 'f1' }, timestamp: '' },
      });
    const { result } = renderHook(() => useSubmitFeedback(), { wrapper });

    act(() => result.current.submit({ message: '  Love it  ', pagePath: '/groups' }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(post).toHaveBeenCalledWith('/feedback', { message: 'Love it', pagePath: '/groups' });
    expect(result.current.errorMessage).toBeNull();
  });

  it('shows the coded copy of a rate limit with the wait in seconds', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce(
      rejection(429, 'FEEDBACK_RATE_LIMITED', { seconds: 600 }),
    );
    const { result } = renderHook(() => useSubmitFeedback(), { wrapper });

    act(() => result.current.submit({ message: 'hi', pagePath: '/' }));

    await waitFor(() => expect(result.current.errorMessage).not.toBeNull());
    expect(result.current.errorMessage).toContain('600');
    expect(result.current.isSuccess).toBe(false);
  });

  it('reset clears the error', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce(rejection(400, 'FEEDBACK_MESSAGE_REQUIRED'));
    const { result } = renderHook(() => useSubmitFeedback(), { wrapper });

    act(() => result.current.submit({ message: 'x', pagePath: '/' }));
    await waitFor(() =>
      expect(result.current.errorMessage).toBe('Write a message before sending.'),
    );

    act(() => result.current.reset());
    await waitFor(() => expect(result.current.errorMessage).toBeNull());
  });
});
