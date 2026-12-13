import { useState } from 'react';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';
import { MAX_FUND_TEXT } from '../types';

interface FundStepDialogProps {
  isOpen: boolean;
  title: string;
  /** The question ("Confirm it was completed"). */
  body: string;
  /** The primary button's text, the same words as the question. */
  confirmLabel: string;
  /** `danger` for a step that refuses or cancels. */
  tone: 'primary' | 'danger';
  /** Whether the other party can read a reason (not for remind). */
  withComment: boolean;
  isPending: boolean;
  errorText?: string;
  onConfirm: (comment: string) => void;
  onClose: () => void;
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-FUND-2: the confirmation behind every step on a task: the question, an optional reason the other person reads on their row, and
 * "Not yet" / the confirm button (owner, 2026-12-11: "chưa xác nhận" / "xác nhận"). Presentational.
 */
export function FundStepDialog(props: FundStepDialogProps) {
  const { isOpen, onClose } = props;
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent centered className="p-4">
        {isOpen && <FundStepForm {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function FundStepForm({
  title,
  body,
  confirmLabel,
  tone,
  withComment,
  isPending,
  errorText,
  onConfirm,
  onClose,
  i18nOverridePrefix,
}: FundStepDialogProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const [comment, setComment] = useState('');
  return (
    <>
      <DialogHeader title={title} className="mb-3" />
      <p className="mb-3 text-2sm text-text-secondary">{body}</p>
      {withComment && (
        <div className="mb-3 flex flex-col gap-1.5">
          <Label htmlFor="fund-step-comment">{t('fund.step.comment')}</Label>
          <Textarea
            id="fund-step-comment"
            rows={2}
            maxLength={MAX_FUND_TEXT}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
        </div>
      )}
      {errorText !== undefined && (
        <p role="alert" className="mb-2 text-2sm text-text-danger">
          {errorText}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          {t('fund.step.notYet')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={tone === 'danger' ? 'outline' : 'primary'}
          className={
            tone === 'danger' ? 'border-text-danger text-text-danger hover:bg-bg-accent' : undefined
          }
          disabled={isPending}
          onClick={() => onConfirm(comment.trim())}
        >
          {confirmLabel}
        </Button>
      </div>
    </>
  );
}
