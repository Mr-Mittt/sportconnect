import { useState } from 'react';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';
import { MAX_FUND_AMOUNT, MAX_FUND_TEXT } from '../types';
import { AmountField } from './AmountField';

interface FundAmountDialogProps {
  isOpen: boolean;
  title: string;
  /** One line under the title saying what this does. */
  hint?: string;
  submitLabel: string;
  /** The Treasurer's direct expense must say what the money was for. */
  messageRequired?: boolean;
  /** Edit: the values to start from; leave empty for a new one. */
  initialAmount?: number;
  initialMessage?: string | null;
  isPending: boolean;
  errorText?: string;
  onSubmit: (amount: number, message: string) => void;
  onClose: () => void;
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-FUND-2: the one amount + message form behind "Make a request", "Make a contribution", "Record expense" and the author's edit.
 * Presentational: the caller owns the request. The form starts clean each time it opens (the dialog is unmounted while closed).
 */
export function FundAmountDialog(props: FundAmountDialogProps) {
  const { isOpen, onClose } = props;
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent centered className="p-4">
        {isOpen && <FundAmountForm {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function FundAmountForm({
  title,
  hint,
  submitLabel,
  messageRequired = false,
  initialAmount,
  initialMessage,
  isPending,
  errorText,
  onSubmit,
  onClose,
  i18nOverridePrefix,
}: FundAmountDialogProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const [digits, setDigits] = useState(initialAmount === undefined ? '' : String(initialAmount));
  const [message, setMessage] = useState(initialMessage ?? '');
  const amount = digits === '' ? 0 : Number(digits);
  const tooBig = amount > MAX_FUND_AMOUNT;
  const messageMissing = messageRequired && message.trim() === '';
  const canSubmit = amount >= 1 && !tooBig && !messageMissing && !isPending;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) onSubmit(amount, message.trim());
      }}
    >
      <DialogHeader title={title} className="mb-3" />
      {hint !== undefined && <p className="mb-3 text-2sm text-text-secondary">{hint}</p>}
      <div className="mb-3 flex flex-col gap-1.5">
        <Label htmlFor="fund-amount">{t('fund.form.amount')}</Label>
        <AmountField
          id="fund-amount"
          digits={digits}
          onChange={setDigits}
          invalid={tooBig}
          describedBy={tooBig ? 'fund-amount-error' : undefined}
        />
        {tooBig && (
          <p id="fund-amount-error" className="text-2xs text-text-danger">
            {t('fund.form.amountTooBig')}
          </p>
        )}
      </div>
      <div className="mb-3 flex flex-col gap-1.5">
        <Label htmlFor="fund-message">
          {messageRequired ? t('fund.form.messageRequired') : t('fund.form.message')}
        </Label>
        <Textarea
          id="fund-message"
          rows={3}
          maxLength={MAX_FUND_TEXT}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </div>
      {errorText !== undefined && (
        <p role="alert" className="mb-2 text-2sm text-text-danger">
          {errorText}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          {t('fund.form.cancel')}
        </Button>
        <Button type="submit" size="sm" disabled={!canSubmit}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
