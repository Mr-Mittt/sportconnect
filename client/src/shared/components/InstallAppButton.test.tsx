import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/app/i18n';
import { InstallAppButton } from './InstallAppButton';

describe('InstallAppButton', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('is an icon button named "Install the app" that asks the browser to install', async () => {
    const onInstall = vi.fn();
    render(<InstallAppButton onInstall={onInstall} />);
    await userEvent.click(screen.getByRole('button', { name: 'Install the app' }));
    expect(onInstall).toHaveBeenCalledTimes(1);
  });

  it('speaks Vietnamese', async () => {
    await i18n.changeLanguage('vi');
    render(<InstallAppButton onInstall={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Cài đặt ứng dụng' })).toBeInTheDocument();
  });
});
