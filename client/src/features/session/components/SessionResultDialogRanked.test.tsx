import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import badminton from '../recordSchema/badminton-record-schema-v1.json';
import { parseRecordSchema, type RecordSchema } from '../recordSchema';
import type { PlayerNames } from '../resultDisplay';
import type { RankingStatus, SessionRecord } from '../resultTypes';
import { SessionResultDialog } from './SessionResultDialog';

const schema = parseRecordSchema(badminton) as RecordSchema;

const names: PlayerNames = new Map([
  ['a', { name: 'Alice Nguyen', avatarUrl: null }],
  ['b', { name: 'Bob Tran', avatarUrl: null }],
  ['c', { name: 'Carol Le', avatarUrl: null }],
  ['d', { name: 'Dan Pham', avatarUrl: null }],
]);

function game(
  id: number,
  first: string,
  second: string,
  scores: [number | null, number | null],
  status: RankingStatus = 'NORMAL',
  confirmedBy: string[] = [],
): SessionRecord {
  return {
    id,
    data: {
      teams: [
        { players: [first], scores: [scores[0]] },
        { players: [second], scores: [scores[1]] },
      ],
    },
    createdBy: 'a',
    createdAt: '2026-08-01T10:00:00Z',
    updatedBy: null,
    updatedAt: '2026-08-01T10:00:00Z',
    isRanked: status !== 'NORMAL',
    status,
    ranking: status === 'NORMAL' ? null : { requestedBy: 'a', confirmedBy },
  };
}

// Stored oldest first: a normal game, then a prepared ranked one (it still shows in the ranked group, on top).
const normal = game(10, 'c', 'd', [21, 15]);
const prepared = game(11, 'a', 'b', [21, 18], 'PREPARED', ['a']);

function renderDialog(
  records: SessionRecord[] = [normal, prepared],
  currentUserId: string | undefined = 'a',
  rankedOnly = false,
  rankingEnabled = false,
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <SessionResultDialog
        isOpen
        onClose={vi.fn()}
        sessionId={7}
        schema={schema}
        records={records}
        playerIds={['a', 'b', 'c', 'd']}
        names={names}
        locale="en"
        currentUserId={currentUserId}
        rankedOnly={rankedOnly}
        rankingEnabled={rankingEnabled}
      />
    </QueryClientProvider>,
  );
}

const rows = () => Array.from(document.querySelectorAll<HTMLElement>('[data-row-status]'));
const save = () => screen.getByRole('button', { name: 'Save' });
const groupOrder = () =>
  Array.from(document.querySelectorAll('[data-group]')).map((el) => el.getAttribute('data-group'));

function okResponse(records: SessionRecord[]) {
  return { data: { success: true, message: '', timestamp: '', data: { results: [], records } } };
}

describe('SessionResultDialog: ranked and normal groups (CLIENT-SESSION-54)', () => {
  let post: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    post = vi.spyOn(apiClient, 'post');
  });
  afterEach(() => vi.restoreAllMocks());

  it('is 3px narrower on each side than the session detail (6px off the width, at every size)', () => {
    renderDialog();
    const box = screen.getByRole('dialog');
    expect(box).toHaveClass('w-[calc(100%-2rem-6px)]', 'max-w-[calc(35rem-6px)]');
    // the base width and max width are replaced, not kept beside the new ones
    expect(box).not.toHaveClass('w-[calc(100%-2rem)]', 'max-w-md', 'max-w-[35rem]');
  });

  describe('the two groups', () => {
    it('lists the ranked group first, then the normal group, then the new games, whatever the stored order', () => {
      renderDialog();
      expect(groupOrder()).toEqual(['ranked', 'normal', 'new']);
      expect(screen.getByRole('button', { name: 'Collapse Ranked games (1)' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      expect(screen.getByRole('button', { name: 'Collapse Normal games (1)' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      // the ranked game (#2 by position) comes before the normal one (#1) in the table
      const order = rows().map((row) => row.querySelector('td')?.textContent);
      expect(order).toEqual(['#2', '#1', '#3']);
    });

    it('a group folds on its own and the other stays open', async () => {
      renderDialog();
      await userEvent
        .setup()
        .click(screen.getByRole('button', { name: 'Collapse Ranked games (1)' }));
      expect(screen.getByRole('button', { name: 'Expand Ranked games (1)' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      expect(rows().map((row) => row.querySelector('td')?.textContent)).toEqual(['#1', '#3']);
    });

    it('leaves a group out when it has no games', () => {
      renderDialog([normal]);
      expect(groupOrder()).toEqual(['normal', 'new']);
      expect(screen.queryByText(/Ranked games/)).toBeNull();
    });

    // CLIENT-SESSION-54: a saved ranked game shows only what it still lacks to be counted, and nothing when it lacks nothing.
    describe('the status line of a saved ranked game shows only what is missing', () => {
      const missing = () => screen.queryByTestId('ranked-missing');

      it('a missing confirmation: "All players confirmed (1/2)"', () => {
        renderDialog([game(11, 'a', 'b', [21, 18], 'PREPARED', ['a'])]);
        expect(missing()).toHaveTextContent(/^All players confirmed \(1\/2\)$/);
      });

      it('a missing score: "Scored"', () => {
        renderDialog([game(11, 'a', 'b', [null, null], 'VERIFIED', ['a', 'b'])]);
        expect(missing()).toHaveTextContent(/^Scored$/);
      });

      it('both missing: "All players confirmed (1/2) - Scored"', () => {
        renderDialog([game(11, 'a', 'b', [null, null], 'PREPARED', ['a'])]);
        expect(missing()).toHaveTextContent(/^All players confirmed \(1\/2\) - Scored$/);
      });

      it('nothing missing: nothing is shown', () => {
        renderDialog([game(11, 'a', 'b', [21, 18], 'VERIFIED', ['a', 'b'])]);
        expect(missing()).toBeNull();
      });

      it('a normal game shows no status line', () => {
        renderDialog([normal]);
        expect(missing()).toBeNull();
      });

      it('follows an unsaved score: typing the missing score takes "Scored" away', async () => {
        renderDialog([game(11, 'a', 'b', [null, null], 'VERIFIED', ['a', 'b'])]);
        expect(missing()).toHaveTextContent('Scored');
        const user = userEvent.setup();
        const row = rows()[0];
        await user.type(within(row).getByLabelText('Winner, Point'), '21');
        await user.type(within(row).getByLabelText('Loser, Point'), '15');
        expect(missing()).toBeNull();
      });
    });
  });

  describe('the Ranked game checkbox on a new row', () => {
    async function fillNewRow(user: ReturnType<typeof userEvent.setup>) {
      const row = rows().at(-1) as HTMLElement;
      await user.click(within(row).getByLabelText('Winner, player 1'));
      await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Alice/ }));
      await user.click(within(row).getByLabelText('Loser, player 1'));
      await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Carol/ }));
      await user.type(within(row).getByLabelText('Winner, Point'), '21');
      await user.type(within(row).getByLabelText('Loser, Point'), '17');
    }

    it('sends isRanked: true on the add when ticked', async () => {
      post.mockResolvedValue(okResponse([]));
      const user = userEvent.setup();
      renderDialog([]);
      await fillNewRow(user);
      await user.click(
        screen.getAllByRole('checkbox', {
          name: 'Ranked game: the other players are asked to confirm it',
        })[0],
      );
      await user.click(save());
      const body = post.mock.calls[0][1] as { add: Array<Record<string, unknown>> };
      expect(body.add).toHaveLength(1);
      expect(body.add[0].isRanked).toBe(true);
    });

    it('sends a normal add (no isRanked) when left unticked', async () => {
      post.mockResolvedValue(okResponse([]));
      const user = userEvent.setup();
      renderDialog([]);
      await fillNewRow(user);
      await user.click(save());
      const body = post.mock.calls[0][1] as { add: Array<Record<string, unknown>> };
      expect(body.add[0]).not.toHaveProperty('isRanked');
    });

    it('after saving, the new game moves into the group of its kind', async () => {
      const saved = game(20, 'a', 'c', [21, 17], 'PREPARED', ['a']);
      post.mockResolvedValue(okResponse([saved]));
      const user = userEvent.setup();
      renderDialog([]);
      await fillNewRow(user);
      await user.click(
        screen.getAllByRole('checkbox', {
          name: 'Ranked game: the other players are asked to confirm it',
        })[0],
      );
      await user.click(save());
      expect(
        await screen.findByRole('button', { name: 'Collapse Ranked games (1)' }),
      ).toBeInTheDocument();
    });
  });

  describe('a session that has not started (rankedOnly)', () => {
    it('ticks and fixes the Ranked game checkbox of every new row; the hint shows once, in the footer, in the warning style', () => {
      renderDialog([], 'a', true);
      const box = screen.getAllByRole('checkbox', {
        name: 'Ranked game: the other players are asked to confirm it',
      })[0];
      expect(box).toBeChecked();
      expect(box).toBeDisabled();
      const hint = screen.getByTestId('ranked-only-hint');
      expect(hint).toHaveTextContent(
        'Before the session starts, only a ranked game can be prepared.',
      );
      expect(hint).toHaveClass('italic', 'text-2xs', 'text-amber-800');
      expect(screen.getAllByTestId('ranked-only-hint')).toHaveLength(1);
      expect(hint.closest('tbody')).toBeNull();
    });

    it('shows no scoreboard before the start, even for a game that has a score (CLIENT-SESSION-79); a started session does', () => {
      renderDialog([normal], 'a', true);
      expect(screen.queryByTestId('result-scoreboard')).not.toBeInTheDocument();
      cleanup();
      renderDialog([normal], 'a', false);
      expect(screen.getByTestId('result-scoreboard')).toBeInTheDocument();
    });

    it('sends the add as a ranked game without the user ticking anything', async () => {
      post.mockResolvedValue(okResponse([]));
      const user = userEvent.setup();
      renderDialog([], 'a', true);
      const row = rows().at(-1) as HTMLElement;
      await user.click(within(row).getByLabelText('Winner, player 1'));
      await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Alice/ }));
      await user.click(within(row).getByLabelText('Loser, player 1'));
      await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Carol/ }));
      await user.click(save());
      const body = post.mock.calls[0][1] as { add: Array<Record<string, unknown>> };
      expect(body.add[0].isRanked).toBe(true);
    });

    it('a started session leaves the checkbox free and unticked, with no hint', () => {
      renderDialog([], 'a', false);
      const box = screen.getAllByRole('checkbox', {
        name: 'Ranked game: the other players are asked to confirm it',
      })[0];
      expect(box).not.toBeChecked();
      expect(box).toBeEnabled();
      expect(screen.queryByTestId('ranked-only-hint')).toBeNull();
    });
  });

  describe('the caller is marked "(you)"', () => {
    it('in the player dropdowns of the rows and in the list of players to pick from; others stay plain', async () => {
      renderDialog([normal, prepared], 'a');
      const ranked = rows()[0];
      expect(within(ranked).getByLabelText('Winner, player 1')).toHaveTextContent(
        'Alice Nguyen (you)',
      );
      expect(within(ranked).getByLabelText('Loser, player 1')).toHaveTextContent('Bob Tran');
      expect(within(ranked).getByLabelText('Loser, player 1')).not.toHaveTextContent('(you)');
      const user = userEvent.setup();
      await user.click(within(rows().at(-1) as HTMLElement).getByLabelText('Winner, player 1'));
      expect(
        within(screen.getByRole('listbox')).getByRole('option', { name: /Alice Nguyen \(you\)/ }),
      ).toBeInTheDocument();
      expect(
        within(screen.getByRole('listbox')).getByRole('option', { name: 'Bob Tran' }),
      ).toBeInTheDocument();
    });

    it('not marked when nobody is signed in as a player of the session', () => {
      renderDialog([normal, prepared], 'z');
      expect(within(rows()[0]).getByLabelText('Winner, player 1')).not.toHaveTextContent('(you)');
    });
  });

  describe('a saved ranked game', () => {
    it('is read-only for someone who is not a player named in it (no delete, fields disabled, a line says why)', () => {
      renderDialog([normal, prepared], 'c');
      const ranked = rows()[0];
      expect(
        within(ranked).queryByRole('button', { name: /Delete result|Undo changes/ }),
      ).toBeNull();
      expect(within(ranked).getByLabelText('Winner, Point')).toBeDisabled();
      expect(within(ranked).getByLabelText('Winner, player 1')).toBeDisabled();
      expect(screen.getByTestId('ranked-locked')).toHaveTextContent(
        'Only the players in a ranked game can change or delete it.',
      );
    });

    it('stays editable for a named player', () => {
      renderDialog([normal, prepared], 'a');
      const ranked = rows()[0];
      expect(within(ranked).getByLabelText('Winner, Point')).toBeEnabled();
      expect(screen.queryByTestId('ranked-locked')).toBeNull();
    });

    it('warns that saving a change asks everyone to confirm again', async () => {
      const user = userEvent.setup();
      renderDialog([normal, prepared], 'a');
      expect(screen.queryByTestId('ranked-reset')).toBeNull();
      await user.type(within(rows()[0]).getByLabelText('Winner, Point'), '1');
      expect(screen.getByTestId('ranked-reset')).toHaveTextContent(
        'Saving a change to this game asks all 2 players to confirm it again.',
      );
    });

    it('cannot be edited into sides of different size: the message shows and nothing is sent', async () => {
      const user = userEvent.setup();
      renderDialog([normal, prepared], 'a');
      const ranked = rows()[0];
      await user.click(within(ranked).getByLabelText('Winner, player 2'));
      await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Dan/ }));
      expect(screen.getByRole('alert')).toHaveTextContent(
        'A ranked game needs the same number of players on each side.',
      );
      await user.click(save());
      expect(post).not.toHaveBeenCalled();
    });

    it('a normal game may still be edited into sides of different size', async () => {
      post.mockResolvedValue(okResponse([normal, prepared]));
      const user = userEvent.setup();
      renderDialog([normal, prepared], 'a');
      const row = rows()[1];
      await user.click(within(row).getByLabelText('Winner, player 2'));
      await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Alice/ }));
      expect(
        screen.queryByText('A ranked game needs the same number of players on each side.'),
      ).toBeNull();
      await user.click(save());
      expect(post).toHaveBeenCalledTimes(1);
    });
  });

  describe('proposing a saved normal game from the dialog', () => {
    const proposeButton = () => screen.queryByRole('button', { name: 'Propose as a ranked game' });
    // c vs d, both named: the normal game in the default fixture

    it('shows a labelled button under an unchanged normal game for a named player, when the sport has ranking on', () => {
      renderDialog([normal, prepared], 'c', false, true);
      expect(proposeButton()).toBeInTheDocument();
      expect(proposeButton()).toHaveTextContent('Propose as a ranked game');
    });

    it.each([
      ['the sport has ranking off', ['c', false, false]],
      ['the caller is not named in the game', ['a', false, true]],
      ['the session has not started (nothing normal can exist yet)', ['c', true, true]],
    ])('is not offered when %s', (_label, args) => {
      const [user, rankedOnly, rankingEnabled] = args as [string, boolean, boolean];
      renderDialog([normal, prepared], user, rankedOnly, rankingEnabled);
      expect(proposeButton()).toBeNull();
    });

    it('goes away once the row has an unsaved edit (the proposal is for the saved game)', async () => {
      const user = userEvent.setup();
      renderDialog([normal, prepared], 'c', false, true);
      const row = rows()[1]; // the normal game (the ranked one is listed first)
      await user.type(within(row).getByLabelText('Winner, Point'), '1');
      expect(proposeButton()).toBeNull();
    });

    it('moves the game into the ranked group as PROPOSED once the proposal went through', async () => {
      const proposed: SessionRecord = {
        ...normal,
        status: 'PROPOSED',
        isRanked: false,
        ranking: { requestedBy: 'c', confirmedBy: ['c'] },
      };
      post.mockResolvedValue({ data: { data: proposed } });
      const user = userEvent.setup();
      renderDialog([normal, prepared], 'c', false, true);
      await user.click(proposeButton() as HTMLElement);
      await user.click(await screen.findByRole('button', { name: 'Propose' }));
      expect(
        await screen.findByRole('button', { name: 'Collapse Ranked games (2)' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Collapse Normal games (1)' })).toBeNull();
      expect(screen.getAllByTestId('ranked-missing').map((line) => line.textContent)).toContain(
        'All players confirmed (1/2)',
      );
      expect(post).toHaveBeenCalledWith(
        '/sessions/7/records/10/ranking-request',
        expect.objectContaining({ playerIds: ['c', 'd'] }),
      );
    });
  });

  describe('the scoreboard follows the rows, without PREPARED games', () => {
    const gamesOf = (name: string) => {
      const row = screen
        .getAllByTestId('scoreboard-row')
        .find((r) => within(r).queryByText(name) !== null) as HTMLElement;
      return Array.from(row.querySelectorAll('td'))[2]?.textContent;
    };

    it('a stored PREPARED game is not counted, a normal one is', () => {
      renderDialog([normal, prepared]);
      // Alice and Bob only play the prepared game; Carol and Dan the normal one
      expect(gamesOf('Alice Nguyen')).toBe('-'); // no counted game: a dash
      expect(gamesOf('Carol Le')).toBe('1');
    });

    it('a stored VERIFIED or PROPOSED game is counted', () => {
      renderDialog([
        game(12, 'a', 'b', [21, 18], 'VERIFIED', ['a', 'b']),
        game(13, 'a', 'c', [21, 9], 'PROPOSED', ['a']),
      ]);
      expect(gamesOf('Alice Nguyen')).toBe('2');
    });

    it('a new row ticked as ranked is not counted (it will be PREPARED); unticked it is', async () => {
      const user = userEvent.setup();
      renderDialog([]);
      const row = rows().at(-1) as HTMLElement;
      await user.click(within(row).getByLabelText('Winner, player 1'));
      await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Alice/ }));
      await user.click(within(row).getByLabelText('Loser, player 1'));
      await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Carol/ }));
      await user.type(within(row).getByLabelText('Winner, Point'), '21');
      await user.type(within(row).getByLabelText('Loser, Point'), '17');
      expect(screen.getByTestId('result-scoreboard')).toBeInTheDocument();
      await user.click(
        screen.getAllByRole('checkbox', {
          name: 'Ranked game: the other players are asked to confirm it',
        })[0],
      );
      expect(screen.queryByTestId('result-scoreboard')).not.toBeInTheDocument();
    });

    it('editing a VERIFIED game sends it back to PREPARED, so it leaves the scoreboard before Save', async () => {
      const user = userEvent.setup();
      renderDialog([game(12, 'a', 'b', [21, 18], 'VERIFIED', ['a', 'b'])]);
      expect(gamesOf('Alice Nguyen')).toBe('1');
      await user.type(within(rows()[0]).getByLabelText('Winner, Point'), '1');
      expect(screen.queryByTestId('result-scoreboard')).not.toBeInTheDocument();
    });
  });

  describe('equal scores in a sport that allows no draws (CLIENT-SESSION-54)', () => {
    async function fillNewRow(
      user: ReturnType<typeof userEvent.setup>,
      ticked: boolean,
      scores: [string, string],
    ) {
      const row = rows().at(-1) as HTMLElement;
      await user.click(within(row).getByLabelText('Winner, player 1'));
      await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Alice/ }));
      await user.click(within(row).getByLabelText('Loser, player 1'));
      await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Carol/ }));
      await user.type(within(row).getByLabelText('Winner, Point'), scores[0]);
      await user.type(within(row).getByLabelText('Loser, Point'), scores[1]);
      if (ticked) {
        await user.click(
          screen.getAllByRole('checkbox', {
            name: 'Ranked game: the other players are asked to confirm it',
          })[0],
        );
      }
    }

    it.each([
      ['a normal game', false],
      ['a ranked game', true],
    ])('%s: the message shows and nothing is sent on Save', async (_label, ticked) => {
      const user = userEvent.setup();
      renderDialog([]);
      await fillNewRow(user, ticked, ['21', '21']);
      await user.click(save());
      expect(screen.getByRole('alert')).toHaveTextContent(
        "The scores can't be equal: this sport has no draws.",
      );
      expect(post).not.toHaveBeenCalled();
    });

    it('different scores save as usual', async () => {
      post.mockResolvedValue(okResponse([]));
      const user = userEvent.setup();
      renderDialog([]);
      await fillNewRow(user, false, ['21', '18']);
      await user.click(save());
      expect(post).toHaveBeenCalledTimes(1);
    });

    it('editing a saved game into equal scores is refused too', async () => {
      const user = userEvent.setup();
      renderDialog([normal]);
      const row = rows()[0];
      const loser = within(row).getByLabelText('Loser, Point');
      await user.clear(loser);
      await user.type(loser, '21');
      await user.click(save());
      expect(screen.getByRole('alert')).toHaveTextContent("The scores can't be equal");
      expect(post).not.toHaveBeenCalled();
    });
  });
});
