import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mockReferenceReads,
  withQueryClient,
} from '@/features/groups/components/groupGeoTestHelpers';
import type { SportProfile } from '@/shared/types/sport';
import { CreatePostForm } from './CreatePostForm';

/**
 * The upload itself (resize, PUT, confirm) is `useImageUpload`'s own tested job; here each picture's upload is held until the test
 * lets it finish or fail, so the form's rules (the purpose, the order, the wait, the limit) are what is under test.
 */
const purposes: string[] = [];
const startOptions = new Map<string, unknown>();
const released: string[] = [];

vi.mock('@/shared/lib/releaseUpload', () => ({
  releaseUpload: (mediaId: string) => {
    released.push(mediaId);
    return Promise.resolve();
  },
}));
const finishers = new Map<string, { done: () => void; fail: () => void }>();

vi.mock('@/shared/hooks/useImageUpload', async () => {
  const react = await import('react');
  return {
    useImageUpload: (purpose: string) => {
      purposes.push(purpose);
      const [state, setState] = react.useState<{
        status: string;
        mediaId?: string;
        errorCode?: string | null;
        progress?: number;
      }>({ status: 'idle' });
      const [previewUrl, setPreviewUrl] = react.useState<string | null>(null);
      const start = react.useCallback(async (file: File, _crop?: unknown, options?: unknown) => {
        startOptions.set(file.name, options);
        setPreviewUrl('blob:preview');
        setState({ status: 'uploading', progress: 0.4 });
        await new Promise<void>((resolve) => {
          finishers.set(file.name, {
            done: () => {
              setState({ status: 'done', mediaId: `id-${file.name}` });
              resolve();
            },
            fail: () => {
              setState({ status: 'failed', errorCode: 'MEDIA_UPLOAD_FAILED' });
              resolve();
            },
          });
        });
        return null;
      }, []);
      return {
        state,
        previewUrl,
        start,
        retry: async () => null,
        cancel: () => {},
        reset: () => {},
      };
    },
  };
});

const noop = () => {};
const football: SportProfile = {
  key: 'football',
  label: 'Football',
  iconUrl: null,
  colorRamp: 'teal',
};
const baseProps = {
  currentUser: { firstName: 'Jordan', fullName: 'Jordan Lee', avatarUrl: null },
  onSubmit: noop,
  isSubmitting: false,
  onLocationClick: noop,
  onTagSportClick: noop,
};
const png = (name: string) => new File(['x'], name, { type: 'image/png' });

function renderForm(props: Partial<React.ComponentProps<typeof CreatePostForm>> = {}) {
  const router = createMemoryRouter([
    { path: '/', element: <CreatePostForm {...baseProps} {...props} /> },
  ]);
  return render(<RouterProvider router={router} />, { wrapper: withQueryClient });
}

async function pick(user: ReturnType<typeof userEvent.setup>, ...names: string[]) {
  await user.upload(screen.getByLabelText('Choose pictures'), names.map(png));
}

const finish = (name: string) => act(() => finishers.get(name)?.done());
const fail = (name: string) => act(() => finishers.get(name)?.fail());

describe('CreatePostForm pictures (CLIENT-MEDIA-4)', () => {
  beforeEach(() => {
    purposes.length = 0;
    released.length = 0;
    startOptions.clear();
    finishers.clear();
    mockReferenceReads();
  });
  afterEach(() => vi.restoreAllMocks());

  it('uploads a picture as soon as it is picked, and sends the ready ids in the order shown', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    renderForm({ onSubmit });
    await pick(user, 'a.png', 'b.png');
    await user.type(screen.getByRole('textbox', { name: 'Create a post' }), 'with pictures');
    expect(screen.getAllByTestId('post-picture-slot')).toHaveLength(2);

    finish('a.png');
    finish('b.png');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Post' }));

    expect(onSubmit).toHaveBeenCalledWith('with pictures', {
      asBroadcast: false,
      mediaIds: ['id-a.png', 'id-b.png'],
    });
    expect(screen.queryAllByTestId('post-picture-slot')).toHaveLength(0);
  });

  it('lets a post go out with pictures and no text, but not before a picture is ready', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    renderForm({ onSubmit });
    expect(screen.getByRole('button', { name: 'Post' })).toBeDisabled();
    await pick(user, 'a.png');
    expect(screen.getByRole('button', { name: 'Post' })).toBeDisabled(); // still uploading

    finish('a.png');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Post' }));
    expect(onSubmit).toHaveBeenCalledWith('', { asBroadcast: false, mediaIds: ['id-a.png'] });
  });

  it('keeps Post disabled for pictures that all failed and no text', async () => {
    const user = userEvent.setup();
    renderForm();
    await pick(user, 'a.png');
    fail('a.png');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Post' })).toBeDisabled());
  });

  it('sends the ids in the order the user moved them to', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    renderForm({ onSubmit });
    await pick(user, 'a.png', 'b.png');
    await user.type(screen.getByRole('textbox', { name: 'Create a post' }), 'reordered');
    finish('a.png');
    finish('b.png');
    await user.click(screen.getByRole('button', { name: 'Move picture 2 earlier' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Post' }));

    expect(onSubmit).toHaveBeenCalledWith('reordered', {
      asBroadcast: false,
      mediaIds: ['id-b.png', 'id-a.png'],
    });
  });

  it('keeps Post disabled while a picture is still uploading, and says why', async () => {
    const user = userEvent.setup();
    renderForm();
    await pick(user, 'a.png');
    await user.type(screen.getByRole('textbox', { name: 'Create a post' }), 'waiting');
    expect(screen.getByRole('button', { name: 'Post' })).toBeDisabled();
    expect(screen.getByText(/Wait for the pictures to finish uploading/)).toBeInTheDocument();
    finish('a.png');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled());
  });

  it('a failed picture blocks Post until it is removed', async () => {
    const user = userEvent.setup();
    renderForm();
    await pick(user, 'a.png');
    await user.type(screen.getByRole('textbox', { name: 'Create a post' }), 'failing');
    fail('a.png');
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Post' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Remove picture 1' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled());
  });

  it('takes at most 10 pictures and says the extra ones were left out', async () => {
    const user = userEvent.setup();
    renderForm();
    await pick(user, ...Array.from({ length: 12 }, (_, i) => `p${i}.png`));
    expect(screen.getAllByTestId('post-picture-slot')).toHaveLength(10);
    expect(
      screen.getByText('A post can have 10 pictures at most. The extra ones were left out.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Photo/ })).toBeDisabled();
  });

  it('uploads as a public picture when the post has a sport', async () => {
    const user = userEvent.setup();
    renderForm({ sportPicker: { options: [football], value: 'football', onChange: noop } });
    await pick(user, 'a.png');
    expect(new Set(purposes)).toEqual(new Set(['POST_PUBLIC']));
  });

  it('uploads as a private picture when the post has no sport', async () => {
    const user = userEvent.setup();
    renderForm({ sportPicker: { options: [football], value: null, onChange: noop } });
    await pick(user, 'a.png');
    expect(new Set(purposes)).toEqual(new Set(['POST_PRIVATE']));
  });

  it('uploads as a private picture in a group post, whatever sport the page holds', async () => {
    const user = userEvent.setup();
    renderForm({
      showSportAndLocation: false,
      sportPicker: { options: [football], value: 'football', onChange: noop },
    });
    await pick(user, 'a.png');
    expect(new Set(purposes)).toEqual(new Set(['POST_PRIVATE']));
  });

  it('a broadcast has no pictures: Photo is off while Broadcast is on, and Broadcast is off while there are pictures', async () => {
    const user = userEvent.setup();
    renderForm({ canBroadcast: true });
    await user.click(screen.getByRole('button', { name: 'Broadcast' }));
    expect(screen.getByRole('button', { name: /Photo/ })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Broadcast' }));
    await pick(user, 'a.png');
    expect(screen.getByRole('button', { name: 'Broadcast' })).toBeDisabled();
  });

  it('a post without pictures sends an empty list', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    renderForm({ onSubmit });
    await user.type(screen.getByRole('textbox', { name: 'Create a post' }), 'plain');
    await user.click(screen.getByRole('button', { name: 'Post' }));
    expect(onSubmit).toHaveBeenCalledWith('plain', { asBroadcast: false, mediaIds: [] });
  });

  it('clears the "extra ones were left out" note as soon as a picture is removed', async () => {
    const user = userEvent.setup();
    renderForm();
    await pick(user, ...Array.from({ length: 11 }, (_, i) => `p${i}.png`));
    expect(screen.getByText(/The extra ones were left out/)).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: /^Remove picture/ })[0]);
    expect(screen.queryByText(/The extra ones were left out/)).not.toBeInTheDocument();
  });

  it('releases a finished upload on the server when its picture is removed, and asks the clean-up only with the first picture', async () => {
    const user = userEvent.setup();
    renderForm();
    await pick(user, 'a.png', 'b.png');
    expect(startOptions.get('a.png')).toEqual({ releaseUnused: true });
    finish('a.png');
    await waitFor(() => expect(finishers.has('b.png')).toBe(true));
    expect(startOptions.get('b.png')).toEqual({ releaseUnused: false });
    finish('b.png');
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: /^Remove picture/ })).toHaveLength(2),
    );

    await user.click(screen.getAllByRole('button', { name: /^Remove picture/ })[1]);
    expect(released).toEqual(['id-b.png']);
  });
});
