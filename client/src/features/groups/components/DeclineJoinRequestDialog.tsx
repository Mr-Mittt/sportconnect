import { useState } from 'react';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';

/** The server's `DeclineJoinRequestRequest.reason` limit (group-impl B36). */
export const MAX_DECLINE_REASON_LENGTH = 500;

interface DeclineJoinRequestDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** The reason as typed (untrimmed, possibly empty): the data hook sends it only when it has text. */
  onConfirm: (reason: string) => void;
  isSubmitting: boolean;
  /** The person who asked to join, named in the title. */
  requesterName: string;
  /** `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-NOTIF-2 — asks an owner or admin for an optional reason before declining a join request;
 * the requester reads it in their notification (CLIENT-GROUP-NOTIF-1, server B36). Same shape as
 * `RejectInvitationConfirmDialog`: the reason is not required (Decline stays enabled when it is empty), and
 * the typed text is transient state reset on every open by the parent passing a changing `key` (the
 * request id).
 */
export function DeclineJoinRequestDialog({
  isOpen,
  onClose,
  onConfirm,
  isSubmitting,
  requesterName,
  i18nOverridePrefix,
}: DeclineJoinRequestDialogProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const [reason, setReason] = useState('');

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="p-4">
        <DialogHeader title={t('declineRequest.title', { name: requesterName })} className="mb-3" />
        <div className="mb-3">
          <Label htmlFor="decline-join-request-reason">{t('declineRequest.reason')}</Label>
          <Textarea
            id="decline-join-request-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t('declineRequest.reasonPlaceholder')}
            maxLength={MAX_DECLINE_REASON_LENGTH}
          />
          <p className="mt-1 text-2xs text-text-muted">{t('declineRequest.hint')}</p>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
            {t('declineRequest.cancel')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onConfirm(reason)}
            disabled={isSubmitting}
            className="border-text-danger text-text-danger hover:bg-bg-accent"
          >
            {isSubmitting ? t('declineRequest.submitting') : t('declineRequest.submit')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
