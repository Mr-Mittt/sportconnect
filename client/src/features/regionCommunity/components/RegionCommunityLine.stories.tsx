import type { Meta, StoryObj } from '@storybook/react-vite';
import { RegionCommunityLine } from './RegionCommunityLine';

const meta = {
  title: 'Shared/RegionCommunityLine',
  component: RegionCommunityLine,
  args: { countryName: 'Vietnam', regionName: 'Ho Chi Minh City', count: 128 },
} satisfies Meta<typeof RegionCommunityLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Zero: Story = { args: { count: 0 } };
export const Badminton: Story = { args: { sportKey: 'badminton' } };
export const OnePlayer: Story = { args: { count: 1 } };
export const LongNamesTruncate: Story = {
  args: { countryName: 'The United Kingdom of Great Britain and Northern Ireland', regionName: 'Greater Manchester Combined Authority', count: 4210 },
  decorators: [(Story) => <div className="w-40"><Story /></div>],
};
