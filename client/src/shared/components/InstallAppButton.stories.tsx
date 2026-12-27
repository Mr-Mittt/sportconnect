import type { Meta, StoryObj } from '@storybook/react-vite';
import { InstallAppButton } from './InstallAppButton';

const meta = {
  title: 'Shared/InstallAppButton',
  component: InstallAppButton,
  args: { onInstall: () => undefined },
} satisfies Meta<typeof InstallAppButton>;
export default meta;

/** The only state: shown while the browser offers installing (otherwise AppShell does not render it). */
export const Default: StoryObj<typeof meta> = {};
