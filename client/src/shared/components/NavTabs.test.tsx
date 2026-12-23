import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NavTabs } from './NavTabs';

describe('NavTabs', () => {
  it('renders all five tabs with the active one marked aria-current="page"', () => {
    render(<NavTabs active="groups" onChange={() => {}} />);
    for (const label of ['Home', 'Friends', 'Groups', 'Play', 'Profile']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Groups' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('clicking a tab calls onChange with that tab key', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<NavTabs active="home" onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect(onChange).toHaveBeenCalledWith('matches');
  });

  it('tabs are keyboard operable (Tab to focus, Enter to activate)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<NavTabs active="home" onChange={onChange} />);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Home' })).toHaveFocus();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('groups');
  });

  it('shows no Feedback button unless onOpenFeedback is given', () => {
    render(<NavTabs active="home" onChange={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Feedback' })).not.toBeInTheDocument();
  });

  it('the Feedback button calls onOpenFeedback, is not a tab and never navigates', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onOpenFeedback = vi.fn();
    render(<NavTabs active="home" onChange={onChange} onOpenFeedback={onOpenFeedback} />);
    const button = screen.getByRole('button', { name: 'Feedback' });
    expect(button).not.toHaveAttribute('aria-current');
    await user.click(button);
    expect(onOpenFeedback).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});
