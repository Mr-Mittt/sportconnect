import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import badminton from '../recordSchema/badminton-record-schema-v1.json';
import { parseRecordSchema, type RecordSchema } from '../recordSchema';
import type { PlayerNames } from '../resultDisplay';
import type { RankingStatus, SessionRecord } from '../resultTypes';
import { ConfirmRankedDialog } from './ConfirmRankedDialog';
import { ProposeRankedDialog } from './ProposeRankedDialog';
import { RankedRowActions } from './RankedRowActions';

const schema = parseRecordSchema(badminton) as RecordSchema;

const names: PlayerNames = new Map([
  ['a', { name: 'Alice Nguyen', avatarUrl: null }],
  ['b', { name: 'Bob Tran', avatarUrl: null }],
  ['c', { name: 'Carol Le', avatarUrl: null }],
  ['d', { name: 'Dan Pham', avatarUrl: null }],
]);

function game(status: RankingStatus, confirmedBy: string[]): SessionRecord {
  return {
    id: 5,
    data: {
      teams: [
        { players: ['a', 'b'], scores: [21] },
        { players: ['c', 'd'], scores: [15] },
      ],
    },
    createdBy: 'a',
    createdAt: '2026-08-01T10:00:00Z',
    updatedBy: null,
    updatedAt: '2026-08-01T10:00:00Z',
    isRanked: status !== 'NORMAL' && status !== 'PROPOSED',
    status,
    ranking: status === 'NORMAL' ? null : { requestedBy: 'a', confirmedBy },
  };
}

const meta = {
  title: 'Session/RankedGameActions',
  component: RankedRowActions,
  args: {
    sessionId: 1,
    record: game('PREPARED', ['a']),
    schema,
    names,
    currentUserId: 'b',
    canConfirm: true,
  },
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient()}>
        <div className="flex min-h-72 justify-end p-4">
          <Story />
        </div>
      </QueryClientProvider>
    ),
  ],
} satisfies Meta<typeof RankedRowActions>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A named player who has not confirmed: the green check, then the info button. (The red cross shows once the server can decline: SESSION-89.) */
export const CanConfirm: Story = {};

/** The caller already confirmed, or is not named: only the info button. */
export const NothingToConfirm: Story = { args: { currentUserId: 'a' } };

/** A verified game: only the info button. */
export const Verified: Story = { args: { record: game('VERIFIED', ['a', 'b', 'c', 'd']) } };

/** The centred confirmation dialog: who proposes, the players, who confirmed, who is still thinking. */
export const ConfirmDialog: StoryObj<typeof ConfirmRankedDialog> = {
  render: () => (
    <ConfirmRankedDialog
      open
      onOpenChange={() => {}}
      proposerName="Alice Nguyen"
      sides={[
        ['Alice Nguyen', 'Bob Tran'],
        ['Carol Le', 'Dan Pham'],
      ]}
      confirmedNames={['Alice Nguyen']}
      waitingNames={['Bob Tran', 'Carol Le', 'Dan Pham']}
      isSaving={false}
      errorMessage={null}
      onConfirm={() => {}}
    />
  ),
};

/** A refusal from the server stays inside the dialog. */
export const ConfirmDialogRefused: StoryObj<typeof ConfirmRankedDialog> = {
  render: () => (
    <ConfirmRankedDialog
      open
      onOpenChange={() => {}}
      proposerName="Alice Nguyen"
      sides={[
        ['Alice Nguyen', 'Bob Tran'],
        ['Carol Le', 'Dan Pham'],
      ]}
      confirmedNames={['Alice Nguyen']}
      waitingNames={['Bob Tran', 'Carol Le', 'Dan Pham']}
      isSaving={false}
      errorMessage="Only a player named in this game can confirm it."
      onConfirm={() => {}}
    />
  ),
};

/** The propose dialog: the players are read-only, the score is editable and saved with the proposal. */
export const ProposeDialog: StoryObj<typeof ProposeRankedDialog> = {
  render: () => (
    <ProposeRankedDialog
      open
      onOpenChange={() => {}}
      sessionId={1}
      record={game('NORMAL', [])}
      schema={schema}
      names={names}
      locale="en"
    />
  ),
};
