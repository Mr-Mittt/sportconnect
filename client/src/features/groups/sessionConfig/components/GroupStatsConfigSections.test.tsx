import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { GroupStatsConfigSections, type StatsConfigPart } from './GroupStatsConfigSections';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });
const effective = {
  columns: ['games', 'wins', 'losses', 'winRate'],
  config: {},
  off: { sessions: 'NOT_IN_LIST', scoreAgainst: 'SPORT_DISABLED' },
};
const board = (sort: unknown[]) => ({
  sportId: 1,
  scopeType: 'GROUP',
  scopeId: 7,
  kind: 'SINGLE',
  sort,
  total: 0,
  entries: [],
  me: null,
  nextCursor: null,
  rankedAt: '2026-11-24T05:31:00Z',
});

function route(
  options: {
    rules?: unknown[];
    sportRules?: unknown[];
    eff?: unknown;
    groupBy?: unknown;
    sort?: unknown[];
  } = {},
) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === '/sessions/group/7/settings') {
      return ok({
        groupId: 7,
        enabled: false,
        mode: 'WEEKLY',
        cancelledSessions: 0,
        statisticsEnabled: true,
        statsConfig: null,
        effectiveStatsConfig: options.eff === undefined ? effective : options.eff,
      });
    }
    if (url === '/sessions/group/7/leaderboard/rules') return ok(options.rules ?? []);
    if (url === '/sessions/ranking/rules/1') return ok(options.sportRules ?? []);
    if (url === '/sessions/group/7/leaderboard')
      return ok(board(options.sort ?? [{ key: 'wins', dir: 'DESC' }]));
    if (url === '/sports/1/result-schema')
      return ok({ record: { scoreboard: { groupBy: options.groupBy ?? [{ by: 'PARTNER' }] } } });
    throw new Error('unexpected ' + url);
  });
}

function renderSections(
  props: Partial<React.ComponentProps<typeof GroupStatsConfigSections>> = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <GroupStatsConfigSections groupId={7} sportId={1} canEdit switchOn {...props} />
    </QueryClientProvider>,
  );
}

const trigger = (name: string) => screen.findByRole('button', { name });

describe('GroupStatsConfigSections', () => {
  afterEach(() => vi.restoreAllMocks());

  it('has three collapsed parts for a sport that groups by PARTNER: Statistics, Ranking · Single, Ranking · Pair', async () => {
    route();
    renderSections();
    for (const name of ['Statistics', 'Ranking · Single', 'Ranking · Pair']) {
      expect(await trigger(name)).toHaveAttribute('aria-expanded', 'false');
    }
    // folded parts stay mounted (their drafts survive) but hidden
    expect(screen.queryByTestId('stats-list-part')).not.toBeVisible();
  });

  it('a sport with no PARTNER grouping (football) has no Pair part', async () => {
    route({ groupBy: [{ by: 'TEAM', size: 2 }] });
    renderSections();
    await trigger('Ranking · Single');
    expect(screen.queryByRole('button', { name: 'Ranking · Pair' })).toBeNull();
  });

  it("shows nothing while the sport's statistics are off (no list in the settings answer)", async () => {
    route({ eff: null });
    renderSections();
    await waitFor(() => expect(screen.queryByTestId('stats-config-sections')).toBeNull());
  });

  it("opens a part on click and shows the group's list there", async () => {
    route();
    renderSections();
    await userEvent.setup().click(await trigger('Statistics'));
    expect(await screen.findByTestId('stats-list-part')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Won', checked: true })).toBeInTheDocument();
  });

  it('opens the part the Leaderboard asked for, and says it is handled', async () => {
    route();
    const onFocusHandled = vi.fn();
    renderSections({ focusPart: 'rankingSingle' as StatsConfigPart, onFocusHandled });
    expect(await trigger('Ranking · Single')).toHaveAttribute('aria-expanded', 'true');
    expect(onFocusHandled).toHaveBeenCalled();
  });

  it('a Ranking part shows the group\'s own rule (source "this group\'s own rule") when it has one', async () => {
    route({
      rules: [
        {
          sportId: 1,
          scopeType: 'GROUP',
          scopeId: 7,
          kind: 'SINGLE',
          sort: [{ key: 'games', dir: 'ASC' }],
          require: [{ key: 'games', op: '>=', value: 4 }],
          version: 2,
          updatedAt: null,
        },
      ],
    });
    renderSections({ focusPart: 'rankingSingle' });
    const part = await screen.findByTestId('ranking-part-SINGLE');
    await waitFor(() =>
      expect(within(part).getByRole('combobox', { name: 'Ranking key 1' })).toHaveValue('games'),
    );
    expect(within(part).getByText(/this group's own rule/)).toBeInTheDocument();
    expect(within(part).getByRole('spinbutton', { name: 'Minimum games' })).toHaveValue(4);
  });

  it("without an own rule it shows the order the board was built with (the sport's)", async () => {
    route({
      sort: [
        { key: 'wins', dir: 'DESC' },
        { key: 'winRate', dir: 'DESC' },
      ],
    });
    renderSections({ focusPart: 'rankingSingle' });
    const part = await screen.findByTestId('ranking-part-SINGLE');
    await waitFor(() =>
      expect(within(part).getByRole('combobox', { name: 'Ranking key 2' })).toHaveValue('winRate'),
    );
    expect(within(part).getByText(/this group has none/)).toBeInTheDocument();
  });

  it("while the group's switch is off it says so and the parts are read-only", async () => {
    route();
    renderSections({ switchOn: false, focusPart: 'statistics' });
    expect(await screen.findByText(/Statistics are off for this group/)).toBeInTheDocument();
    await screen.findByTestId('stats-list-part');
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
  });

  it('saves the list through the settings PUT with the whole statsConfig, and a Ranking part through the rules PUT', async () => {
    route();
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(
      ok({
        groupId: 7,
        statisticsEnabled: true,
        effectiveStatsConfig: effective,
        statsConfig: null,
        cancelledSessions: 0,
      }),
    );
    renderSections({ focusPart: 'statistics' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('switch', { name: 'Win +/-' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/sessions/group/7/settings', {
        statsConfig: { columns: ['games', 'wins', 'losses', 'winRate', 'winDiff'] },
      }),
    );
  });

  it('shows the 409 "stat in use" under the list in the user\'s language', async () => {
    route();
    vi.spyOn(apiClient, 'put').mockRejectedValue(
      Object.assign(new Error('x'), {
        isAxiosError: true,
        response: {
          status: 409,
          data: {
            message: 'x',
            errorCode: 'SESSION_GROUP_STAT_IN_USE',
            errorParams: { detail: 'wins', kind: 'SINGLE' },
          },
        },
      }),
    );
    renderSections({ focusPart: 'statistics' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('switch', { name: 'Won' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText(
        'Won is used by the Single ranking rule of this group. Change or remove the rule first.',
      ),
    ).toBeInTheDocument();
  });

  it("Reset to default fills the sport's rule (narrowed to what the group collects); saving it removes the group's own rule (DELETE with the kind)", async () => {
    route({
      sportRules: [
        {
          sportId: 1,
          scopeType: 'SPORT',
          scopeId: 0,
          kind: 'SINGLE',
          sort: [
            { key: 'wins', dir: 'DESC' },
            { key: 'scoreFor', dir: 'DESC' },
            { key: 'games', dir: 'ASC' },
          ],
          require: [{ key: 'games', op: '>=', value: 3 }],
          version: 2,
          updatedAt: null,
        },
      ],
      rules: [
        {
          sportId: 1,
          scopeType: 'GROUP',
          scopeId: 7,
          kind: 'SINGLE',
          sort: [{ key: 'games', dir: 'ASC' }],
          require: [],
          version: 1,
          updatedAt: null,
        },
      ],
    });
    const del = vi.spyOn(apiClient, 'delete').mockResolvedValue({ data: { success: true } });
    renderSections({ focusPart: 'rankingSingle' });
    const user = userEvent.setup();
    const part = await screen.findByTestId('ranking-part-SINGLE');
    await waitFor(() =>
      expect(within(part).getByRole('button', { name: 'Reset to default' })).toBeEnabled(),
    );
    await user.click(within(part).getByRole('button', { name: 'Reset to default' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Reset to default' }),
    );
    // Reset to default only changes the form: nothing is removed until Save; the sport's rule fills it (Pts for is not collected here, so it is dropped)
    expect(del).not.toHaveBeenCalled();
    expect(
      (within(part).getByRole('combobox', { name: 'Ranking key 1' }) as HTMLSelectElement).value,
    ).toBe('wins');
    expect(
      (within(part).getByRole('combobox', { name: 'Ranking key 2' }) as HTMLSelectElement).value,
    ).toBe('games');
    expect(
      (within(part).getByRole('combobox', { name: 'Ranking key 3' }) as HTMLSelectElement).value,
    ).toBe('');
    expect(within(part).getByRole('spinbutton', { name: 'Minimum games' })).toHaveValue(3);
    await user.click(within(part).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(del).toHaveBeenCalledWith('/sessions/group/7/leaderboard/rules', {
        params: { kind: 'SINGLE' },
      }),
    );
  });

  it("a group with no rule of its own starts from the sport's rule, with its minimum, even before any board was built", async () => {
    route({
      sort: [],
      sportRules: [
        {
          sportId: 1,
          scopeType: 'SPORT',
          scopeId: 0,
          kind: 'SINGLE',
          sort: [{ key: 'wins', dir: 'DESC' }],
          require: [{ key: 'games', op: '>=', value: 4 }],
          version: 1,
          updatedAt: null,
        },
      ],
    });
    renderSections({ focusPart: 'rankingSingle' });
    const part = await screen.findByTestId('ranking-part-SINGLE');
    await waitFor(() =>
      expect(within(part).getByRole('spinbutton', { name: 'Minimum games' })).toHaveValue(4),
    );
    expect(
      (within(part).getByRole('combobox', { name: 'Ranking key 1' }) as HTMLSelectElement).value,
    ).toBe('wins');
    expect(within(part).getByRole('button', { name: 'Reset to default' })).toBeDisabled();
  });

  it('a sport with no rule for the kind (or no answer) leaves Reset to default disabled', async () => {
    route({
      rules: [
        {
          sportId: 1,
          scopeType: 'GROUP',
          scopeId: 7,
          kind: 'SINGLE',
          sort: [{ key: 'games', dir: 'ASC' }],
          require: [],
          version: 1,
          updatedAt: null,
        },
      ],
    });
    renderSections({ focusPart: 'rankingSingle' });
    const part = await screen.findByTestId('ranking-part-SINGLE');
    expect(within(part).getByRole('button', { name: 'Reset to default' })).toBeDisabled();
  });
});
