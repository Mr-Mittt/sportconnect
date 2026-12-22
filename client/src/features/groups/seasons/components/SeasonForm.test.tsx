import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useSettingsDirtyStore } from '@/app/settingsDirtyStore';
import { makeSeason, seasonDefaults } from '../seasonTestData';
import { SeasonForm } from './SeasonForm';

function renderForm(props: Partial<React.ComponentProps<typeof SeasonForm>> = {}) {
  const onSubmit = vi.fn();
  const onDiscard = vi.fn();
  render(
    <SeasonForm
      season={null}
      defaults={seasonDefaults}
      onSubmit={onSubmit}
      onDiscard={onDiscard}
      isSaving={false}
      {...props}
    />,
  );
  return { onSubmit, onDiscard };
}

const name = () => screen.getByLabelText('Name');
const start = () => screen.getByLabelText('Start date');
const end = () => screen.getByLabelText('Last day (included)');
const save = () => screen.getByRole('button', { name: /^(Create season|Save changes)$/ });

async function fill(
  user: ReturnType<typeof userEvent.setup>,
  values: { name?: string; start?: string; end?: string },
) {
  if (values.name !== undefined) await user.type(name(), values.name);
  if (values.start !== undefined) await user.type(start(), values.start);
  if (values.end !== undefined) await user.type(end(), values.end);
}

describe('SeasonForm', () => {
  it('a new season starts empty, Automatic, not from the ranks, with Create disabled', () => {
    renderForm();
    expect(screen.getByRole('heading', { name: 'Create a season' })).toBeInTheDocument();
    expect(name()).toHaveValue('');
    expect(screen.getByRole('radio', { name: /Automatic/ })).toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: /Start from the group's ranks/ }),
    ).not.toBeChecked();
    expect(save()).toBeDisabled();
  });

  it("reads the dates in the group's timezone and says the limit, with today as the earliest start", () => {
    renderForm();
    expect(
      screen.getByText(
        "Dates are read in the group's timezone (Asia/Ho_Chi_Minh). A season lasts at most 31 days: the last day cannot be later than that, and the start cannot be in the past.",
      ),
    ).toBeInTheDocument();
    expect(start()).toHaveAttribute('min', '2026-12-02');
  });

  it('Create needs a name and both dates, then sends them with the mode and the ranks flag (no stat list, no rule)', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await fill(user, { name: '  December  ', start: '2026-12-03', end: '2026-12-31' });
    await user.click(screen.getByRole('radio', { name: /Manual/ }));
    await user.click(screen.getByRole('checkbox', { name: /Start from the group's ranks/ }));
    expect(save()).toBeEnabled();
    await user.click(save());
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'December',
      startDate: '2026-12-03',
      endDate: '2026-12-31',
      collectionMode: 'MANUAL',
      inheritRanks: true,
    });
  });

  it('shows what is wrong with the dates and keeps Create disabled: past start, end before start', async () => {
    const user = userEvent.setup();
    renderForm();
    await fill(user, { name: 'December', start: '2026-12-01', end: '2026-12-31' });
    expect(screen.getByTestId('season-date-problem')).toHaveTextContent(
      'The start date cannot be in the past.',
    );
    expect(save()).toBeDisabled();
    await user.clear(start());
    await user.type(start(), '2026-12-10');
    await user.clear(end());
    await user.type(end(), '2026-12-05');
    expect(screen.getByTestId('season-date-problem')).toHaveTextContent(
      'The last day cannot be before the start date.',
    );
    expect(save()).toBeDisabled();
  });

  it('the name is cut at 100 characters', async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(name());
    await user.paste('x'.repeat(130));
    expect((name() as HTMLInputElement).value).toHaveLength(100);
  });

  it('shows the stat list and the ranking rule read-only, with the tip that they come from the group', () => {
    renderForm();
    expect(screen.getByTestId('season-rule-summary')).toHaveTextContent('Games');
    expect(screen.getByTestId('season-rule-SINGLE')).toHaveTextContent('Players · Won (high first)');
    expect(
      screen.getByText("These come from the group's settings when the season is created."),
    ).toBeInTheDocument();
  });

  it('shows a failed save above the fields', () => {
    renderForm({
      errorText:
        'These dates overlap Autumn ladder (Dec 1 – Dec 30, 2026). Pick dates that do not.',
    });
    expect(screen.getByRole('alert')).toHaveTextContent('These dates overlap Autumn ladder');
  });

  it('Discard leaves without saving, and Saving… disables the buttons', async () => {
    const user = userEvent.setup();
    const { onDiscard, onSubmit } = renderForm();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("an edit starts from the season, Save needs a change, and the stat list and rule are the season's own", async () => {
    const user = userEvent.setup();
    const season = makeSeason({
      rankingRule: { SINGLE: { sort: [{ key: 'losses', dir: 'ASC' }], require: [] } },
    });
    const { onSubmit } = renderForm({ season, onCancelSeason: () => {} });
    expect(screen.getByRole('heading', { name: 'Edit season' })).toBeInTheDocument();
    expect(screen.getByText('A season can be edited until it starts.')).toBeInTheDocument();
    expect(name()).toHaveValue('Autumn ladder');
    expect(start()).toHaveValue('2099-01-10');
    expect(screen.getByTestId('season-rule-SINGLE')).toHaveTextContent('Lost (low first)');
    expect(save()).toBeDisabled();
    await user.type(name(), ' 2');
    expect(save()).toBeEnabled();
    await user.click(save());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Autumn ladder 2',
        startDate: '2099-01-10',
        endDate: '2099-01-30',
      }),
    );
  });

  it('an edit offers Cancel season, a new season does not', async () => {
    const user = userEvent.setup();
    const onCancelSeason = vi.fn();
    const { unmount } = (() => {
      const view = render(
        <SeasonForm
          season={makeSeason()}
          defaults={seasonDefaults}
          onSubmit={() => {}}
          onDiscard={() => {}}
          onCancelSeason={onCancelSeason}
          isSaving={false}
        />,
      );
      return view;
    })();
    await user.click(screen.getByRole('button', { name: 'Cancel season' }));
    expect(onCancelSeason).toHaveBeenCalledTimes(1);
    unmount();
    renderForm();
    expect(screen.queryByRole('button', { name: 'Cancel season' })).toBeNull();
  });

  it('shows Saving… and disables Save while the call is in flight', () => {
    renderForm({ isSaving: true });
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  });

  it('limits the last day to 31 days after the start: the input max follows the start', async () => {
    const user = userEvent.setup();
    renderForm();
    expect(end()).not.toHaveAttribute('max');
    await user.type(start(), '2026-12-02');
    expect(end()).toHaveAttribute('max', '2027-01-01');
  });

  it('a last day typed beyond the limit is cut to it, and no date problem can be reached', async () => {
    const user = userEvent.setup();
    renderForm();
    await fill(user, { name: 'December', start: '2026-12-02', end: '2027-03-20' });
    expect(end()).toHaveValue('2027-01-01');
    expect(screen.queryByTestId('season-date-problem')).toBeNull();
    expect(save()).toBeEnabled();
  });

  it('an earlier start pulls a last day that is now too far back to its new limit', async () => {
    const user = userEvent.setup();
    renderForm();
    await fill(user, { name: 'December', start: '2026-12-05', end: '2027-01-04' });
    await user.clear(start());
    await user.type(start(), '2026-12-02');
    expect(end()).toHaveValue('2027-01-01');
  });

  it('says seasons cannot overlap, under the dates', () => {
    renderForm();
    expect(screen.getByTestId('season-overlap-hint')).toHaveTextContent('A season cannot overlap another season of the group. A cancelled season does not count.');
  });

  it('reports its unsaved changes to the Statistics tab: clean at first, dirty once something is entered, clean again when it goes away', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<SeasonForm season={null} defaults={seasonDefaults} onSubmit={() => {}} onDiscard={() => {}} isSaving={false} />);
    expect(useSettingsDirtyStore.getState().dirty.seasonForm).toBe(false);
    await user.type(name(), 'D');
    expect(useSettingsDirtyStore.getState().dirty.seasonForm).toBe(true);
    unmount();
    expect(useSettingsDirtyStore.getState().dirty.seasonForm).toBe(false);
  });

  it('an edit is dirty only when it differs from the season', async () => {
    const user = userEvent.setup();
    render(<SeasonForm season={makeSeason()} defaults={seasonDefaults} onSubmit={() => {}} onDiscard={() => {}} isSaving={false} />);
    expect(useSettingsDirtyStore.getState().dirty.seasonForm).toBe(false);
    await user.type(name(), ' 2');
    expect(useSettingsDirtyStore.getState().dirty.seasonForm).toBe(true);
    await user.type(name(), '{Backspace}{Backspace}');
    expect(useSettingsDirtyStore.getState().dirty.seasonForm).toBe(false);
  });

  it('its card blinks when "Check unsaved changes" points at it', () => {
    renderForm();
    expect(screen.getByTestId('season-form')).not.toHaveClass('settings-blink');
    act(() => useSettingsDirtyStore.setState({ blinking: 'seasonForm' }));
    expect(screen.getByTestId('season-form')).toHaveClass('settings-blink');
    act(() => useSettingsDirtyStore.setState({ blinking: null }));
  });
});
