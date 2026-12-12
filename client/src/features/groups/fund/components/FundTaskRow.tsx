import { IconBan, IconBell, IconCheck, IconPencil, IconX } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { RowActionsMenu } from '@/features/session/components/RowActionsMenu';
import type { RowAction } from '@/features/session/components/rowActions';
import { formatVnd } from '@/shared/lib/currency';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { cn } from '@/shared/lib/utils';
import { actCopyKey, inlineActions, lastResponse, menuActions, waitingForVerifier } from '../taskView';
import type { FundTask, FundTaskActionName, FundTaskSide } from '../types';

interface FundTaskRowProps {
  task: FundTask;
  /** Which list the row is in: decides which person is named ("from" the author, or "to" the assignee). */
  side: FundTaskSide;
  /** The caller picked an action (a step, or `EDIT`); the owner of the row's list opens the confirmation or the form. */
  onAction: (task: FundTask, action: FundTaskActionName) => void;
  i18nOverridePrefix?: string;
}

const MENU_ICON: Record<FundTaskActionName, typeof IconCheck> = {
  EDIT: IconPencil,
  CANCEL: IconBan,
  REMIND: IconBell,
  VERIFY: IconCheck,
  DONE: IconCheck,
  DECLINE: IconX,
  REJECT: IconX,
};

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { timeZone: 'Asia/Ho_Chi_Minh' });
}

/**
 * CLIENT-GROUP-FUND-2: one task of "Your tasks" or "Your requests": kind, amount (money in green with a plus, money out red with a minus), the other
 * person, the message, the deadline and the status; then, while the task waits for the caller, the other party's last response with the green check
 * and the red cross; edit, cancel, remind (and a direct verify) sit in the three-dot menu. What the caller may do is the server's `actions` list.
 */
export function FundTaskRow({ task, side, onAction, i18nOverridePrefix }: FundTaskRowProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const { t: tEnums } = useTranslation('enums');
  const inline = inlineActions(task);
  const response = lastResponse(task);
  const waitingFor = waitingForVerifier(task);
  const moneyIn = task.kind !== 'OUT';
  const other = side === 'assignee' ? task.authorName : task.assigneeName;

  const menu: RowAction[] = menuActions(task).map((action) => {
    const Icon = MENU_ICON[action];
    return {
      key: action,
      label: t(`fund.menu.${action}`),
      icon: <Icon className="size-3.5" aria-hidden="true" />,
      onSelect: () => onAction(task, action),
      opensOverlay: action !== 'REMIND',
      tone: action === 'CANCEL' ? 'danger' : 'default',
    };
  });

  const iconButton = (action: FundTaskActionName, tone: 'success' | 'danger') => {
    const hint = t(`fund.act.${actCopyKey(task, action)}.hint`);
    const Icon = tone === 'success' ? IconCheck : IconX;
    return (
      <button
        type="button"
        aria-label={hint}
        title={hint}
        onClick={() => onAction(task, action)}
        className={cn(
          'flex size-7 cursor-pointer items-center justify-center rounded-md border-hairline border-border hover:bg-surface-1 focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none',
          tone === 'success' ? 'text-success' : 'text-danger',
        )}
      >
        <Icon className="size-4" aria-hidden="true" />
      </button>
    );
  };

  return (
    <li
      className="border-hairline flex flex-col gap-1 rounded-xl border-border bg-surface-1 p-3"
      data-testid="fund-task-row"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-2 text-2sm">
            <span className="font-medium text-text-primary">
              {tEnums(`fundTaskKind.${task.kind}`)}
            </span>
            <span className={cn('font-semibold', moneyIn ? 'text-success' : 'text-danger')}>
              {formatVnd(task.amount)}
            </span>
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-2xs text-text-secondary">
              {tEnums(`fundTaskStatus.${task.status}`)}
            </span>
            {waitingFor !== null && (
              <span className="text-2xs text-text-muted" data-testid="fund-task-waiting">
                {t('fund.waiting', { name: waitingFor })}
              </span>
            )}
          </p>
          <p className="truncate text-2xs text-text-muted">
            {side === 'assignee'
              ? t('fund.row.from', { name: other ?? '' })
              : t('fund.row.to', { name: other ?? '' })}
            {task.deadline !== null &&
              task.status !== 'VERIFIED' &&
              ` · ${t('fund.row.due', { date: formatDay(task.deadline) })}`}
          </p>
          {task.message !== null && task.message !== '' && (
            <p className="text-2xs text-text-secondary">{t('fund.row.note', { text: task.message })}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {inline !== null && (
            <>
              {iconButton(inline.positive, 'success')}
              {iconButton(inline.negative, 'danger')}
            </>
          )}
          <RowActionsMenu actions={menu} data-testid="fund-task-menu" />
        </div>
      </div>
      {response !== null && (
        <p className="text-2xs text-text-secondary" data-testid="fund-task-response">
          {t(`fund.response.${response.key}`, { name: response.name })}
          {response.comment !== null && (
            <span className="text-text-muted"> ({response.comment})</span>
          )}
        </p>
      )}
    </li>
  );
}
