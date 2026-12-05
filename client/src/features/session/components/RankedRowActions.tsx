import { IconAlertTriangle, IconCheck, IconInfoCircle, IconX } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { cn } from '@/shared/lib/utils';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { useVerifyRecord } from '../hooks/useRankingActions';
import { readTeams } from '../recordData';
import type { RecordSchema } from '../recordSchema';
import {
  canConfirmGame,
  isUnscoredRankedGame,
  namedPlayers,
  RANKING_DECLINE_AVAILABLE,
} from '../rankedGame';
import type { PlayerNames } from '../resultDisplay';
import type { SessionRecord } from '../resultTypes';
import { ConfirmRankedDialog } from './ConfirmRankedDialog';

const ICON_BUTTON =
  'flex size-6 cursor-pointer items-center justify-center rounded-md text-text-muted hover:bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent';

interface RankedRowActionsProps {
  i18nOverridePrefix?: string;
  sessionId: number;
  record: SessionRecord;
  schema: RecordSchema;
  names: PlayerNames;
  currentUserId?: string;
  /** `ResultAccess.canConfirm`: a named player may confirm now. */
  canConfirm: boolean;
  /** The trailing copy-id button (or nothing). */
  copy?: ReactNode;
}

/**
 * CLIENT-SESSION-54: the trailing buttons of a RANKED game's row: a green check (confirm) and a red cross (decline) for a
 * named player who has not answered, an info button (the game's state and who confirmed, in a popover right under the
 * button), then the copy-id button. The check and the cross open the centred confirmation dialog. The cross only shows once
 * the server can decline (`RANKING_DECLINE_AVAILABLE`, SESSION-89).
 */
export function RankedRowActions({
  i18nOverridePrefix,
  sessionId,
  record,
  schema,
  names,
  currentUserId,
  canConfirm,
  copy,
}: RankedRowActionsProps) {
  const t = useOverridableText('session', i18nOverridePrefix);
  const verify = useVerifyRecord();
  const [dialogOpen, setDialogOpen] = useState(false);

  const nameOf = (id: string) => names.get(id)?.name ?? t('result.formerPlayer');
  const players = namedPlayers(record, schema);
  const confirmed = new Set(record.ranking?.confirmedBy ?? []);
  const confirmedNames = players.filter((id) => confirmed.has(id)).map(nameOf);
  const waitingNames = players.filter((id) => !confirmed.has(id)).map(nameOf);
  const read = readTeams(record.data, schema);
  const sides: [string[], string[]] =
    read === null
      ? [[], []]
      : [read.teams[0].players.map(nameOf), read.teams[1].players.map(nameOf)];
  const proposer = record.ranking?.requestedBy;
  const proposerName =
    proposer === null || proposer === undefined ? t('result.formerPlayer') : nameOf(proposer);
  const confirmable = canConfirmGame({ record, schema, currentUserId, canConfirm });

  // What a ranked game needs to be counted (CLIENT-SESSION-54): every named player confirmed it, and it has a score.
  const allConfirmed = players.length > 0 && confirmedNames.length === players.length;
  const hasScore = !isUnscoredRankedGame(record, schema);
  const counts = allConfirmed && hasScore;
  const conditions = [
    {
      key: 'confirmed',
      met: allConfirmed,
      label: t('result.ranking.details.allConfirmed', {
        done: confirmedNames.length,
        total: players.length,
      }),
    },
    { key: 'score', met: hasScore, label: t('result.ranking.details.hasScore') },
  ];

  const openDialog = () => {
    verify.reset();
    setDialogOpen(true);
  };

  return (
    <span className="flex items-center justify-end gap-0.5" data-testid="ranked-row-actions">
      {confirmable && (
        <button
          type="button"
          aria-label={t('result.ranking.confirmButton')}
          title={t('result.ranking.confirmButton')}
          onClick={openDialog}
          className={cn(ICON_BUTTON, 'text-text-success hover:bg-bg-success')}
        >
          <IconCheck className="size-3.5" aria-hidden="true" />
        </button>
      )}
      {confirmable && RANKING_DECLINE_AVAILABLE && (
        <button
          type="button"
          aria-label={t('result.ranking.declineButton')}
          title={t('result.ranking.declineButton')}
          onClick={openDialog}
          className={cn(ICON_BUTTON, 'text-text-danger hover:bg-bg-danger')}
        >
          <IconX className="size-3.5" aria-hidden="true" />
        </button>
      )}
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={t('result.ranking.detailsButton')}
            title={t('result.ranking.detailsButton')}
            data-warning={!counts}
            className={cn(ICON_BUTTON, counts ? 'text-text-secondary' : 'text-amber-800')}
          >
            {counts ? (
              <IconInfoCircle className="size-3.5" aria-hidden="true" />
            ) : (
              <IconAlertTriangle className="size-3.5" aria-hidden="true" />
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={4}
          className="w-72 max-w-[calc(100vw-1.5rem)] rounded-lg border-hairline border-border bg-surface-2 p-3 text-2xs shadow-lg"
          data-testid="ranked-details"
        >
          <h4 className="mb-1.5 flex items-center gap-1.5 text-2sm font-semibold text-text-primary">
            {t('result.ranking.details.title')}
          </h4>
          {/* What a ranked game needs to be counted: a green check when met, a warning when not. */}
          <ul className="flex flex-col gap-1" data-testid="ranked-conditions">
            {conditions.map((condition) => (
              <li
                key={condition.key}
                data-met={condition.met}
                className="flex items-center gap-1.5 text-text-secondary"
              >
                {condition.met ? (
                  <IconCheck className="size-3.5 shrink-0 text-text-success" aria-hidden="true" />
                ) : (
                  <IconAlertTriangle
                    className="size-3.5 shrink-0 text-amber-800"
                    aria-hidden="true"
                  />
                )}
                <span>{condition.label}</span>
              </li>
            ))}
          </ul>
          <ul
            className="mt-2 flex flex-col gap-1.5 border-t-hairline border-border pt-2"
            data-testid="ranked-players"
          >
            {players.map((id) => (
              <li key={id} className="flex items-center gap-2">
                <span
                  className={cn(
                    'truncate',
                    id === currentUserId && 'font-semibold text-text-accent',
                  )}
                >
                  {nameOf(id)}
                </span>
                <span
                  className={cn(
                    'ml-auto flex shrink-0 items-center gap-0.5 text-2xs',
                    confirmed.has(id) ? 'text-text-success' : 'text-amber-800',
                  )}
                >
                  {confirmed.has(id)
                    ? t('result.ranking.confirmedLabel')
                    : t('result.ranking.waitingLabel')}
                </span>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
      {copy}
      <ConfirmRankedDialog
        i18nOverridePrefix={i18nOverridePrefix}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        proposerName={proposerName}
        sides={sides}
        confirmedNames={confirmedNames}
        waitingNames={waitingNames}
        isSaving={verify.isPending}
        errorMessage={
          verify.isError
            ? (getCodedErrorMessage(verify.error) ?? t('result.ranking.confirmError'))
            : null
        }
        onConfirm={() =>
          verify.mutate(
            { sessionId, recordId: record.id },
            { onSuccess: () => setDialogOpen(false) },
          )
        }
      />
    </span>
  );
}
