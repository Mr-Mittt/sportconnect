import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/app/i18n';
import { shareOrCopy } from './shareOrCopy';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

function setup({ touch, share, writeText }: { touch: boolean; share?: unknown; writeText: unknown }) {
  vi.stubGlobal('matchMedia', () => ({ matches: touch }));
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}

describe('shareOrCopy', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  it('opens the share sheet on a touch device and does not copy', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn();
    setup({ touch: true, share, writeText });
    await shareOrCopy('https://x/posts/1');
    expect(share).toHaveBeenCalledWith({ url: 'https://x/posts/1' });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('closing the sheet is silent: no copy, no toast', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError'));
    const writeText = vi.fn();
    setup({ touch: true, share, writeText });
    await shareOrCopy('https://x/posts/1');
    expect(writeText).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('copies on a desktop even when navigator.share exists', async () => {
    const share = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    setup({ touch: false, share, writeText });
    await shareOrCopy('https://x/posts/1');
    expect(share).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith('https://x/posts/1');
    expect(toast.success).toHaveBeenCalledWith('Link copied');
  });

  it('falls back to the clipboard when the sheet fails for another reason', async () => {
    const share = vi.fn().mockRejectedValue(new Error('boom'));
    const writeText = vi.fn().mockResolvedValue(undefined);
    setup({ touch: true, share, writeText });
    await shareOrCopy('https://x/posts/1');
    expect(writeText).toHaveBeenCalledOnce();
    expect(toast.success).toHaveBeenCalled();
  });

  it('says so when the clipboard is refused', async () => {
    setup({ touch: false, writeText: vi.fn().mockRejectedValue(new Error('denied')) });
    await shareOrCopy('https://x/posts/1');
    expect(toast.error).toHaveBeenCalledWith('Could not copy the link');
  });
});
