import type { Meta, StoryObj } from '@storybook/react-vite';
import { SessionCommentComposer } from './SessionCommentComposer';

const meta = {
  title: 'Session/SessionCommentComposer',
  component: SessionCommentComposer,
  args: {
    currentUser: { fullName: 'Jordan Lee', avatarUrl: null },
    onAddComment: () => {},
    isPosting: false,
  },
} satisfies Meta<typeof SessionCommentComposer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Posting: Story = {
  args: { isPosting: true },
};

/** `currentUser` is undefined for the brief window before the caller's own identity resolves. */
export const NoCurrentUser: Story = {
  args: { currentUser: undefined },
};

const commands = {
  hints: [
    { command: 'add' as const, template: ':add @player1 [@player2] [score] vs [score] @player1 [@player2]', parts: [] },
    { command: 'upd' as const, template: ':upd <id> @player1 [@player2] [score] vs [score] @player1 [@player2]', parts: [] },
    { command: 'del' as const, template: ':del <id>', parts: [] },
  ],
  mentions: [
    { id: 'a', token: 'Alice Nguyen', name: 'Alice Nguyen', avatarUrl: null, isCurrentUser: false, joined: true },
    { id: 'b', token: 'Bob Tran', name: 'Bob Tran', avatarUrl: null, isCurrentUser: false, joined: true },
    { id: 'c', token: 'Carol Le', name: 'Carol Le', avatarUrl: null, isCurrentUser: false, joined: true },
  ],
  run: () => ({ handled: true, accepted: true }),
  isRunning: false,
};

/** CLIENT-GL-39: someone who can log results: type `:` for the command templates, `@` for the players. */
export const WithRecordCommands: Story = {
  args: { commands },
};

/** CLIENT-GL-50: tagging in a normal comment: type `@` and pick someone from the thread's people; the pick is a chip. */
export const WithTagging: Story = {
  args: {
    mentionSource: {
      options: [
        { id: '1', name: 'Alice Nguyen', label: 'Alice Nguyen', avatarUrl: null },
        { id: '2', name: 'Đặng Tuấn Anh', label: 'Đặng Tuấn Anh', avatarUrl: null },
        { id: '3', name: 'Carol Le', label: 'Carol Le', avatarUrl: null },
      ],
      onQueryChange: () => {},
    },
  },
};
