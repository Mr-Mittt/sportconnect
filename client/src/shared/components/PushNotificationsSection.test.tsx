import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PushNotificationsSection } from './PushNotificationsSection';

function setup(overrides: Partial<ComponentProps<typeof PushNotificationsSection>> = {}) {
  const props = {
    status: 'off' as const,
    isBusy: false,
    errorMessage: null,
    onEnable: vi.fn(),
    onDisable: vi.fn(),
    ...overrides,
  };
  const view = render(<PushNotificationsSection {...props} />);
  return { props, ...view };
}

describe('PushNotificationsSection', () => {
  it('an off switch turns notifications on', async () => {
    const { props } = setup({ status: 'off' });
    const toggle = screen.getByRole('switch', { name: 'Notifications on this device' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(toggle);
    expect(props.onEnable).toHaveBeenCalledTimes(1);
    expect(props.onDisable).not.toHaveBeenCalled();
  });

  it('an on switch turns notifications off', async () => {
    const { props } = setup({ status: 'on' });
    const toggle = screen.getByRole('switch', { name: 'Notifications on this device' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(toggle);
    expect(props.onDisable).toHaveBeenCalledTimes(1);
    expect(props.onEnable).not.toHaveBeenCalled();
  });

  it('disables the switch while an attempt is running, so a double tap cannot start two', () => {
    setup({ status: 'off', isBusy: true });
    expect(screen.getByRole('switch')).toBeDisabled();
  });

  it('shows a failed attempt as an alert', () => {
    setup({ errorMessage: 'Couldn’t change notifications on this device. Try again.' });
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t change notifications');
  });

  it('a blocked site explains how to unblock it and offers no switch', () => {
    setup({ status: 'denied' });
    expect(screen.getByText(/blocked for this site/)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('an iPhone tab asks for the Home Screen install first and offers no switch', () => {
    setup({ status: 'ios-install' });
    expect(screen.getByText(/Add to Home Screen/)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it.each(['loading', 'unsupported', 'unavailable'] as const)(
    'renders nothing while %s',
    (status) => {
      const { container } = setup({ status });
      expect(container).toBeEmptyDOMElement();
    },
  );
});
