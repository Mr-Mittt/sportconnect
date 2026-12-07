import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { SportProfile } from '@/shared/types/sport';
import { SportSwitcher } from './SportSwitcher';
import { TopBarSportSlotProvider } from './topBarSportSlot';

const sports: SportProfile[] = [
  { key: 'football', label: 'Football', iconUrl: '/images/sports/football.png', colorRamp: 'teal' },
  { key: 'tennis', label: 'Tennis', iconUrl: '/images/sports/tennis.png', colorRamp: 'purple' },
];

function InTopBar(props: { inactive?: SportProfile[]; disabled?: boolean }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [active, setActive] = useState('football');
  return (
    <div>
      <div className="flex items-center gap-2">
        <span className="text-[27px] font-medium">YourSport</span>
        <div ref={setSlot} />
      </div>
      <TopBarSportSlotProvider value={slot}>
        <SportSwitcher
          sports={sports}
          active={active}
          onChange={setActive}
          onAddSport={() => {}}
          inactiveSports={props.inactive}
          onInactiveSelect={() => {}}
          isDisabled={props.disabled}
        />
      </TopBarSportSlotProvider>
    </div>
  );
}

const meta = {
  title: 'Shared/SportDropdown',
  component: InTopBar,
  parameters: { viewport: { defaultViewport: 'mobile1' } },
} satisfies Meta<typeof InTopBar>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Below `md` the pill row is hidden and the icon-only dropdown sits beside the title. */
export const Default: Story = {};
export const WithDeactivatedSport: Story = {
  args: { inactive: [{ key: 'padel', label: 'Padel', iconUrl: null, colorRamp: 'pink' }] },
};
export const AddSportDisabled: Story = { args: { disabled: true } };
