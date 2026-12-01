import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { KindPills } from './KindPills';

describe('KindPills', () => {
  it('marks the active kind as pressed and reports a change', async () => {
    const onChange = vi.fn();
    render(<KindPills kind="SINGLE" onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Single' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Pairs' })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Pairs' }));
    expect(onChange).toHaveBeenCalledWith('PARTNER');
  });
});
