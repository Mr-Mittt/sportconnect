import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SegmentTabs } from './SegmentTabs';

const two = [
  { key: 'members', label: 'Members' },
  { key: 'board', label: 'Leaderboard' },
] as const;

describe('SegmentTabs', () => {
  it('is hidden while only one segment exists', () => {
    render(
      <SegmentTabs
        segments={[two[0]]}
        active="members"
        onChange={() => {}}
        ariaLabel="Statistics"
      />,
    );
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('is a centred row of pills once there are two, with the active one selected', () => {
    render(
      <SegmentTabs segments={[...two]} active="board" onChange={() => {}} ariaLabel="Statistics" />,
    );
    const list = screen.getByRole('tablist', { name: 'Statistics' });
    expect(list).toHaveClass('justify-center');
    expect(screen.getByRole('tab', { name: 'Leaderboard' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tab', { name: 'Members' })).toHaveAttribute('aria-selected', 'false');
  });

  it('calls onChange with the segment key', async () => {
    const onChange = vi.fn();
    render(
      <SegmentTabs
        segments={[...two]}
        active="members"
        onChange={onChange}
        ariaLabel="Statistics"
      />,
    );
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Leaderboard' }));
    expect(onChange).toHaveBeenCalledWith('board');
  });
});
