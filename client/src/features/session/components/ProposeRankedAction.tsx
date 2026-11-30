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
}

/**
 * CLIENT-SESSION-54: the trophy of a NORMAL game's row: a player named in the game proposes it as a ranked game. It opens the
 * propose dialog (players read-only, the score editable). A game whose sides have different sizes can never be ranked, so it
 * gets a disabled crossed trophy that says why instead. Everyone else (not named, cannot edit) sees no trophy.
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
}: ProposeRankedActionProps) {
  const t = useOverridableText('session', i18nOverridePrefix);
  const [open, setOpen] = useState(false);
  const mayPropose =
    canEdit && currentUserId !== undefined && namedPlayers(record, schema).includes(currentUserId);
  const read = readTeams(record.data, schema);
  const sizesDiffer = read !== null && read.teams[0].players.length !== read.teams[1].players.length;

  return (
    <span className="flex items-center justify-end gap-0.5" data-testid="propose-row-actions">
      {mayPropose && !sizesDiffer && (
        <button
          type="button"
          aria-label={t('result.ranking.proposeButton')}
          title={t('result.ranking.proposeButton')}
          onClick={() => setOpen(true)}
          className="flex size-6 cursor-pointer items-center justify-center rounded-md text-text-secondary hover:bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
        >
          <IconTrophy className="size-3.5" aria-hidden="true" />
        </button>
      )}
      {mayPropose && sizesDiffer && (
        <button
          type="button"
          disabled
          aria-label={t('result.ranking.sizesDiffer')}
          title={t('result.ranking.sizesDiffer')}
          className={cn('flex size-6 items-center justify-center rounded-md text-text-muted')}
        >
          <IconTrophyOff className="size-3.5" aria-hidden="true" />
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
        />
      )}
    </span>
  );
}
