import { useEffect, useState, type ReactNode } from 'react';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';

interface PhoneChatSheetProps {
  title: string;
  /** Called when the dialog is dismissed (X button, Escape, tap outside). */
  onClose: () => void;
  children: ReactNode;
}

/** Gap (px) kept around the dialog on a phone. */
const MARGIN_PX = 8;

/**
 * CLIENT-MOBILE-SUPPORT-4: a chat on a phone as a near-full-height dialog (the app's own `Dialog`: focus trap, Escape, page-scroll
 * lock, close button). Its box follows `window.visualViewport` (height and offset), so on iOS Safari, where the keyboard covers the
 * page without resizing it, the composer stays right above the keyboard; nothing above it needs measuring. Callers mount it below
 * `md` only; it is open for as long as it is mounted.
 */
export function PhoneChatSheet({ title, onClose, children }: PhoneChatSheetProps) {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return undefined;
    const read = () => setBox({ top: viewport.offsetTop + MARGIN_PX, height: viewport.height - 2 * MARGIN_PX });
    read();
    viewport.addEventListener('resize', read);
    viewport.addEventListener('scroll', read);
    return () => {
      viewport.removeEventListener('resize', read);
      viewport.removeEventListener('scroll', read);
    };
  }, []);

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent
        centered
        aria-describedby={undefined}
        className="top-2 h-[calc(100dvh-1rem)] max-h-none translate-y-0"
        style={box ? { top: box.top, height: box.height } : undefined}
      >
        <DialogHeader title={title} className="border-hairline-b shrink-0 border-border px-3 py-2" />
        <div className="min-h-0 flex-1 p-2">{children}</div>
      </DialogContent>
    </Dialog>
  );
}
