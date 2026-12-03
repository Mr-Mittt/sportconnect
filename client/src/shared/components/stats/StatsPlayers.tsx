import { useTranslation } from 'react-i18next';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import { initialsFor } from '@/shared/lib/initialsFor';
import type { StatsPlayer } from '@/shared/types/statistics';

interface StatsPlayersProps {
  players: StatsPlayer[];
  /** A small line under the names ("Pair", "Partner"). */
  tag?: string;
  /** The signed-in user's id: that player's name is followed by "(You)" (the members list, CLIENT-SESSION-42). */
  meId?: string;
}

/**
 * CLIENT-SESSION-41: the "who" of a statistics row: one avatar and name, or a pair's two overlapping avatars and "A & B". A player the
 * display lookup does not know (`fullName` null) reads "Former player".
 */
export function StatsPlayers({ players, tag, meId }: StatsPlayersProps) {
  const { t } = useTranslation('statistics');
  const names = players.map((player) => player.fullName ?? t('groups.formerPlayer'));
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="flex shrink-0 items-center">
        {players.map((player, index) => (
          <Avatar
            key={player.id}
            className={
              index === 0
                ? 'size-7 border-2 border-surface-2'
                : '-ml-2 size-7 border-2 border-surface-2'
            }
          >
            {player.avatarUrl !== null && <AvatarImage src={player.avatarUrl} alt="" />}
            <AvatarFallback className="text-2xs" aria-hidden="true">
              {initialsFor(names[index])}
            </AvatarFallback>
          </Avatar>
        ))}
      </span>
      <span className="min-w-0">
        <span
          className="block truncate text-2sm font-medium text-text-primary"
          data-testid="stats-players-name"
        >
          {meId === undefined
            ? names.join(' & ')
            : players.map((player, index) => (
                <span key={player.id}>
                  {index > 0 && ' & '}
                  {names[index]}
                  {player.id.toLowerCase() === meId.toLowerCase() && (
                    <span className="ml-1 font-normal text-text-accent">{t('board.you')}</span>
                  )}
                </span>
              ))}
        </span>
        {tag !== undefined && <span className="block text-2xs text-text-muted">{tag}</span>}
      </span>
    </div>
  );
}
