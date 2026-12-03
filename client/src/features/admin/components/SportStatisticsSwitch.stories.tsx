import type { Meta, StoryObj } from '@storybook/react-vite';
import { SportStatisticsSwitch } from './SportStatisticsSwitch';

const meta = {
  title: 'Admin/SportStatisticsSwitch',
  component: SportStatisticsSwitch,
  args: {
    enabled: false,
    isSaving: false,
    errorMessage: null,
    showNoColumnsNote: false,
    onRequestChange: () => {},
  },
  decorators: [
    (Story) => (
      <div className="w-96 rounded-xl border-hairline border-border bg-surface-2 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SportStatisticsSwitch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {};

export const On: Story = { args: { enabled: true } };

/** In flight: the switch is disabled so a second click cannot race the first. */
export const Saving: Story = { args: { enabled: false, isSaving: true } };

/** On, but the record schema lists no `record.scoreboard.columns`: the server collects nothing. */
export const OnWithNoColumnsNote: Story = { args: { enabled: true, showNoColumnsNote: true } };

/** The save failed: the switch keeps the saved state and the server's message shows under it. */
export const SaveFailed: Story = { args: { enabled: true, errorMessage: 'Sport not found' } };
