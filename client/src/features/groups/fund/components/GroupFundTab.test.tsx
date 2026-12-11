import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fundState } from '../fundTestData';
import { GroupFundTab } from './GroupFundTab';

function renderTab(props: Partial<React.ComponentProps<typeof GroupFundTab>> = {}) {
  const onOpenSettings = vi.fn();
  const onRetry = vi.fn();
  render(
    <GroupFundTab
      fund={fundState()}
      isLoading={false}
      isError={false}
      onRetry={onRetry}
      currentUserRole="group_member"
      onOpenSettings={onOpenSettings}
      {...props}
    />,
  );
  return { onOpenSettings, onRetry };
}

describe('GroupFundTab (CLIENT-GROUP-FUND-1)', () => {
  it('shows the balance in VND and the Treasurer while the fund is on', () => {
    renderTab({ fund: fundState({ balance: 1250000 }) });

    expect(screen.getByText('1 250 000 ₫')).toBeInTheDocument();
    expect(screen.getByText('Tina Tran')).toBeInTheDocument();
    expect(screen.queryByText('You are the Treasurer of this fund.')).not.toBeInTheDocument();
  });

  it('tells the Treasurer they are the Treasurer', () => {
    renderTab({ fund: fundState({ treasurer: true }) });

    expect(screen.getByText('You are the Treasurer of this fund.')).toBeInTheDocument();
  });

  it('shows an owner or admin the disabled note with the way to the setting, and the button opens it', async () => {
    const user = userEvent.setup();
    const { onOpenSettings } = renderTab({ fund: fundState({ enabled: false }), currentUserRole: 'group_admin' });

    expect(screen.getByText(/currently off/)).toBeInTheDocument();
    expect(screen.queryByText('Balance')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open fund settings' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('says the fund is not set up yet when it never was', () => {
    renderTab({ fund: fundState({ setUp: false, enabled: false }), currentUserRole: 'group_owner' });

    expect(screen.getByText(/not set up yet/)).toBeInTheDocument();
  });

  it('shows the loading line, and a retry when the state failed to load', async () => {
    const user = userEvent.setup();
    const { onRetry } = renderTab({ fund: undefined, isError: true });

    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load the fund.");
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows a loading line while the state loads', () => {
    renderTab({ fund: undefined, isLoading: true });

    expect(screen.getByText('Loading the fund…')).toBeInTheDocument();
  });
});
