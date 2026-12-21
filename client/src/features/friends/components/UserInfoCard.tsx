import {
  IconCheck,
  IconMessageCircle,
  IconUserMinus,
  IconUserPlus,
  IconX,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SportIcon } from '@/shared/components/SportIcon';
import { initialsFor } from '@/shared/lib/initialsFor';
import type { SportProfile } from '@/shared/types/sport';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import { Button } from '@/shared/ui/button';
import type { UserInfo, UserRelationship } from '../types';

interface UserInfoCardProps {
  /** The name the trigger showed: used while the profile loads and when it fails. */
  name: string;
  info: UserInfo | undefined;
  sports: SportProfile[];
  isLoading: boolean;
  isError: boolean;
  /** The card of the signed-in user: no friend actions. */
  isSelf: boolean;
  relationship: UserRelationship | undefined;
  /** A friend action is in flight: the buttons are disabled so a double click sends one request. */
  isActing: boolean;
  onAdd: () => void;
  onCancel: () => void;
  onAccept: () => void;
  onDecline: () => void;
  onChat: () => void;
  onRetry: () => void;
}

/**
 * FRIEND-4: the small card a user name opens. Presentational: the container owns the queries and the mutations.
 * Cover, avatar, name, @username, bio and sport pills come from `UserInfoResponse`; the action area follows the
 * caller's relationship with the person (U36): none -> Add friend, request sent -> Cancel request, request received ->
 * Accept and Decline, friends -> Chat. No actions for the caller's own card or while the relationship is not known.
 */
export function UserInfoCard({
  name,
  info,
  sports,
  isLoading,
  isError,
  isSelf,
  relationship,
  isActing,
  onAdd,
  onCancel,
  onAccept,
  onDecline,
  onChat,
  onRetry,
}: UserInfoCardProps) {
  const { t } = useTranslation('sharedComponents');
  const displayName = info?.fullName ?? name;

  return (
    <div className="flex flex-col" data-testid="user-info-card">
      <div className="relative h-16 overflow-hidden rounded-t-[9px] bg-surface-1">
        {info?.coverUrl != null && (
          <img src={info.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
        )}
      </div>
      <div className="flex flex-col gap-2 px-3 pb-3">
        <div className="flex items-start gap-2.5">
          <Avatar className="-mt-6 size-12 shrink-0 border-3 border-surface-2">
            {info?.avatarUrl != null && <AvatarImage src={info.avatarUrl} alt="" />}
            <AvatarFallback className="text-sm">{initialsFor(displayName)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 pt-1">
            <div className="truncate text-sm font-medium text-text-primary">{displayName}</div>
            {info?.username != null && (
              <div className="truncate text-2xs text-text-muted">@{info.username}</div>
            )}
          </div>
        </div>

        {isLoading && <div className="text-2xs text-text-muted">{t('userCard.loading')}</div>}

        {isError && (
          <div
            className="flex items-center justify-between gap-2 text-2xs text-text-danger"
            role="alert"
          >
            <span>{t('userCard.loadError')}</span>
            <Button variant="ghost" size="sm" onClick={onRetry}>
              {t('userCard.retry')}
            </Button>
          </div>
        )}

        {info?.bio != null && info.bio !== '' && (
          <p className="line-clamp-3 text-2xs text-text-secondary">{info.bio}</p>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap gap-1.5">
            {sports.map((sport) => (
              <span
                key={sport.key}
                role="img"
                aria-label={sport.label}
                title={sport.label}
                className="flex size-7 items-center justify-center rounded-full bg-surface-1"
              >
                <SportIcon iconUrl={sport.iconUrl} className="size-4" />
              </span>
            ))}
          </div>

          {!isSelf && relationship !== undefined && (
            <div className="flex shrink-0 items-center gap-2">
              {relationship.status === 'NONE' && (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={isActing}
                  onClick={onAdd}
                  aria-label={t('userCard.add')}
                >
                  <IconUserPlus size={16} aria-hidden="true" />
                  <span className="hidden md:inline">{t('userCard.add')}</span>
                </Button>
              )}
              {relationship.status === 'PENDING_SENT' && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isActing}
                  onClick={onCancel}
                  aria-label={t('userCard.cancelRequest')}
                >
                  <IconUserMinus size={16} aria-hidden="true" />
                  <span className="hidden md:inline">{t('userCard.cancelRequest')}</span>
                </Button>
              )}
              {relationship.status === 'PENDING_RECEIVED' && (
                <>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isActing}
                    onClick={onAccept}
                    aria-label={t('userCard.accept')}
                  >
                    <IconCheck size={16} aria-hidden="true" />
                    <span className="hidden md:inline">{t('userCard.accept')}</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isActing}
                    onClick={onDecline}
                    aria-label={t('userCard.decline')}
                  >
                    <IconX size={16} aria-hidden="true" />
                    <span className="hidden md:inline">{t('userCard.decline')}</span>
                  </Button>
                </>
              )}
              {relationship.status === 'FRIENDS' && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={onChat}
                  aria-label={t('userCard.chat')}
                >
                  <IconMessageCircle size={16} aria-hidden="true" />
                  <span className="hidden md:inline">{t('userCard.chat')}</span>
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
