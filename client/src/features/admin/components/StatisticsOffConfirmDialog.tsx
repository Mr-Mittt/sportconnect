import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';

interface StatisticsOffConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  isSubmitting: boolean;
  sportName: string;
}

/**
 * SPORT-19: asks before the statistics and ranking switch of a sport is turned off. Switching it on
 * is harmless and is saved at once; off hides the sport's statistics and boards from the app and stops
 * counting new sessions, so it gets a confirmation (owner decision, 2026-11-29). The stored numbers are
 * kept and show again when it is switched back on. English-only like every admin screen (CLIENT-I18N-6).
 */
export function StatisticsOffConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  isSubmitting,
  sportName,
}: StatisticsOffConfirmDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="p-4">
        <DialogHeader title="Switch off statistics and ranking?" className="mb-3" />
        <p className="mb-3 text-2sm text-text-secondary">
          Statistics and leaderboards for {sportName} stop showing in the app, and sessions that finish while
          it is off are not counted. The stored numbers are kept and show again when you switch it back on.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={onConfirm} disabled={isSubmitting}>
            {isSubmitting ? 'Switching off…' : 'Switch off'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
