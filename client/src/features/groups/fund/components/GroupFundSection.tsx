import { useState } from 'react';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { ToggleFieldRow } from '../../components/ToggleFieldRow';
import { ChoiceDialog } from '../../sessionConfig/components/ChoiceDialog';
import { cleanDigits, groupDigits } from '../openingBalance';
import { MAX_OPENING_BALANCE } from '../types';
import type { GroupFundSettingData } from '../useGroupFundSetting';
import { TreasurerPicker } from './TreasurerPicker';

interface GroupFundSectionProps {
  /** The owner or an admin change the fund's settings; a member only reads them. */
  canEdit: boolean;
  data: GroupFundSettingData;
  currentUserId: string | null;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-FUND-1: the body of the group settings' "Group fund" section. Three shapes:
 * - **a reader who cannot edit** (a plain member, only while the fund is on): the switch as text and the Treasurer's name;
 * - **never set up** (owner or admin): the Treasurer picker (required) and the opening balance (optional, a "₫" suffix), then "Turn on the fund";
 * - **set up** (owner or admin): the On/Off switch (a confirmation when turning off, none when turning back on: the Treasurer and the balance
 *   are kept) and "Change Treasurer", which picks a member and then asks a confirmation that says the tasks move to them.
 * Each action saves at once; this is not part of the settings tab's draft/Save/unsaved-changes guard. Presentational: it owns only the form
 * drafts and which dialog is open.
 */
export function GroupFundSection({ canEdit, data, currentUserId, i18nOverridePrefix }: GroupFundSectionProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const { fund } = data;

  const [pickedTreasurer, setPickedTreasurer] = useState<string | null>(null);
  const [balanceDigits, setBalanceDigits] = useState('');
  const [isOffConfirmOpen, setIsOffConfirmOpen] = useState(false);
  // The Treasurer change is two steps: choose a member, then confirm. One dialog at a time.
  const [changeStep, setChangeStep] = useState<'pick' | 'confirm' | null>(null);
  const [changeTarget, setChangeTarget] = useState<string | null>(null);

  if (data.isLoading) return <p className="text-2sm text-text-muted">{t('settings.loading')}</p>;
  if (data.isError || fund === undefined) {
    return (
      <div className="flex flex-col items-start gap-1.5">
        <p role="alert" className="text-2sm text-text-danger">
          {t('settings.loadError')}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={data.onRetry}>
          {t('members.retry')}
        </Button>
      </div>
    );
  }

  if (!canEdit) {
    return (
      <div className="flex flex-col gap-2">
        <ToggleFieldRow label={t('settings.fund.label')} description={t('settings.fund.desc')} value={fund.enabled} canEdit={false} onChange={() => undefined} t={t} />
        {fund.enabled && fund.treasurerName !== null && (
          <p className="text-2sm text-text-secondary">{t('settings.fund.treasurerIs', { name: fund.treasurerName })}</p>
        )}
      </div>
    );
  }

  const balance = balanceDigits === '' ? undefined : Number(balanceDigits);
  const isBalanceTooBig = balance !== undefined && balance > MAX_OPENING_BALANCE;
  const canTurnOn = pickedTreasurer !== null && !isBalanceTooBig && !data.isSaving;

  const pickerProps = {
    members: data.members,
    isLoading: data.isMembersLoading,
    isError: data.isMembersError,
    onRetry: data.onRetryMembers,
    currentUserId,
    i18nOverridePrefix,
  };

  const closeChange = () => {
    setChangeStep(null);
    setChangeTarget(null);
    data.resetChange();
  };
  const targetName = data.members.find((member) => member.userId === changeTarget)?.userFullName ?? '';
  const switchError = data.switchFailed ? (
    <p role="alert" className="text-2xs text-text-danger">
      {data.switchErrorText ?? t('settings.fund.error')}
    </p>
  ) : null;

  if (!fund.setUp) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-2xs text-text-muted">{t('settings.fund.firstHint')}</p>
        <div className="flex flex-col gap-1.5">
          <Label>{t('settings.fund.chooseTreasurer')}</Label>
          <p className="text-2xs text-text-muted">{t('settings.fund.treasurerHint')}</p>
          <TreasurerPicker {...pickerProps} selectedId={pickedTreasurer} onSelect={setPickedTreasurer} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="group-fund-opening-balance">{t('settings.fund.openingBalance')}</Label>
          <div className="relative max-w-56">
            <Input
              id="group-fund-opening-balance"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={groupDigits(balanceDigits)}
              onChange={(event) => setBalanceDigits(cleanDigits(event.target.value))}
              aria-invalid={isBalanceTooBig}
              aria-describedby="group-fund-opening-balance-hint"
              className="pr-7"
            />
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-text-muted">
              ₫
            </span>
          </div>
          <p id="group-fund-opening-balance-hint" className={isBalanceTooBig ? 'text-2xs text-text-danger' : 'text-2xs text-text-muted'}>
            {isBalanceTooBig ? t('settings.fund.openingBalanceTooBig') : t('settings.fund.openingBalanceHint')}
          </p>
        </div>
        <div>
          <Button
            type="button"
            size="sm"
            disabled={!canTurnOn}
            onClick={() => pickedTreasurer !== null && data.onEnableFirstTime(pickedTreasurer, balance)}
          >
            {t('settings.fund.turnOn')}
          </Button>
        </div>
        {switchError}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <ToggleFieldRow
        label={t('settings.fund.label')}
        description={t('settings.fund.desc')}
        value={fund.enabled}
        canEdit
        onChange={(next) => (next ? data.onSetEnabled(true) : setIsOffConfirmOpen(true))}
        t={t}
      />
      {switchError}

      <div className="border-hairline-t flex items-center justify-between gap-3 border-border pt-3.5">
        <div className="min-w-0">
          <div className="text-2sm font-medium text-text-primary">{t('settings.fund.treasurer')}</div>
          <div className="truncate text-2xs text-text-muted">{fund.treasurerName ?? ''}</div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            data.resetChange();
            setChangeStep('pick');
          }}
        >
          {t('settings.fund.changeTreasurer')}
        </Button>
      </div>

      <ChoiceDialog
        isOpen={isOffConfirmOpen}
        title={t('settings.fund.offDialog.title')}
        body={t('settings.fund.offDialog.body')}
        choices={[
          { key: 'back', label: t('settings.fund.cancel'), variant: 'outline', onSelect: () => setIsOffConfirmOpen(false) },
          {
            key: 'confirm',
            label: t('settings.fund.offDialog.confirm'),
            variant: 'primary',
            disabled: data.isSaving,
            onSelect: () => data.onSetEnabled(false, () => setIsOffConfirmOpen(false)),
          },
        ]}
        errorText={data.switchFailed ? (data.switchErrorText ?? t('settings.fund.error')) : undefined}
        onClose={() => setIsOffConfirmOpen(false)}
      />

      <Dialog open={changeStep === 'pick'} onOpenChange={(open) => !open && closeChange()}>
        <DialogContent centered className="p-4">
          <DialogHeader title={t('settings.fund.changeDialog.title')} className="mb-3" />
          <p className="mb-2 text-2sm text-text-secondary">{t('settings.fund.changeDialog.current', { name: fund.treasurerName ?? '' })}</p>
          <TreasurerPicker {...pickerProps} selectedId={changeTarget} excludeId={fund.treasurerId} onSelect={setChangeTarget} />
          <div className="mt-3 flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={closeChange}>
              {t('settings.fund.cancel')}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={changeTarget === null}
              onClick={() => setChangeStep('confirm')}
            >
              {t('settings.fund.changeDialog.continue')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ChoiceDialog
        isOpen={changeStep === 'confirm'}
        title={t('settings.fund.confirmChange.title', { name: targetName })}
        body={t('settings.fund.confirmChange.body', { old: fund.treasurerName ?? '', name: targetName })}
        choices={[
          { key: 'back', label: t('settings.fund.cancel'), variant: 'outline', onSelect: () => setChangeStep('pick') },
          {
            key: 'confirm',
            label: t('settings.fund.confirmChange.confirm'),
            variant: 'primary',
            disabled: data.isChangingTreasurer || changeTarget === null,
            onSelect: () => changeTarget !== null && data.onChangeTreasurer(changeTarget, closeChange),
          },
        ]}
        errorText={data.changeFailed ? (data.changeErrorText ?? t('settings.fund.error')) : undefined}
        onClose={() => setChangeStep('pick')}
      />
    </div>
  );
}
