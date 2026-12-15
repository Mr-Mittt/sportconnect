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
    <div className="border-hairline mb-3.5 overflow-hidden rounded-xl border-border bg-surface-2">
      <div className="relative aspect-[3/1] bg-surface-1">
        {user.coverUrl !== null && (
          <img src={user.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
        )}
      </div>
      <div className="flex items-end justify-between gap-3.5 px-3.5 pb-3">
        <div className="flex min-w-0 items-start gap-3.5">
          {/* 120 px, two thirds (80 px) over the cover and one third (40 px) over this row (CLIENT-MEDIA-1). */}
          <Avatar className="-mt-[80px] size-[120px] shrink-0 border-3 border-surface-2">
            {user.avatarUrl !== null && <AvatarImage src={user.avatarUrl} alt="" />}
            <AvatarFallback className="text-3xl">{initialsFor(user.fullName)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 pt-3">
            <div className="flex min-w-0 items-baseline gap-2">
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
        <Button type="button" variant="outline" size="sm" onClick={onEditProfile} className="shrink-0">
          <IconPencil className="size-4" aria-hidden="true" />
          {t('editProfile')}
        </Button>
      </div>
    </div>
  );
}
