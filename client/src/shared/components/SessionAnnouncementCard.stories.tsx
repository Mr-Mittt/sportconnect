import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Post } from '@/features/feed/types';
import { SessionAnnouncementCard } from './SessionAnnouncementCard';

const post: Post = {
  id: '9',
  userId: 'host-1',
  userFullName: 'Linh Tran',
  userAvatarUrl: null,
  postType: 'SESSION_ANNOUNCEMENT',
  groupId: null,
  content: 'New session: Friday doubles',
  latitude: null,
  longitude: null,
  locationName: null,
  sportId: 1,
  visibility: 'public',
  media: [],
  hashtags: [],
  previewComments: [],
  likeCount: 0,
  commentCount: 0,
  shareCount: 0,
  isLikedByCurrentUser: false,
  createdAt: '2026-12-09T09:00:00Z',
  updatedAt: '2026-12-09T09:00:00Z',
  broadcastEndTime: null,
  systemCode: 'SESSION_ANNOUNCED',
  systemParams: { sessionId: '42', title: 'Friday doubles' },
};

const meta = {
  title: 'Shared/SessionAnnouncementCard',
  component: SessionAnnouncementCard,
  args: { post, sessionId: 42, onOpenSession: () => {} },
} satisfies Meta<typeof SessionAnnouncementCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
