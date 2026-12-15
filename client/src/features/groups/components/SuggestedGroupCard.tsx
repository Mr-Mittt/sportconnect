import type { SuggestedGroup } from '@/features/feed/types';
import { usePlaceName } from '@/shared/hooks/usePlaceName';
import { getRampBadgeClasses } from '@/shared/lib/rampStyles';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import { Button } from '@/shared/ui/button';
import { initialsFor } from './initialsFor';
import { useGroupImageRefresh } from '../useGroupImageRefresh';

interface SuggestedGroupCardProps {
  group: SuggestedGroup;
  /** The sport's colour ramp (the same badge colour a joined group's card uses); empty for a sport the client does not map. */
  ramp: string;
  /** True while this card's join request is in flight: the button is disabled. */
  isRequesting: boolean;
  /** The whole group, not its name: the page checks the group's sport before it asks (a sport the user has no active profile for is added or reactivated first). */
  onAskToJoin: (group: SuggestedGroup) => void;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-DISCOVERY-1: one suggested-group card, shared by the Groups page's "Groups you may want to join" section and the Join Group
 * dialog. Three lines beside the avatar: the group name; its place, "{country} - {region}" (names resolved from the group's ids); the member
 * count with **Ask to join** at the right of the same line. A group the viewer is not in, so the card does not open the group: Ask to join is
 * always a request, never an instant join (after the sport check above). The newest active broadcast, when the group has one, shows its text only (no author, no time),
 * under those lines, clamped to three.
 */
export function SuggestedGroupCard({ group, ramp, isRequesting, onAskToJoin, i18nOverridePrefix }: SuggestedGroupCardProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  // CLIENT-MEDIA-2: an expired signed avatar URL is refetched once.
  const imageRefresh = useGroupImageRefresh();
  const placeName = usePlaceName(group.countryId, group.regionId, ' - ');
  return (
    <article className="border-hairline flex flex-col gap-2.5 rounded-xl border-border bg-surface-2 p-3.5">
      <div className="flex items-center gap-3">
        <Avatar className="size-11 shrink-0">
          {group.avatarUrl !== null && <AvatarImage src={group.avatarUrl} alt="" onLoadingStatusChange={imageRefresh.onStatus(group.id, 'avatar')} />}
          <AvatarFallback className={`text-sm font-medium ${getRampBadgeClasses(ramp)}`}>
            {initialsFor(group.groupName)}
          </AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="truncate text-sm font-medium text-text-primary">{group.groupName}</h3>
          {placeName !== '' && <div className="truncate text-2xs text-text-muted">{placeName}</div>}
          <div className="flex items-center justify-between gap-2">
            <span className="text-2xs text-text-muted">{t('discovery.members', { count: group.memberCount })}</span>
            <Button
              type="button"
              size="sm"
              disabled={isRequesting}
              aria-label={t('discovery.suggested.askToJoinAria', { groupName: group.groupName })}
              onClick={() => onAskToJoin(group)}
            >
              {isRequesting ? t('discovery.suggested.requesting') : t('discovery.suggested.askToJoin')}
            </Button>
          </div>
        </div>
      </div>

      {group.broadcastContent !== null && (
        <p className="border-hairline line-clamp-3 whitespace-pre-line rounded-lg border-border bg-surface-1 p-2.5 text-2sm text-text-primary">
          {group.broadcastContent}
        </p>
      )}
    </article>
  );
}
