import { IconTrophy, IconTrophyOff } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { readTeams } from '../recordData';
import type { RecordSchema } from '../recordSchema';
import { namedPlayers } from '../rankedGame';
import type { PlayerNames } from '../resultDisplay';
import type { SessionRecord } from '../resultTypes';
import { ProposeRankedDialog } from './ProposeRankedDialog';

interface ProposeRankedActionProps {
  i18nOverridePrefix?: string;
  sessionId: number;
  record: SessionRecord;
  schema: RecordSchema;
  names: PlayerNames;
  locale: 'en' | 'vi';
  currentUserId?: string;
  /** A JOINED participant inside the 24-hour window. */
  canEdit: boolean;
  /** The trailing copy-id button (or nothing). */
  copy?: ReactNode;
  /** The record dialog's row: a text button ("Propose as a ranked game") instead of the icon-only trophy of the Result section's row. */
  labelled?: boolean;
  /** Called with the server's PROPOSED record once the proposal went through (the record dialog moves the row into the ranked group). */
  onProposed?: (record: SessionRecord) => void;
}

/**
 * CLIENT-SESSION-54: the trophy of a NORMAL game's row: a player named in the game proposes it as a ranked game. It opens the
 * propose dialog (players read-only, the score editable). A game whose sides have different sizes can never be ranked, so it
 * gets a disabled crossed trophy that says why instead. Everyone else (not named, cannot edit) sees no trophy. The record
 * dialog uses the same action as a text button (`labelled`).
 */
export function ProposeRankedAction({
  i18nOverridePrefix,
  sessionId,
  record,
  schema,
  names,
  locale,
  currentUserId,
  canEdit,
  copy,
  labelled = false,
  onProposed,
}: ProposeRankedActionProps) {
  const t = useOverridableText('session', i18nOverridePrefix);
  const [open, setOpen] = useState(false);
  const mayPropose =
    canEdit && currentUserId !== undefined && namedPlayers(record, schema).includes(currentUserId);
  const read = readTeams(record.data, schema);
  const sizesDiffer =
    read !== null && read.teams[0].players.length !== read.teams[1].players.length;
  const buttonClass = cn(
    'flex cursor-pointer items-center justify-center rounded-md text-text-secondary hover:bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent',
    labelled ? 'h-7 gap-1.5 px-2 text-2xs' : 'size-6',
  );

  return (
    <span
      className={cn('flex items-center gap-0.5', labelled ? 'justify-center' : 'justify-end')}
      data-testid="propose-row-actions"
    >
      {mayPropose && !sizesDiffer && (
        <button
          type="button"
          aria-label={t('result.ranking.proposeButton')}
          title={t('result.ranking.proposeButton')}
          onClick={() => setOpen(true)}
          className={buttonClass}
        >
          <IconTrophy className="size-3.5" aria-hidden="true" />
          {labelled && <span>{t('result.ranking.proposeButton')}</span>}
        </button>
      )}
      {mayPropose && sizesDiffer && (
        <button
          type="button"
          disabled
          aria-label={t('result.ranking.sizesDiffer')}
          title={t('result.ranking.sizesDiffer')}
          className={cn(
            'flex items-center justify-center rounded-md text-text-muted',
            labelled ? 'h-7 gap-1.5 px-2 text-2xs' : 'size-6',
          )}
        >
          <IconTrophyOff className="size-3.5" aria-hidden="true" />
          {labelled && <span>{t('result.ranking.sizesDiffer')}</span>}
        </button>
      )}
      {copy}
      {mayPropose && !sizesDiffer && (
        <ProposeRankedDialog
          i18nOverridePrefix={i18nOverridePrefix}
          open={open}
          onOpenChange={setOpen}
          sessionId={sessionId}
          record={record}
          schema={schema}
          names={names}
          locale={locale}
          onProposed={onProposed}
        />
      )}
    </span>
  );
}
