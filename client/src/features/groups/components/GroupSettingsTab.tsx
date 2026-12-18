import { useEffect, useRef, useState } from 'react';
import type { Group, GroupInfo, GroupSettings, UpdateGroupSettingsPayload } from '@/features/feed/types';
import { Button } from '@/shared/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/shared/ui/collapsible';
import { Label } from '@/shared/ui/label';
import { isGroupManager } from '@/shared/lib/groupRole';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Textarea } from '@/shared/ui/textarea';
import { Switch } from '@/shared/ui/switch';
import { ToggleFieldRow } from './ToggleFieldRow';
import { ChoiceDialog } from '../sessionConfig/components/ChoiceDialog';
import { GroupSessionsConfigSection } from '../sessionConfig/components/GroupSessionsConfigSection';
import { useSettingsDirtyStore } from '@/app/settingsDirtyStore';
import { GroupGeoSection } from './GroupGeoSection';
import { GroupPicturesSection } from './GroupPicturesSection';
import { GroupFundSection } from '../fund/components/GroupFundSection';
import type { GroupFundSettingData } from '../fund/useGroupFundSetting';
import { GroupStatisticsSection } from '../sessionConfig/components/GroupStatisticsSection';
import { GroupStatsConfigSections, type StatsConfigPart } from '../sessionConfig/components/GroupStatsConfigSections';
import type { GroupSessionsConfigData } from '../sessionConfig/useGroupSessionsConfigData';
import type { GroupStatisticsSettingData } from '../sessionConfig/useGroupStatisticsSetting';
import type { GroupStatsResetSettingData } from '../sessionConfig/useGroupStatsResetSetting';
import { GroupStatsResetSection } from '../sessionConfig/components/GroupStatsResetSection';

interface TextFieldRowProps {
  id: string;
  label: string;
  value: string;
  canEdit: boolean;
  isLoading: boolean;
  isError: boolean;
  emptyText: string;
  onChange: (value: string) => void;
  /** Fired when the field loses focus: the caller saves the draft. */
  onBlur: () => void;
  /** The failure of this field's last save; absent when there is none. */
  errorText?: string;
  t: ReturnType<typeof useOverridableText>;
}

/** One `GroupInfo` free-text row (rules/schedule): typing is a draft, leaving the field saves it (CLIENT-GROUP-SESSION-4), a failure shows under the field. */
function TextFieldRow({
  id,
  label,
  value,
  canEdit,
  isLoading,
  isError,
  emptyText,
  onChange,
  onBlur,
  errorText,
  t,
}: TextFieldRowProps) {
  return (
    <div className="border-hairline-t border-border pt-3.5">
      <Label htmlFor={id}>{label}</Label>
      {isLoading ? (
        <p className="text-2sm text-text-muted">{t('settings.loading')}</p>
      ) : isError ? (
        <p role="alert" className="text-2sm text-text-danger">
          {t('settings.loadError')}
        </p>
      ) : canEdit ? (
        <>
          <Textarea id={id} value={value} onChange={(event) => onChange(event.target.value)} onBlur={onBlur} />
          {errorText !== undefined && (
            <p role="alert" className="mt-1 text-2xs text-text-danger">
              {errorText}
            </p>
          )}
        </>
      ) : (
        <p className="text-2sm text-text-secondary">{value !== '' ? value : emptyText}</p>
      )}
    </div>
  );
}

/**
 * CLIENT-GROUP-UI-1: a section's title is told from its content by a line under the title and by the content sitting a little to
 * the right of it (owner, 2026-11-22).
 */
const SECTION_TITLE = 'border-hairline-b rounded-b-none border-border pb-2';
const SECTION_CONTENT = 'flex flex-col gap-2 pl-6 pt-3';

/**
 * A section's title with a short hint beside it saying what is in the section (owner, 2026-11-22). The button keeps the title as
 * its name (`aria-label`) and the hint is its description, so a screen reader hears "General, collapsed, <hint>" and the
 * button's accessible name stays the title.
 */
function SectionTitle({ id, title, hint }: { id: string; title: string; hint: string }) {
  return (
    <CollapsibleTrigger className={SECTION_TITLE} aria-label={title} aria-describedby={id}>
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span className="text-sm font-semibold text-text-primary">{title}</span>
        <span id={id} className="text-2xs font-normal text-text-muted">
          {hint}
        </span>
      </span>
    </CollapsibleTrigger>
  );
}

interface GroupSettingsTabProps {
  group: Group;
  /** `Group.currentUserRole` — `'group_owner' | 'group_admin' | 'group_member' | null`. */
  currentUserRole: string | null;
  onUpdatePrivacy: (isPrivate: boolean) => void;
  isUpdatingPrivacy: boolean;
  isUpdatePrivacyError: boolean;
  /** CLIENT-ERR-5: the specific localized line for a coded failure; each falls back to its static line. */
  privacyErrorText?: string;
  /** CLIENT-GROUP-GEO-1: saves the group's country and region (one `PUT`); the section shows the failure under its own Save. */
  onSaveGeo?: (geo: { countryId: number; regionId: number }) => void;
  isSavingGeo?: boolean;
  isSaveGeoError?: boolean;
  saveGeoErrorText?: string;
  onLeave: () => void;
  isLeaving: boolean;
  isLeaveError: boolean;
  leaveErrorText?: string;
  onRequestDelete: () => void;
  /** GRP-2 — undefined while loading, per `useGroupSettings`. */
  groupSettings: GroupSettings | undefined;
  isSettingsLoading: boolean;
  isSettingsError: boolean;
  onUpdateSetting: <K extends keyof UpdateGroupSettingsPayload>(
    key: K,
    value: UpdateGroupSettingsPayload[K],
  ) => void;
  /** GRP-2 (rules/schedule) — undefined while loading, per `useGroupGeneralData`. */
  groupInfo: GroupInfo | undefined;
  isGroupInfoLoading: boolean;
  isGroupInfoError: boolean;
  onUpdateGroupInfoField: (key: 'rules' | 'schedule', value: string) => void;
  /** Leaving a rules/schedule field saves it (CLIENT-GROUP-SESSION-4); `groupInfoFieldError` is the last failed one, shown under that field. */
  onCommitGroupInfoField: (key: 'rules' | 'schedule') => void;
  groupInfoFieldError: { key: 'rules' | 'schedule'; text?: string } | null;
  /** True while a Permission toggle is dirty (owner only): the Save button of the Permission section. */
  hasUnsavedPermissionChanges: boolean;
  onSavePermission: () => void;
  /** CLIENT-SESSION-62: the Permission section's Undo: drops the unsaved toggles (asked first). */
  onUndoPermission?: () => void;
  /** CLIENT-SESSION-62: the Permission fields with an unsaved change (their rows blink on "Check unsaved changes"). */
  changedPermissionFields?: readonly string[];
  isSavingPermission: boolean;
  isSavePermissionError: boolean;
  savePermissionErrorText?: string;
  /** CLIENT-GROUP-SESSION-4: the Sessions section's data and actions. */
  sessionsConfig: GroupSessionsConfigData;
  /** CLIENT-SESSION-60: the "Statistics and leaderboard" section's data; the section is not rendered while its switch is not a boolean. */
  statisticsSetting: GroupStatisticsSettingData;
  /** CLIENT-SESSION-82: the leaderboard-reset row of the statistics section; the row is not rendered without it (or while the group's sport has statistics off). */
  statsReset?: GroupStatsResetSettingData;
  /** CLIENT-SESSION-62: a part of the statistics section to open (the Leaderboard's "Change"); `onStatsFocusHandled` is called once it is open. */
  statsFocusPart?: StatsConfigPart | null;
  onStatsFocusHandled?: () => void;
  /** CLIENT-GROUP-FUND-1: the "Group fund" section's data; it is shown to the owner and admins always, to a plain member only while the fund is on. */
  fundSetting?: GroupFundSettingData;
  /** The signed-in user's id, to mark "(you)" in the Treasurer picker. */
  currentUserId?: string | null;
  /** CLIENT-GROUP-FUND-1: the Fund tab asked for the Group fund section to open; `onFundFocusHandled` is called once it is open and scrolled to. */
  fundFocus?: boolean;
  onFundFocusHandled?: () => void;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * Settings tab (`design-reference-group-feed.html`'s Settings, extended per
 * GRP-1's decided scope, then GRP-2 — see `client/docs/BACKLOG_MVP.md`).
 * The Notifications toggle shown in the reference has no backing endpoint
 * anywhere and stays out of scope.
 *
 * Three collapsible sections, all collapsed by default (CLIENT-GROUP-SESSION-4; no design
 * reference for this split — it's a GRP-2 request, not a mockup):
 * - **General** ("group properties"): group name/description (read-only
 *   display), Privacy, rules/schedule, and the read-only Group type row.
 *   Privacy applies immediately on click (GRP-1, unchanged); rules/schedule
 *   are typed as a draft and saved when the field loses focus (CLIENT-GROUP-SESSION-4;
 *   a failed save keeps the draft and shows under the field).
 * - **Permission** ("group settings"): the three `GroupSettings` toggles.
 *   Owner-only edit (B7's real `updateGroupSettings` gating — stricter than
 *   Privacy/rules/schedule's owner+admin `updateGroup`); admin and member
 *   see the current value as plain text.
 *
 * - **Sessions** (CLIENT-GROUP-SESSION-4): regular-session generation, its
 *   recurrence mode and the configurations; each action saves at once.
 *
 * The Permission section has its own Save button (owner only, since only the
 * owner edits the toggles), disabled until a toggle is dirty. Leaving the
 * tab/group/page with a pending draft (a toggle, or a rules/schedule save that
 * failed) is guarded by the parent's `useSettingsUnsavedGuard`. Leave Group asks
 * for confirmation first.
 *
 * Member: no Delete button. Admin: no Delete button. Owner: Delete Group
 * button at the very bottom (`DELETE /api/groups/{groupId}` is owner-only).
 * Leave Group is available to any non-owner member; the owner must transfer
 * ownership first (existing backend rule) — disabled with an explanatory
 * note here rather than letting it 400.
 */
export function GroupSettingsTab({
  group,
  currentUserRole,
  onUpdatePrivacy,
  isUpdatingPrivacy,
  isUpdatePrivacyError,
  privacyErrorText,
  onSaveGeo,
  isSavingGeo = false,
  isSaveGeoError = false,
  saveGeoErrorText,
  onLeave,
  isLeaving,
  isLeaveError,
  leaveErrorText,
  onRequestDelete,
  groupSettings,
  isSettingsLoading,
  isSettingsError,
  onUpdateSetting,
  groupInfo,
  isGroupInfoLoading,
  isGroupInfoError,
  onUpdateGroupInfoField,
  onCommitGroupInfoField,
  groupInfoFieldError,
  hasUnsavedPermissionChanges,
  onSavePermission,
  onUndoPermission,
  changedPermissionFields = [],
  isSavingPermission,
  isSavePermissionError,
  savePermissionErrorText,
  sessionsConfig,
  statisticsSetting,
  statsReset,
  statsFocusPart = null,
  onStatsFocusHandled,
  fundSetting,
  currentUserId = null,
  fundFocus = false,
  onFundFocusHandled,
  i18nOverridePrefix,
}: GroupSettingsTabProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const isOwner = currentUserRole === 'group_owner';
  const canEdit = isGroupManager(currentUserRole);

  // Every section starts collapsed (owner, 2026-11-20, CLIENT-GROUP-SESSION-4).
  const [isGeneralOpen, setIsGeneralOpen] = useState(false);
  const [isPermissionOpen, setIsPermissionOpen] = useState(false);
  const [isSessionsOpen, setIsSessionsOpen] = useState(false);
  const [isStatisticsOpen, setIsStatisticsOpen] = useState(false);
  const [isFundOpen, setIsFundOpen] = useState(false);
  const fundSectionRef = useRef<HTMLDivElement | null>(null);
  const [isLeaveConfirmOpen, setIsLeaveConfirmOpen] = useState(false);
  // CLIENT-SESSION-62: a request to show a part of the statistics section opens the section too (the part opens itself).
  if (statsFocusPart !== null && !isStatisticsOpen) setIsStatisticsOpen(true);
  // CLIENT-GROUP-FUND-1: the Fund tab's "Open fund settings" opens its section too (then the effect below scrolls to it and clears the request).
  if (fundFocus && !isFundOpen) setIsFundOpen(true);
  useEffect(() => {
    if (!fundFocus || !isFundOpen) return;
    fundSectionRef.current?.scrollIntoView?.({ block: 'start' });
    onFundFocusHandled?.();
  }, [fundFocus, isFundOpen, onFundFocusHandled]);
  // "Check unsaved changes" can ask for the Permission or the General section (noticed while rendering, once per request).
  const openRequest = useSettingsDirtyStore((state) => state.openRequest);
  const blinking = useSettingsDirtyStore((state) => state.blinking);
  const [seenOpenNonce, setSeenOpenNonce] = useState(() => useSettingsDirtyStore.getState().openRequest?.nonce ?? 0);
  if (openRequest !== null && openRequest.nonce !== seenOpenNonce) {
    setSeenOpenNonce(openRequest.nonce);
    if (openRequest.id === 'permission') setIsPermissionOpen(true);
    else setIsGeneralOpen(true);
  }
  const [isUndoPermissionOpen, setIsUndoPermissionOpen] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <Collapsible open={isGeneralOpen} onOpenChange={setIsGeneralOpen}>
        <SectionTitle id="group-settings-general-hint" title={t('settings.general')} hint={t('settings.generalHint')} />
        <CollapsibleContent className={`${SECTION_CONTENT} ${blinking === 'general' ? 'settings-blink' : ''}`}>
          <div>
            <div className="text-sm font-medium text-text-primary">{group.groupName}</div>
            {group.description !== null && group.description !== '' && (
              <p className="mt-1 text-2sm text-text-secondary">{group.description}</p>
            )}
          </div>

          <div className="border-hairline-t flex items-center justify-between border-border pt-3.5">
            <div>
              <div className="text-2sm font-medium text-text-primary">{t('settings.privateGroup')}</div>
              <div className="text-2xs text-text-muted">{t('settings.privacyDesc')}</div>
            </div>
            {canEdit ? (
              <Switch
                checked={group.isPrivate}
                onCheckedChange={onUpdatePrivacy}
                disabled={isUpdatingPrivacy}
                aria-label={t('settings.privateGroup')}
              />
            ) : (
              <span className="text-2sm text-text-secondary">{group.isPrivate ? t('settings.private') : t('settings.public')}</span>
            )}
          </div>
          {isUpdatePrivacyError && (
            <p role="alert" className="-mt-2.5 text-2xs text-text-danger">
              {privacyErrorText ?? t('settings.privacyError')}
            </p>
          )}
          {!canEdit && (
            <p className="-mt-2.5 text-2xs text-text-muted">{t('settings.ownerAdminOnly')}</p>
          )}

          {canEdit && <GroupPicturesSection groupId={group.id} avatarUrl={group.avatarUrl} coverUrl={group.coverUrl} />}

          <GroupGeoSection
            key={`${group.id}-${group.countryId}-${group.regionId}`}
            countryId={group.countryId}
            regionId={group.regionId}
            canEdit={canEdit && onSaveGeo !== undefined}
            onSave={(geo) => onSaveGeo?.(geo)}
            isSaving={isSavingGeo}
            isError={isSaveGeoError}
            errorText={saveGeoErrorText}
            i18nOverridePrefix={i18nOverridePrefix}
          />

          <TextFieldRow
            t={t}
            id="group-rules"
            label={t('settings.rules')}
            value={groupInfo?.rules ?? ''}
            canEdit={canEdit}
            isLoading={isGroupInfoLoading}
            isError={isGroupInfoError}
            emptyText={t('settings.rulesEmpty')}
            onChange={(value) => onUpdateGroupInfoField('rules', value)}
            onBlur={() => onCommitGroupInfoField('rules')}
            errorText={groupInfoFieldError?.key === 'rules' ? (groupInfoFieldError.text ?? t('settings.saveError')) : undefined}
          />

          <TextFieldRow
            t={t}
            id="group-schedule"
            label={t('settings.schedule')}
            value={groupInfo?.schedule ?? ''}
            canEdit={canEdit}
            isLoading={isGroupInfoLoading}
            isError={isGroupInfoError}
            emptyText={t('settings.scheduleEmpty')}
            onChange={(value) => onUpdateGroupInfoField('schedule', value)}
            onBlur={() => onCommitGroupInfoField('schedule')}
            errorText={groupInfoFieldError?.key === 'schedule' ? (groupInfoFieldError.text ?? t('settings.saveError')) : undefined}
          />

          <div className="border-hairline-t flex items-center justify-between border-border pt-3.5">
            <div>
              <div className="text-2sm font-medium text-text-primary">{t('settings.groupType')}</div>
              <div className="text-2xs text-text-muted">{t('settings.groupTypeDesc')}</div>
            </div>
            {isSettingsLoading ? (
              <span className="text-2sm text-text-muted">{t('settings.loading')}</span>
            ) : isSettingsError ? (
              <span role="alert" className="text-2sm text-text-danger">
                {t('settings.loadError')}
              </span>
            ) : (
              <span className="text-2sm text-text-secondary">{groupSettings?.groupTypeName}</span>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>

      <Collapsible open={isPermissionOpen} onOpenChange={setIsPermissionOpen}>
        <SectionTitle id="group-settings-permission-hint" title={t('settings.permission')} hint={t('settings.permissionHint')} />
        <CollapsibleContent className={SECTION_CONTENT}>
          {isSettingsError ? (
            <p role="alert" className="text-2sm text-text-danger">
              {t('settings.permissionLoadError')}
            </p>
          ) : (
            <>
              <ToggleFieldRow
                t={t}
                label={t('settings.allowPosts')}
                description={t('settings.allowPostsDesc')}
                value={groupSettings?.allowMemberPosts ?? false}
                canEdit={isOwner}
                onChange={(value) => onUpdateSetting('allowMemberPosts', value)}
                blink={blinking === 'permission' && changedPermissionFields.includes('allowMemberPosts')}
              />
              <ToggleFieldRow
                t={t}
                label={t('settings.requireApproval')}
                description={t('settings.requireApprovalDesc')}
                value={groupSettings?.requirePostApproval ?? false}
                canEdit={isOwner}
                onChange={(value) => onUpdateSetting('requirePostApproval', value)}
                blink={blinking === 'permission' && changedPermissionFields.includes('requirePostApproval')}
              />
              <ToggleFieldRow
                t={t}
                label={t('settings.allowInvites')}
                description={t('settings.allowInvitesDesc')}
                value={groupSettings?.allowMemberInvites ?? false}
                canEdit={isOwner}
                onChange={(value) => onUpdateSetting('allowMemberInvites', value)}
                blink={blinking === 'permission' && changedPermissionFields.includes('allowMemberInvites')}
              />
              {!isOwner && (
                <p className="-mt-2.5 text-2xs text-text-muted">{t('settings.ownerOnly')}</p>
              )}
              {isOwner && (
                <div
                  className="border-hairline-t flex items-center justify-between gap-2 border-border pt-3.5"
                  data-testid="permission-footer"
                >
                  {isSavePermissionError ? (
                    <p role="alert" className="text-2xs text-text-danger">
                      {savePermissionErrorText ?? t('settings.saveError')}
                    </p>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-2">
                    {onUndoPermission !== undefined && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setIsUndoPermissionOpen(true)}
                        disabled={!hasUnsavedPermissionChanges || isSavingPermission}
                      >
                        {t('settings.undo')}
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={onSavePermission}
                      disabled={!hasUnsavedPermissionChanges || isSavingPermission}
                    >
                      {isSavingPermission ? t('settings.saving') : t('settings.save')}
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CollapsibleContent>
      </Collapsible>

      <Collapsible open={isSessionsOpen} onOpenChange={setIsSessionsOpen}>
        <SectionTitle id="group-settings-sessions-hint" title={t('settings.sessions.title')} hint={t('settings.sessions.hint')} />
        <CollapsibleContent className={SECTION_CONTENT}>
          <GroupSessionsConfigSection canEdit={canEdit} data={sessionsConfig} groupName={group.groupName} i18nOverridePrefix={i18nOverridePrefix} />
        </CollapsibleContent>
      </Collapsible>

      {/* CLIENT-SESSION-60: hidden while the group's sport has statistics off (the settings answer carries null). */}
      {typeof statisticsSetting.statisticsEnabled === 'boolean' && (
        <Collapsible open={isStatisticsOpen} onOpenChange={setIsStatisticsOpen}>
          <SectionTitle id="group-settings-statistics-hint" title={t('settings.statistics.title')} hint={t('settings.statistics.sectionHint')} />
          {/* kept mounted while collapsed (hidden): a part with unsaved changes must not lose them, or its flag, by being folded away */}
          <div hidden={!isStatisticsOpen} className={SECTION_CONTENT}>
            <GroupStatisticsSection canEdit={canEdit} data={statisticsSetting} i18nOverridePrefix={i18nOverridePrefix} />
            {statsReset !== undefined && <GroupStatsResetSection canEdit={canEdit} data={statsReset} i18nOverridePrefix={i18nOverridePrefix} />}
            <GroupStatsConfigSections
              key={group.id}
              groupId={group.id}
              sportId={group.sportId}
              canEdit={canEdit}
              switchOn={statisticsSetting.statisticsEnabled}
              focusPart={statsFocusPart}
              onFocusHandled={onStatsFocusHandled}
              i18nOverridePrefix={i18nOverridePrefix}
            />
          </div>
        </Collapsible>
      )}

      {/* CLIENT-GROUP-FUND-1: the owner and admins always; a plain member only while the fund is on (a member never sees a disabled fund). */}
      {fundSetting !== undefined && (canEdit || fundSetting.fund?.enabled === true) && (
        <div ref={fundSectionRef}>
          <Collapsible open={isFundOpen} onOpenChange={setIsFundOpen}>
            <SectionTitle id="group-settings-fund-hint" title={t('settings.fund.title')} hint={t('settings.fund.hint')} />
            <CollapsibleContent className={SECTION_CONTENT}>
              <GroupFundSection canEdit={canEdit} data={fundSetting} currentUserId={currentUserId} i18nOverridePrefix={i18nOverridePrefix} />
            </CollapsibleContent>
          </Collapsible>
        </div>
      )}

      <div className="border-hairline-t border-border pt-3.5">
        <Button variant="outline" size="sm" onClick={() => setIsLeaveConfirmOpen(true)} disabled={isOwner || isLeaving}>
          {isLeaving ? t('settings.leaving') : t('settings.leave')}
        </Button>
        {isOwner && (
          <p className="mt-1.5 text-2xs text-text-muted">
            {t('settings.transferOwnership')}
          </p>
        )}
        {isLeaveError && (
          <p role="alert" className="mt-1.5 text-2xs text-text-danger">
            {leaveErrorText ?? t('settings.leaveError')}
          </p>
        )}
      </div>

      <ChoiceDialog
        isOpen={isLeaveConfirmOpen}
        title={t('settings.leaveDialog.title')}
        body={t('settings.leaveDialog.body')}
        onClose={() => setIsLeaveConfirmOpen(false)}
        choices={[
          { key: 'stay', label: t('settings.leaveDialog.stay'), variant: 'outline', onSelect: () => setIsLeaveConfirmOpen(false) },
          {
            key: 'leave',
            label: t('settings.leaveDialog.confirm'),
            variant: 'danger',
            onSelect: () => {
              setIsLeaveConfirmOpen(false);
              onLeave();
            },
          },
        ]}
      />

      <ChoiceDialog
        isOpen={isUndoPermissionOpen}
        title={t('settings.undoDialog.title')}
        body={t('settings.undoDialog.body')}
        choices={[
          { key: 'back', label: t('settings.undoDialog.back'), variant: 'outline', onSelect: () => setIsUndoPermissionOpen(false) },
          {
            key: 'confirm',
            label: t('settings.undoDialog.confirm'),
            variant: 'primary',
            onSelect: () => {
              onUndoPermission?.();
              setIsUndoPermissionOpen(false);
            },
          },
        ]}
        onClose={() => setIsUndoPermissionOpen(false)}
      />

      {isOwner && (
        <div className="border-hairline-t border-border pt-3.5">
          <Button
            variant="outline"
            size="sm"
            onClick={onRequestDelete}
            className="border-text-danger text-text-danger hover:bg-bg-accent"
          >
            {t('settings.delete')}
          </Button>
        </div>
      )}
    </div>
  );
}
