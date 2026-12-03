import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSettingsDirtyStore } from '@/app/settingsDirtyStore';
import { GroupRankingPart } from './GroupRankingPart';

const collected = ['games', 'wins', 'losses', 'winRate', 'sessions'];

const baseProps: React.ComponentProps<typeof GroupRankingPart> = {
  kind: 'SINGLE',
  collected,
  sort: [
    { key: 'wins', dir: 'DESC' },
    { key: 'games', dir: 'ASC' },
  ],
  require: [{ key: 'games', op: '>=', value: 5 }],
  hasOwn: true,
  noRuleKnown: false,
  canEdit: true,
  disabled: false,
  onSave: () => {},
  onReset: () => {},
  isSaving: false,
};

function renderPart(props: Partial<React.ComponentProps<typeof GroupRankingPart>> = {}) {
  const onSave = vi.fn();
  const onReset = vi.fn();
  const view = render(<GroupRankingPart {...baseProps} onSave={onSave} onReset={onReset} {...props} />);
  return { onSave, onReset, ...view };
}

const slot = (n: number) =>
  screen.getByRole('combobox', { name: `Ranking key ${n}` }) as HTMLSelectElement;
const dir = (n: number) => within(screen.getByRole('group', { name: `Direction ${n}` }));
const confirmDialog = (name: string) => within(screen.getByRole('dialog', { name }));

describe('GroupRankingPart', () => {
  afterEach(() => {
    useSettingsDirtyStore.setState({
      dirty: { seasonForm: false, groupGeo: false, statistics: false, rankingSingle: false, rankingPair: false },
      blinking: null,
    });
  });

  it('shows the rule as four fixed slots in order, the direction of each and "listed from N games"', () => {
    renderPart();
    expect(screen.getAllByRole('combobox')).toHaveLength(4);
    expect(slot(1).value).toBe('wins');
    expect(slot(2).value).toBe('games');
    expect(slot(3).value).toBe('');
    expect(dir(1).getByRole('button', { name: 'High first' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(dir(2).getByRole('button', { name: 'Low first' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('spinbutton', { name: 'Minimum games' })).toHaveValue(5);
    expect(screen.getByText(/this group's own rule/)).toBeInTheDocument();
  });

  it('an empty slot is blank: there is no "None" option to choose', () => {
    renderPart();
    expect(within(slot(3)).queryByRole('option', { name: 'None' })).toBeNull();
    const visible = within(slot(3))
      .getAllByRole('option', { hidden: false })
      .map((o) => o.textContent);
    expect(visible).toEqual(['Games', 'Won', 'Lost', 'Win rate', 'Sessions']);
  });

  it('a chosen slot has a red cross that clears it; an empty slot has none', async () => {
    renderPart();
    const user = userEvent.setup();
    expect(screen.queryByRole('button', { name: 'Clear key 3' })).toBeNull();
    const clear = screen.getByRole('button', { name: 'Clear key 1' });
    expect(clear).toHaveClass('text-text-danger');
    await user.click(clear);
    expect(slot(1).value).toBe('');
    expect(screen.queryByRole('button', { name: 'Clear key 1' })).toBeNull();
  });

  it("the dropdowns hold the group's collected stats, and a stat chosen in one slot is disabled in the others", () => {
    renderPart();
    expect(within(slot(3)).getByRole('option', { name: 'Won' })).toBeDisabled();
    expect(within(slot(3)).getByRole('option', { name: 'Lost' })).toBeEnabled();
    expect(within(slot(1)).getByRole('option', { name: 'Won' })).toBeEnabled(); // its own
  });

  it('a Pair ranking has no Sessions in the dropdowns (single only)', () => {
    renderPart({ kind: 'PARTNER' });
    expect(within(slot(3)).queryByRole('option', { name: 'Sessions' })).toBeNull();
  });

  it('"Listed from" is a number input that takes a whole number above 0', () => {
    renderPart();
    const min = screen.getByRole('spinbutton', { name: 'Minimum games' });
    expect(min).toHaveAttribute('type', 'number');
    expect(min).toHaveAttribute('min', '1');
  });

  it('Save is the primary (blue) button, disabled until a change; a changed slot, direction and minimum are sent in order', async () => {
    const { onSave } = renderPart();
    const user = userEvent.setup();
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toHaveClass('bg-accent-solid');
    expect(save).toBeDisabled();
    await user.selectOptions(slot(3), 'winRate');
    await user.click(dir(3).getByRole('button', { name: 'Low first' }));
    const min = screen.getByRole('spinbutton', { name: 'Minimum games' });
    await user.clear(min);
    await user.type(min, '8');
    await user.click(save);
    expect(onSave).toHaveBeenCalledWith({
      kind: 'SINGLE',
      sort: [
        { key: 'wins', dir: 'DESC' },
        { key: 'games', dir: 'ASC' },
        { key: 'winRate', dir: 'ASC' },
      ],
      require: [{ key: 'games', op: '>=', value: 8 }],
    });
  });

  it('a direction toggle of an empty slot is disabled; DESC is the default once a stat is picked', async () => {
    renderPart();
    const user = userEvent.setup();
    expect(dir(3).getByRole('button', { name: 'Low first' })).toBeDisabled();
    await user.selectOptions(slot(3), 'losses');
    expect(dir(3).getByRole('button', { name: 'High first' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(dir(3).getByRole('button', { name: 'Low first' })).toBeEnabled();
  });

  it('clearing every slot blocks the save with a message; 0 (not above 0) blocks it too', async () => {
    renderPart({ sort: [{ key: 'wins', dir: 'DESC' }], require: [] });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Clear key 1' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Pick at least one key.');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.selectOptions(slot(1), 'wins');
    await user.type(screen.getByRole('spinbutton', { name: 'Minimum games' }), '0');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a number above 0.');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('Undo (left of Save, asked first) rolls every unsaved change back', async () => {
    renderPart();
    const user = userEvent.setup();
    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(undo).toBeDisabled();
    expect(
      undo.compareDocumentPosition(screen.getByRole('button', { name: 'Save' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await user.selectOptions(slot(3), 'losses');
    await user.click(screen.getByRole('button', { name: 'Clear key 1' }));
    await user.click(undo);
    await user.click(
      confirmDialog('Undo your changes?').getByRole('button', { name: 'Undo changes' }),
    );
    expect(slot(1).value).toBe('wins');
    expect(slot(3).value).toBe('');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  const SPORT_RULE = {
    sort: [
      { key: 'wins', dir: 'DESC' as const },
      { key: 'winRate', dir: 'DESC' as const },
    ],
    require: [{ key: 'games', op: '>=' as const, value: 3 }],
  };

  const resetToDefault = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: 'Reset to default' }));
    await user.click(confirmDialog('Reset to the default rule?').getByRole('button', { name: 'Reset to default' }));
  };

  it("Reset to default asks first, fills the slots, directions and the minimum with the sport's rule, and saves nothing", async () => {
    const { onSave, onReset } = renderPart({ sportRule: SPORT_RULE });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Reset to default' }));
    await user.click(confirmDialog('Reset to the default rule?').getByRole('button', { name: 'Reset to default' }));
    expect(slot(1).value).toBe('wins');
    expect(slot(2).value).toBe('winRate');
    expect(slot(3).value).toBe('');
    expect(dir(2).getByRole('button', { name: 'High first' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('spinbutton', { name: 'Minimum games' })).toHaveValue(3);
    expect(onSave).not.toHaveBeenCalled();
    expect(onReset).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it("a form that is the sport's rule is saved as \"no rule of its own\": Save removes the group's own rule", async () => {
    const { onSave, onReset } = renderPart({ sportRule: SPORT_RULE });
    const user = userEvent.setup();
    await resetToDefault(user);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onReset).toHaveBeenCalledWith('SINGLE');
    expect(onSave).not.toHaveBeenCalled();
  });

  it("a Reset that is then changed is the group's own rule: Save sends it, never the removal", async () => {
    const { onSave, onReset } = renderPart({ sportRule: SPORT_RULE });
    const user = userEvent.setup();
    await resetToDefault(user);
    const min = screen.getByRole('spinbutton', { name: 'Minimum games' });
    await user.clear(min);
    await user.type(min, '4');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({
      kind: 'SINGLE',
      sort: [
        { key: 'wins', dir: 'DESC' },
        { key: 'winRate', dir: 'DESC' },
      ],
      require: [{ key: 'games', op: '>=', value: 4 }],
    });
    expect(onReset).not.toHaveBeenCalled();
  });

  it("Undo after Reset to default brings the group's own rule back", async () => {
    renderPart({ sportRule: SPORT_RULE });
    const user = userEvent.setup();
    await resetToDefault(user);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await user.click(confirmDialog('Undo your changes?').getByRole('button', { name: 'Undo changes' }));
    expect(slot(1).value).toBe('wins');
    expect(slot(2).value).toBe('games');
    expect(screen.getByRole('spinbutton', { name: 'Minimum games' })).toHaveValue(5);
  });

  it('Reset to default is disabled while the sport rule loads, when the sport has none, and once the form already is the sport rule', async () => {
    const { rerender } = renderPart({ sportRule: undefined });
    expect(screen.getByRole('button', { name: 'Reset to default' })).toBeDisabled();
    rerender(<GroupRankingPart {...baseProps} sportRule={null} />);
    expect(screen.getByRole('button', { name: 'Reset to default' })).toBeDisabled();
    rerender(<GroupRankingPart {...baseProps} sportRule={SPORT_RULE} />);
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: 'Reset to default' })).toBeEnabled();
    await resetToDefault(user);
    expect(screen.getByRole('button', { name: 'Reset to default' })).toBeDisabled();
  });

  it("a group with no rule of its own can reset too, and a form that already is the sport's rule has nothing to save", () => {
    renderPart({ hasOwn: false, sort: SPORT_RULE.sort, require: SPORT_RULE.require, sportRule: SPORT_RULE });
    expect(screen.getByRole('button', { name: 'Reset to default' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(slot(1).value).toBe('wins');
    expect(screen.getByRole('spinbutton', { name: 'Minimum games' })).toHaveValue(3);
  });

  it("a group with no rule of its own that changes the form saves it as its own rule", async () => {
    const { onSave, onReset } = renderPart({ hasOwn: false, sort: SPORT_RULE.sort, require: SPORT_RULE.require, sportRule: SPORT_RULE });
    const user = userEvent.setup();
    await user.selectOptions(slot(3), 'losses');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onReset).not.toHaveBeenCalled();
  });

  it("a sport rule with a weighted score shows the warning after Reset and is never saved as \"the sport's\"", async () => {
    const weighted = { sort: [{ sum: { wins: 3, games: 1 }, dir: 'DESC' as const }, { key: 'wins', dir: 'DESC' as const }], require: [] };
    const { onSave, onReset } = renderPart({ sportRule: weighted });
    const user = userEvent.setup();
    await resetToDefault(user);
    expect(screen.getByText(/weighted score that cannot be shown here/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onReset).not.toHaveBeenCalled();
  });

  it("without its own rule it says the sport's follows, and Reset to default is disabled while the sport's rule is unknown", () => {
    renderPart({ hasOwn: false });
    expect(screen.getByText(/this group has none/).parentElement).toHaveTextContent(
      "Ordered by the sport's rule (this group has none)",
    );
    expect(screen.getByRole('button', { name: 'Reset to default' })).toBeDisabled();
  });

  it('says when no rule is known (the board was never built with one)', () => {
    renderPart({ hasOwn: false, noRuleKnown: true, sort: [], require: [] });
    expect(screen.getByText(/No board is built for this yet/)).toBeInTheDocument();
  });

  it('warns that a weighted score cannot be shown and will be replaced', () => {
    renderPart({
      sort: [
        { sum: { wins: 3, games: 1 }, dir: 'DESC' },
        { key: 'wins', dir: 'DESC' },
      ],
    });
    expect(screen.getByText(/weighted score that cannot be shown here/)).toBeInTheDocument();
  });

  it('reports its unsaved changes under its own id, and clears them when it goes away', async () => {
    const { unmount } = renderPart({ kind: 'PARTNER' });
    const user = userEvent.setup();
    expect(useSettingsDirtyStore.getState().dirty.rankingPair).toBe(false);
    await user.selectOptions(slot(3), 'losses');
    expect(useSettingsDirtyStore.getState().dirty.rankingPair).toBe(true);
    expect(useSettingsDirtyStore.getState().dirty.rankingSingle).toBe(false);
    unmount();
    expect(useSettingsDirtyStore.getState().dirty.rankingPair).toBe(false);
  });

  it('"Check unsaved changes" makes the changed slot and minimum blink, and only those', async () => {
    renderPart();
    const user = userEvent.setup();
    await user.selectOptions(slot(3), 'losses');
    const min = screen.getByRole('spinbutton', { name: 'Minimum games' });
    await user.clear(min);
    await user.type(min, '7');
    expect(slot(3).closest('.grid')).not.toHaveClass('settings-blink');
    act(() => useSettingsDirtyStore.setState({ blinking: 'rankingSingle' }));
    expect(slot(3).closest('.grid')).toHaveClass('settings-blink');
    expect(slot(1).closest('.grid')).not.toHaveClass('settings-blink');
    expect(min.parentElement).toHaveClass('settings-blink');
  });

  it('a member, or a group with its switch off, reads it: no Save and the controls are disabled', () => {
    renderPart({ canEdit: false });
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(slot(1)).toBeDisabled();
  });

  it('shows a failed save under the slots', () => {
    renderPart({ errorText: "Lost is not one of the group's collected stats." });
    expect(screen.getByRole('alert')).toHaveTextContent('Lost is not one of the group');
  });
});
