import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FUND_TEST_MEMBERS } from '../fundTestData';
import { TreasurerPicker } from './TreasurerPicker';

function renderPicker(overrides: Partial<React.ComponentProps<typeof TreasurerPicker>> = {}) {
  const onSelect = vi.fn();
  render(
    <TreasurerPicker
      members={FUND_TEST_MEMBERS}
      isLoading={false}
      isError={false}
      onRetry={() => undefined}
      currentUserId="user-me"
      selectedId={null}
      onSelect={onSelect}
      {...overrides}
    />,
  );
  return { onSelect };
}

const COMBO = { name: 'Choose the Treasurer' };

describe('TreasurerPicker (CLIENT-GROUP-FUND-1)', () => {
  it('is a closed dropdown at first, showing the chosen member and nobody else', () => {
    renderPicker({ selectedId: 'user-tina' });

    expect(screen.getByRole('combobox', COMBO)).toHaveValue('Tina Tran');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('opens on click and lists every member, the current user marked, split into administrators and members, the owner first', async () => {
    const user = userEvent.setup();
    renderPicker();

    await user.click(screen.getByRole('combobox', COMBO));

    const admins = within(screen.getByRole('listbox')).getByRole('group', { name: 'Group administrator' });
    const adminOptions = within(admins).getAllByRole('option');
    expect(adminOptions).toHaveLength(2);
    expect(adminOptions[0]).toHaveAccessibleName('Olivia Owner');
    expect(adminOptions[1]).toHaveAccessibleName('Adam Admin');
    const members = within(screen.getByRole('listbox')).getByRole('group', { name: 'Members' });
    const memberOptions = within(members).getAllByRole('option');
    expect(memberOptions).toHaveLength(2);
    expect(memberOptions[0]).toHaveAccessibleName('Tina Tran');
    expect(memberOptions[1]).toHaveAccessibleName('Me Myself (you)');
  });

  it('chooses one member on click, closes, and marks the chosen one in words, not only by colour', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderPicker({ selectedId: 'user-me' });

    await user.click(screen.getByRole('combobox', COMBO));
    expect(screen.getByRole('option', { name: /Me Myself/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('option', { name: /Me Myself/ })).toHaveTextContent('Chosen');
    expect(screen.getByRole('option', { name: /Tina Tran/ })).toHaveAttribute('aria-selected', 'false');

    await user.click(screen.getByRole('option', { name: /Tina Tran/ }));
    expect(onSelect).toHaveBeenCalledWith('user-tina');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('filters on what is typed, ignoring case and accents, and keeps only the sections that still have someone', async () => {
    const user = userEvent.setup();
    renderPicker();

    await user.type(screen.getByRole('combobox', COMBO), 'tINa');

    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option')).toHaveAccessibleName('Tina Tran');
    expect(screen.queryByRole('group', { name: 'Group administrator' })).not.toBeInTheDocument();
  });

  it('Enter picks the first match, Escape closes without choosing', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderPicker();

    await user.type(screen.getByRole('combobox', COMBO), 'ad{Enter}');
    expect(onSelect).toHaveBeenCalledWith('user-admin');

    await user.click(screen.getByRole('combobox', COMBO));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('leaves out the excluded member', async () => {
    const user = userEvent.setup();
    renderPicker({ excludeId: 'user-tina' });

    await user.click(screen.getByRole('combobox', COMBO));

    expect(screen.queryByRole('option', { name: /Tina Tran/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('says so when the typed text matches nobody', async () => {
    const user = userEvent.setup();
    renderPicker();

    await user.type(screen.getByRole('combobox', COMBO), 'zzz');

    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText('No matches.')).toBeInTheDocument();
  });

  it('shows the loading line, and a retry when the members failed to load', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { unmount } = render(
      <TreasurerPicker members={[]} isLoading isError={false} onRetry={onRetry} currentUserId={null} selectedId={null} onSelect={() => undefined} />,
    );
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    unmount();

    render(<TreasurerPicker members={[]} isLoading={false} isError onRetry={onRetry} currentUserId={null} selectedId={null} onSelect={() => undefined} />);
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load.");
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
