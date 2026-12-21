import { useTranslation } from 'react-i18next';
import { UserName } from '@/shared/components/UserName';
import { initialsFor } from '@/shared/lib/initialsFor';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import type { StatsPlayer } from '@/shared/types/statistics';

interface BoardPlayersProps {
  players: StatsPlayer[];
  /** The signed-in user's id: that player's name is followed by "(You)". */
  meId?: string;
}

/**
 * CLIENT-SESSION-42 (owner, 2026-12-01): who an entry is, **on one line with the rank**: a player is `avatar name`, a pair is
 * `avatar name - avatar name` (each player keeps their own avatar), the names truncating before anything wraps. A player the display
 * lookup does not know (`fullName` null) reads "Former player".
 */
export function BoardPlayers({ players, meId }: BoardPlayersProps) {
  const { t } = useTranslation('statistics');
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1.5" data-testid="board-players">
      {players.map((player, index) => {
        const name = player.fullName ?? t('groups.formerPlayer');
        return (
          <span key={player.id} className="flex min-w-0 items-center gap-1.5">
            {index > 0 && (
              <span className="shrink-0 text-text-muted" aria-hidden="true">
                -
              </span>
            )}
            <Avatar className="size-6 shrink-0">
              {player.avatarUrl !== null && <AvatarImage src={player.avatarUrl} alt="" />}
              <AvatarFallback className="text-2xs" aria-hidden="true">
                {initialsFor(name)}
              </AvatarFallback>
            </Avatar>
            <span
              className="min-w-0 truncate text-2sm font-medium text-text-primary"
              data-testid="board-player-name"
            >
              <UserName userId={player.fullName === null ? null : player.id} name={name} />
              {meId !== undefined && player.id.toLowerCase() === meId.toLowerCase() && (
                <span className="ml-1 font-normal text-text-accent">{t('board.you')}</span>
              )}
            </span>
          </span>
        );
      })}
    </span>
  );
}
