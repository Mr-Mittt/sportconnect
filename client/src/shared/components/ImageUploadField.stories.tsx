import type { Meta, StoryObj } from '@storybook/react-vite';
import { ImageUploadField } from './ImageUploadField';

const noop = () => {};

/** CLIENT-MEDIA-1: one story per state of the shared picture slot. */
const meta = {
  title: 'Shared/ImageUploadField',
  component: ImageUploadField,
  args: {
    kind: 'avatar',
    label: 'Avatar',
    currentUrl: null,
    previewUrl: null,
    state: { status: 'idle' },
    removed: false,
    onPick: noop,
    onRemove: noop,
    onCancel: noop,
    onRetry: noop,
  },
} satisfies Meta<typeof ImageUploadField>;

export default meta;
type Story = StoryObj<typeof meta>;

const PICTURE = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="%23378add"/></svg>';

export const Empty: Story = {};
export const WithPicture: Story = { args: { currentUrl: PICTURE } };
export const Resizing: Story = { args: { state: { status: 'resizing' } } };
export const Uploading: Story = { args: { previewUrl: PICTURE, state: { status: 'uploading', progress: 0.45 } } };
export const Confirming: Story = { args: { previewUrl: PICTURE, state: { status: 'confirming' } } };
export const Done: Story = { args: { previewUrl: PICTURE, state: { status: 'done', mediaId: 'm1' } } };
export const Failed: Story = { args: { previewUrl: PICTURE, state: { status: 'failed', errorCode: 'MEDIA_UPLOAD_FAILED' } } };
export const FailedNoRetry: Story = { args: { state: { status: 'failed', errorCode: 'MEDIA_TYPE_NOT_ALLOWED' } } };
export const Removed: Story = { args: { currentUrl: PICTURE, removed: true } };
export const CoverWithPicture: Story = { args: { kind: 'cover', label: 'Cover', currentUrl: PICTURE } };
export const CoverUploading: Story = {
  args: { kind: 'cover', label: 'Cover', previewUrl: PICTURE, state: { status: 'uploading', progress: 0.7 } },
};
