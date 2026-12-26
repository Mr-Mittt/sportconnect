import { IconBallFootball, IconMapPin, IconPhoto, IconSpeakerphone } from '@tabler/icons-react';
import { createElement, useMemo, useRef, useState } from 'react';
import { MAX_POST_LENGTH } from '@/features/feed/types';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { MAX_POST_PICTURES, usePostPictureDraft } from '@/shared/hooks/usePostPictureDraft';
import { useUnsavedChangesGuard } from '@/shared/hooks/useUnsavedChangesGuard';
import { ACCEPTED_IMAGE_TYPES } from '@/shared/lib/imageResize';
import type { MediaPurpose } from '@/shared/types/media';
import { isEmptyDraft, serialize, trimSegments } from '@/shared/lib/mentionMarkup';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { cn } from '@/shared/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import { Button, POST_BUTTON_DISABLED_OVERRIDE } from '@/shared/ui/button';
import { CommunityPicker } from './CommunityPicker';
import type { CommunityValue } from '@/shared/lib/community';
import { PostSportPicker } from './PostSportPicker';
import { MentionInput, type MentionDraft, type MentionInputHandle, type MentionSource } from './MentionInput';
import { focusFirstUnsent } from '@/shared/lib/focusFirstUnsent';
import { PostPictureStrip } from './PostPictureStrip';
import { UnsavedPostConfirmDialog } from './UnsavedPostConfirmDialog';

interface CreatePostFormProps {
  currentUser: { firstName: string; fullName: string; avatarUrl: string | null } | undefined;
  /** `asBroadcast` is only ever true if `canBroadcast` was also true — the
   * toggle itself doesn't render otherwise (FEED-7). */
  onSubmit: (content: string, options: { asBroadcast: boolean; mediaIds: string[] }) => void;
  isSubmitting: boolean;
  onLocationClick: () => void;
  onTagSportClick: () => void;
  /** Shows the "Broadcast" switcher next to Tag sport (FEED-7) — true only
   * on the Groups page, for a selected group's owner/admin. Home Feed never
   * passes true (broadcasts require a specific group). Defaults to false so
   * every other existing call site doesn't need updating. */
  canBroadcast?: boolean;
  /** FEED-10: shows "Couldn't create post. Try again." when the last submit
   * failed. The textarea already clears on submit (see submitPost below),
   * so this is a visibility fix, not a content-preserving retry — the user
   * retypes and submits again. Defaults to false so every other existing
   * call site doesn't need updating. */
  isError?: boolean;
  /** CLIENT-ERR-6: code-specific failure text (e.g. not a member of the group); replaces the generic line when set. */
  errorText?: string;
  /** CLIENT-GL-50 part 2: who an `@` in the post can tag (a user post: the caller's friends, a group post: the group's
   * members). Absent = nobody can be tagged and the text is sent as typed. */
  mentionSource?: MentionSource;
  /** CLIENT-I18N-4: i18next `"namespace:key.path"` prefix overriding this component's default
   * copy (`sharedComponents.createPostForm.*`) for a specific caller. No current caller passes
   * this. */
  i18nOverridePrefix?: string;
  /** FEED-13: when given, the inert "Tag sport" button becomes the sport chip of the post (the author's own sports to choose from, clearable).
   * Controlled: the hosting page owns the value (Home Feed pre-fills it from its sport pill). Absent = the inert button, as on the Groups page and the profile. */
  /** A group post has no sport and no place of its own (the group has them), so the Groups page turns the Location and Tag sport buttons off. Default true. */
  showSportAndLocation?: boolean;
  sportPicker?: { options: SportProfile[]; value: SportKey | null; onChange: (next: SportKey | null) => void };
  /** FEED-16: when given, the inert "Location" button becomes the community chip of the post (a country or region, clearable). It is disabled
   * while the post has no sport, because the server refuses a community on a sportless post (B9). Absent = the inert button. */
  communityPicker?: { value: CommunityValue; onChange: (next: CommunityValue) => void; home?: CommunityValue };
  /** A route change the hosting page makes while it stays mounted (Home Feed opening a post): not leaving, nothing is asked. */
  isSamePage?: (fromPath: string, toPath: string) => boolean;
}

function initialsFor(fullName: string): string {
  return fullName
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/**
 * FEED-3's real post composer — de-mocks the design reference's inert
 * composer card (design-reference-home-feed-v2.html, now the canonical
 * design-reference-home-feed.html) with a working textarea + Post button
 * wired to useCreatePost(). Presentational and controlled like every other
 * Home Feed component (client/CLAUDE.md): owns only its own transient
 * textarea value, clearing itself immediately on submit rather than waiting
 * for the mutation to resolve — same shape as CommentSection's composer.
 *
 * CLIENT-GL-50 part 2: the box is a `MentionInput` in its multi-line mode: `@` tags a friend (user post) or a group
 * member (group post), Enter adds a line, the Post button sends. The text is stored with the tags as `@[Name](id)`.
 *
 * CLIENT-MEDIA-4: Photo picks up to 10 pictures; each one uploads on its own as soon as it is picked (`PostPictureStrip`),
 * and Post waits until every picture is ready. The ids go out as `mediaIds` in the order shown. A broadcast has no pictures.
 * Location and Tag sport stay inert mockup buttons where no picker is passed.
 *
 * FEED-7: `canBroadcast` (owner/admin of the selected group, gated by the
 * caller) shows a "Broadcast" toggle next to Tag sport. `isBroadcastOn` is
 * ephemeral, composer-local UI state — same reasoning as `content` — reset
 * to off on every submit, not lifted to the page. The caller decides what
 * `asBroadcast: true` actually means (create vs. update-the-existing-one);
 * this component only reports intent.
 *
 * PROFILE-10: unsubmitted `content` is a real draft the caller could lose by navigating away
 * (in-app, or closing/refreshing the tab) — `useUnsavedChangesGuard(hasText)` owns both leave-
 * points, same primitive `/profile`'s Settings-tab guard uses (`shared/hooks/`). Every hosting page
 * (Home Feed, Groups, `/profile`) gets this for free with zero per-page wiring, since it lives
 * entirely inside this component. No tab-switch leg (unlike Settings) — this composer isn't tied to
 * a page tab — and no Save option in the confirm dialog, since a draft here has nothing to persist.
 */
export function CreatePostForm({
  currentUser,
  onSubmit,
  isSubmitting,
  onLocationClick,
  onTagSportClick,
  canBroadcast = false,
  isError = false,
  errorText,
  mentionSource,
  i18nOverridePrefix,
  sportPicker,
  communityPicker,
  showSportAndLocation = true,
  isSamePage,
}: CreatePostFormProps) {
  const t = useOverridableText('sharedComponents', i18nOverridePrefix);
  const [draft, setDraft] = useState<MentionDraft>({ segments: [], stored: '', plain: '' });
  const [isBroadcastOn, setIsBroadcastOn] = useState(false);
  const inputHandle = useRef<MentionInputHandle>(null);
  const [query, setQuery] = useState<string | null>(null);

  // A person already tagged is not offered again.
  const options = useMemo(() => {
    if (query === null) return [];
    const tagged = new Set(draft.segments.flatMap((segment) => (segment.kind === 'mention' ? [segment.userId] : [])));
    return (mentionSource?.options ?? []).filter((person) => !tagged.has(person.id));
  }, [query, draft.segments, mentionSource?.options]);

  // CLIENT-MEDIA-4: the pictures picked for this post. A post with a sport has public pictures, any other post private ones;
  // picking wrong is harmless, the server moves a picture to the bucket the saved post needs (B13).
  const pictures = usePostPictureDraft();
  const pictureInput = useRef<HTMLInputElement>(null);
  const [leftOut, setLeftOut] = useState(false);
  const pictureCount = pictures.items.length;
  const pictureWaits = pictures.isBusy || pictures.hasFailed;
  const pictureSport = showSportAndLocation && sportPicker !== undefined && sportPicker.value !== null;
  const pictureTarget: MediaPurpose = pictureSport ? 'POST_PUBLIC' : 'POST_PRIVATE';

  const hasText = !isEmptyDraft(draft.segments);
  // CLIENT-MEDIA-4: a post needs text or at least one finished picture (the server's `POST_CONTENT_REQUIRED`).
  const canPost = hasText || pictures.mediaIds.length > 0;
  const unsavedGuard = useUnsavedChangesGuard(hasText || pictureCount > 0, isSamePage);

  const submitPost = () => {
    if (!canPost || pictureWaits) return;
    // The text is stored as typed (tags as `@[Name](id)`), trimmed at both ends; inner line breaks stay.
    onSubmit(serialize(trimSegments(draft.segments)), { asBroadcast: canBroadcast && isBroadcastOn, mediaIds: pictures.mediaIds });
    inputHandle.current?.clear();
    setIsBroadcastOn(false);
    pictures.clear();
    setLeftOut(false);
  };

  return (
    <div data-unsent-scope="post-composer" className="border-hairline mb-3.5 rounded-xl border-border bg-surface-2 p-3.5">
      <div className="flex gap-2.5">
        <Avatar className="size-9 shrink-0">
          {currentUser?.avatarUrl != null && <AvatarImage src={currentUser.avatarUrl} alt="" />}
          <AvatarFallback className="text-2xs">
            {currentUser !== undefined ? initialsFor(currentUser.fullName) : ''}
          </AvatarFallback>
        </Avatar>
        <MentionInput
          ref={inputHandle}
          multiline
          bare
          ariaLabel={t('createPostForm.ariaLabel')}
          placeholder={
            currentUser !== undefined
              ? t('createPostForm.placeholderWithName', { firstName: currentUser.firstName })
              : t('createPostForm.placeholderDefault')
          }
          maxLength={MAX_POST_LENGTH}
          options={options}
          pickerLabel={t('createPostForm.mentionLabel')}
          onQueryChange={(next) => {
            setQuery(next);
            mentionSource?.onQueryChange(next);
          }}
          onChange={setDraft}
          // Enter adds a line here; the Post button below sends.
          onSubmit={submitPost}
        />
      </div>
      <PostPictureStrip draft={pictures} purpose={pictureTarget} />
      {leftOut && pictureCount >= MAX_POST_PICTURES && (
        <p role="status" className="mt-1 text-2xs text-text-muted">
          {t('createPostForm.photoLimit', { max: MAX_POST_PICTURES })}
        </p>
      )}
      {pictureWaits && (
        <p role="status" className="mt-1 text-2xs text-text-muted">
          {t('createPostForm.photoWait')}
        </p>
      )}
      <div className="border-hairline-t mt-1 flex items-center justify-between gap-2 border-border pt-2.5">
        {/* PROFILE-7: scrolls within itself instead of the page overflowing
            sideways — same overflow-x-auto/shrink-0 idiom NavTabs already
            uses (HF-8). A narrow viewport alone never overflowed this row;
            it only does inside a tab-rail layout (ProfileTabs/GroupTabs),
            which leaves this card too little width for three labeled
            buttons plus the Post button on one line. */}
        <div className="flex min-w-0 flex-1 overflow-x-auto md:gap-3.5">
          <button
            type="button"
            onClick={() => pictureInput.current?.click()}
            disabled={isBroadcastOn || pictureCount >= MAX_POST_PICTURES}
            title={isBroadcastOn ? t('createPostForm.photoNotWithBroadcast') : undefined}
            className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded p-0.5 text-2xs text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent disabled:cursor-default disabled:opacity-50"
          >
            {createElement(IconPhoto, { className: 'size-4', 'aria-hidden': true })}
            {t('createPostForm.photo')}
          </button>
          <input
            ref={pictureInput}
            type="file"
            multiple
            accept={ACCEPTED_IMAGE_TYPES.join(',')}
            className="hidden"
            aria-label={t('createPostForm.photoInput')}
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              // Reset so picking the same file again after a remove still fires a change.
              event.target.value = '';
              if (files.length > 0) setLeftOut(pictures.add(files) > 0);
            }}
          />
          {showSportAndLocation && (
            <>
              {communityPicker !== undefined ? (
                <CommunityPicker
                  value={communityPicker.value}
                  onChange={communityPicker.onChange}
              home={communityPicker.home}
                  disabled={sportPicker !== undefined && sportPicker.value === null}
                  disabledHint={t('createPostForm.locationNeedsSport')}
                  testId="post-community"
                />
              ) : (
                <button
                  type="button"
                  onClick={onLocationClick}
                  className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded p-0.5 text-2xs text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
                >
                  {createElement(IconMapPin, { className: 'size-4', 'aria-hidden': true })}
                  {t('createPostForm.location')}
                </button>
              )}
              {sportPicker !== undefined ? (
                <PostSportPicker
                  options={sportPicker.options}
                  value={sportPicker.value}
                  onChange={sportPicker.onChange}
                  emptyLabel={t('createPostForm.tagSport')}
                />
              ) : (
                <button
                  type="button"
                  onClick={onTagSportClick}
                  className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded p-0.5 text-2xs text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
                >
                  {/* SPORT-4: a generic "tag a sport" glyph (same role as the Location
                      pin above), not bound to any specific SportProfile — stays a
                      plain Tabler icon rather than switching to SportIcon. */}
                  {createElement(IconBallFootball, { className: 'size-4', 'aria-hidden': true })}
                  {t('createPostForm.tagSport')}
                </button>
              )}
            </>
          )}
          {canBroadcast && (
            <button
              type="button"
              aria-pressed={isBroadcastOn}
              disabled={pictureCount > 0}
              onClick={() => setIsBroadcastOn((on) => !on)}
              className={cn(
                'flex shrink-0 cursor-pointer items-center gap-1.5 rounded p-0.5 text-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent disabled:cursor-default disabled:opacity-50',
                isBroadcastOn ? 'font-medium text-text-accent' : 'text-text-secondary',
              )}
            >
              {createElement(IconSpeakerphone, { className: 'size-4', 'aria-hidden': true })}
              {t('createPostForm.broadcast')}
            </button>
          )}
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={submitPost}
          disabled={!canPost || isSubmitting || pictureWaits}
          className={cn('shrink-0 cursor-pointer disabled:cursor-default', POST_BUTTON_DISABLED_OVERRIDE)}
        >
          {t('createPostForm.post')}
        </Button>
      </div>
      {isError && (
        <p className="mt-2 text-2xs text-text-danger">{errorText ?? t('createPostForm.error')}</p>
      )}
      <UnsavedPostConfirmDialog
        isOpen={unsavedGuard.isLeaveDialogOpen}
        onStay={unsavedGuard.cancelLeave}
        onLeave={unsavedGuard.proceed}
        onStayFocus={() => focusFirstUnsent('[data-unsent-scope="post-composer"]')}
      />
    </div>
  );
}
