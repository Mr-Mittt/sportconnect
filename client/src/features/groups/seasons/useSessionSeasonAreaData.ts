import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import type { Group } from '@/features/feed/types';
import { isGroupManager } from '@/shared/lib/groupRole';
import type { SessionStatus } from '@/shared/types/session';
import { isSeasonlessStatus, seasonAreaState, type SessionSeasonAreaData } from './seasonAreaState';
import { seasonErrorText } from './seasonErrors';
import { useFittingSeasons, useUpdateSeasonLinks } from './seasonHooks';
import type { FittingSeason } from './types';

/**
 * CLIENT-SESSION-67: the data of the season area of a group session's detail, called by `useSessionDetailModalData` (the modal itself stays presentational).
 * Reads the season the session fits (any member of the group may), who the viewer is in the group (from the groups already loaded: an owner or admin changes
 * it, a member only sees it), and does the calls: Add and Re-add at once, Remove after the confirmation the area shows. `null` for a standalone session, while
 * the viewer's groups load, and for someone who is not in the group: the modal then shows no season area.
 */
export function useSessionSeasonAreaData(
  session: { id: number; groupId: number | null; status: SessionStatus } | undefined,
  groups: readonly Pick<Group, 'id' | 'currentUserRole'>[],
  enabled: boolean,
): SessionSeasonAreaData | null {
  const { t } = useTranslation('statistics');
  const locale = useLocaleStore((state) => state.locale);
  const groupId = session?.groupId ?? null;
  const group = groupId === null ? undefined : groups.find((candidate) => candidate.id === groupId);
  const isManager = isGroupManager(group?.currentUserRole);
  const status = session?.status ?? 'SCHEDULED';
  const fittingQuery = useFittingSeasons(
    session?.id,
    enabled && group !== undefined && !isSeasonlessStatus(status),
  );
  const update = useUpdateSeasonLinks(groupId ?? -1);
  const [removing, setRemoving] = useState<FittingSeason | null>(null);

  if (session === undefined || groupId === null || group === undefined) return null;

  const errorText = update.isError
    ? (seasonErrorText(t, update.error, [], locale) ?? t('group.seasons.area.error'))
    : undefined;
  const closeRemove = () => {
    update.reset();
    setRemoving(null);
  };

  return {
    state: seasonAreaState({
      isManager,
      sessionStatus: status,
      fitting: fittingQuery.data,
      isLoading: fittingQuery.isLoading,
      isError: fittingQuery.isError,
    }),
    isPending: update.isPending,
    errorText,
    removing,
    onAction: (action, season) => {
      if (action === 'REMOVE') {
        update.reset();
        setRemoving(season);
        return;
      }
      update.mutate({ seasonId: season.seasonId, payload: { add: [session.id] } });
    },
    onConfirmRemove: () => {
      if (removing === null) return;
      update.mutate(
        { seasonId: removing.seasonId, payload: { remove: [session.id] } },
        { onSuccess: () => setRemoving(null) },
      );
    },
    onCancelRemove: closeRemove,
  };
}
