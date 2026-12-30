import type { Meta, StoryObj } from '@storybook/react-vite';
import { HashtagText } from './HashtagText';

const meta = {
  title: 'Shared/HashtagText',
  component: HashtagText,
  args: {
    onHashtagClick: () => {},
    className: 'text-sm text-text-primary',
  },
} satisfies Meta<typeof HashtagText>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PlainText: Story = {
  args: { text: 'Great match today, see you all next week!' },
};

export const SingleHashtag: Story = {
  args: { text: 'Great match today! #fridayrun' },
};

export const MultipleHashtags: Story = {
  args: {
    text: 'Post-season wrap-up: what a season. #wrapup #season2026 #squadgoals',
  },
};

/** CLIENT-UI-2: a web address is a link that opens in a new tab; a hashtag beside it stays a button. */
export const WithWebAddress: Story = {
  args: { text: 'Court rules are at www.example.com/rules, see you there! #fridayrun' },
};

/** CLIENT-UI-2: past 50 characters the address is cut with an ellipsis; hover shows the full address. */
export const WithLongWebAddress: Story = {
  args: { text: 'Booking sheet: https://example.com/clubs/riverside/courts/3/bookings/2026/12/29/evening-slot?player=jordan' },
};

/** CLIENT-UI-3: a YouTube link has a Hide video button after it and its frame under the line. */
export const WithYoutubeVideo: Story = {
  args: { text: 'Great rally, watch it: https://youtu.be/dQw4w9WgXcQ and tell me what you think' },
};

/** CLIENT-UI-3: a Shorts address gets the tall frame. */
export const WithYoutubeShort: Story = {
  args: { text: 'Quick tip https://www.youtube.com/shorts/dQw4w9WgXcQ' },
};
