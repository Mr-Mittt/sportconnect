import { useState } from 'react';
import { FEEDBACK_MAX_LENGTH } from '@/features/feedback/types';
import { cn } from '@/shared/lib/utils';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/shared/ui/dialog';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';

interface FeedbackDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** Receives the trimmed-length-valid message; the parent fires `POST /feedback` with the current page path. */
  onSubmit: (message: string) => void;
  isSubmitting: boolean;
  /** True once the server accepted the message: the dialog shows its thank-you state. */
  isSent: boolean;
  /** Localized line for a failed send; the dialog stays open and keeps the typed text. */
  errorMessage: string | null;
  /** `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-FEEDBACK-1: the feedback dialog opened from the nav row (or the phone TopBar). One textarea with a live counter
 * against the server's 2000-character limit (counted after trimming, like the server), Send and Cancel; after a send it
 * turns into an inline thank-you with one Close button. `AppShell` mounts it only while open, so the draft is dropped on
 * every close.
 */
export function FeedbackDialog({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
  isSent,
  errorMessage,
  i18nOverridePrefix,
}: FeedbackDialogProps) {
  const t = useOverridableText('sharedDialogs', i18nOverridePrefix);
  const [message, setMessage] = useState('');
  const length = message.trim().length;
  const isTooLong = length > FEEDBACK_MAX_LENGTH;
  const canSend = length > 0 && !isTooLong && !isSubmitting;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent centered className="p-4">
        <DialogTitle>{t('feedbackDialog.title')}</DialogTitle>
        {isSent ? (
          <div>
            <p className="mt-1 mb-4 text-center text-sm text-text-secondary">
              {t('feedbackDialog.thanks')}
            </p>
            <div className="flex justify-center">
              <Button variant="ghost" size="sm" onClick={onClose} className="min-w-20">
                {t('feedbackDialog.close')}
              </Button>
            </div>
          </div>
        ) : (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (canSend) onSubmit(message);
            }}
          >
            <p className="mt-1 mb-3 text-2sm text-text-secondary">{t('feedbackDialog.body')}</p>
            <Label htmlFor="feedback-message" className="sr-only">
              {t('feedbackDialog.messageLabel')}
            </Label>
            <Textarea
              id="feedback-message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder={t('feedbackDialog.placeholder')}
              rows={5}
              aria-invalid={isTooLong || errorMessage !== null}
              aria-describedby="feedback-counter"
              disabled={isSubmitting}
            />
            <div className="mt-1 flex items-start justify-between gap-2">
              <p role="alert" className="min-h-4 text-2xs text-text-danger">
                {errorMessage}
              </p>
              <span
                id="feedback-counter"
                className={cn(
                  'shrink-0 text-2xs',
                  isTooLong ? 'text-text-danger' : 'text-text-muted',
                )}
              >
                {t('feedbackDialog.counter', { count: length, max: FEEDBACK_MAX_LENGTH })}
              </span>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                {t('feedbackDialog.cancel')}
              </Button>
              <Button type="submit" size="sm" disabled={!canSend}>
                {isSubmitting ? t('feedbackDialog.sending') : t('feedbackDialog.send')}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
