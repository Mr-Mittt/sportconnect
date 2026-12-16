import type { Meta, StoryObj } from '@storybook/react-vite';
import { GroupTabs } from './GroupTabs';

const meta = {
  title: 'Groups/GroupTabs',
  component: GroupTabs,
  args: {
    activeTab: 'posts',
    onChange: () => {},
  },
} satisfies Meta<typeof GroupTabs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Posts: Story = {};
export const Sessions: Story = { args: { activeTab: 'sessions' } };
export const Chat: Story = { args: { activeTab: 'chat' } };
export const Members: Story = { args: { activeTab: 'members' } };
export const Settings: Story = { args: { activeTab: 'settings' } };
export const WithFund: Story = { args: { activeTab: 'fund', showFund: true } };

/** CLIENT-MOBILE-SUPPORT-3: one scrolling line below 640 px, the active tab in sight. */
export const PhoneOneScrollingLine: Story = {
  args: { activeTab: 'settings' },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
};
