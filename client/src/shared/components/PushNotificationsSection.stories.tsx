import type { Meta, StoryObj } from '@storybook/react-vite';
import { PushNotificationsSection } from './PushNotificationsSection';

const meta = {
  title: 'Shared/PushNotificationsSection',
  component: PushNotificationsSection,
  args: {
    status: 'off',
    isBusy: false,
    errorMessage: null,
    onEnable: () => {},
    onDisable: () => {},
  },
} satisfies Meta<typeof PushNotificationsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {};
export const On: Story = { args: { status: 'on' } };
export const Busy: Story = { args: { status: 'off', isBusy: true } };
export const Failed: Story = {
  args: { status: 'off', errorMessage: 'Couldn’t change notifications on this device. Try again.' },
};
export const Denied: Story = { args: { status: 'denied' } };
export const IosNeedsInstall: Story = { args: { status: 'ios-install' } };
/** Nothing renders: the browser cannot take a push, the server has no keys, or the state is still loading. */
export const Unsupported: Story = { args: { status: 'unsupported' } };
