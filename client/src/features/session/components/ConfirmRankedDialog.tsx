import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/shared/ui/dialog';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { RANKING_DECLINE_AVAILABLE } from '../rankedGame';

interface ConfirmRankedDialogProps {
  i18nOverridePrefix?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Who prepared or proposed the game. */
  proposerName: string;
  /** The two sides' player names, first side first. */
  sides: [string[], string[]];
  confirmedNames: string[];
  /** The named players who have not confirmed (declines do not exist on the server yet: they are "still thinking"). */
  waitingNames: string[];
  isSaving: boolean;
  /** A refusal from the server, already localized. */
  errorMessage: string | null;
  onConfirm: () => void;
  onDecline?: () => void;
}

/**
 * CLIENT-SESSION-54: the centred confirmation a player gets from the green check (or the red cross) of a ranked game's
 * row: who proposes it, the players, who confirmed, who is still thinking, and Wait / Let's go / Next time, bro. Wait closes
 * it, Let's go confirms, Next time, bro declines (not rendered until the server can decline: `RANKING_DECLINE_AVAILABLE`).
 */
export function ConfirmRankedDialog({
  i18nOverridePrefix,
  open,
  onOpenChange,
  proposerName,
  sides,
  confirmedNames,
  waitingNames,
  isSaving,
  errorMessage,
  onConfirm,
  onDecline,
}: ConfirmRankedDialogProps) {
  const t = useOverridableText('session', i18nOverridePrefix);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent centered className="max-w-[22.5rem] p-4 text-center" aria-describedby={undefined}>
        <DialogTitle className="mb-2 text-2sm font-semibold">
          {t('result.ranking.dialog.summary', { name: proposerName })}
        </DialogTitle>
        <p className="mb-3 text-2sm font-semibold text-text-primary" data-testid="ranked-dialog-players">
          {sides[0].join(' ')} <span className="text-2xs font-normal text-text-muted">{t('result.ranking.dialog.versus')}</span>{' '}
          {sides[1].join(' ')}
        </p>
        <div className="mb-2 flex flex-col items-center gap-0.5 text-2xs text-text-secondary">
          <span className="font-semibold text-text-primary">{t('result.ranking.dialog.confirmed')}</span>
          <span data-testid="ranked-dialog-confirmed">{confirmedNames.join(', ')}</span>
        </div>
        <div className="mb-3 flex flex-col items-center gap-0.5 text-2xs text-text-secondary">
          <span className="font-semibold text-text-primary">{t('result.ranking.dialog.thinking')}</span>
          <span data-testid="ranked-dialog-waiting">{waitingNames.join(', ')}</span>
        </div>
        {errorMessage !== null && (
          <p role="alert" className="mb-2 text-2xs text-text-danger">
            {errorMessage}
          </p>
        )}
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={isSaving}>
            {t('result.ranking.dialog.wait')}
          </Button>
          <Button variant="primary" size="sm" onClick={onConfirm} disabled={isSaving}>
            {isSaving ? t('result.ranking.dialog.saving') : t('result.ranking.dialog.letsGo')}
          </Button>
          {RANKING_DECLINE_AVAILABLE && onDecline !== undefined && (
            <Button variant="outline" size="sm" onClick={onDecline} disabled={isSaving} className="text-text-danger">
              {t('result.ranking.dialog.decline')}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
