import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { FUND_TEST_MEMBERS } from '../fundTestData';
import { TreasurerPicker } from './TreasurerPicker';

const meta = {
  title: 'Groups/Fund/TreasurerPicker',
  component: TreasurerPicker,
  args: {
    members: FUND_TEST_MEMBERS,
    isLoading: false,
    isError: false,
    onRetry: () => {},
    currentUserId: 'user-me',
    selectedId: null,
    onSelect: () => {},
  },
  decorators: [(Story) => <div className="w-96"><Story /></div>],
} satisfies Meta<typeof TreasurerPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const OneChosen: Story = { args: { selectedId: 'user-me' } };
export const Loading: Story = { args: { members: [], isLoading: true } };
export const LoadError: Story = { args: { members: [], isError: true } };
export const NoMembers: Story = { args: { members: [] } };

/** A picker that keeps its own choice, to try the search and the choosing by hand. */
function InteractivePicker(args: React.ComponentProps<typeof TreasurerPicker>) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  return <TreasurerPicker {...args} selectedId={selectedId} onSelect={setSelectedId} />;
}
export const Interactive: Story = { render: (args) => <InteractivePicker {...args} /> };
