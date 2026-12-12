import { IconFilter } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyHint } from '@/shared/components/EmptyHint';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/shared/ui/collapsible';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { useFundTasks } from '../hooks';
import {
  FUND_TASK_STATUSES,
  type FundTask,
  type FundTaskActionName,
  type FundTaskSide,
  type FundTaskStatus,
} from '../types';
import { FundTaskRow } from './FundTaskRow';

interface FundTasksSectionProps {
  groupId: number;
  side: FundTaskSide;
  /** "Your tasks" or "Your requests". */
  title: string;
  /** The empty line of the section. */
  emptyText: string;
  onAction: (task: FundTask, action: FundTaskActionName) => void;
  i18nOverridePrefix?: string;
}

const DEFAULT_STATUSES: FundTaskStatus[] = ['OPEN', 'DONE', 'DECLINED'];

/**
 * CLIENT-GROUP-FUND-2: a collapsible list of the caller's own tasks on one side (assignee = "Your tasks", author = "Your requests"), newest first,
 * with a status filter (open and done by default) and "Load more". Reads its own page of tasks; the actions on a row are the caller's.
 */
export function FundTasksSection({
  groupId,
  side,
  title,
  emptyText,
  onAction,
  i18nOverridePrefix,
}: FundTasksSectionProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const { t: tEnums } = useTranslation('enums');
  const [statuses, setStatuses] = useState<FundTaskStatus[]>(DEFAULT_STATUSES);
  const [open, setOpen] = useState(true);
  const query = useFundTasks(groupId, side, statuses, open);
  const tasks = query.data?.pages.flatMap((page) => page.content) ?? [];

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="flex flex-col gap-2"
      data-testid={`fund-section-${side}`}
    >
      <div className="flex items-center justify-between gap-2">
        <CollapsibleTrigger className="flex-1 text-left text-sm font-semibold text-text-primary">
          {title}
        </CollapsibleTrigger>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={t('fund.filter.label', { section: title })}
            className="flex cursor-pointer items-center gap-1 rounded-md border-hairline border-border px-2 py-1 text-2xs font-medium text-text-secondary hover:bg-surface-1 focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none"
          >
            <IconFilter className="size-3.5" aria-hidden="true" />
            {t('fund.filter.button', { count: statuses.length })}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {FUND_TASK_STATUSES.map((status) => (
              <DropdownMenuCheckboxItem
                key={status}
                checked={statuses.includes(status)}
                onCheckedChange={(checked) =>
                  setStatuses(
                    FUND_TASK_STATUSES.filter((s) =>
                      s === status ? checked === true : statuses.includes(s),
                    ),
                  )
                }
                onSelect={(event) => event.preventDefault()}
              >
                {tEnums(`fundTaskStatus.${status}`)}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <CollapsibleContent>
        {statuses.length === 0 && <EmptyHint>{t('fund.filter.none')}</EmptyHint>}
        {statuses.length > 0 && query.isLoading && (
          <p className="text-2sm text-text-muted">{t('fund.loading')}</p>
        )}
        {statuses.length > 0 && query.isError && (
          <div className="flex flex-col items-start gap-1.5">
            <p role="alert" className="text-2sm text-text-danger">
              {t('fund.tasksLoadError')}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>
              {t('members.retry')}
            </Button>
          </div>
        )}
        {statuses.length > 0 && query.isSuccess && tasks.length === 0 && (
          <EmptyHint>{emptyText}</EmptyHint>
        )}
        {tasks.length > 0 && (
          <ul className="flex flex-col gap-2">
            {tasks.map((task) => (
              <FundTaskRow
                key={task.id}
                task={task}
                side={side}
                onAction={onAction}
                i18nOverridePrefix={i18nOverridePrefix}
              />
            ))}
          </ul>
        )}
        {query.hasNextPage && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-2"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {t('fund.loadMore')}
          </Button>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
