import i18next from 'i18next';
import { toast } from 'sonner';

/** A phone or tablet: the system share sheet is the natural way to send a link there (desktop browsers copy instead). */
function prefersShareSheet(): boolean {
  return (
    typeof navigator.share === 'function' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  );
}

/**
 * CLIENT-SHARE-2: Copy link. On a touch device the system share sheet opens (closing it without choosing is not an error);
 * anywhere else, or when the sheet fails, the link goes to the clipboard with a short confirmation. A browser that refuses
 * clipboard access gets an error toast, never a silent no-op.
 */
export async function shareOrCopy(url: string): Promise<void> {
  if (prefersShareSheet()) {
    try {
      await navigator.share({ url });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      // Any other failure: fall through to the clipboard.
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast.success(i18next.t('share:copyLink.copied'));
  } catch {
    toast.error(i18next.t('share:copyLink.failed'));
  }
}
