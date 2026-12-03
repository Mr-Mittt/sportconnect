import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SeasonAreaState } from '../seasonAreaState';
import { makeFittingSeason } from '../seasonTestData';
import { SessionSeasonAreaView } from './SessionSeasonAreaView';

function renderView(
  state: SeasonAreaState,
  props: { isPending?: boolean; errorText?: string } = {},
) {
  const onAction = vi.fn();
  render(
    <SessionSeasonAreaView
      state={state}
      onAction={onAction}
      isPending={props.isPending ?? false}
      errorText={props.errorText}
    />,
  );
  return { onAction };
}

describe('SessionSeasonAreaView', () => {
  it('Remove from season, with the season name on its right', async () => {
    const season = makeFittingSeason();
    const { onAction } = renderView({ kind: 'manager', action: 'REMOVE', season });
    expect(screen.getByText('November 2026')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove from season' }));
    expect(onAction).toHaveBeenCalledWith('REMOVE', season);
  });

  it('Add to season and Re-add to season', async () => {
    const season = makeFittingSeason({ inSeason: false });
    const first = renderView({ kind: 'manager', action: 'ADD', season });
    await userEvent.click(screen.getByRole('button', { name: 'Add to season' }));
    expect(first.onAction).toHaveBeenCalledWith('ADD', season);
  });

  it('Re-add to season is its own label', () => {
    renderView({
      kind: 'manager',
      action: 'READD',
      season: makeFittingSeason({ inSeason: false }),
    });
    expect(screen.getByRole('button', { name: 'Re-add to season' })).toBeInTheDocument();
  });

  it('waits while a change is saved, and shows a failed change', () => {
    renderView(
      { kind: 'manager', action: 'REMOVE', season: makeFittingSeason() },
      { isPending: true, errorText: "Couldn't change the season. Try again." },
    );
    expect(screen.getByRole('button', { name: 'Remove from season' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't change the season");
  });

  it.each([
    ['NO_SEASON', 'No season run on during this session time'],
    ['DRAFT', 'A draft session cannot be added to a season'],
    ['CANCELLED', 'A cancelled session cannot be added to a season'],
  ] as const)(
    '%s: a disabled Add to season that explains itself in a tip (reachable by keyboard)',
    async (reason, tip) => {
      const { onAction } = renderView({ kind: 'managerDisabled', reason });
      const button = screen.getByRole('button', { name: 'Add to season' });
      expect(button).toHaveAttribute('aria-disabled', 'true');
      const tooltip = screen.getByRole('tooltip', { hidden: true });
      expect(tooltip).toHaveTextContent(tip);
      expect(button).toHaveAttribute('aria-describedby', tooltip.id);
      await userEvent.click(button);
      expect(onAction).not.toHaveBeenCalled();
    },
  );

  it('a member sees the hint only', () => {
    renderView({ kind: 'member', season: makeFittingSeason() });
    expect(screen.getByText('November 2026')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a member of a session that is in no season sees "No season"', () => {
    renderView({ kind: 'member', season: null });
    expect(screen.getByText('No season')).toBeInTheDocument();
  });

  it('keeps its place while it loads, and says when the season is unavailable', () => {
    const { unmount } = (() => {
      renderView({ kind: 'loading' });
      return { unmount: () => {} };
    })();
    expect(screen.getByTestId('season-area-loading')).toBeInTheDocument();
    unmount();
  });

  it('an error says the season is unavailable', () => {
    renderView({ kind: 'error' });
    expect(screen.getByText('Season unavailable')).toBeInTheDocument();
  });

  it('the season hint is two lines: the name, then the first and last day', () => {
    renderView({ kind: 'manager', action: 'REMOVE', season: makeFittingSeason() });
    const hint = screen.getByTestId('season-hint');
    expect(hint.children[0]).toHaveTextContent('November 2026');
    expect(hint.children[1]).toHaveTextContent('Nov 1 – Nov 30, 2026');
  });

  it('a season with no dates (the group has no timezone) shows its name only', () => {
    renderView({
      kind: 'manager',
      action: 'REMOVE',
      season: makeFittingSeason({ startDate: null, endDate: null }),
    });
    expect(screen.getByTestId('season-hint').children).toHaveLength(1);
  });
});
