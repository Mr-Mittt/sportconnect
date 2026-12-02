import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { BuildNowButton } from './BuildNowButton';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

function refusal(status: number, errorCode: string, errorParams?: Record<string, unknown>) {
  return Object.assign(new Error('x'), {
    isAxiosError: true,
    response: { status, data: { message: 'x', errorCode, errorParams } },
  });
}

function renderButton(seasonId?: number) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <BuildNowButton groupId={7} seasonId={seasonId} />
    </QueryClientProvider>,
  );
}

describe('BuildNowButton', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is ready at first: an enabled Build now with no note', () => {
    renderButton();
    expect(screen.getByRole('button', { name: 'Build now' })).toBeEnabled();
    expect(screen.queryByText(/Available again/)).toBeNull();
  });

  it("with a season id it builds that season's board, and its cooldown is its own", async () => {
    const post = vi
      .spyOn(apiClient, 'post')
      .mockRejectedValue(refusal(429, 'SESSION_RANKING_COOLDOWN', { retryAfterSeconds: 120 }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <BuildNowButton groupId={7} seasonId={4} />
      </QueryClientProvider>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Build now' }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/sessions/group/7/seasons/4/leaderboard/refresh'),
    );
    expect(await screen.findByText('Available again in 2 min')).toBeInTheDocument();
    // the group's own button, in the same cache, is not held by the season's cooldown
    render(
      <QueryClientProvider client={client}>
        <BuildNowButton groupId={7} />
      </QueryClientProvider>,
    );
    const buttons = screen.getAllByRole('button', { name: 'Build now' });
    expect(buttons[0]).toBeDisabled();
    expect(buttons[1]).toBeEnabled();
  });

  it('builds on a click, shows the building state, then the cooldown from nextRefreshAt', async () => {
    let finish: (value: unknown) => void = () => {};
    vi.spyOn(apiClient, 'post').mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderButton();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Build now' }));
    const building = await screen.findByRole('button', { name: 'Building the board' });
    expect(building).toBeDisabled();
    expect(building).toHaveAttribute('aria-busy', 'true');
    const now = Date.now();
    await act(async () => {
      finish(
        ok({
          rankedAt: new Date(now).toISOString(),
          nextRefreshAt: new Date(now + 38 * 60_000).toISOString(),
        }),
      );
    });
    const button = await screen.findByRole('button', { name: 'Build now' });
    expect(button).toBeDisabled();
    expect(screen.getByText('Available again in 38 min')).toBeInTheDocument();
    expect(button).toHaveAttribute('aria-describedby', 'build-now-note');
  });

  it('a 429 shows the countdown from retryAfterSeconds (seconds under a minute) and no error alert', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(
      refusal(429, 'SESSION_RANKING_COOLDOWN', { retryAfterSeconds: 42 }),
    );
    renderButton();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Build now' }));
    await waitFor(() => expect(screen.getByText(/Available again in \d+ s/)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Build now' })).toBeDisabled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('another refusal shows its coded text and the button stays usable', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(refusal(409, 'SESSION_RANKING_IN_PROGRESS'));
    renderButton();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Build now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The board is being built. Try again in a moment.',
    );
    expect(screen.getByRole('button', { name: 'Build now' })).toBeEnabled();
  });
});
