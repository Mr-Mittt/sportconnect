import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSettingsDirtyStore } from '@/app/settingsDirtyStore';
import type { EffectiveStatsConfig } from '../types';
import { GroupStatsListPart } from './GroupStatsListPart';

const effective: EffectiveStatsConfig = {
  columns: ['games', 'wins', 'losses', 'winRate', 'scoreFor', 'sessions'],
  config: { sessions: { when: ['joined'], combine: 'OR' } },
  off: { winDiff: 'NOT_IN_LIST', scoreAgainst: 'SPORT_DISABLED', scoreDiff: 'OPERAND_DISABLED' },
};
const SPORT_COLUMNS = ['games', 'wins', 'losses', 'winDiff'];

function renderPart(props: Partial<React.ComponentProps<typeof GroupStatsListPart>> = {}) {
  const onSave = vi.fn();
  const onReset = vi.fn();
  const view = render(
    <GroupStatsListPart
      effective={effective}
      sportColumns={SPORT_COLUMNS}
      canEdit
      disabled={false}
      onSave={onSave}
      onReset={onReset}
      isSaving={false}
      {...props}
    />,
  );
  return { onSave, onReset, ...view };
}

const row = (key: string) => document.querySelector(`[data-stat-row="${key}"]`) as HTMLElement;
const confirmDialog = (name: string) => within(screen.getByRole('dialog', { name }));

describe('GroupStatsListPart', () => {
  afterEach(() => {
    useSettingsDirtyStore.setState({
      dirty: { seasonForm: false, groupGeo: false, statistics: false, rankingSingle: false, rankingPair: false },
      blinking: null,
    });
  });

  it('has a switch for each of the nine catalog stats, on for the ones in the list', () => {
    renderPart();
    expect(screen.getAllByRole('switch')).toHaveLength(9);
    expect(screen.getByRole('switch', { name: 'Won', checked: true })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Win +/-', checked: false })).toBeInTheDocument();
  });

  it('a stat the sport turned off, or whose operand it turned off, is a disabled switch with its reason', () => {
    renderPart();
    expect(screen.getByRole('switch', { name: 'Pts against' })).toBeDisabled();
    expect(within(row('scoreAgainst')).getByText('Turned off by the sport')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Pts +/-' })).toBeDisabled();
    expect(
      within(row('scoreDiff')).getByText('Needs a stat the sport turned off'),
    ).toBeInTheDocument();
  });

  it('a stat the sport does not list can be turned on, with the hint that it can be added', () => {
    renderPart();
    expect(screen.getByRole('switch', { name: 'Win +/-' })).toBeEnabled();
    expect(within(row('winDiff')).getByText(/you can add it/)).toBeInTheDocument();
  });

  it("Save is the primary (blue) button like the Permission section's, disabled until something changes", async () => {
    renderPart();
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toHaveClass('bg-accent-solid');
    expect(save).toBeDisabled();
    await userEvent.setup().click(screen.getByRole('switch', { name: 'Win +/-' }));
    expect(save).toBeEnabled();
  });

  it('Save asks first, then sends the whole columns list', async () => {
    const { onSave } = renderPart();
    const user = userEvent.setup();
    await user.click(screen.getByRole('switch', { name: 'Win +/-' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).not.toHaveBeenCalled();
    await user.click(
      confirmDialog('Save the list of stats?').getByRole('button', { name: 'Save' }),
    );
    expect(onSave).toHaveBeenCalledWith({
      columns: ['games', 'wins', 'losses', 'winRate', 'winDiff', 'scoreFor', 'sessions'],
      config: { sessions: { when: ['joined'], combine: 'OR' } },
    });
  });

  it('Back in the confirmation changes nothing', async () => {
    const { onSave } = renderPart();
    const user = userEvent.setup();
    await user.click(screen.getByRole('switch', { name: 'Lost' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Back' }));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('Undo is left of Save, disabled while clean; after a confirmation it rolls every change back', async () => {
    renderPart();
    const user = userEvent.setup();
    const undo = screen.getByRole('button', { name: 'Undo' });
    const save = screen.getByRole('button', { name: 'Save' });
    expect(undo).toBeDisabled();
    expect(undo.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(screen.getByRole('switch', { name: 'Win +/-' }));
    await user.click(screen.getByRole('switch', { name: 'Lost' }));
    await user.click(undo);
    await user.click(
      confirmDialog('Undo your changes?').getByRole('button', { name: 'Undo changes' }),
    );
    expect(screen.getByRole('switch', { name: 'Win +/-', checked: false })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Lost', checked: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('Back in the Undo confirmation keeps the changes', async () => {
    renderPart();
    const user = userEvent.setup();
    await user.click(screen.getByRole('switch', { name: 'Win +/-' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('switch', { name: 'Win +/-', checked: true })).toBeInTheDocument();
  });

  it("Reset to default asks first, fills the form with the sport's list and saves nothing", async () => {
    const { onSave, onReset } = renderPart();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Reset to default' }));
    await user.click(
      confirmDialog('Reset to the default list?').getByRole('button', { name: 'Reset to default' }),
    );
    expect(onSave).not.toHaveBeenCalled();
    expect(onReset).not.toHaveBeenCalled();
    // the sport's list: games, wins, losses, Win +/- (not Win rate, Pts for or Sessions)
    expect(screen.getByRole('switch', { name: 'Win +/-', checked: true })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Win rate', checked: false })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Sessions', checked: false })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('Saving the default list sends "no list of its own" (clears the group\'s list), not the columns', async () => {
    const { onSave, onReset } = renderPart();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Reset to default' }));
    await user.click(
      confirmDialog('Reset to the default list?').getByRole('button', { name: 'Reset to default' }),
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(
      confirmDialog('Save the list of stats?').getByRole('button', { name: 'Save' }),
    );
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("Reset to default is disabled when the form already is the sport's list, and while the sport's list is unknown", () => {
    renderPart({
      effective: {
        ...effective,
        columns: SPORT_COLUMNS,
        off: { ...effective.off, winRate: 'NOT_IN_LIST' },
      },
    });
    expect(screen.getByRole('button', { name: 'Reset to default' })).toBeDisabled();
  });

  it("while the sport's list is unknown Reset to default is disabled", () => {
    renderPart({ sportColumns: null });
    expect(screen.getByRole('button', { name: 'Reset to default' })).toBeDisabled();
  });

  it('the sessions options show only while sessions is on, and a session must count for something', async () => {
    renderPart();
    const user = userEvent.setup();
    expect(screen.getAllByText('A session counts for a member when:').length).toBeGreaterThan(0);
    const joined = screen.getByRole('checkbox', { name: 'they joined it' });
    await user.click(joined); // the only one: stays on
    expect(joined).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'they played at least one game' }));
    await user.click(joined);
    expect(joined).not.toBeChecked();
    await user.click(screen.getByRole('switch', { name: 'Sessions' }));
    expect(screen.queryAllByText('A session counts for a member when:')).toHaveLength(0);
  });

  it('changing the sessions options alone enables Save and sends them with the list', async () => {
    const { onSave } = renderPart();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Both' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(
      confirmDialog('Save the list of stats?').getByRole('button', { name: 'Save' }),
    );
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ config: { sessions: { when: ['joined'], combine: 'AND' } } }),
    );
  });

  it('reports its unsaved changes to the Settings tab, and clears them when it goes away', async () => {
    const { unmount } = renderPart();
    const user = userEvent.setup();
    expect(useSettingsDirtyStore.getState().dirty.statistics).toBe(false);
    await user.click(screen.getByRole('switch', { name: 'Win +/-' }));
    expect(useSettingsDirtyStore.getState().dirty.statistics).toBe(true);
    unmount();
    expect(useSettingsDirtyStore.getState().dirty.statistics).toBe(false);
  });

  it('"Check unsaved changes" makes the changed rows blink, and only those', async () => {
    renderPart();
    await userEvent.setup().click(screen.getByRole('switch', { name: 'Win +/-' }));
    expect(row('winDiff').firstElementChild).not.toHaveClass('settings-blink');
    act(() => useSettingsDirtyStore.setState({ blinking: 'statistics' }));
    expect(row('winDiff').firstElementChild).toHaveClass('settings-blink');
    expect(row('wins').firstElementChild).not.toHaveClass('settings-blink');
    expect(screen.getByRole('button', { name: 'Save' }).parentElement?.parentElement).not.toHaveClass('settings-blink');
  });

  it('a member reads the list as text: no switches, no Save', () => {
    renderPart({ canEdit: false });
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(within(row('wins')).getByText('On')).toBeInTheDocument();
    expect(within(row('winDiff')).getByText('Off')).toBeInTheDocument();
  });

  it('while the group switch is off even an owner reads it', () => {
    renderPart({ disabled: true });
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('shows a failed save under the list and a Saving state', () => {
    renderPart({
      errorText:
        'Won is used by the Single ranking rule of this group. Change or remove the rule first.',
      isSaving: true,
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Won is used by the Single ranking rule');
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  });
});
