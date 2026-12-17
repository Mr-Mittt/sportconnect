import { trimText, trimTrailing } from '@/shared/lib/cleanText';
import type { UserResponse } from './types';

/**
 * The editable subset of `UserResponse` — 1:1 with `UpdateProfileRequest`
 * (`modules/user/user-api`), minus every sport-profile field (`PROFILE-4`'s
 * job, not this modal's).
 *
 * **CLIENT-REF-3:** `country` (free text) is gone — the server silently ignores it now (U16).
 * `countryId`/`regionId` replace it: per `UpdateProfileRequest`'s own "both together" rule, a
 * `countryId` present means `regionId` *replaces* the stored region (absent = cleared), so
 * `EditProfileModal` always sends both together whenever either changed, never one alone.
 * `city` is dropped too (replaced by `regionId` — see `types.ts`'s `UserResponse.city` doc).
 * `location` mirrors `UpdateProfileRequest.location` (`LocationRequest`) — only ever included
 * after a successful "Use my current location" click, same as sign-up (CLIENT-REF-2).
 */
export interface UpdateProfilePayload {
  firstName?: string;
  lastName?: string;
  username?: string;
  bio?: string;
  /** U30: a confirmed upload replaces the picture; never a raw URL (the server refuses one). */
  avatarMediaId?: string;
  coverMediaId?: string;
  removeAvatar?: boolean;
  removeCover?: boolean;
  phoneNumber?: string;
  dateOfBirth?: string;
  gender?: string;
  heightCm?: number;
  weightKg?: number;
  shoeSizeMm?: number;
  countryId?: number;
  regionId?: number;
  /** U35: `true` clears the country, the region and the stored location (never sent with the three fields it clears). */
  clearCountry?: boolean;
  location?: { latitude: number; longitude: number };
}

/** The form's local draft — the plain-text fields only (Country/Region/Language live in
 * `useGeoLocaleFieldsData`'s own state, not here — see `EditProfileModal`). Every field is a
 * string because it is bound to an input — `heightCm`/`weightKg`/`shoeSizeMm` are converted back
 * to numbers only when they are sent (same shape `sportFieldsDraft.ts`'s
 * `minPlayers`/`maxPlayers` already use). */
export interface ProfileEditDraft {
  firstName: string;
  lastName: string;
  username: string;
  bio: string;
  phoneNumber: string;
  dateOfBirth: string;
  gender: string;
  heightCm: string;
  weightKg: string;
  shoeSizeMm: string;
}

/** Seeds a draft from the server's row. Nulls become `''` so the inputs stay controlled. */
export function toProfileEditDraft(user: UserResponse): ProfileEditDraft {
  return {
    firstName: user.firstName ?? '',
    lastName: user.lastName ?? '',
    username: user.username ?? '',
    bio: user.bio ?? '',
    phoneNumber: user.phoneNumber ?? '',
    dateOfBirth: user.dateOfBirth ?? '',
    gender: user.gender ?? '',
    heightCm: user.heightCm?.toString() ?? '',
    weightKg: user.weightKg?.toString() ?? '',
    shoeSizeMm: user.shoeSizeMm?.toString() ?? '',
  };
}

/**
 * CLIENT-MEDIA-1: what the user did to one picture in the form. `mediaId` is a confirmed upload waiting for Save;
 * `removed` is a request to clear it. Picking after a remove wins (a new picture replaces), removing after a pick drops it.
 */
export interface PictureEdit {
  mediaId: string | null;
  removed: boolean;
}

export const NO_PICTURE_EDIT: PictureEdit = { mediaId: null, removed: false };

/** Adds the picture fields to a built payload. An untouched picture adds nothing (U30: an edit not touching a picture sends nothing for it). */
export function applyPictureEdits(
  payload: UpdateProfilePayload,
  user: UserResponse,
  avatar: PictureEdit,
  cover: PictureEdit,
): UpdateProfilePayload {
  const result = { ...payload };
  if (avatar.mediaId !== null) result.avatarMediaId = avatar.mediaId;
  else if (avatar.removed && user.avatarUrl !== null) result.removeAvatar = true;
  if (cover.mediaId !== null) result.coverMediaId = cover.mediaId;
  else if (cover.removed && user.coverUrl !== null) result.removeCover = true;
  return result;
}

/** Geo selection change — compared against the profile's original `countryId`/`regionId` and
 * merged into the payload by `buildProfileUpdatePayload`'s caller (`EditProfileModal`), following
 * the "both together" rule: send both whenever either changed, never one alone. */
export interface GeoSelection {
  countryId: number | null;
  regionId: number | null;
  location: { latitude: number; longitude: number } | null;
}

/** Adds the Country/Region/location fields to an already-built text-field payload, applying the
 * "both together" rule against the profile's original `countryId`/`regionId` — split out of
 * `buildProfileUpdatePayload` since this half's inputs come from `useGeoLocaleFieldsData`'s own
 * state, not `ProfileEditDraft`. */
export function applyGeoSelection(
  payload: UpdateProfilePayload,
  user: UserResponse,
  geo: GeoSelection,
): UpdateProfilePayload {
  const result = { ...payload };
  // U35: an emptied country that was set is an explicit clear (a missing countryId would mean "keep it"); a stale
  // detected location is not sent with it, the server clears that too.
  if (geo.countryId === null && user.countryId !== null) {
    result.clearCountry = true;
    return result;
  }
  if (geo.countryId !== user.countryId || geo.regionId !== user.regionId) {
    if (geo.countryId !== null) result.countryId = geo.countryId;
    if (geo.regionId !== null) result.regionId = geo.regionId;
  }
  if (geo.location !== null) {
    result.location = geo.location;
  }
  return result;
}

/**
 * Builds the `PUT /api/users/{userId}/profile` body from only the fields that
 * actually changed — same reasoning as `sportFieldsDraft.ts`'s
 * `buildUpdatePayload`: the endpoint is null-means-skip
 * (`UserServiceImpl.updateProfile()`), so sending everything every time would
 * rewrite untouched columns for no reason.
 *
 * Known limit inherited from that same null-means-skip rule: text fields
 * (`bio`/`city`/`country`/`phoneNumber`/`gender`)
 * *can* be cleared back to `''` — an empty string is still non-null, so it
 * reaches the server and clears the column. `dateOfBirth`/`heightCm`/
 * `weightKg`/`shoeSizeMm` cannot: an emptied `dateOfBirth` would send an
 * unparsable empty date string (the server has no "unset" representation for
 * a `LocalDate`), and an emptied numeric field would send `0`/`NaN`, which
 * U7's own bounds validation (50–300 / 20–300 / 10–35) would reject anyway.
 * All four are omitted from the payload instead when cleared, same as
 * `sportFieldsDraft`'s `minPlayers`/`maxPlayers`.
 */
export function buildProfileUpdatePayload(
  user: UserResponse,
  draft: ProfileEditDraft,
): UpdateProfilePayload {
  const payload: UpdateProfilePayload = {};
  const original = toProfileEditDraft(user);

  // AUTH-21: a field is sent only when it was edited (an untouched stored "bao  " stays untouched), and what is
  // sent is trimmed; the bio loses only its trailing whitespace.
  if (draft.firstName !== original.firstName) payload.firstName = trimText(draft.firstName);
  if (draft.lastName !== original.lastName) payload.lastName = trimText(draft.lastName);
  if (draft.username !== original.username) payload.username = trimText(draft.username);
  if (draft.bio !== original.bio) payload.bio = trimTrailing(draft.bio);
  if (draft.phoneNumber !== original.phoneNumber) payload.phoneNumber = trimText(draft.phoneNumber);
  if (draft.gender !== original.gender) payload.gender = draft.gender;

  if (draft.dateOfBirth !== original.dateOfBirth && draft.dateOfBirth !== '') {
    payload.dateOfBirth = draft.dateOfBirth;
  }
  if (draft.heightCm !== original.heightCm && draft.heightCm !== '') {
    payload.heightCm = Number(draft.heightCm);
  }
  if (draft.weightKg !== original.weightKg && draft.weightKg !== '') {
    payload.weightKg = Number(draft.weightKg);
  }
  if (draft.shoeSizeMm !== original.shoeSizeMm && draft.shoeSizeMm !== '') {
    payload.shoeSizeMm = Number(draft.shoeSizeMm);
  }

  return payload;
}
