import { useState } from 'react';
import { sportIdForKey } from '@/features/feed/sportIdMap';
import {
  MAX_GROUP_DESCRIPTION_LENGTH,
  MAX_GROUP_NAME_LENGTH,
  MIN_GROUP_NAME_LENGTH,
} from '@/features/feed/types';
import type { CreateGroupPayload, GroupPictureKind } from '@/features/feed/types';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { cn } from '@/shared/lib/utils';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { Button, POST_BUTTON_DISABLED_OVERRIDE } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Select } from '@/shared/ui/select';
import { GroupGeoFields, type GroupGeo } from './GroupGeoFields';
import { GroupPictureFields } from './GroupPictureFields';

/** CLIENT-MEDIA-2: the confirmed uploads (media ids) chosen in the form; the group has no picture until the page applies them after it exists. */
export interface GroupPicturesDraft {
  avatarMediaId: string | null;
  coverMediaId: string | null;
}

interface CreateGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  sportsByKey: Record<SportKey, SportProfile>;
  /** CLIENT-GROUP-GEO-1 (owner, 2026-12-02): the sport the select starts on, the page's active sport (`null` while there is none yet: the select is
   * empty and Create stays disabled until one is chosen). It replaces FEED-5's lock: the user may pick another of their sports. */
  initialSport: SportKey | null;
  /** CLIENT-GROUP-GEO-1: the country and region the form starts on, the signed-in owner's profile (`null` for one the profile has none of). A profile that
   * arrives after the form opened fills them in, unless the user already picked one. */
  initialGeo: GroupGeo;
  onSubmit: (payload: CreateGroupPayload, pictures: GroupPicturesDraft) => void;
  isSubmitting: boolean;
  isError: boolean;
  /** CLIENT-ERR-5: the specific localized line for a coded failure; falls back to `createGroup.error`. */
  errorText?: string;
  /** GRP-1: pre-fills the name field when opened from GroupDiscoveryPanel's
   * shared "Group name or invite code" input. Only read once, on mount —
   * same remount-on-open convention as the rest of this form's state. */
  initialGroupName?: string;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * FEED-5's real group-creation form — name, sport (CLIENT-GROUP-GEO-1: pre-filled with the active sport and changeable), country and region
 * (pre-filled from the owner's profile, both required), optional description, private toggle. Presentational and controlled per
 * client/CLAUDE.md: the parent (GroupsPage) owns `useCreateGroup()` and
 * passes `onSubmit`/`isSubmitting`/`isError` down, so this stays
 * Storybook-testable without a TanStack Query provider — same shape as
 * CreatePostForm.
 *
 * Still owns its own transient form field state locally (groupName,
 * selectedSport, description, isPrivate) — pure UI input values, same
 * "owns its own transient state" precedent as CreatePostForm's textarea.
 * These need to reset on every *open*, not just after a submit; rather than
 * an effect that calls setState (React's own guidance: avoid synchronous
 * setState-in-effect, which causes an extra render pass), GroupsPage
 * remounts this component fresh on each open via a changing `key` prop, so
 * these useState initializers just naturally start clean every time.
 */
export function CreateGroupModal({
  isOpen,
  onClose,
  sportsByKey,
  initialSport,
  initialGeo,
  onSubmit,
  isSubmitting,
  isError,
  errorText,
  initialGroupName = '',
  i18nOverridePrefix,
}: CreateGroupModalProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const [groupName, setGroupName] = useState(initialGroupName);
  const [selectedSport, setSelectedSport] = useState<SportKey | ''>(initialSport ?? '');
  const [geo, setGeo] = useState<GroupGeo>(initialGeo);
  // A value that arrives after the form opened (the sport profiles or the owner's profile loading) fills the field while the user has not picked one:
  // noticed while rendering (no effect), once per change of the initial value.
  const [pickedSport, setPickedSport] = useState(false);
  const [pickedGeo, setPickedGeo] = useState(false);
  const [seenSport, setSeenSport] = useState(initialSport);
  const [seenGeo, setSeenGeo] = useState(initialGeo);
  if (initialSport !== seenSport) {
    setSeenSport(initialSport);
    if (!pickedSport && initialSport !== null) setSelectedSport(initialSport);
  }
  if (initialGeo.countryId !== seenGeo.countryId || initialGeo.regionId !== seenGeo.regionId) {
    setSeenGeo(initialGeo);
    if (!pickedGeo && initialGeo.countryId !== null) setGeo(initialGeo);
  }
  const [description, setDescription] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  // CLIENT-MEDIA-2: `POST /groups` takes no picture; the ids wait here and the page applies them once the group exists.
  const [pictures, setPictures] = useState<GroupPicturesDraft>({ avatarMediaId: null, coverMediaId: null });
  const [removedPictures, setRemovedPictures] = useState<Record<GroupPictureKind, boolean>>({ avatar: false, cover: false });
  const [isUploadingPicture, setIsUploadingPicture] = useState(false);

  const effectiveSport = selectedSport;
  const isValid =
    groupName.trim().length >= MIN_GROUP_NAME_LENGTH &&
    effectiveSport !== '' &&
    geo.countryId !== null &&
    geo.regionId !== null;

  const submit = () => {
    if (!isValid || geo.countryId === null || geo.regionId === null) return;
    onSubmit({
      // effectiveSport only ever holds a key from the live catalog (lockedSport or a selected
      // option), so this always resolves — the ?? 0 fallback is defensive, not reachable in
      // practice.
      sportId: sportIdForKey(effectiveSport as SportKey) ?? 0,
      groupName: groupName.trim(),
      description: description.trim() || undefined,
      isPrivate,
      countryId: geo.countryId,
      regionId: geo.regionId,
    }, pictures);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader title={t('createGroup.title')} className="border-hairline-b border-border px-4 py-3" />
        <div className="flex flex-col gap-3.5 overflow-y-auto px-4 py-3.5">
          <div>
            <Label htmlFor="create-group-name">{t('createGroup.name')}</Label>
            <Input
              id="create-group-name"
              value={groupName}
              onChange={(event) => setGroupName(event.target.value.slice(0, MAX_GROUP_NAME_LENGTH))}
              maxLength={MAX_GROUP_NAME_LENGTH}
              placeholder={t('createGroup.namePlaceholder')}
            />
          </div>
          <div>
            <Label htmlFor="create-group-sport">{t('createGroup.sport')}</Label>
            <Select
              id="create-group-sport"
              value={selectedSport}
              onChange={(event) => {
                setPickedSport(true);
                setSelectedSport(event.target.value as SportKey);
              }}
            >
              <option value="" disabled>
                {t('createGroup.sportPlaceholder')}
              </option>
              {Object.values(sportsByKey).map((sport) => (
                <option key={sport.key} value={sport.key}>
                  {sport.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <GroupGeoFields
              idPrefix="create-group"
              prefillSingleOption
              onPrefill={setGeo}
              value={geo}
              onChange={(next) => {
                setPickedGeo(true);
                setGeo(next);
              }}
            />
            {initialGeo.countryId !== null && <p className="mt-1 text-2xs text-text-muted">{t('createGroup.geoHint')}</p>}
          </div>
          <div>
            <Label htmlFor="create-group-description">{t('createGroup.description')}</Label>
            <textarea
              id="create-group-description"
              value={description}
              onChange={(event) =>
                setDescription(event.target.value.slice(0, MAX_GROUP_DESCRIPTION_LENGTH))
              }
              maxLength={MAX_GROUP_DESCRIPTION_LENGTH}
              rows={3}
              placeholder={t('createGroup.descriptionPlaceholder')}
              className="w-full resize-none rounded-lg border-hairline border-border-strong bg-surface-2 px-3 py-2.5 text-sm text-text-primary outline-none placeholder:text-text-muted focus-visible:border-border-accent focus-visible:ring-3 focus-visible:ring-bg-accent"
            />
          </div>
          <div>
            <GroupPictureFields
              idPrefix="create-group"
              avatarUrl={null}
              coverUrl={null}
              removed={removedPictures}
              doneText={t('pictures.createDone')}
              onBusyChange={setIsUploadingPicture}
              onPicture={async (kind, mediaId) => {
                setRemovedPictures((current) => ({ ...current, [kind]: false }));
                setPictures((current) => (kind === 'avatar' ? { ...current, avatarMediaId: mediaId } : { ...current, coverMediaId: mediaId }));
              }}
              onRemove={(kind) => {
                setRemovedPictures((current) => ({ ...current, [kind]: true }));
                setPictures((current) => (kind === 'avatar' ? { ...current, avatarMediaId: null } : { ...current, coverMediaId: null }));
              }}
            />
            <p className="mt-1 text-2xs text-text-muted">{t('createGroup.picturesHint')}</p>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-text-primary select-none">
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(event) => setIsPrivate(event.target.checked)}
              className="size-4 cursor-pointer rounded border-border-strong"
            />
            {t('createGroup.private')}
          </label>
          {isError && (
            <p role="alert" className="text-2sm text-text-danger">
              {errorText ?? t('createGroup.error')}
            </p>
          )}
        </div>
        <div className="border-hairline-t flex justify-end border-border px-4 py-3">
          <Button
            variant="primary"
            onClick={submit}
            disabled={!isValid || isSubmitting || isUploadingPicture}
            className={cn('cursor-pointer disabled:cursor-default', POST_BUTTON_DISABLED_OVERRIDE)}
          >
            {isSubmitting ? t('createGroup.submitting') : t('createGroup.submit')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
