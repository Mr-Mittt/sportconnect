import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/app/authStore';
import { usePlaceName } from '@/shared/hooks/usePlaceName';
import { useSportCatalog } from '@/shared/hooks/useSportCatalog';
import { useRailLeaderboardData } from '../useRailLeaderboardData';
import { RailLeaderboardCard } from './RailLeaderboardCard';
import { WiderBoardsModal } from './WiderBoardsModal';

interface RailLeaderboardProps {
  /** The group the page is inside (the Groups page with a group selected): its board is shown. */
  groupId?: number;
  /** The group's name, for the card's subtitle. */
  groupName?: string;
  /** The page's sport; on a page with no sport pill, the caller's first held sport. `undefined`: the caller holds none. */
  sportId?: number;
  /** Where "See all" goes for a **group** card: the group's Statistics tab, Leaderboard pill. */
  onOpenGroupBoard?: () => void;
}

/**
 * CLIENT-SESSION-71: the right rail's leaderboard card of Home Feed, Groups, Friends and Profile, replacing Trending hashtags and Group broadcasts.
 * The group's board inside a group, else the sport's board for my region (my country when I have no region). "See all" opens the group's board
 * (`onOpenGroupBoard`) or, for a place board, the wider boards in a modal on the same page.
 */
export function RailLeaderboard({
  groupId,
  groupName,
  sportId,
  onOpenGroupBoard,
}: RailLeaderboardProps) {
  const { t } = useTranslation('statistics');
  const meId = useAuthStore((state) => state.user?.id);
  const data = useRailLeaderboardData({ groupId, sportId });
  const catalog = useSportCatalog();
  const [isWideOpen, setIsWideOpen] = useState(false);
  const isGroup = data.scope?.type === 'group';
  const placeName = usePlaceName(
    isGroup ? null : data.place.countryId,
    data.scope?.type === 'region' ? data.place.regionId : null,
  );
  const sportName = catalog.data.find((sport) => sport.id === sportId)?.name;

  const subtitle = isGroup
    ? t('rail.groupBoard', { name: groupName ?? '' })
    : [
        sportName,
        placeName,
        t(data.scope?.type === 'region' ? 'rail.regionBoard' : 'rail.countryBoard'),
      ]
        .filter((part): part is string => part !== undefined && part !== '')
        .join(' · ');

  const onSeeAll = isGroup
    ? onOpenGroupBoard
    : sportId === undefined
      ? undefined
      : () => setIsWideOpen(true);

  return (
    <>
      <RailLeaderboardCard
        status={data.status}
        subtitle={data.status === 'noSport' ? '' : subtitle}
        rows={data.rows}
        pinned={data.pinned}
        isMine={data.isMine}
        meId={meId}
        error={data.error}
        onRetry={data.retry}
        onSeeAll={onSeeAll}
      />
      {!isGroup && (
        <WiderBoardsModal
          isOpen={isWideOpen}
          onClose={() => setIsWideOpen(false)}
          sportId={sportId}
        />
      )}
    </>
  );
}
