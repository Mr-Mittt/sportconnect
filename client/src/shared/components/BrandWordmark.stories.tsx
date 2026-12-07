import type { Meta, StoryObj } from '@storybook/react-vite';
import { BrandWordmark } from './BrandWordmark';

const meta = {
  title: 'Shared/BrandWordmark',
  component: BrandWordmark,
  args: { className: 'text-[27px] leading-tight font-medium text-text-primary' },
} satisfies Meta<typeof BrandWordmark>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Outside 1 December to 6 January, and the rollback whenever the decoration is off. */
export const Plain: Story = { args: { now: new Date(2026, 5, 15) } };

/** Inside the season: the Santa hat sits on the top-left of the name. */
export const ChristmasSeason: Story = { args: { now: new Date(2026, 11, 20) } };
