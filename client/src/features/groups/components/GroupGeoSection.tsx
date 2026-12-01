import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettingsDirtyStore } from '@/app/settingsDirtyStore';
import { usePlaceName } from '@/shared/hooks/usePlaceName';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { ChoiceDialog } from '../sessionConfig/components/ChoiceDialog';
import { GroupGeoFields, type GroupGeo } from './GroupGeoFields';

interface GroupGeoSectionProps {
  /** The group's saved country and region. The caller gives the section a `key` that changes with them, so a saved pair resets the draft. */
  countryId: number;
  regionId: number;
  /** An owner or admin edits; a member reads the place as text. */
  canEdit: boolean;
  /** Sends the pair together (both or neither: the server refuses one alone). */
  onSave: (geo: { countryId: number; regionId: number }) => void;
  isSaving: boolean;
  /** The last save failed; `errorText` is its coded text, else the generic line. */
  isError: boolean;
  errorText?: string;
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-GEO-1: the group's **Location** in the Settings tab's General section (B25: a group has a required country and region, from which the
 * server derives its timezone). An owner or admin gets the Country and Region selects with the blue Save and an Undo (asked first) like the Permission
 * section's: the two go in one `PUT`, so they are saved together, never on blur. A member reads the place as text. The section tells the Settings tab
 * when it holds unsaved changes, so leaving the tab can warn, and "Check unsaved changes" blinks the select that changed.
 */
export function GroupGeoSection({ countryId, regionId, canEdit, onSave, isSaving, isError, errorText, i18nOverridePrefix }: GroupGeoSectionProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const { t: tc } = useTranslation();
  const placeName = usePlaceName(countryId, regionId);
  const [geo, setGeo] = useState<GroupGeo>({ countryId, regionId });
  const [isUndoOpen, setIsUndoOpen] = useState(false);
  const countryChanged = geo.countryId !== countryId;
  const regionChanged = geo.regionId !== regionId;
  const dirty = countryChanged || regionChanged;
  const complete = geo.countryId !== null && geo.regionId !== null;
  const blinking = useSettingsDirtyStore((state) => state.blinking === 'groupGeo');
  const setDirtyFlag = useSettingsDirtyStore((state) => state.setDirty);
  useEffect(() => {
    setDirtyFlag('groupGeo', dirty);
    return () => setDirtyFlag('groupGeo', false);
  }, [dirty, setDirtyFlag]);

  const title = t('settings.geo.title');
  if (!canEdit) {
    return (
      <div className="border-hairline-t flex items-center justify-between gap-3 border-border pt-3.5">
        <div className="text-2sm font-medium text-text-primary">{title}</div>
        <span className="text-2sm text-text-secondary" data-testid="group-geo-text">
          {placeName}
        </span>
      </div>
    );
  }

  return (
    <div className="border-hairline-t flex flex-col gap-2.5 border-border pt-3.5" data-testid="group-geo-section">
      <div className="text-2sm font-medium text-text-primary">{title}</div>
      <GroupGeoFields idPrefix="group-settings" value={geo} onChange={setGeo} blinkCountry={blinking && countryChanged} blinkRegion={blinking && regionChanged} />
      {!complete && dirty && (
        <p role="status" className="text-2xs text-text-muted">
          {tc('geoLocaleFields.selectRegion')}
        </p>
      )}
      {isError && (
        <p role="alert" className="text-2xs text-text-danger">
          {errorText ?? t('settings.geo.saveError')}
        </p>
      )}
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" onClick={() => setIsUndoOpen(true)} disabled={!dirty || isSaving}>
          {t('settings.undo')}
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={() => geo.countryId !== null && geo.regionId !== null && onSave({ countryId: geo.countryId, regionId: geo.regionId })}
          disabled={!dirty || !complete || isSaving}
        >
          {isSaving ? t('settings.saving') : t('settings.save')}
        </Button>
      </div>
      <ChoiceDialog
        isOpen={isUndoOpen}
        title={t('settings.undoDialog.title')}
        body={t('settings.undoDialog.body')}
        choices={[
          { key: 'back', label: t('settings.undoDialog.back'), variant: 'outline', onSelect: () => setIsUndoOpen(false) },
          {
            key: 'confirm',
            label: t('settings.undoDialog.confirm'),
            variant: 'primary',
            onSelect: () => {
              setGeo({ countryId, regionId });
              setIsUndoOpen(false);
            },
          },
        ]}
        onClose={() => setIsUndoOpen(false)}
      />
    </div>
  );
}
