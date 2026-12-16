import { IconArrowLeft } from '@tabler/icons-react';
import type { Group } from '@/features/feed/types';
import { SportIcon } from '@/shared/components/SportIcon';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { useGroupImageRefresh } from '../useGroupImageRefresh';
import { getRampBadgeClasses } from '@/shared/lib/rampStyles';
import type { SportProfile } from '@/shared/types/sport';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';

interface GroupCoverBannerProps {
  group: Group;
  /** The group's own sport (looked up via `sportKeyForId(group.sportId)` by
   * the caller) — undefined falls back to neutral surface styling, same
   * fallback `getRampBadgeClasses` already has for an unknown ramp. */
  sport: SportProfile | undefined;
  /** CLIENT-GROUP-GEO-1: the group's place ("Vietnam, Hanoi", the app's language) shown beside the member count; empty while the reference data loads. */
  placeLabel?: string;
  onBack: () => void;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * Banner header shown above the group tabs whenever a specific group is
 * selected (matches `design-reference-group-feed.html`'s `#group-cover`) —
 * new, nothing like it exists in the page today. `group.coverUrl`, when set,
 * renders as the band's actual photo (the sport-ramp color stays underneath
 * as the `background-color`, so a slow/failed image load still shows a
 * reasonable fallback rather than a blank strip). Group's sport icon, name,
 * member count, and a way back to the "All groups" view (mirrors the
 * reference's `data-cover-back` button).
 *
 * CLIENT-MEDIA-2 (owner, 2026-12-16): laid out like the profile header: a 3:1 cover, a 120 px group avatar two thirds over it (the
 * sport icon on the sport colour when the group has none), name, members and place on one line, the back button at the right.
 */
export function GroupCoverBanner({
  group,
  sport,
  placeLabel = '',
  onBack,
  i18nOverridePrefix,
}: GroupCoverBannerProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const rampClasses = getRampBadgeClasses(sport?.colorRamp ?? '');
  // CLIENT-MEDIA-2: the cover's signed URL may have expired: one refetch, then the sport colour stays.
  const imageRefresh = useGroupImageRefresh();

  return (
    <div className="border-hairline mb-1 overflow-hidden rounded-xl border-border bg-surface-2 md:mb-3.5">
      {/* The same layout as the profile header (ProfileHeader, CLIENT-MEDIA-1): a 3:1 cover, the sport colour underneath until a cover loads. */}
      <div className={`relative aspect-[3/1] ${rampClasses}`}>
        {group.coverUrl !== null && (
          <img
            src={group.coverUrl}
            alt=""
            className="absolute inset-0 size-full object-cover"
            onError={() => imageRefresh.onError(group.id, 'cover')}
            onLoad={() => imageRefresh.onLoad(group.id, 'cover')}
          />
        )}
      </div>
      {/* CLIENT-MOBILE-SUPPORT-3: as on the profile, below `md` the 80 px avatar (half over the cover) and the back button share the
        first row and the group name block sits under them; from `md` the one row below. */}
      <div className="flex flex-wrap items-start justify-between gap-x-3.5 px-3.5 pb-3 md:flex-nowrap md:items-end">
        <div className="flex min-w-0 items-start gap-3.5 max-md:contents">
          {/* 120 px, two thirds (80 px) over the cover and one third (40 px) over this row, as on the profile; 80 px below `md`. */}
          <Avatar className="-mt-10 size-20 shrink-0 border-2 border-surface-2 md:-mt-[80px] md:size-[120px] md:border-3">
            {group.avatarUrl !== null && (
              <AvatarImage
                src={group.avatarUrl}
                alt=""
                onLoadingStatusChange={imageRefresh.onStatus(group.id, 'avatar')}
              />
            )}
            <AvatarFallback className={rampClasses}>
              {sport !== undefined ? (
                <SportIcon iconUrl={sport.iconUrl} className="size-10 md:size-12" />
              ) : (
                <span className="text-2xl font-semibold md:text-3xl">{group.groupName.slice(0, 1).toUpperCase()}</span>
              )}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 pt-3 max-md:order-3 max-md:w-full max-md:pt-1">
            <div className="flex min-w-0 items-baseline gap-2 max-md:flex-wrap">
              <span className="min-w-0 truncate text-base font-medium text-text-primary">{group.groupName}</span>
              <span className="shrink-0 text-2sm text-text-muted">
                {t('cover.members', { count: group.memberCount })}
                {placeLabel !== '' && <span data-testid="group-place">{` · ${placeLabel}`}</span>}
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border-hairline border-border px-3 py-1.5 text-2sm text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent max-md:order-2"
        >
          <IconArrowLeft className="size-4" aria-hidden="true" />
          {t('cover.back')}
        </button>
      </div>
    </div>
  );
}
