import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';

interface SettingsUnsavedChangesDialogProps {
  isOpen: boolean;
  onCancel: () => void;
  onDiscard: () => void;
  /** CLIENT-SESSION-62: stay on the tab and go to the first part with unsaved changes (it opens and its box blinks). */
  onCheck: () => void;
  /** CLIENT-SESSION-43: the only unsaved thing is a season form (on the Statistics tab): the body speaks of the season, not of the settings. */
  subject?: 'settings' | 'season';
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * Confirms leaving the Settings tab with unsaved changes (GRP-2) — triggered by a tab/group switch, or an in-app navigation blocked by
 * `useSettingsUnsavedGuard`'s `useBlocker`. CLIENT-SESSION-62 (owner, 2026-12-01): the Settings tab has several Save buttons now (Permission, Statistics,
 * each Ranking), so the dialog no longer saves for the user: **Discard** leaves and drops the changes, **Check unsaved changes** stays and shows
 * the first part with unsaved changes. Does NOT cover the browser close/refresh case — that can only ever show the browser's own generic native prompt.
 */
export function SettingsUnsavedChangesDialog({ isOpen, onCancel, onDiscard, onCheck, subject = 'settings', i18nOverridePrefix }: SettingsUnsavedChangesDialogProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="p-4">
        <DialogHeader title={t('unsaved.title')} className="mb-3" onCloseClick={onCancel} />
        <p className="mb-3 text-2sm text-text-secondary">{t(subject === 'season' ? 'unsaved.bodySeason' : 'unsaved.body')}</p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onDiscard}>
            {t('unsaved.discard')}
          </Button>
          <Button variant="primary" size="sm" onClick={onCheck}>
            {t('unsaved.check')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
