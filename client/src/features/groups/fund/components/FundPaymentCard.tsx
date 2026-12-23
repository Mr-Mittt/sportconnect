import { IconCopy, IconPhoto, IconQrcode } from '@tabler/icons-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { formatFullDateTime } from '@/shared/lib/timestamp';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';
import type { GroupFundPaymentInfo } from '../types';

interface FundPaymentCardProps {
  /** `null` when nothing is set. */
  info: GroupFundPaymentInfo | null;
  /** The caller is the fund's Treasurer: the only one who edits. */
  isTreasurer: boolean;
  /** The current Treasurer's id, to tell whether the person who set the details still is the Treasurer. */
  treasurerId: string | null;
  onEdit: () => void;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-FUND-6: the group fund's payment details, as a member reads them: the bank QR picture (tap to enlarge), the bank, the account
 * number with a Copy button, the holder and the note, then who set them and when. The details stay when the Treasurer changes, so when the
 * person who set them is **not** the current Treasurer a warning says to check them first. Nothing set: a member sees nothing at all (no empty
 * card), the Treasurer sees a prompt. Everything is plain text: a note is never a link or markup. Presentational: the tab owns the edit dialog.
 */
export function FundPaymentCard({ info, isTreasurer, treasurerId, onEdit, i18nOverridePrefix }: FundPaymentCardProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrBroken, setQrBroken] = useState(false);

  if (info === null && !isTreasurer) return null;

  if (info === null) {
    return (
      <section aria-labelledby="fund-payment-title" className="border-hairline flex flex-col items-start gap-2 rounded-xl border-border bg-surface-1 p-3.5">
        <h3 id="fund-payment-title" className="text-sm font-semibold text-text-primary">
          {t('fund.payment.title')}
        </h3>
        <p className="text-2sm text-text-secondary">{t('fund.payment.promptTreasurer')}</p>
        <Button type="button" size="sm" onClick={onEdit}>
          {t('fund.payment.add')}
        </Button>
      </section>
    );
  }

  const copy = async () => {
    if (info.accountNumber === null) return;
    try {
      await navigator.clipboard.writeText(info.accountNumber);
      toast.success(t('fund.payment.copied'));
    } catch {
      toast.error(t('fund.payment.copyFailed'));
    }
  };
  const staleSetter = info.updatedById !== null && info.updatedById !== treasurerId;
  const when = info.updatedAt === null ? null : formatFullDateTime(info.updatedAt);

  return (
    <section aria-labelledby="fund-payment-title" className="border-hairline flex flex-col gap-3 rounded-xl border-border bg-surface-1 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <h3 id="fund-payment-title" className="text-sm font-semibold text-text-primary">
          {t('fund.payment.title')}
        </h3>
        {isTreasurer && (
          <Button type="button" variant="outline" size="sm" onClick={onEdit}>
            {t('fund.payment.edit')}
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-start gap-4">
        {info.qrUrl !== null && (
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            aria-label={t('fund.payment.qrOpen')}
            className="focus-visible:ring-border-accent size-36 shrink-0 overflow-hidden rounded-lg border-hairline border-border bg-surface-2 focus-visible:ring-2 focus-visible:outline-none"
          >
            {qrBroken ? (
              <span className="flex size-full flex-col items-center justify-center gap-1 p-2 text-center text-2xs text-text-muted">
                <IconPhoto size={20} aria-hidden="true" />
                {t('fund.payment.qrBroken')}
              </span>
            ) : (
              <img src={info.qrUrl} alt={t('fund.payment.qrAlt')} onError={() => setQrBroken(true)} className="size-full object-contain" />
            )}
          </button>
        )}
        <dl className="grid min-w-0 flex-1 grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-2sm">
          {info.bankName !== null && <Row label={t('fund.payment.bankName')}>{info.bankName}</Row>}
          {info.accountNumber !== null && (
            <Row label={t('fund.payment.accountNumber')}>
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium break-all text-text-primary">{info.accountNumber}</span>
                <Button type="button" variant="outline" size="sm" onClick={copy} aria-label={t('fund.payment.copyLabel')}>
                  <IconCopy size={14} aria-hidden="true" />
                  {t('fund.payment.copy')}
                </Button>
              </span>
            </Row>
          )}
          {info.accountHolder !== null && <Row label={t('fund.payment.accountHolder')}>{info.accountHolder}</Row>}
          {info.note !== null && <Row label={t('fund.payment.note')}><span className="whitespace-pre-wrap">{info.note}</span></Row>}
        </dl>
      </div>
      {info.updatedByName !== null && when !== null && (
        <p className="text-2xs text-text-muted">{t('fund.payment.setBy', { name: info.updatedByName, date: when })}</p>
      )}
      {staleSetter && (
        <p role="note" className="text-2sm text-text-warning">
          {t('fund.payment.previousTreasurer', { name: info.updatedByName ?? t('fund.payment.someone') })}
        </p>
      )}
      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent centered className="p-4">
          <DialogHeader title={t('fund.payment.qrTitle')} className="mb-3" />
          {info.qrUrl !== null && !qrBroken ? (
            <img src={info.qrUrl} alt={t('fund.payment.qrAlt')} className="mx-auto max-h-[70vh] w-full object-contain" />
          ) : (
            <p className="flex items-center justify-center gap-2 text-2sm text-text-muted">
              <IconQrcode size={20} aria-hidden="true" />
              {t('fund.payment.qrBroken')}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-text-muted">{label}</dt>
      <dd className="min-w-0 text-text-primary">{children}</dd>
    </>
  );
}
