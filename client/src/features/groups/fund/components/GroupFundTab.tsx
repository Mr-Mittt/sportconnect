import { IconCoin } from '@tabler/icons-react';
import { useState } from 'react';
import type { GroupMember } from '@/features/feed/types';
import { ImageCropDialog } from '@/shared/components/ImageCropDialog';
import { useImageUpload } from '@/shared/hooks/useImageUpload';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { formatVnd } from '@/shared/lib/currency';
import { isGroupManager } from '@/shared/lib/groupRole';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import {
  useCreateFundTask,
  useFundTaskStep,
  useRemoveFundPaymentQr,
  useSetFundPaymentInfo,
  useSetFundPaymentQr,
  useUpdateFundTask,
} from '../hooks';
import { actCopyKey, stepOf } from '../taskView';
import type { FundTask, FundTaskActionName, GroupFundState } from '../types';
import { CreateInflowDialog } from './CreateInflowDialog';
import { FundAmountDialog } from './FundAmountDialog';
import { FundHistoryDialog } from './FundHistoryDialog';
import { FundPaymentCard } from './FundPaymentCard';
import { FundPaymentDialog } from './FundPaymentDialog';
import { FundStepDialog } from './FundStepDialog';
import { FundTasksSection } from './FundTasksSection';

type Creating = 'inflow' | 'outflow' | 'contribution' | 'expense';

interface GroupFundTabProps {
  groupId: number;
  /** Every member of the group (the Members tab's loaded page), for the InFlow's member list. */
  members: GroupMember[];
  isMembersLoading: boolean;
  currentUserId: string | null;
  /** `undefined` while the state loads or when it failed to load. */
  fund: GroupFundState | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  /** `Group.currentUserRole`; decides whether the disabled note offers the way to the setting. */
  currentUserRole: string | null;
  /** Opens the Settings tab on the fund section (the caller asks for the section to open). */
  onOpenSettings: () => void;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-FUND-1: the Fund tab's body: the fund's state and balance. Enabled: the balance, the Treasurer and, for the Treasurer, a note.
 * Disabled (only an owner or admin reaches it, see `isFundTabVisible`): "currently off" and a button to the fund section of the Settings tab.
 * The tasks, the history and the dialogs are CLIENT-GROUP-FUND-2. Presentational: the page owns the data and the navigation.
 */
export function GroupFundTab({
  groupId,
  members,
  isMembersLoading,
  currentUserId,
  fund,
  isLoading,
  isError,
  onRetry,
  currentUserRole,
  onOpenSettings,
  i18nOverridePrefix,
}: GroupFundTabProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const [creating, setCreating] = useState<Creating | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [stepTarget, setStepTarget] = useState<{ task: FundTask; action: FundTaskActionName } | null>(null);
  const [editTarget, setEditTarget] = useState<FundTask | null>(null);
  const create = useCreateFundTask(groupId);
  const step = useFundTaskStep(groupId);
  const update = useUpdateFundTask(groupId);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const setPaymentInfo = useSetFundPaymentInfo(groupId);
  const setPaymentQr = useSetFundPaymentQr(groupId);
  const removePaymentQr = useRemoveFundPaymentQr(groupId);
  const qrUpload = useImageUpload('GROUP_FUND_QR');
  const [qrCropping, setQrCropping] = useState<File | null>(null);

  const closeCreate = () => {
    setCreating(null);
    create.reset();
  };
  const closeStep = () => {
    setStepTarget(null);
    step.reset();
  };
  const closeEdit = () => {
    setEditTarget(null);
    update.reset();
  };
  const closePayment = () => {
    setPaymentOpen(false);
    setPaymentInfo.reset();
    setPaymentQr.reset();
    removePaymentQr.reset();
    qrUpload.reset();
    setQrCropping(null);
  };
  // The picture is applied at once (like the group pictures): upload and confirm, then attach it to the fund.
  const attachQr = (mediaId: string | null) => {
    if (mediaId !== null) setPaymentQr.mutate(mediaId, { onSuccess: () => qrUpload.reset() });
  };
  const paymentQrError = setPaymentQr.isError
    ? (getCodedErrorMessage(setPaymentQr.error) ?? t('fund.payment.form.qrFailed'))
    : removePaymentQr.isError
      ? (getCodedErrorMessage(removePaymentQr.error) ?? t('fund.payment.form.qrFailed'))
      : undefined;
  const paymentDialog = (
    <FundPaymentDialog
      isOpen={paymentOpen}
      info={fund?.paymentInfo ?? null}
      isSaving={setPaymentInfo.isPending}
      errorText={setPaymentInfo.isError ? (getCodedErrorMessage(setPaymentInfo.error) ?? t('fund.payment.form.saveFailed')) : undefined}
      onSave={(payload) => setPaymentInfo.mutate(payload, { onSuccess: closePayment })}
      qr={{
        state: qrUpload.state,
        previewUrl: qrUpload.previewUrl,
        isApplying: setPaymentQr.isPending || removePaymentQr.isPending,
        errorText: paymentQrError,
        onPick: (file) => {
          setPaymentQr.reset();
          removePaymentQr.reset();
          setQrCropping(file); // the Treasurer frames the QR first; the upload starts when the crop is confirmed
        },
        onCancel: qrUpload.cancel,
        onRetry: () => void qrUpload.retry().then(attachQr),
        onRemove: () => {
          setPaymentQr.reset();
          removePaymentQr.mutate();
        },
      }}
      onClose={closePayment}
      i18nOverridePrefix={i18nOverridePrefix}
    />
  );
  const qrCropDialog = (
    <ImageCropDialog
      file={qrCropping}
      kind="qr"
      label={t('fund.payment.form.qr')}
      onCancel={() => setQrCropping(null)}
      onConfirm={(area) => {
        if (qrCropping === null) return;
        const file = qrCropping;
        setQrCropping(null);
        void qrUpload.start(file, area).then(attachQr);
      }}
    />
  );
  const paymentDialogs = (
    <>
      {paymentDialog}
      {qrCropDialog}
    </>
  );
  const onTaskAction = (task: FundTask, action: FundTaskActionName) => {
    if (action === 'EDIT') setEditTarget(task);
    else setStepTarget({ task, action });
  };

  if (isLoading) return <p className="text-2sm text-text-muted">{t('fund.loading')}</p>;
  if (isError || fund === undefined) {
    return (
      <div className="flex flex-col items-start gap-1.5">
        <p role="alert" className="text-2sm text-text-danger">
          {t('fund.loadError')}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          {t('members.retry')}
        </Button>
      </div>
    );
  }

  if (!fund.enabled) {
    return (
      <div className="flex flex-col items-start gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{t('fund.title')}</h2>
        <p className="text-2sm text-text-secondary">{fund.setUp ? t('fund.disabledNote') : t('fund.notSetUpNote')}</p>
        {isGroupManager(currentUserRole) && (
          <Button type="button" variant="outline" size="sm" onClick={onOpenSettings}>
            {t('fund.openSettings')}
          </Button>
        )}
        <FundPaymentCard
          info={fund.paymentInfo ?? null}
          isTreasurer={fund.treasurer}
          treasurerId={fund.treasurerId}
          onEdit={() => setPaymentOpen(true)}
          i18nOverridePrefix={i18nOverridePrefix}
        />
        {paymentDialogs}
      </div>
    );
  }

  const asTreasurer = fund.treasurer;
  const createErrorText = create.isError ? getCodedErrorMessage(create.error) : undefined;
  const stepKey = stepTarget === null ? '' : actCopyKey(stepTarget.task, stepTarget.action);
  const stepAction = stepTarget?.action;

  return (
    <div className="flex flex-col gap-3.5">
      <h2 className="text-sm font-semibold text-text-primary">{t('fund.title')}</h2>
      <div className="border-hairline flex items-center gap-3 rounded-xl border-border bg-surface-1 p-3.5">
        <IconCoin className="size-6 shrink-0 text-text-accent" aria-hidden="true" />
        <p className="min-w-0 flex-1 truncate text-2sm text-text-muted">
          {t('fund.balance')}: <span className="text-lg font-semibold text-text-primary">{formatVnd(fund.balance ?? 0)}</span>
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => setHistoryOpen(true)}>
          {t('fund.history.show')}
        </Button>
      </div>
      <div className="text-2sm text-text-secondary">
        <span className="text-text-muted">{t('fund.treasurer')}: </span>
        <span className="font-medium text-text-primary">{fund.treasurerName ?? '-'}</span>
      </div>
      {asTreasurer && <p className="text-2sm text-text-secondary">{t('fund.youAreTreasurer')}</p>}
      <FundPaymentCard
        info={fund.paymentInfo ?? null}
        isTreasurer={asTreasurer}
        treasurerId={fund.treasurerId}
        onEdit={() => setPaymentOpen(true)}
        i18nOverridePrefix={i18nOverridePrefix}
      />
      <div className="flex flex-wrap gap-2">
        {asTreasurer ? (
          <>
            <Button type="button" size="sm" onClick={() => setCreating('inflow')}>
              {t('fund.buttons.createInflow')}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setCreating('expense')}>
              {t('fund.buttons.recordExpense')}
            </Button>
          </>
        ) : (
          <>
            <Button type="button" size="sm" onClick={() => setCreating('contribution')}>
              {t('fund.buttons.contribute')}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setCreating('outflow')}>
              {t('fund.buttons.request')}
            </Button>
          </>
        )}
      </div>
      <FundTasksSection groupId={groupId} side="assignee" title={t('fund.sections.tasks')} emptyText={t('fund.sections.tasksEmpty')} onAction={onTaskAction} i18nOverridePrefix={i18nOverridePrefix} />
      <FundTasksSection groupId={groupId} side="author" title={t('fund.sections.requests')} emptyText={t('fund.sections.requestsEmpty')} onAction={onTaskAction} i18nOverridePrefix={i18nOverridePrefix} />

      {paymentDialogs}
      <FundHistoryDialog groupId={groupId} isOpen={historyOpen} onClose={() => setHistoryOpen(false)} i18nOverridePrefix={i18nOverridePrefix} />
      <CreateInflowDialog
        isOpen={creating === 'inflow'}
        members={members}
        isMembersLoading={isMembersLoading}
        currentUserId={currentUserId}
        isPending={create.isPending}
        errorText={createErrorText}
        onSubmit={(payload) =>
          create.mutate(
            { type: 'inflows', payload: { ...payload, message: payload.message === '' ? undefined : payload.message } },
            { onSuccess: closeCreate },
          )
        }
        onClose={closeCreate}
        i18nOverridePrefix={i18nOverridePrefix}
      />
      <FundAmountDialog
        isOpen={creating === 'outflow' || creating === 'contribution' || creating === 'expense'}
        title={creating === null || creating === 'inflow' ? '' : t(`fund.${creating}.title`)}
        hint={creating === null || creating === 'inflow' ? undefined : t(`fund.${creating}.hint`)}
        submitLabel={creating === null || creating === 'inflow' ? '' : t(`fund.${creating}.submit`)}
        messageRequired={creating === 'expense'}
        isPending={create.isPending}
        errorText={createErrorText}
        onSubmit={(amount, message) => {
          if (creating === null || creating === 'inflow') return;
          const text = message === '' ? undefined : message;
          create.mutate(
            creating === 'expense' ? { type: 'expense', payload: { amount, message } } : { type: creating, payload: { amount, message: text } },
            { onSuccess: closeCreate },
          );
        }}
        onClose={closeCreate}
        i18nOverridePrefix={i18nOverridePrefix}
      />
      <FundAmountDialog
        isOpen={editTarget !== null}
        title={t('fund.edit.title')}
        hint={t('fund.edit.hint')}
        submitLabel={t('fund.edit.submit')}
        initialAmount={editTarget?.amount}
        initialMessage={editTarget?.message}
        isPending={update.isPending}
        errorText={update.isError ? getCodedErrorMessage(update.error) : undefined}
        onSubmit={(amount, message) => {
          if (editTarget === null) return;
          update.mutate({ taskId: editTarget.id, payload: { amount, message } }, { onSuccess: closeEdit });
        }}
        onClose={closeEdit}
        i18nOverridePrefix={i18nOverridePrefix}
      />
      <FundStepDialog
        isOpen={stepTarget !== null}
        title={stepAction === undefined ? '' : t(`fund.act.${stepKey}.hint`)}
        body={stepAction === undefined ? '' : t(`fund.act.${stepKey}.confirm`)}
        confirmLabel={t('fund.step.confirm')}
        tone={stepAction === 'DECLINE' || stepAction === 'REJECT' || stepAction === 'CANCEL' ? 'danger' : 'primary'}
        withComment={stepAction !== undefined && stepAction !== 'REMIND'}
        isPending={step.isPending}
        errorText={step.isError ? getCodedErrorMessage(step.error) : undefined}
        onConfirm={(comment) => {
          const name = stepAction === undefined ? null : stepOf(stepAction);
          if (stepTarget === null || name === null) return;
          step.mutate({ taskId: stepTarget.task.id, step: name, comment: comment === '' ? undefined : comment }, { onSuccess: closeStep });
        }}
        onClose={closeStep}
        i18nOverridePrefix={i18nOverridePrefix}
      />
    </div>
  );
}
