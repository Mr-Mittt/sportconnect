import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fundSettingData, fundState } from '../fundTestData';
import type { GroupFundSettingData } from '../useGroupFundSetting';
import { cleanDigits } from '../openingBalance';
import { GroupFundSection } from './GroupFundSection';

function renderSection(data: GroupFundSettingData, canEdit = true) {
  return render(<GroupFundSection canEdit={canEdit} data={data} currentUserId="user-me" />);
}

/** Opens the Treasurer dropdown inside `scope` and chooses a member in it. */
async function chooseMember(user: ReturnType<typeof userEvent.setup>, name: RegExp, scope: { getByRole: typeof screen.getByRole } = screen) {
  await user.click(scope.getByRole('combobox', { name: 'Choose the Treasurer' }));
  await user.click(screen.getByRole('option', { name }));
}

const NEVER_SET_UP = { setUp: false, enabled: false, treasurerId: null, treasurerName: null, balance: 0, openingBalance: null };

describe('GroupFundSection: first enable (CLIENT-GROUP-FUND-1)', () => {
  it('cannot turn on until a Treasurer is chosen', async () => {
    const user = userEvent.setup();
    const onEnableFirstTime = vi.fn();
    renderSection(fundSettingData({ fund: fundState(NEVER_SET_UP), onEnableFirstTime }));

    const turnOn = screen.getByRole('button', { name: 'Turn on the fund' });
    expect(turnOn).toBeDisabled();

    await chooseMember(user, /Tina Tran/);
    expect(turnOn).toBeEnabled();
  });

  it('sends the Treasurer and no balance when the field is empty', async () => {
    const user = userEvent.setup();
    const onEnableFirstTime = vi.fn();
    renderSection(fundSettingData({ fund: fundState(NEVER_SET_UP), onEnableFirstTime }));

    await chooseMember(user, /Tina Tran/);
    await user.click(screen.getByRole('button', { name: 'Turn on the fund' }));

    expect(onEnableFirstTime).toHaveBeenCalledWith('user-tina', undefined);
  });

  it('shows the opening balance with a space every 3 digits and a ₫ suffix, and sends the number', async () => {
    const user = userEvent.setup();
    const onEnableFirstTime = vi.fn();
    renderSection(fundSettingData({ fund: fundState(NEVER_SET_UP), onEnableFirstTime }));

    const field = screen.getByLabelText('Opening balance (optional)');
    await user.type(field, '1500000');
    expect(field).toHaveValue('1 500 000');
    expect(screen.getByText('₫')).toBeInTheDocument();

    await chooseMember(user, /Me Myself/);
    await user.click(screen.getByRole('button', { name: 'Turn on the fund' }));
    expect(onEnableFirstTime).toHaveBeenCalledWith('user-me', 1500000);
  });

  it('keeps only digits of what is typed or pasted and drops leading zeros', () => {
    expect(cleanDigits('1,5a0 0')).toBe('1500');
    expect(cleanDigits('000')).toBe('0');
    expect(cleanDigits('007')).toBe('7');
    expect(cleanDigits('')).toBe('');
  });

  it('refuses more than 10^12 and says why, while exactly 10^12 is accepted', async () => {
    const user = userEvent.setup();
    renderSection(fundSettingData({ fund: fundState(NEVER_SET_UP) }));
    await chooseMember(user, /Tina Tran/);
    const field = screen.getByLabelText('Opening balance (optional)');

    await user.type(field, '1000000000000');
    expect(screen.getByRole('button', { name: 'Turn on the fund' })).toBeEnabled();

    await user.type(field, '0');
    expect(screen.getByRole('button', { name: 'Turn on the fund' })).toBeDisabled();
    expect(screen.getByText('The opening balance can be at most 1 000 000 000 000 ₫.')).toBeInTheDocument();
    expect(field).toBeInvalid();
  });

  it('shows the coded line of a failed first enable', () => {
    renderSection(fundSettingData({ fund: fundState(NEVER_SET_UP), switchFailed: true, switchErrorText: 'Choose a Treasurer before turning the fund on.' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Choose a Treasurer before turning the fund on.');
  });
});

describe('GroupFundSection: set up (CLIENT-GROUP-FUND-1)', () => {
  it('asks a confirmation before turning the fund off, and does nothing if the owner backs out', async () => {
    const user = userEvent.setup();
    const onSetEnabled = vi.fn();
    renderSection(fundSettingData({ onSetEnabled }));

    await user.click(screen.getByRole('switch', { name: 'Group fund' }));
    expect(onSetEnabled).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Turn off the group fund?');

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onSetEnabled).not.toHaveBeenCalled();
  });

  it('turns the fund off only after the confirmation, and closes the dialog once the server accepted it', async () => {
    const user = userEvent.setup();
    const onSetEnabled = vi.fn((_enabled: boolean, onSuccess?: () => void) => onSuccess?.());
    renderSection(fundSettingData({ onSetEnabled }));

    await user.click(screen.getByRole('switch', { name: 'Group fund' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Turn off' }));

    expect(onSetEnabled).toHaveBeenCalledWith(false, expect.any(Function));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the dialog open and shows the failure when turning off failed', async () => {
    const user = userEvent.setup();
    renderSection(fundSettingData({ switchFailed: true, switchErrorText: 'Only the group owner or an admin can do this.' }));

    await user.click(screen.getByRole('switch', { name: 'Group fund' }));

    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('Only the group owner or an admin can do this.');
  });

  it('turns the fund back on at once, with no confirmation and no Treasurer or balance sent', async () => {
    const user = userEvent.setup();
    const onSetEnabled = vi.fn();
    renderSection(fundSettingData({ fund: fundState({ enabled: false }), onSetEnabled }));

    await user.click(screen.getByRole('switch', { name: 'Group fund' }));

    expect(onSetEnabled).toHaveBeenCalledWith(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('changes the Treasurer in two steps: pick a member, then confirm that the tasks move to them', async () => {
    const user = userEvent.setup();
    const onChangeTreasurer = vi.fn((_id: string, onSuccess?: () => void) => onSuccess?.());
    renderSection(fundSettingData({ onChangeTreasurer }));
    expect(screen.getByText('Tina Tran')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Change Treasurer' }));
    const pick = screen.getByRole('dialog');
    const next = within(pick).getByRole('button', { name: 'Continue' });
    expect(next).toBeDisabled();
    await chooseMember(user, /Adam Admin/, within(pick));
    await user.click(next);

    const confirm = screen.getByRole('dialog');
    expect(confirm).toHaveTextContent('Make Adam Admin the Treasurer?');
    expect(confirm).toHaveTextContent('The open, done and declined tasks of Tina Tran move to Adam Admin');
    expect(onChangeTreasurer).not.toHaveBeenCalled();

    await user.click(within(confirm).getByRole('button', { name: 'Change Treasurer' }));
    expect(onChangeTreasurer).toHaveBeenCalledWith('user-admin', expect.any(Function));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not list the current Treasurer when changing, and backing out of the confirmation returns to the list', async () => {
    const user = userEvent.setup();
    renderSection(fundSettingData());

    await user.click(screen.getByRole('button', { name: 'Change Treasurer' }));
    expect(within(screen.getByRole('dialog')).getByText('Current Treasurer: Tina Tran')).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog')).getByRole('combobox', { name: 'Choose the Treasurer' }));
    expect(screen.queryByRole('option', { name: /Tina Tran/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Continue' })).toBeDisabled();

    await user.click(screen.getByRole('option', { name: /Adam Admin/ }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Continue' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('dialog')).toHaveTextContent('Change the Treasurer');
  });

  it('offers the Treasurer change while the fund is off too', () => {
    renderSection(fundSettingData({ fund: fundState({ enabled: false }) }));

    expect(screen.getByRole('button', { name: 'Change Treasurer' })).toBeInTheDocument();
  });
});

describe('GroupFundSection: states (CLIENT-GROUP-FUND-1)', () => {
  it('shows the state as text for a reader who cannot edit, with the Treasurer, and no controls', () => {
    renderSection(fundSettingData(), false);

    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change Treasurer' })).not.toBeInTheDocument();
    expect(screen.getByText('On')).toBeInTheDocument();
    expect(screen.getByText('Treasurer: Tina Tran')).toBeInTheDocument();
  });

  it('shows the loading line, and a retry when the state failed to load', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { unmount } = renderSection(fundSettingData({ fund: undefined, isLoading: true }));
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    unmount();

    renderSection(fundSettingData({ fund: undefined, isError: true, onRetry }));
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load");
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
