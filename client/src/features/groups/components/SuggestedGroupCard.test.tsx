import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SuggestedGroup } from '@/features/feed/types';
import { usePlaceName } from '@/shared/hooks/usePlaceName';
import { SuggestedGroupCard } from './SuggestedGroupCard';

vi.mock('@/shared/hooks/usePlaceName', () => ({ usePlaceName: vi.fn(() => 'Vietnam - Hanoi') }));

function suggested(overrides: Partial<SuggestedGroup> = {}): SuggestedGroup {
  return {
    id: 7,
    sportId: 5,
    groupName: 'Riverside Smashers',
    avatarUrl: null,
    memberCount: 18,
    countryId: 1,
    regionId: 101,
    broadcastContent: 'Two spots open this Thursday!',
    ...overrides,
  };
}

describe('SuggestedGroupCard', () => {
  beforeEach(() => vi.mocked(usePlaceName).mockClear());

  it('shows three lines: the name, the place as "country - region", and the member count', () => {
    render(<SuggestedGroupCard group={suggested()} ramp="teal" isRequesting={false} onAskToJoin={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Riverside Smashers' })).toBeInTheDocument();
    expect(screen.getByText('Vietnam - Hanoi')).toBeInTheDocument();
    expect(screen.getByText('18 members')).toBeInTheDocument();
    expect(usePlaceName).toHaveBeenCalledWith(1, 101, ' - ');
  });

  it('puts Ask to join on the same line as the member count', () => {
    render(<SuggestedGroupCard group={suggested()} ramp="" isRequesting={false} onAskToJoin={vi.fn()} />);
    const line = screen.getByText('18 members').parentElement!;
    expect(line).toContainElement(screen.getByRole('button', { name: 'Ask to join Riverside Smashers' }));
  });

  it('shows the broadcast text only: no author, no time', () => {
    render(<SuggestedGroupCard group={suggested()} ramp="" isRequesting={false} onAskToJoin={vi.fn()} />);
    expect(screen.getByText('Two spots open this Thursday!')).toBeInTheDocument();
    expect(screen.queryByText(/Broadcast from/)).not.toBeInTheDocument();
    expect(screen.queryByText(/ago/)).not.toBeInTheDocument();
  });

  it('omits the broadcast block when the group has none, and the place line while the names are not known', () => {
    vi.mocked(usePlaceName).mockReturnValueOnce('');
    render(<SuggestedGroupCard group={suggested({ broadcastContent: null })} ramp="" isRequesting={false} onAskToJoin={vi.fn()} />);
    expect(screen.queryByText('Two spots open this Thursday!')).not.toBeInTheDocument();
    expect(screen.queryByText('Vietnam - Hanoi')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ask to join Riverside Smashers' })).toBeInTheDocument();
  });

  it('Ask to join sends the whole group (the page checks its sport before it asks)', async () => {
    const user = userEvent.setup();
    const onAskToJoin = vi.fn();
    const group = suggested();
    render(<SuggestedGroupCard group={group} ramp="" isRequesting={false} onAskToJoin={onAskToJoin} />);
    await user.click(screen.getByRole('button', { name: 'Ask to join Riverside Smashers' }));
    expect(onAskToJoin).toHaveBeenCalledExactlyOnceWith(group);
  });

  it('is disabled and says it is requesting while the request is in flight', () => {
    render(<SuggestedGroupCard group={suggested()} ramp="" isRequesting onAskToJoin={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'Ask to join Riverside Smashers' });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Requesting…');
  });
});
