import type { Meta, StoryObj } from '@storybook/react-vite';
import type { PostMedia } from '@/features/feed/types';
import { PostPictureGrid } from './PostPictureGrid';

const COLORS = [
  '%23378add',
  '%231d9e75',
  '%23d85a30',
  '%237f77dd',
  '%23d4537e',
  '%23888780',
  '%23ba7517',
];

function pictures(count: number): PostMedia[] {
  return Array.from({ length: count }, (_, i) => {
    const svg = (side: number) =>
      `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"><rect width="${side}" height="${side}" fill="${COLORS[i % COLORS.length]}"/></svg>`;
    return {
      id: i + 1,
      mediaType: 'image',
      mediaUrl: svg(640),
      thumbnailUrl: svg(240),
      displayOrder: i,
    };
  });
}

/** CLIENT-MEDIA-4: the pictures of a post on its card, one story per layout. */
const meta = {
  title: 'Shared/PostPictureGrid',
  component: PostPictureGrid,
  args: { media: pictures(1) },
  decorators: [
    (Story) => (
      <div className="w-96">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PostPictureGrid>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnePicture: Story = {};
export const TwoPictures: Story = { args: { media: pictures(2) } };
export const FourPictures: Story = { args: { media: pictures(4) } };
export const MoreThanFour: Story = { args: { media: pictures(7) } };
/** A post whose pictures the server left out (the reader may not see them): nothing is drawn. */
export const NoPictures: Story = { args: { media: [] } };
