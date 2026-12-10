import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import badminton from '../recordSchema/badminton-record-schema-v1.json';
import { parseRecordSchema, type RecordSchema } from '../recordSchema';
import type { PlayerNames } from '../resultDisplay';
import type { RankingStatus, SessionRecord } from '../resultTypes';
import { RankedRowActions } from './RankedRowActions';

const schema = parseRecordSchema(badminton) as RecordSchema;

const names: PlayerNames = new Map([
  ['a', { name: 'Alice', avatarUrl: null }],
  ['b', { name: 'Bob', avatarUrl: null }],
  ['c', { name: 'Carol', avatarUrl: null }],
  ['d', { name: 'Dan', avatarUrl: null }],
]);

function rankedGame(
  status: RankingStatus,
  confirmedBy: string[],
  requestedBy = 'a',
): SessionRecord {
  return {
    id: 5,
    data: {
      teams: [
        { players: ['a', 'b'], scores: [21] },
        { players: ['c', 'd'], scores: [15] },
      ],
    },
    createdBy: 'a',
    createdAt: '',
    updatedBy: null,
    updatedAt: '',
    isRanked: true,
    status,
    ranking: { requestedBy, confirmedBy },
  };
}

function renderActions(props: Partial<React.ComponentProps<typeof RankedRowActions>> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(['session', 'records', 7], [rankedGame('PREPARED', ['a'])]);
  render(
    <QueryClientProvider client={queryClient}>
      <RankedRowActions
        sessionId={7}
        record={rankedGame('PREPARED', ['a'])}
        schema={schema}
        names={names}
        currentUserId="b"
        canConfirm
        copy={{ recordId: 9, label: 'Copy result id' }}
        {...props}
      />
    </QueryClientProvider>,
  );
  return { queryClient };
}

// CLIENT-SESSION-79: the row's actions are items of one three-dot menu.
const menuButton = () => screen.getByRole('button', { name: 'Result actions' });
const openMenu = async (user = userEvent.setup()) => {
  await user.click(menuButton());
};
const confirmButton = () => screen.queryByRole('menuitem', { name: 'Confirm this ranked game' });
const detailsItem = () => screen.getByRole('menuitem', { name: 'Game details' });

describe('RankedRowActions', () => {
  let post: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    post = vi.spyOn(apiClient, 'post');
  });
  afterEach(() => vi.restoreAllMocks());

  describe('who gets the confirm button', () => {
    it('a named player who has not confirmed, on a prepared or a proposed game', async () => {
      renderActions();
      await openMenu();
      expect(confirmButton()).toBeInTheDocument();
    });

    it.each([
      ['has already confirmed', { currentUserId: 'a' }],
      ['is not named in the game', { currentUserId: 'z' }],
      ['cannot edit (not joined, or the window is closed)', { canConfirm: false }],
      ['is anonymous', { currentUserId: undefined }],
      ['sees a verified game (nobody left to confirm)', { record: rankedGame('VERIFIED', ['a']) }],
    ])('nobody who %s', async (_label, props) => {
      renderActions(props as Partial<React.ComponentProps<typeof RankedRowActions>>);
      await openMenu();
      expect(confirmButton()).toBeNull();
    });

    it('never shows the red cross while the server cannot decline (SESSION-89)', async () => {
      renderActions();
      await openMenu();
      expect(screen.queryByRole('menuitem', { name: 'Decline this ranked game' })).toBeNull();
    });
  });

  it('keeps the details item and the copy item for everyone', async () => {
    renderActions({ currentUserId: 'z', canConfirm: false });
    await openMenu();
    expect(detailsItem()).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Copy result id' })).toBeInTheDocument();
  });

  describe('the details popover', () => {
    const open = async () => {
      const user = userEvent.setup();
      await openMenu(user);
      await user.click(detailsItem());
      return screen.findByTestId('ranked-details');
    };
    const unscored = (status: RankingStatus, confirmedBy: string[]): SessionRecord => ({
      ...rankedGame(status, confirmedBy),
      data: {
        teams: [
          { players: ['a', 'b'], scores: [null] },
          { players: ['c', 'd'], scores: [null] },
        ],
      },
    });
    const condition = (details: HTMLElement, label: RegExp) =>
      within(within(details).getByTestId('ranked-conditions'))
        .getByText(label)
        .closest('li') as HTMLElement;

    it('is titled "Ranked game" for every status, and lists the two conditions to be counted', async () => {
      for (const status of ['PREPARED', 'PROPOSED', 'VERIFIED'] as const) {
        cleanup();
        renderActions({ record: rankedGame(status, ['a']) });
        const details = await open();
        const heading = within(details).getByRole('heading', { name: 'Ranked game' });
        expect(heading.querySelector('svg')).toBeNull(); // no icon on the title
        expect(menuButton()).toBeInTheDocument();
        const items = within(within(details).getByTestId('ranked-conditions'))
          .getAllByRole('listitem')
          .map((li) => li.textContent);
        expect(items).toEqual(['All players confirmed (1/4)', 'Has score']);
      }
    });

    it('waiting for confirmations: a warning on the title and on "All players confirmed (1/4)", a check on "Has score"', async () => {
      renderActions();
      const details = await open();
      expect(menuButton()).toHaveAttribute(
        'data-warning',
        'true',
      );
      expect(condition(details, /All players confirmed \(1\/4\)/)).toHaveAttribute(
        'data-met',
        'false',
      );
      expect(condition(details, /Has score/)).toHaveAttribute('data-met', 'true');
      expect(condition(details, /All players confirmed/).querySelector('svg')).toHaveClass(
        'text-amber-800',
      );
      expect(condition(details, /Has score/).querySelector('svg')).toHaveClass('text-text-success');
    });

    it('missing score: a warning on the title and on "Has score", even when everyone confirmed', async () => {
      renderActions({ record: unscored('PREPARED', ['a', 'b', 'c', 'd']) });
      const details = await open();
      expect(menuButton()).toHaveAttribute(
        'data-warning',
        'true',
      );
      expect(condition(details, /All players confirmed \(4\/4\)/)).toHaveAttribute(
        'data-met',
        'true',
      );
      expect(condition(details, /Has score/)).toHaveAttribute('data-met', 'false');
    });

    it('everything met: both conditions are green checks and the title has no warning', async () => {
      renderActions({ record: rankedGame('VERIFIED', ['a', 'b', 'c', 'd']) });
      const details = await open();
      expect(menuButton()).not.toHaveAttribute('data-warning');
      expect(condition(details, /All players confirmed \(4\/4\)/)).toHaveAttribute(
        'data-met',
        'true',
      );
      expect(condition(details, /Has score/)).toHaveAttribute('data-met', 'true');
    });

    it('the menu button carries an amber dot and the details item a warning icon while a condition is unmet; the info icon once all are met', async () => {
      renderActions();
      expect(menuButton()).toHaveAttribute('data-warning', 'true');
      await openMenu();
      expect(detailsItem().querySelector('svg')).toHaveClass('tabler-icon-alert-triangle');
      cleanup();
      renderActions({ record: rankedGame('VERIFIED', ['a', 'b', 'c', 'd']) });
      expect(menuButton()).not.toHaveAttribute('data-warning');
      await openMenu();
      expect(detailsItem().querySelector('svg')).toHaveClass('tabler-icon-info-circle');
    });

    it('still lists who confirmed and who waits, under the conditions', async () => {
      renderActions();
      const details = await open();
      const items = within(within(details).getByTestId('ranked-players'))
        .getAllByRole('listitem')
        .map((li) => li.textContent);
      expect(items).toEqual(['AliceConfirmed', 'BobWaiting', 'CarolWaiting', 'DanWaiting']);
    });
  });

  describe('the confirmation dialog', () => {
    it('shows who proposes, the players, who confirmed and who is still thinking', async () => {
      renderActions();
      const opener = userEvent.setup();
      await openMenu(opener);
      await opener.click(confirmButton()!);
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('Alice proposes a ranked game')).toBeInTheDocument();
      expect(within(dialog).getByTestId('ranked-dialog-players')).toHaveTextContent(
        'Alice Bob vs Carol Dan',
      );
      expect(within(dialog).getByTestId('ranked-dialog-confirmed')).toHaveTextContent('Alice');
      expect(within(dialog).getByTestId('ranked-dialog-waiting')).toHaveTextContent(
        'Bob, Carol, Dan',
      );
      expect(within(dialog).getByRole('button', { name: 'Wait' })).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: "Let's go" })).toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: 'Next time, bro' })).toBeNull();
    });

    it('Wait closes it and sends nothing', async () => {
      renderActions();
      const user = userEvent.setup();
      await openMenu(user);
      await user.click(confirmButton()!);
      await user.click(await screen.findByRole('button', { name: 'Wait' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(post).not.toHaveBeenCalled();
    });

    it("Let's go posts the confirmation for the record, closes, and replaces the cached record", async () => {
      const verified = rankedGame('PREPARED', ['a', 'b']);
      post.mockResolvedValue({ data: { data: verified } });
      const { queryClient } = renderActions();
      const user = userEvent.setup();
      await openMenu(user);
      await user.click(confirmButton()!);
      await user.click(await screen.findByRole('button', { name: "Let's go" }));
      await waitFor(() => expect(post).toHaveBeenCalledWith('/sessions/7/records/5/verify'));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(
        queryClient.getQueryData<SessionRecord[]>(['session', 'records', 7])?.[0].ranking
          ?.confirmedBy,
      ).toEqual(['a', 'b']);
    });

    it('keeps the dialog open and shows the localized refusal when the server says no', async () => {
      post.mockRejectedValue(
        Object.assign(new Error('x'), {
          isAxiosError: true,
          response: {
            status: 403,
            data: { message: 'x', errorCode: 'SESSION_RECORD_VERIFY_NOT_A_PLAYER' },
          },
        }),
      );
      renderActions();
      const user = userEvent.setup();
      await openMenu(user);
      await user.click(confirmButton()!);
      await user.click(await screen.findByRole('button', { name: "Let's go" }));
      const alert = await screen.findByRole('alert');
      expect(alert).toBeInTheDocument();
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });
});
