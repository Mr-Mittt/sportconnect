import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { FUND_TEST_MEMBERS, fundState } from '../fundTestData';
import { GroupFundTab } from './GroupFundTab';

const start = vi.fn().mockResolvedValue(null);

vi.mock('@/shared/hooks/useImageUpload', () => ({
  useImageUpload: () => ({
    state: { status: 'idle' },
    previewUrl: null,
    start,
    retry: vi.fn().mockResolvedValue(null),
    cancel: vi.fn(),
    reset: vi.fn(),
  }),
}));

/** A stand-in for the real crop dialog: it shows a button that confirms a fixed region, and nothing when no file is waiting. */
vi.mock('@/shared/components/ImageCropDialog', () => ({
  ImageCropDialog: ({ file, kind, onConfirm }: { file: File | null; kind: string; onConfirm: (area: unknown) => void }) =>
    file === null ? null : (
      <button type="button" onClick={() => onConfirm({ x: 5, y: 6, width: 300, height: 300 })}>
        {`crop ${kind}`}
      </button>
    ),
}));

/** CLIENT-GROUP-FUND-6: the QR goes through the square crop dialog first, and only the confirmed region is uploaded. */
describe('GroupFundTab QR upload', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    start.mockClear();
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { success: true, message: '', timestamp: '', data: { content: [], totalPages: 1, totalElements: 0, number: 0, size: 20, first: true, last: true, numberOfElements: 0, empty: true } } });
  });

  it('opens a square crop for the picked file and uploads the chosen region, not the whole file', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <GroupFundTab
          groupId={7}
          members={FUND_TEST_MEMBERS}
          isMembersLoading={false}
          currentUserId="user-tina"
          fund={fundState({ treasurer: true, ownerOrAdmin: false })}
          isLoading={false}
          isError={false}
          onRetry={vi.fn()}
          currentUserRole="group_member"
          onOpenSettings={vi.fn()}
        />
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add payment details' }));
    const file = new File(['x'], 'qr.png', { type: 'image/png' });
    await userEvent.upload(screen.getByLabelText('Choose the QR code picture'), file);

    expect(start).not.toHaveBeenCalled(); // nothing uploads before the crop is confirmed
    // the stub sits outside the open payment dialog (its page is inert), so click it directly
    fireEvent.click(screen.getByRole('button', { name: 'crop qr', hidden: true }));

    expect(start).toHaveBeenCalledWith(file, { x: 5, y: 6, width: 300, height: 300 });
  });
});
