import type { Meta, StoryObj } from '@storybook/react-vite';
import { ImageCropDialog } from './ImageCropDialog';

const noop = () => {};

/** A 640×400 gradient, made in the story so it needs no asset. */
function samplePicture(): File {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 400;
  const context = canvas.getContext('2d');
  if (context !== null) {
    const gradient = context.createLinearGradient(0, 0, 640, 400);
    gradient.addColorStop(0, '#378add');
    gradient.addColorStop(1, '#d85a30');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 640, 400);
  }
  const bytes = atob(canvas.toDataURL('image/png').split(',')[1]);
  const data = Uint8Array.from(bytes, (character) => character.charCodeAt(0));
  return new File([data], 'sample.png', { type: 'image/png' });
}

/** CLIENT-MEDIA-1: the crop dialog. The picture stays still; the frame moves over it and the slider zooms the picture. */
const meta = {
  title: 'Shared/ImageCropDialog',
  component: ImageCropDialog,
  args: { file: null, kind: 'cover', label: 'Cover', onConfirm: noop, onCancel: noop },
} satisfies Meta<typeof ImageCropDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 3:1 frame with the dashed circle that shows where the avatar sits. */
export const Cover: Story = { render: (args) => <ImageCropDialog {...args} file={samplePicture()} /> };

/** Round 1:1 frame. */
export const Avatar: Story = {
  args: { kind: 'avatar', label: 'Avatar' },
  render: (args) => <ImageCropDialog {...args} file={samplePicture()} />,
};
