import { IconPencil } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { initialsFor } from '@/shared/lib/initialsFor';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import { Button } from '@/shared/ui/button';
import type { UserResponse } from '@/features/profile/types';

interface ProfileHeaderProps {
  user: UserResponse;
  /** Opens PROFILE-5's Edit Profile modal — a no-op placeholder until that
   * ticket lands, same "wire the destination doesn't exist yet" pattern as
   * HF-3/HF-4. */
  onEditProfile: () => void;
}

/**
 * `/profile` page's cover-banner card (`design-reference-profile.html`'s
 * `#profile-header`). Presentational and controlled — `ProfilePage`
 * (PROFILE-6) owns fetching `user` via `useMyProfile()` and wiring
 * `onEditProfile` once PROFILE-5 exists. The `SportSwitcher` above this card
 * and the rail tabs below it are PROFILE-6's job, not this component's.
 *
 * Cover/avatar fall back the same way `GroupCoverBanner`/`FriendProfilePanel`
 * already do — a plain `surface-1` band, `coverUrl` overlaid as an image when
 * set, no decorative pattern (this app has no such treatment anywhere else).
 * `username`/`regionName` each render only when non-null, and the whole handle
 * line is omitted if both are null — same "no placeholder for missing
 * optional text" rule the design spec gives `bio`.
 *
 * **CLIENT-REF-3:** shows `regionName` (deliberately **not** the legacy `city` string, even as a
 * fallback — user decision, 2026-09-29) — `city` is being fully retired (backend `U19`), not kept
 * alive here. A user with `city` set but no `regionId` yet simply shows no location segment until
 * they pick a region in `EditProfileModal`.
 *
 * PROFILE-10: `bio` renders in italic, wrapped in curly quotes (`&ldquo;`/`&rdquo;`, not a straight
 * `"`) — a quote-style visual treatment, distinct from the plain handle line above it, to read as
 * the user's own voice.
 */
export function ProfileHeader({ user, onEditProfile }: ProfileHeaderProps) {
  const { t } = useTranslation('common');
  const handleParts = [user.username !== null ? `@${user.username}` : null, user.regionName].filter(
    (part): part is string => part !== null,
  );

  return (
    <div className="border-hairline mb-1 overflow-hidden rounded-xl border-border bg-surface-2 md:mb-3.5">
      <div className="relative aspect-[3/1] bg-surface-1">
        {user.coverUrl !== null && (
          <img src={user.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
        )}
      </div>
      {/* CLIENT-MOBILE-SUPPORT-3: below `md` the 80 px avatar (half over the cover) and the Edit button share the first row and the
        name block sits under them (the inner wrapper is `contents`, so its children join this wrap row); from `md` the one row below. */}
      <div className="flex flex-wrap items-start justify-between gap-x-3.5 px-3.5 pb-3 md:flex-nowrap md:items-end">
        <div className="flex min-w-0 items-start gap-3.5 max-md:contents">
          {/* 120 px, two thirds (80 px) over the cover and one third (40 px) over this row (CLIENT-MEDIA-1); 80 px below `md`. */}
          <Avatar className="-mt-10 size-20 shrink-0 border-2 border-surface-2 md:-mt-[80px] md:size-[120px] md:border-3">
            {user.avatarUrl !== null && <AvatarImage src={user.avatarUrl} alt="" />}
            <AvatarFallback className="text-2xl md:text-3xl">{initialsFor(user.fullName)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 pt-3 max-md:order-3 max-md:w-full max-md:pt-1">
            <div className="flex min-w-0 items-baseline gap-2 max-md:flex-wrap">
              <span className="min-w-0 truncate text-base font-medium text-text-primary">{user.fullName}</span>
              {handleParts.length > 0 && (
                <span className="truncate text-2sm text-text-muted">{handleParts.join(' · ')}</span>
              )}
            </div>
            {user.bio !== null && user.bio !== '' && (
              <p className="mt-1 max-w-150 text-2sm text-text-primary italic">&ldquo;{user.bio}&rdquo;</p>
            )}
          </div>
        </div>
        {/* Icon only below `md`; the text stays for screen readers, so the accessible name is unchanged. */}
        <Button type="button" variant="outline" size="sm" onClick={onEditProfile} className="shrink-0 max-md:order-2 max-md:px-2">
          <IconPencil className="size-4" aria-hidden="true" />
          <span className="max-md:sr-only">{t('editProfile')}</span>
        </Button>
      </div>
    </div>
  );
}
