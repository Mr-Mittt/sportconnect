import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import badminton from '../recordSchema/badminton-record-schema-v1.json';
import { parseRecordSchema, type RecordSchema } from '../recordSchema';
import type { PlayerNames } from '../resultDisplay';
import type { SessionRecord } from '../resultTypes';
import { SessionResultDialog } from './SessionResultDialog';

const schema = parseRecordSchema(badminton) as RecordSchema;

const names: PlayerNames = new Map([
  ['a', { name: 'Alice Nguyen', avatarUrl: null }],
  ['b', { name: 'Bob Tran', avatarUrl: null }],
  ['c', { name: 'Carol Le', avatarUrl: null }],
  ['d', { name: 'Dan Pham', avatarUrl: null }],
]);

function record(
  id: number,
  first: string[],
  second: string[],
  scores: [number | null, number | null],
): SessionRecord {
  return {
    id,
    data: {
      teams: [
        { players: first, scores: [scores[0]] },
        { players: second, scores: [scores[1]] },
      ],
    },
    createdBy: 'a',
    createdAt: '2026-08-01T10:00:00Z',
    updatedBy: null,
    updatedAt: '2026-08-01T10:00:00Z',
  };
}

const saved = [record(1, ['a'], ['b'], [21, 18]), record(2, ['a', 'c'], ['b', 'd'], [21, 19])];

const meta = {
  title: 'Session/SessionResultDialog',
  component: SessionResultDialog,
  args: {
    isOpen: true,
    onClose: () => {},
    sessionId: 1,
    schema,
    records: saved,
    playerIds: ['a', 'b', 'c', 'd'],
    names,
    locale: 'en',
  },
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient()}>
        <Story />
      </QueryClientProvider>
    ),
  ],
} satisfies Meta<typeof SessionResultDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens on the saved records (#1, #2) and one empty placeholder (#3); nothing to save yet. */
export const WithRecords: Story = {};

/** A session with no records yet: only the placeholder. */
export const Empty: Story = { args: { records: [] } };

/** The session is at `maxRecords`: no placeholder, and a hint says why. */
export const AtLimit: Story = { args: { schema: { ...schema, maxRecords: 2 } } };

/** Up to four players a side: the slots stack vertically. */
export const FourPlayersASide: Story = {
  args: { schema: { ...schema, playersPerSide: { min: 2, max: 4 } }, records: [] },
};

/** Two score slots a side (main and penalty), always stacked. */
export const TwoScoreSlots: Story = {
  args: {
    schema: {
      ...schema,
      slots: [
        { required: true, title: { en: 'Goals', vi: 'Bàn thắng' }, rule: [] },
        { required: false, title: { en: 'Penalties', vi: 'Luân lưu' }, rule: [] },
      ],
    },
    records: [],
  },
};

/** The vertical style, winner at the bottom, other tones. */
export const VerticalStyle: Story = {
  args: {
    schema: {
      ...schema,
      ui: { id: 'vertical', winnerAlign: 'BOTTOM', winnerTone: 'accent', loserTone: 'danger' },
    },
  },
};

function rankedGame(
  base: SessionRecord,
  status: 'PREPARED' | 'PROPOSED' | 'VERIFIED',
  confirmedBy: string[],
): SessionRecord {
  return {
    ...base,
    isRanked: status !== 'PROPOSED',
    status,
    ranking: { requestedBy: 'a', confirmedBy },
  };
}

const mixed = [
  record(1, ['a'], ['b'], [21, 18]),
  rankedGame(record(2, ['a', 'c'], ['b', 'd'], [21, 19]), 'VERIFIED', ['a', 'b', 'c', 'd']),
  rankedGame(record(3, ['a'], ['b'], [null, null]), 'PREPARED', ['a']),
];

/** CLIENT-SESSION-54: ranked games on top, normal games below, then the new rows with their Ranked game checkbox. */
export const RankedAndNormal: Story = {
  args: { records: mixed, currentUserId: 'a', rankingEnabled: true },
};

/** Someone who is not a player named in a ranked game cannot change or delete it. */
export const RankedReadOnlyForNonPlayer: Story = {
  args: { records: mixed, currentUserId: 'z', rankingEnabled: true },
};

/** The session has not started: new rows are ranked, the checkbox is fixed on, and the footer says why. */
export const BeforeTheStart: Story = {
  args: { records: [], currentUserId: 'a', rankedOnly: true, rankingEnabled: true },
};

const members = ['Emma Vo', 'Finn Do', 'Gia Han', 'Hai Dang', 'Ivy Ngo', 'Jin Bui'];

/** CLIENT-SESSION-75: a group member who has not joined: other members to pick (with a name filter), no Ranked game checkbox. */
export const GroupMembersWhoDidNotJoin: Story = {
  args: {
    records: [],
    canRank: false,
    rankingEnabled: true,
    pickerIds: ['a', 'b', 'c', 'd', ...members],
    names: new Map([...names, ...members.map((name) => [name, { name, avatarUrl: null }] as const)]),
  },
};
