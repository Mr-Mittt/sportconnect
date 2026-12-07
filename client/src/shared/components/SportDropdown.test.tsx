import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SportProfile } from '@/shared/types/sport';
import { SportSwitcher } from './SportSwitcher';
import { TopBarSportSlotProvider } from './topBarSportSlot';

const sports: SportProfile[] = [
  { key: 'football', label: 'Football', iconUrl: '/images/sports/football.png', colorRamp: 'teal' },
  { key: 'tennis', label: 'Tennis', iconUrl: '/images/sports/tennis.png', colorRamp: 'purple' },
];
const inactive: SportProfile[] = [
  { key: 'padel', label: 'Padel', iconUrl: null, colorRamp: 'pink' },
];

function Harness(props: Partial<React.ComponentProps<typeof SportSwitcher>>) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <>
      <div data-testid="slot" ref={setSlot} />
      <TopBarSportSlotProvider value={slot}>
        <SportSwitcher
          sports={sports}
          active="football"
          onChange={() => {}}
          onAddSport={() => {}}
          {...props}
        />
      </TopBarSportSlotProvider>
    </>
  );
}

describe('SportDropdown (CLIENT-MOBILE-SUPPORT-2)', () => {
  it('portals an icon-only labelled trigger into the TopBar slot', () => {
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Choose sport' });
    expect(screen.getByTestId('slot')).toContainElement(trigger);
    expect(trigger).toHaveTextContent('');
  });

  it('hides the pill row below md only while the dropdown exists', () => {
    const { unmount } = render(<Harness />);
    expect(screen.getByRole('group', { name: 'Sport filter' })).toHaveClass('hidden', 'md:flex');
    unmount();
    render(
      <SportSwitcher sports={sports} active="football" onChange={() => {}} onAddSport={() => {}} />,
    );
    expect(screen.getByRole('group', { name: 'Sport filter' })).not.toHaveClass('hidden');
  });

  it('without a slot there is no dropdown, only the pill row', () => {
    render(
      <SportSwitcher sports={sports} active="football" onChange={() => {}} onAddSport={() => {}} />,
    );
    expect(screen.queryByRole('button', { name: 'Choose sport' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Football' })).toBeInTheDocument();
  });

  it('names every sport, checks the active one and reports a choice', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Choose sport' }));
    expect(screen.getByRole('menuitemcheckbox', { name: 'Football' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('menuitemcheckbox', { name: 'Tennis' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Tennis' }));
    expect(onChange).toHaveBeenCalledWith('tennis');
  });

  it('a deactivated sport runs onInactiveSelect, not onChange', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onInactiveSelect = vi.fn();
    render(
      <Harness onChange={onChange} inactiveSports={inactive} onInactiveSelect={onInactiveSelect} />,
    );
    await user.click(screen.getByRole('button', { name: 'Choose sport' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Padel' }));
    expect(onInactiveSelect).toHaveBeenCalledWith('padel');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('Add sport calls onAddSport, but not while disabled', async () => {
    const user = userEvent.setup();
    const onAddSport = vi.fn();
    const { unmount } = render(<Harness onAddSport={onAddSport} />);
    await user.click(screen.getByRole('button', { name: 'Choose sport' }));
    await user.click(screen.getByRole('menuitem', { name: 'Add sport' }));
    expect(onAddSport).toHaveBeenCalledTimes(1);
    unmount();

    const blocked = vi.fn();
    render(<Harness onAddSport={blocked} isDisabled />);
    await user.click(screen.getByRole('button', { name: 'Choose sport' }));
    await user.click(screen.getByRole('menuitem', { name: 'Add sport' }));
    expect(blocked).not.toHaveBeenCalled();
  });
});
