import type { Meta, StoryObj } from '@storybook/react-vite';
import { FriendPicker } from './FriendPicker';

const meta = {
  title: 'Friends/FriendPicker',
  component: FriendPicker,
  args: {
    selectedName: null,
    isOpen: false,
    onOpenChange: () => {},
    children: <p>Friend rail goes here</p>,
  },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
} satisfies Meta<typeof FriendPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Nobody selected: the placeholder shows. */
export const NothingSelected: Story = {};
/** A friend selected: the trigger shows their name. */
export const FriendSelected: Story = { args: { selectedName: 'Priya Shah' } };
/** Open: the popover holds the rail (search box and sections). */
export const Open: Story = { args: { isOpen: true } };
