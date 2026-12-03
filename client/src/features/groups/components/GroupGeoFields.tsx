import { useTranslation } from 'react-i18next';
import {
  GeoLocaleCountrySelect,
  GeoLocaleReferenceError,
  GeoLocaleRegionField,
} from '@/shared/components/GeoLocaleFields';
import { Label } from '@/shared/ui/label';
import { useGroupGeoFieldsData } from '../useGroupGeoFieldsData';

/** A group's place: the country and the region (reference ids), `null` for one not chosen yet. */
export interface GroupGeo {
  countryId: number | null;
  regionId: number | null;
}

interface GroupGeoFieldsProps {
  value: GroupGeo;
  onChange: (next: GroupGeo) => void;
  /** Ids of the two selects are `${idPrefix}-country` and `${idPrefix}-region`: the Create modal and the Settings tab can be on one page. */
  idPrefix: string;
  /** "Check unsaved changes" points at the field that holds an unsaved change. */
  blinkCountry?: boolean;
  blinkRegion?: boolean;
}

/**
 * CLIENT-GROUP-GEO-1: the group's **Country** and **Region** selects, shared by the Create group form and the Settings tab's General section. Controlled:
 * the parent owns the pair. Picking another country clears the region (a region belongs to one country), and the pair is only complete with both.
 * Reads the reference data itself (`useGroupGeoFieldsData`); the select components and their strings are the ones sign-up and profile edit use.
 */
export function GroupGeoFields({ value, onChange, idPrefix, blinkCountry = false, blinkRegion = false }: GroupGeoFieldsProps) {
  const { t } = useTranslation();
  const data = useGroupGeoFieldsData(value.countryId);
  return (
    <div className="flex flex-col gap-3" data-testid={`${idPrefix}-geo`}>
      <GeoLocaleReferenceError isReferenceError={data.isReferenceError} />
      <div className={blinkCountry ? 'settings-blink' : ''} data-blink={blinkCountry ? 'true' : undefined}>
        <Label htmlFor={`${idPrefix}-country`}>{t('geoLocaleFields.country')}</Label>
        <GeoLocaleCountrySelect
          idPrefix={idPrefix}
          countries={data.countries}
          isReferenceError={data.isReferenceError}
          countryId={value.countryId}
          onCountryChange={(countryId) => onChange({ countryId, regionId: null })}
        />
      </div>
      <div className={blinkRegion ? 'settings-blink' : ''} data-blink={blinkRegion ? 'true' : undefined}>
        <GeoLocaleRegionField
          idPrefix={idPrefix}
          regions={data.regions}
          countryId={value.countryId}
          isReferenceError={data.isReferenceError}
          isRegionsError={data.isRegionsError}
          regionId={value.regionId}
          onRegionChange={(regionId) => onChange({ countryId: value.countryId, regionId })}
        />
      </div>
    </div>
  );
}
