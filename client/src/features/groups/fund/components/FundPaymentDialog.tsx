import i18next from 'i18next';
import { IconPhoto } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import type { ImageUploadState } from '@/shared/hooks/useImageUpload';
import { ACCEPTED_IMAGE_TYPES } from '@/shared/lib/imageResize';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';
import { FUND_PAYMENT_LIMITS, type GroupFundPaymentInfo, type UpdateFundPaymentInfoPayload } from '../types';

interface FundPaymentDialogProps {
  isOpen: boolean;
  /** What is stored now (the fields start from it); `null` for a fund with none. */
  info: GroupFundPaymentInfo | null;
  /** True while the text is being saved. */
  isSaving: boolean;
  /** A coded line for a failed save of the text (the typed text stays). */
  errorText?: string;
  onSave: (payload: UpdateFundPaymentInfoPayload) => void;
  /** The picture: applied at once, like the group pictures, not with Save. */
  qr: {
    state: ImageUploadState;
    /** Preview of the picture being uploaded (an object URL). */
    previewUrl: string | null;
    /** True while the new picture is being attached or the current one removed. */
    isApplying: boolean;
    /** A coded line for a failed attach or remove. */
    errorText?: string;
    onPick: (file: File) => void;
    onCancel: () => void;
    onRetry: () => void;
    onRemove: () => void;
  };
  onClose: () => void;
  i18nOverridePrefix?: string;
}

/** The line for a failed upload: the client's copy for the code (`errors:codes`), else a generic one. Never server prose. */
function failureText(errorCode: string | null, fallback: string): string {
  const key = `errors:codes.${errorCode ?? ''}`;
  return errorCode !== null && i18next.exists(key) ? i18next.t(key) : fallback;
}

/**
 * CLIENT-GROUP-FUND-6: the Treasurer's form for the fund's payment details: bank name, account number, holder and note (Save), and the QR
 * picture (applied at once: pick, replace, remove). Counters run against the server's limits, counted after trimming. The form starts from
 * the stored values each time it opens (the body is unmounted while closed). Presentational: the Fund tab owns every request.
 */
export function FundPaymentDialog(props: FundPaymentDialogProps) {
  const { isOpen, onClose } = props;
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent centered className="p-4">
        {isOpen && <FundPaymentForm {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function FundPaymentForm({ info, isSaving, errorText, onSave, qr, onClose, i18nOverridePrefix }: FundPaymentDialogProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const input = useRef<HTMLInputElement>(null);
  const [bankName, setBankName] = useState(info?.bankName ?? '');
  const [accountNumber, setAccountNumber] = useState(info?.accountNumber ?? '');
  const [accountHolder, setAccountHolder] = useState(info?.accountHolder ?? '');
  const [note, setNote] = useState(info?.note ?? '');

  // The server collapses line breaks in the three one-line fields and trims; count the same way so the counter never disagrees with it.
  const oneLine = (value: string) => value.trim().replace(/\s+/g, ' ');
  const lengths = {
    bankName: oneLine(bankName).length,
    accountNumber: oneLine(accountNumber).length,
    accountHolder: oneLine(accountHolder).length,
    note: note.replace(/\r\n?/g, '\n').trim().length,
  };
  const tooLong = (Object.keys(lengths) as Array<keyof typeof lengths>).some((field) => lengths[field] > FUND_PAYMENT_LIMITS[field]);
  const qrBusy = qr.state.status === 'resizing' || qr.state.status === 'uploading' || qr.state.status === 'confirming' || qr.isApplying;
  const shownQr = qr.previewUrl ?? info?.qrUrl ?? null;
  const progress = qr.state.status === 'uploading' ? Math.round(qr.state.progress * 100) : null;
  const qrStatus =
    qr.state.status === 'resizing'
      ? t('fund.payment.form.qrResizing')
      : qr.state.status === 'uploading'
        ? t('fund.payment.form.qrUploading', { percent: progress })
        : qr.state.status === 'confirming'
          ? t('fund.payment.form.qrConfirming')
          : qr.isApplying
            ? t('fund.payment.form.qrApplying')
            : null;

  const counter = (field: keyof typeof lengths) => (
    <span className={'text-2xs ' + (lengths[field] > FUND_PAYMENT_LIMITS[field] ? 'text-text-danger' : 'text-text-muted')}>
      {t('fund.payment.form.counter', { count: lengths[field], max: FUND_PAYMENT_LIMITS[field] })}
    </span>
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!tooLong && !isSaving) onSave({ bankName, accountNumber, accountHolder, note });
      }}
    >
      <DialogHeader title={t('fund.payment.form.title')} className="mb-3" />
      <p className="mb-3 text-2sm text-text-secondary">{t('fund.payment.form.visibleNote')}</p>

      <div className="mb-3 flex flex-col gap-2">
        <span className="text-2sm font-medium text-text-primary">{t('fund.payment.form.qr')}</span>
        <div className="flex items-center gap-3">
          <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border-hairline border-border bg-surface-1">
            {shownQr !== null ? (
              <img src={shownQr} alt="" className="size-full object-contain" />
            ) : (
              <IconPhoto size={24} className="text-text-muted" aria-hidden="true" />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={qrBusy} onClick={() => input.current?.click()}>
              {shownQr === null ? t('fund.payment.form.choose') : t('fund.payment.form.replace')}
            </Button>
            {shownQr !== null && !qrBusy && qr.previewUrl === null && (
              <Button type="button" variant="ghost" size="sm" onClick={qr.onRemove}>
                {t('fund.payment.form.removeQr')}
              </Button>
            )}
            {(qr.state.status === 'resizing' || qr.state.status === 'uploading' || qr.state.status === 'confirming') && (
              <Button type="button" variant="ghost" size="sm" onClick={qr.onCancel}>
                {t('fund.payment.form.cancelUpload')}
              </Button>
            )}
            {qr.state.status === 'failed' && qr.previewUrl !== null && (
              <Button type="button" variant="ghost" size="sm" onClick={qr.onRetry}>
                {t('fund.payment.form.retryUpload')}
              </Button>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept={ACCEPTED_IMAGE_TYPES.join(',')}
            className="hidden"
            aria-label={t('fund.payment.form.fileInput')}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file !== undefined) qr.onPick(file);
            }}
          />
        </div>
        {progress !== null && (
          <div
            role="progressbar"
            aria-label={t('fund.payment.form.qrProgress')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-1.5 w-full overflow-hidden rounded-full bg-surface-1"
          >
            <div className="h-full bg-accent-solid transition-[width]" style={{ width: `${progress}%` }} />
          </div>
        )}
        {qrStatus !== null && (
          <p role="status" className="text-2xs text-text-muted">
            {qrStatus}
          </p>
        )}
        {qr.state.status === 'failed' && (
          <p role="alert" className="text-2sm text-text-danger">
            {failureText(qr.state.errorCode, t('fund.payment.form.qrFailed'))}
          </p>
        )}
        {qr.errorText !== undefined && (
          <p role="alert" className="text-2sm text-text-danger">
            {qr.errorText}
          </p>
        )}
      </div>

      <div className="mb-3 flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <Label htmlFor="fund-pay-bank">{t('fund.payment.bankName')}</Label>
          {counter('bankName')}
        </div>
        <Input id="fund-pay-bank" value={bankName} onChange={(event) => setBankName(event.target.value)} aria-invalid={lengths.bankName > FUND_PAYMENT_LIMITS.bankName} />
      </div>
      <div className="mb-3 flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <Label htmlFor="fund-pay-number">{t('fund.payment.accountNumber')}</Label>
          {counter('accountNumber')}
        </div>
        <Input id="fund-pay-number" inputMode="numeric" value={accountNumber} onChange={(event) => setAccountNumber(event.target.value)} aria-invalid={lengths.accountNumber > FUND_PAYMENT_LIMITS.accountNumber} />
      </div>
      <div className="mb-3 flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <Label htmlFor="fund-pay-holder">{t('fund.payment.accountHolder')}</Label>
          {counter('accountHolder')}
        </div>
        <Input id="fund-pay-holder" value={accountHolder} onChange={(event) => setAccountHolder(event.target.value)} aria-invalid={lengths.accountHolder > FUND_PAYMENT_LIMITS.accountHolder} />
      </div>
      <div className="mb-3 flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <Label htmlFor="fund-pay-note">{t('fund.payment.note')}</Label>
          {counter('note')}
        </div>
        <Textarea id="fund-pay-note" rows={3} value={note} onChange={(event) => setNote(event.target.value)} aria-invalid={lengths.note > FUND_PAYMENT_LIMITS.note} />
      </div>

      {errorText !== undefined && (
        <p role="alert" className="mb-2 text-2sm text-text-danger">
          {errorText}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          {t('fund.payment.form.close')}
        </Button>
        <Button type="submit" size="sm" disabled={tooLong || isSaving}>
          {t('fund.payment.form.save')}
        </Button>
      </div>
    </form>
  );
}
