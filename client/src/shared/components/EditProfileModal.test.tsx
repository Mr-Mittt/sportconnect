import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/app/i18n';
import type { UserResponse } from '@/features/profile/types';
import { EditProfileModal } from './EditProfileModal';

const { postMock, uploadGate } = vi.hoisted(() => {
  const gate = {
    hold: false,
    pending: null as null | (() => void),
    release() {
      gate.hold = false;
      gate.pending?.();
    },
  };
  return { postMock: vi.fn(), uploadGate: gate };
});

vi.mock('@/app/apiClient', () => ({ apiClient: { post: postMock } }));
vi.mock('@/shared/lib/imageResize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/lib/imageResize')>()),
  resizeImage: vi.fn(async () => ({ blob: new Blob(['x'], { type: 'image/webp' }), contentType: 'image/webp', width: 8, height: 8 })),
}));
vi.mock('@/shared/lib/putToStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/lib/putToStorage')>()),
  putToStorage: vi.fn(async () => undefined),
}));

function apiFailure(status: number, errorCode: string) {
  return Object.assign(new Error('x'), {
    isAxiosError: true,
    response: { status, data: { success: false, message: 'x', errorCode, data: null } },
  });
}

// jsdom decodes nothing: give every <img> a size, and report it loaded when the crop dialog shows it.
Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => 800 });
Object.defineProperty(HTMLImageElement.prototype, 'naturalHeight', { configurable: true, get: () => 600 });

async function confirmCrop(testUser: ReturnType<typeof userEvent.setup>) {
  fireEvent.load(await screen.findByTestId('crop-image'));
  await testUser.click(await screen.findByRole('button', { name: 'Use this crop' }));
}

let slots = 0;

beforeEach(() => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() }));
  uploadGate.hold = false;
  uploadGate.pending = null;
  slots = 0;
  postMock.mockReset();
  postMock.mockImplementation(async (url: string) => {
    if (url === '/media/upload-url') {
      slots += 1;
      return { data: { data: { mediaId: `media-${slots}`, uploadUrl: '/u', headers: {}, expiresAt: new Date(Date.now() + 600000).toISOString() } } };
    }
    if (uploadGate.hold) await new Promise<void>((resolve) => (uploadGate.pending = resolve));
    return { data: { data: { mediaId: `media-${slots}`, status: 'READY', width: 8, height: 8 } } };
  });
});

function user(overrides: Partial<UserResponse> = {}): UserResponse {
  return {
    id: 'user-1',
    email: 'jordan@example.com',
    firstName: 'Jordan',
    lastName: 'Lee',
    username: 'jordanlee',
    phoneNumber: null,
    dateOfBirth: null,
    gender: null,
    bio: 'Weekend baller.',
    avatarUrl: 'https://cdn.example.com/avatar.png',
    coverUrl: null,
    location: null,
    city: 'Hanoi',
    country: 'Vietnam',
    countryId: 1,
    regionId: 101,
    regionName: 'Hanoi',
    heightCm: null,
    weightKg: null,
    shoeSizeMm: null,
    isEmailVerified: true,
    isActive: true,
    roles: ['USER'],
    createdAt: '2026-01-01T00:00:00Z',
    lastLoginAt: null,
    fullName: 'Jordan Lee',
    ...overrides,
  };
}

function renderModal(overrides: Partial<React.ComponentProps<typeof EditProfileModal>> = {}) {
  const props = {
    isOpen: true,
    onClose: vi.fn(),
    user: user(),
    onSave: vi.fn(),
    isSaving: false,
    errorMessage: null,
    ...overrides,
  };
  render(<EditProfileModal {...props} />);
  return props;
}

describe('EditProfileModal', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('offers only the avatar and cover pictures, the avatar shown from the user', () => {
    renderModal();

    expect(screen.getByRole('button', { name: 'Change Avatar' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Change Cover' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Remove Avatar' })).toBeInTheDocument();
    // The cover has no picture yet, so nothing to remove.
    expect(screen.queryByRole('button', { name: 'Remove Cover' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Avatar URL')).not.toBeInTheDocument();
    // Everything else moved to AccountSettingsModal (ACCOUNT-1).
    expect(screen.queryByLabelText('First name')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Bio')).not.toBeInTheDocument();
  });

  it('Save is disabled until a picture actually changes', async () => {
    const testUser = userEvent.setup();
    renderModal();

    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await testUser.click(screen.getByRole('button', { name: 'Remove Avatar' }));
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  });

  it('removing the avatar sends removeAvatar and nothing for the cover', async () => {
    const testUser = userEvent.setup();
    const { onSave } = renderModal();

    await testUser.click(screen.getByRole('button', { name: 'Remove Avatar' }));
    await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(onSave).toHaveBeenCalledWith({ removeAvatar: true });
  });

  it('a picked cover uploads, then Save sends its mediaId and never a URL', async () => {
    const testUser = userEvent.setup();
    const { onSave } = renderModal();

    await testUser.upload(screen.getByLabelText('Cover file'), new File(['x'], 'c.png', { type: 'image/png' }));
    await confirmCrop(testUser);
    expect(await screen.findByText('Ready. Save to apply.')).toBeInTheDocument();
    await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(onSave).toHaveBeenCalledWith({ coverMediaId: 'media-1' });
  });

  it('cancelling the crop starts no upload and changes nothing', async () => {
    const testUser = userEvent.setup();
    renderModal();

    await testUser.upload(screen.getByLabelText('Cover file'), new File(['x'], 'c.png', { type: 'image/png' }));
    await testUser.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(postMock).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('a save refused with MEDIA_NOT_FOUND re-uploads the kept picture and saves once more, silently', async () => {
    const testUser = userEvent.setup();
    const onSave = vi.fn().mockRejectedValueOnce(apiFailure(404, 'MEDIA_NOT_FOUND')).mockResolvedValueOnce(undefined);
    renderModal({ onSave });

    await testUser.upload(screen.getByLabelText('Cover file'), new File(['x'], 'c.png', { type: 'image/png' }));
    await confirmCrop(testUser);
    expect(await screen.findByText('Ready. Save to apply.')).toBeInTheDocument();
    await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave).toHaveBeenNthCalledWith(1, { coverMediaId: 'media-1' });
    expect(onSave).toHaveBeenNthCalledWith(2, { coverMediaId: 'media-2' });
  });

  it('any other save failure is not retried', async () => {
    const testUser = userEvent.setup();
    const onSave = vi.fn().mockRejectedValue(apiFailure(400, 'MEDIA_INVALID_IMAGE'));
    renderModal({ onSave });

    await testUser.upload(screen.getByLabelText('Cover file'), new File(['x'], 'c.png', { type: 'image/png' }));
    await confirmCrop(testUser);
    expect(await screen.findByText('Ready. Save to apply.')).toBeInTheDocument();
    await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  });

  it('Save stays disabled while a picture is uploading', async () => {
    const testUser = userEvent.setup();
    uploadGate.hold = true;
    renderModal();

    await testUser.upload(screen.getByLabelText('Cover file'), new File(['x'], 'c.png', { type: 'image/png' }));
    await confirmCrop(testUser);
    expect(await screen.findByText('Checking picture…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    uploadGate.release();
  });

  it('a failed upload shows its coded copy and sends nothing for that picture', async () => {
    const testUser = userEvent.setup();
    postMock.mockRejectedValueOnce(apiFailure(400, 'MEDIA_INVALID_IMAGE'));
    renderModal();

    await testUser.upload(screen.getByLabelText('Avatar file'), new File(['x'], 'a.png', { type: 'image/png' }));
    await confirmCrop(testUser);
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not read that picture. Choose another one.');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('renders the server error message when passed', () => {
    renderModal({ errorMessage: 'Could not save' });

    expect(screen.getByRole('alert')).toHaveTextContent('Could not save');
  });

  it('renders Vietnamese copy', async () => {
    await i18n.changeLanguage('vi');
    renderModal();

    expect(screen.getByRole('dialog', { name: 'Chỉnh sửa hồ sơ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đổi Ảnh đại diện' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đổi Ảnh bìa' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeInTheDocument();
  });
});
