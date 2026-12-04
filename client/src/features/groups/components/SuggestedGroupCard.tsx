import type { SuggestedGroup } from '@/features/feed/types';
import { getRampBadgeClasses } from '@/shared/lib/rampStyles';
import { formatRelativeTime } from '@/shared/lib/relativeTime';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import { Button } from '@/shared/ui/button';
import { initialsFor } from './initialsFor';

interface SuggestedGroupCardProps {
  group: SuggestedGroup;
  /** The sport's colour ramp (the same badge colour a joined group's card uses); empty for a sport the client does not map. */
  ramp: string;
  /** True while this card's join request is in flight: the button is disabled. */
  isRequesting: boolean;
  onAskToJoin: (groupName: string) => void;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-DISCOVERY-1: one "Groups you may want to join" card. A group the viewer is not in, so the card does not open the group:
 * its only action is "Ask to join" (bottom right), which is always a request, never an instant join. The newest active broadcast, when
 * the group has one, shows its author, how long ago it was published and its text (clamped to three lines).
 */
export function SuggestedGroupCard({
  group,
  ramp,
  isRequesting,
  onAskToJoin,
  i18nOverridePrefix,
}: SuggestedGroupCardProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const { broadcast } = group;
  return (
    <article className="border-hairline flex flex-col gap-2.5 rounded-xl border-border bg-surface-2 p-3.5">
      <div className="flex items-center gap-3">
        <Avatar className="size-11 shrink-0">
          {group.avatarUrl !== null && <AvatarImage src={group.avatarUrl} alt="" />}
          <AvatarFallback className={`text-sm font-medium ${getRampBadgeClasses(ramp)}`}>
            {initialsFor(group.groupName)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <h3 className="truncate text-sm font-medium text-text-primary">{group.groupName}</h3>
          <div className="text-2xs text-text-muted">
            {t('discovery.members', { count: group.memberCount })}
          </div>
        </div>
      </div>

      {group.description !== null && group.description !== '' && (
        <p className="line-clamp-2 text-2sm text-text-secondary">{group.description}</p>
      )}

      {broadcast !== null && (
        <div className="border-hairline flex flex-col gap-1.5 rounded-lg border-border bg-surface-1 p-2.5">
          <div className="flex items-center gap-2">
            <Avatar className="size-5 shrink-0">
              {broadcast.authorAvatarUrl !== null && (
                <AvatarImage src={broadcast.authorAvatarUrl} alt="" />
              )}
              <AvatarFallback className="text-2xs">
                {initialsFor(broadcast.authorFullName)}
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0 truncate text-2xs text-text-muted">
              {t('discovery.suggested.broadcastBy', { name: broadcast.authorFullName })} ·{' '}
              {formatRelativeTime(broadcast.createdAt)}
            </span>
          </div>
          <p className="line-clamp-3 whitespace-pre-line text-2sm text-text-primary">
            {broadcast.content}
          </p>
        </div>
      )}

      <div className="flex justify-end">
        <Button
          type="button"
          size="sm"
          disabled={isRequesting}
          aria-label={t('discovery.suggested.askToJoinAria', { groupName: group.groupName })}
          onClick={() => onAskToJoin(group.groupName)}
        >
          {isRequesting ? t('discovery.suggested.requesting') : t('discovery.suggested.askToJoin')}
        </Button>
      </div>
    </article>
  );
}
