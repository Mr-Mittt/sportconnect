import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  applyGeoSelection,
  buildProfileUpdatePayload,
  toProfileEditDraft,
  type ProfileEditDraft,
  type UpdateProfilePayload,
} from '@/features/profile/profileEditDraft';
import { GENDERS, MAX_BIO_LENGTH, MAX_FIRST_NAME_LENGTH, type UserResponse } from '@/features/profile/types';
import {
  GeoLocaleCountrySelect,
  GeoLocaleLanguageField,
  GeoLocaleLocationButton,
  GeoLocaleLocationHint,
  GeoLocaleReferenceError,
  GeoLocaleRegionField,
} from '@/shared/components/GeoLocaleFields';
import { useGeoLocaleFieldsData } from '@/shared/hooks/useGeoLocaleFieldsData';
import { useUnsavedChangesGuard } from '@/shared/hooks/useUnsavedChangesGuard';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { digitsOnlyInputProps, phoneNumberInputProps } from '@/shared/lib/inputGuards';
import { cleanTextInputProps } from '@/shared/lib/cleanText';
import { cn } from '@/shared/lib/utils';
import { Button, POST_BUTTON_DISABLED_OVERRIDE } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Select } from '@/shared/ui/select';
import { Textarea } from '@/shared/ui/textarea';
import type { EmailVerificationSender } from '@/features/profile/useEmailVerification';
import type { PushSubscriptionControl } from '@/features/notifications/push/usePushSubscription';
import { AccountEmailSection } from './AccountEmailSection';
import { PushNotificationsSection } from './PushNotificationsSection';
import { AccountSettingsUnsavedChangesDialog } from './AccountSettingsUnsavedChangesDialog';

/** What `AccountSettingsModal` hands its parent on Save — a profile-field payload (may be empty) plus
 * an optional language code, present only when it actually changed from the seeded preference.
 * `AppShell`'s `useEditProfileSave` fires whichever half is non-empty/defined. */
export interface AccountSettingsSavePayload {
  profile: UpdateProfilePayload;
  languageCode?: string;
}

interface AccountSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserResponse;
  /** The caller's current language preference (`UserPreferenceResponse.language`), for seeding —
   * not editable here except through this modal's own Language field. */
  languageCode: string | null;
  /** Saves; `options.onSuccess` runs once the save fully succeeded. The modal stays open on success unless the
   * caller closes it — the Save button keeps it open (ACCOUNT-3), the unsaved-changes prompt closes it. */
  onSave: (payload: AccountSettingsSavePayload, options?: { onSuccess?: () => void }) => void;
  isSaving: boolean;
  errorMessage: string | null;
  /** CLIENT-ERR-8: the reference code the last save was rejected with (`REGION_UNKNOWN` and friends), shown
   * in the geo hint line instead of `errorMessage`. */
  geoErrorCode?: string | null;
  /** ACCOUNT-4: opens the deactivate-account confirmation (owned by `AppShell`). When absent the
   * "Deactivate account" section is not rendered. */
  onDeactivate?: () => void;
  /** ACCOUNT-3: opens the change-password dialog (owned by `AppShell`). When absent the "Password" section is not rendered. */
  onChangePassword?: () => void;
  /** ACCOUNT-7: opens the change-email dialog (owned by `AppShell`). The email row renders only with this and `emailVerification`. */
  onChangeEmail?: () => void;
  /** ACCOUNT-7: the verification-mail sender behind the email row's "Get verification now" link. */
  emailVerification?: EmailVerificationSender;
  /** CLIENT-PWA-2: this device's web-push switch (owned by `AppShell`). The Notifications section renders only with this, and only where push can work. It acts at once and is not part of Save. */
  pushNotifications?: PushSubscriptionControl;
  /** CLIENT-I18N-6 convention: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * ACCOUNT-1's Account Settings modal, opened from `TopBar`'s avatar dropdown. It took over
 * everything PROFILE-5's Edit Profile modal used to edit except avatar/cover (those stay in
 * `EditProfileModal`). Presentational and controlled, same shape as
 * `AddSportModal`/`CreateGroupModal`: the parent owns `useEditProfileSave()`
 * and passes `onSave`/`isSaving`/`errorMessage` down. Resets on every *open*
 * via a changing `key` prop from the parent (same reasoning as
 * `AddSportModal`/`CreateGroupModal` — avoids a setState-in-effect reset).
 *
 * Fields cover every non-sport-profile `UpdateProfileRequest` field —
 * widened at pickup (2026-08-27, user decision) from the original 8 to all
 * 14, since the extra 6 (`phoneNumber`/`dateOfBirth`/`gender`/`heightCm`/
 * `weightKg`/`shoeSizeMm`) live on the exact same row/endpoint. See the
 * ticket doc's Delta for the full reasoning.
 *
 * **CLIENT-REF-3:** the free-text City input is gone — `GeoLocaleCountrySelect`/
 * `GeoLocaleRegionField`/`GeoLocaleLanguageField`/the location button (the same shared building
 * blocks sign-up/`RegisterForm` uses) take its place, via `useGeoLocaleFieldsData` wired directly
 * here — same "owns its own field state locally" precedent `RegisterForm` already set, not lifted
 * to `ProfilePage`. Seeded from `user.countryId`/`regionId` and the `languageCode` prop, each
 * pre-marked touched when non-null (see `useGeoLocaleFieldsData`'s `initial` param) so the mount's
 * silent geo-resolve never silently overwrites an already-stored choice. Language is a preference,
 * not a profile field — `onSave` reports it separately from `profile`, only when it actually
 * changed, so the parent can save it via its own `PUT /users/me/preferences` call in the same Save
 * action without conflating the two endpoints' error states.
 *
 * **Unsaved-changes guard (ACCOUNT-5):** every way of closing the modal (header close, Esc, outside
 * click) goes through `useUnsavedChangesGuard(isDirty)`: with edits pending it stacks
 * `AccountSettingsUnsavedChangesDialog` (Keep editing / Discard / Save) instead of closing. The
 * hook also blocks an in-app route change (browser Back) and adds the native `beforeunload` prompt.
 * It needs the app's data router (`useBlocker`); the parent unmounts the modal on a successful save
 * or discard. "Unsaved" here means *the user edited something* (`hasUserEdits`), deliberately narrower
 * than `isDirty` (what enables Save): a user with no stored language or country gets the UI locale and
 * the silent geo-detection pre-filled, which makes `isDirty` true on open without a single edit. The deactivate flow signs out by unmounting this modal first, so it never trips the guard.
 */
export function AccountSettingsModal({
  isOpen,
  onClose,
  user,
  languageCode,
  onSave,
  isSaving,
  errorMessage,
  geoErrorCode = null,
  onDeactivate,
  onChangePassword,
  onChangeEmail,
  emailVerification,
  pushNotifications,
  i18nOverridePrefix,
}: AccountSettingsModalProps) {
  const t = useOverridableText('accountSettings', i18nOverridePrefix);
  const { t: tCommon } = useTranslation('common');
  const { t: tEnums } = useTranslation('enums');
  const [draft, setDraft] = useState<ProfileEditDraft>(() => toProfileEditDraft(user));
  const showInvalidPhoneHint = user.phoneStatus === 'INVALID' && draft.phoneNumber === (user.phoneNumber ?? '');
  const geoLocale = useGeoLocaleFieldsData({
    languageCode,
    countryId: user.countryId,
    regionId: user.regionId,
  });
  const { applyServerErrorCode } = geoLocale;
  useEffect(() => {
    applyServerErrorCode(geoErrorCode);
  }, [geoErrorCode, applyServerErrorCode]);

  // Geo/language fields are pre-filled by detection, so "the user touched one" is tracked at the handlers.
  const [hasGeoEdit, setHasGeoEdit] = useState(false);
  const markGeoEdit =
    <Args extends unknown[]>(handler: (...args: Args) => void) =>
    (...args: Args) => {
      setHasGeoEdit(true);
      handler(...args);
    };

  const set = <K extends keyof ProfileEditDraft>(key: K, value: ProfileEditDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const textPayload = buildProfileUpdatePayload(user, draft);
  const profilePayload = applyGeoSelection(textPayload, user, {
    countryId: geoLocale.countryId,
    regionId: geoLocale.regionId,
    location:
      geoLocale.latitude !== null && geoLocale.longitude !== null
        ? { latitude: geoLocale.latitude, longitude: geoLocale.longitude }
        : null,
  });
  const changedLanguageCode =
    geoLocale.languageCode !== null && geoLocale.languageCode !== languageCode
      ? geoLocale.languageCode
      : undefined;
  const isDirty = Object.keys(profilePayload).length > 0 || changedLanguageCode !== undefined;
  const hasUserEdits = Object.keys(textPayload).length > 0 || hasGeoEdit;
  const leaveGuard = useUnsavedChangesGuard(hasUserEdits);

  // ACCOUNT-8: a first name that is being saved must not be blank. Checked on Save (not while typing), only when the
  // payload would send it, so an account whose stored first name is already empty can still save its other fields.
  const [firstNameError, setFirstNameError] = useState(false);
  const firstNameIsBlank = profilePayload.firstName !== undefined && profilePayload.firstName.trim() === '';
  /** Saves unless the first name is blank; then shows the inline error and moves focus to the field. */
  const saveChecked = (options?: { onSuccess?: () => void }) => {
    if (firstNameIsBlank) {
      setFirstNameError(true);
      document.getElementById('account-settings-first-name')?.focus();
      return;
    }
    onSave({ profile: profilePayload, languageCode: changedLanguageCode }, options);
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && leaveGuard.guard(onClose)}>
        <DialogContent fixedHeight fixedHeightVh={72} className="max-w-[35rem]">
          <DialogHeader title={t('title')} className="border-hairline-b border-border px-4 py-3" />
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              saveChecked({ onSuccess: () => setHasGeoEdit(false) });
            }}
          >
            <div className="flex flex-1 flex-col gap-3.5 overflow-y-auto px-4 py-3.5">
              <h4 className="text-2sm font-semibold text-text-secondary">{t('section.profile')}</h4>
              <div className="flex gap-3">
                <div className="flex-1">
                  <Label htmlFor="account-settings-first-name">{t('field.firstName')} *</Label>
                  <Input
                    id="account-settings-first-name"
                    {...cleanTextInputProps(draft.firstName, (next) => set('firstName', next))}
                    maxLength={MAX_FIRST_NAME_LENGTH}
                    aria-required="true"
                    aria-invalid={firstNameError || undefined}
                    aria-describedby={firstNameError ? 'account-settings-first-name-error' : undefined}
                    onChangeCapture={() => setFirstNameError(false)}
                  />
                  {firstNameError && (
                    <p id="account-settings-first-name-error" className="mt-1 text-2sm text-text-danger">
                      {t('field.firstNameRequired')}
                    </p>
                  )}
                </div>
                <div className="flex-1">
                  <Label htmlFor="account-settings-last-name">{t('field.lastName')}</Label>
                  <Input
                    id="account-settings-last-name"
                    {...cleanTextInputProps(draft.lastName, (next) => set('lastName', next))}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="account-settings-username">{t('field.username')}</Label>
                <Input
                  id="account-settings-username"
                  {...cleanTextInputProps(draft.username, (next) => set('username', next))}
                />
              </div>
              <div>
                <Label htmlFor="account-settings-bio">{t('field.bio')}</Label>
                <Textarea
                  id="account-settings-bio"
                  value={draft.bio}
                  maxLength={MAX_BIO_LENGTH}
                  onChange={(event) => set('bio', event.target.value.slice(0, MAX_BIO_LENGTH))}
                />
                <p className="mt-1 text-right text-2xs text-text-muted">
                  {draft.bio.length}/{MAX_BIO_LENGTH}
                </p>
              </div>

              {/* CLIENT-REF-3: Country + Region replace the old free-text City/Country row — same
                  icon-button-beside-select composition RegisterForm uses (GeoLocaleCountrySelect has
                  no Label of its own, see that component's doc comment). Legacy-unmatched-text edge
                  case: user.countryId === null but user.country holds old free text — no hint any more
                  (owner, 2026-12-16): the select is simply empty until a real country is picked. */}
              <div className="flex gap-3">
                <div className="flex-1">
                  <Label htmlFor="geo-locale-country">{tCommon('geoLocaleFields.country')}</Label>
                  <div className="flex items-center gap-2">
                    <GeoLocaleLocationButton
                      isGeolocationSupported={geoLocale.isGeolocationSupported}
                      isRequestingLocation={geoLocale.isRequestingLocation}
                      onUseMyLocation={markGeoEdit(geoLocale.onUseMyLocation)}
                      className="shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <GeoLocaleCountrySelect
                        countries={geoLocale.countries}
                        isReferenceError={geoLocale.isReferenceError}
                        countryId={geoLocale.countryId}
                        onCountryChange={markGeoEdit(geoLocale.onCountryChange)}
                      />
                    </div>
                  </div>
                </div>
                <div className="flex-1">
                  <GeoLocaleRegionField
                    regions={geoLocale.regions}
                    countryId={geoLocale.countryId}
                    isReferenceError={geoLocale.isReferenceError}
                    isRegionsError={geoLocale.isRegionsError}
                    regionId={geoLocale.regionId}
                    onRegionChange={markGeoEdit(geoLocale.onRegionChange)}
                  />
                </div>
              </div>
              <GeoLocaleLocationHint geoHint={geoLocale.geoHint} serverGeoCode={geoLocale.serverGeoCode} />
              <GeoLocaleReferenceError isReferenceError={geoLocale.isReferenceError} />

              <h4 className="mt-1 text-2sm font-semibold text-text-secondary">{t('section.contact')}</h4>
              <div className="flex gap-3">
                <div className="flex-1">
                  <Label htmlFor="account-settings-phone-number">{t('field.phoneNumber')}</Label>
                  <Input
                    id="account-settings-phone-number"
                    {...cleanTextInputProps(draft.phoneNumber, (next) => set('phoneNumber', next))}
                    maxLength={20}
                    type="tel"
                    {...phoneNumberInputProps}
                    aria-describedby={showInvalidPhoneHint ? 'account-settings-phone-hint' : undefined}
                  />
                  {/* U25: the server keeps a number it could not parse (status INVALID) instead of refusing it, so
                      this hint is the only signal. It describes the saved value, so it goes away as soon as the
                      user edits the field. */}
                  {showInvalidPhoneHint && (
                    <p id="account-settings-phone-hint" className="mt-1 text-2xs text-text-danger">
                      {t('phoneInvalid')}
                    </p>
                  )}
                </div>
                {/* CLIENT-REF-3: Language pairs with Phone number, same pairing RegisterForm uses. */}
                <div className="flex-1">
                  <GeoLocaleLanguageField
                    languages={geoLocale.languages}
                    isReferenceError={geoLocale.isReferenceError}
                    languageCode={geoLocale.languageCode}
                    onLanguageChange={markGeoEdit(geoLocale.onLanguageChange)}
                  />
                </div>
              </div>

              <h4 className="mt-1 text-2sm font-semibold text-text-secondary">{t('section.personal')}</h4>
              <div className="flex gap-3">
                <div className="flex-1">
                  <Label htmlFor="account-settings-date-of-birth">{t('field.dateOfBirth')}</Label>
                  <Input
                    id="account-settings-date-of-birth"
                    type="date"
                    value={draft.dateOfBirth}
                    onChange={(event) => set('dateOfBirth', event.target.value)}
                  />
                </div>
                <div className="flex-1">
                  <Label htmlFor="account-settings-gender">{t('field.gender')}</Label>
                  <Select
                    id="account-settings-gender"
                    value={draft.gender}
                    onChange={(event) => set('gender', event.target.value)}
                  >
                    <option value="">{tEnums('gender.unspecified')}</option>
                    {GENDERS.map((gender) => (
                      <option key={gender} value={gender}>
                        {tEnums(`gender.${gender}`)}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div className="flex gap-3">
                <div className="flex-1">
                  <Label htmlFor="account-settings-height">{t('field.heightCm')}</Label>
                  <Input
                    id="account-settings-height"
                    type="number"
                    {...digitsOnlyInputProps}
                    min={50}
                    max={300}
                    value={draft.heightCm}
                    onChange={(event) => set('heightCm', event.target.value)}
                  />
                </div>
                <div className="flex-1">
                  <Label htmlFor="account-settings-weight">{t('field.weightKg')}</Label>
                  <Input
                    id="account-settings-weight"
                    type="number"
                    {...digitsOnlyInputProps}
                    min={20}
                    max={300}
                    value={draft.weightKg}
                    onChange={(event) => set('weightKg', event.target.value)}
                  />
                </div>
                <div className="flex-1">
                  <Label htmlFor="account-settings-shoe-size">{t('field.shoeSizeMm')}</Label>
                  <Input
                    id="account-settings-shoe-size"
                    type="number"
                    {...digitsOnlyInputProps}
                    min={10}
                    max={500}
                    value={draft.shoeSizeMm}
                    onChange={(event) => set('shoeSizeMm', event.target.value)}
                  />
                </div>
              </div>

              {errorMessage !== null && (
                <p role="alert" className="text-2sm text-text-danger">
                  {errorMessage}
                </p>
              )}

              {onChangeEmail && emailVerification && (
                <AccountEmailSection
                  email={user.email}
                  isVerified={user.isEmailVerified}
                  verification={emailVerification}
                  onChangeEmail={onChangeEmail}
                  i18nOverridePrefix={i18nOverridePrefix}
                />
              )}

              {pushNotifications && (
                <PushNotificationsSection
                  status={pushNotifications.status}
                  isBusy={pushNotifications.isBusy}
                  errorMessage={pushNotifications.errorMessage}
                  onEnable={() => void pushNotifications.enable()}
                  onDisable={() => void pushNotifications.disable()}
                  i18nOverridePrefix={i18nOverridePrefix}
                />
              )}

              {onChangePassword && (
                <section className="mt-1 border-t border-border pt-3.5">
                  <h4 className="mb-2 text-2sm font-semibold text-text-secondary">{t('section.password')}</h4>
                  <Button type="button" variant="outline" size="sm" onClick={onChangePassword}>
                    {t('password.action')}
                  </Button>
                </section>
              )}

              {onDeactivate && (
                <section className="mt-1 border-t border-border pt-3.5">
                  <h4 className="text-2sm font-semibold text-text-danger">{t('section.deactivate')}</h4>
                  <p className="mt-1 mb-2 text-2sm text-text-secondary">{t('deactivate.description')}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onDeactivate}
                    className="border-text-danger text-text-danger hover:bg-bg-accent"
                  >
                    {t('deactivate.action')}
                  </Button>
                </section>
              )}
            </div>

            <div className="border-hairline-t flex justify-end border-border px-4 py-3">
              <Button
                type="submit"
                variant="primary"
                disabled={!isDirty || isSaving}
                className={cn('cursor-pointer disabled:cursor-default', POST_BUTTON_DISABLED_OVERRIDE)}
              >
                {isSaving ? t('saving') : t('save')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <AccountSettingsUnsavedChangesDialog
        isOpen={leaveGuard.isLeaveDialogOpen}
        onCancel={leaveGuard.cancelLeave}
        onDiscard={() => {
          leaveGuard.proceed();
          onClose();
        }}
        onSave={() => {
          // ACCOUNT-8: a blank first name cannot be saved from here either; close this prompt so the field's error shows.
          if (firstNameIsBlank) leaveGuard.cancelLeave();
          saveChecked({
            onSuccess: () => {
              leaveGuard.proceed();
              onClose();
            },
          });
        }}
        isSaving={isSaving}
        saveErrorMessage={errorMessage}
      />
    </>
  );
}
