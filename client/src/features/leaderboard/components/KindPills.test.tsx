import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/app/i18n';
import { KindPills } from './KindPills';

afterEach(async () => {
  await i18n.changeLanguage('en');
});

describe('KindPills', () => {
  it('marks the active kind as pressed and reports a change', async () => {
    const onChange = vi.fn();
    render(<KindPills kind="SINGLE" onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Players' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Pairs' })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Pairs' }));
    expect(onChange).toHaveBeenCalledWith('PARTNER');
  });

  it('names the kinds by who is ranked, in Vietnamese too: Người chơi and Đôi, never Đơn (CLIENT-SESSION-83)', async () => {
    await i18n.changeLanguage('vi');
    render(<KindPills kind="SINGLE" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Người chơi' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Đôi' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: 'Đơn' })).not.toBeInTheDocument();
  });
});
