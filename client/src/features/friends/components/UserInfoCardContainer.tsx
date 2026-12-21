import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/app/authStore';
import { useFriendsPageStore } from '@/app/friendsPageStore';
import { sportProfileForId } from '@/shared/lib/sportProfileFromId';
import type { SportProfile } from '@/shared/types/sport';
import { useAcceptFriendRequest } from '../hooks/useAcceptFriendRequest';
import { useCancelFriendRequest } from '../hooks/useCancelFriendRequest';
import { useDeclineFriendRequest } from '../hooks/useDeclineFriendRequest';
import { useSendFriendRequest } from '../hooks/useSendFriendRequest';
import { useUserRelationship } from '../hooks/useUserRelationship';
import { useUserInfo } from '../useUserInfo';
import { UserInfoCard } from './UserInfoCard';

interface UserInfoCardContainerProps {
  userId: string;
  /** The name the trigger showed. */
  name: string;
  /** Closes the popover that holds the card (Chat navigates away). */
  onClose: () => void;
}

/**
 * FRIEND-4: wires `UserInfoCard` to the profile (`useUserInfo`), the relationship (U36) and the four friend mutations.
 * It mounts only while the popover is open, so a name nobody opens makes no request. Every mutation invalidates
 * `friendKeys.all`, which refetches the relationship, so the buttons turn into the next state by themselves (accepting
 * turns Accept / Decline into Chat). Chat hands the person to the Friends page, which owns the 1:1 conversation: it
 * writes the selection into that page's store, then navigates (the same one-off hand-off Home Feed uses for a group).
 */
export function UserInfoCardContainer({ userId, name, onClose }: UserInfoCardContainerProps) {
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  const currentUserId = useAuthStore((state) => state.user?.id);
  const isSelf = currentUserId === userId;

  const profile = useUserInfo(userId);
  const relationship = useUserRelationship(userId, !isSelf);
  const send = useSendFriendRequest();
  const cancel = useCancelFriendRequest();
  const accept = useAcceptFriendRequest();
  const decline = useDeclineFriendRequest();

  const sports = useMemo<SportProfile[]>(
    () =>
      (profile.data?.activeSportIds ?? []).reduce<SportProfile[]>((list, sportId) => {
        const mapped = sportProfileForId(sportId);
        if (mapped !== undefined) list.push(mapped);
        return list;
      }, []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `label` is read from the i18next singleton, so the language is an implicit input
    [profile.data, i18n.language],
  );

  const requestId = relationship.data?.requestId ?? null;
  const isActing = send.isPending || cancel.isPending || accept.isPending || decline.isPending;

  return (
    <UserInfoCard
      name={name}
      info={profile.data}
      sports={sports}
      isLoading={profile.isLoading || (!isSelf && relationship.isLoading)}
      isError={profile.isError || (!isSelf && relationship.isError)}
      isSelf={isSelf}
      relationship={relationship.data}
      isActing={isActing}
      onAdd={() => send.mutate(userId)}
      onCancel={() => requestId !== null && cancel.mutate(requestId)}
      onAccept={() => requestId !== null && accept.mutate(requestId)}
      onDecline={() => requestId !== null && decline.mutate(requestId)}
      onChat={() => {
        useFriendsPageStore.getState().setSelectedPersonId(userId);
        onClose();
        navigate('/friends');
      }}
      onRetry={() => {
        void profile.refetch();
        if (!isSelf) void relationship.refetch();
      }}
    />
  );
}
