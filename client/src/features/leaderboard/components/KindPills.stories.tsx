import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { LeaderboardKind } from '@/shared/types/leaderboard';
import { KindPills } from './KindPills';

const meta = {
  title: 'Leaderboard/KindPills',
  component: KindPills,
  args: { kind: 'SINGLE', onChange: () => {} },
} satisfies Meta<typeof KindPills>;

export default meta;
type Story = StoryObj<typeof meta>;

function Demo() {
  const [kind, setKind] = useState<LeaderboardKind>('SINGLE');
  return <KindPills kind={kind} onChange={setKind} />;
}

export const Single: Story = {};
export const Pairs: Story = { args: { kind: 'PARTNER' } };
export const Interactive: Story = { render: () => <Demo /> };
