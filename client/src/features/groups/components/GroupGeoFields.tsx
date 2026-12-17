import { useEffect, useRef, type ReactNode } from 'react';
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
  /** `stacked` (default): one select under the other; `row`: the two side by side from the small breakpoint up (the Join Group dialog's filter). */
  layout?: 'stacked' | 'row';
  /** With `layout="row"`: a control placed in the row's first slot, before the Country (the Join Group dialog puts its Sport select there). */
  leading?: ReactNode;
  /**
   * AUTH-21: when the countries list has exactly one option (or the chosen country has exactly one region) and the field is empty, fill it,
   * once: a field the user changed is never filled again. Off by default: a form that opens already filled, or a search filter, must not
   * change without the user doing something (the Create group form turns it on).
   */
  prefillSingleOption?: boolean;
  /** Receives a pre-fill instead of `onChange`, for a parent that treats `onChange` as "the user picked" (the Create group form). */
  onPrefill?: (next: GroupGeo) => void;
}

/**
 * CLIENT-GROUP-GEO-1: the group's **Country** and **Region** selects, shared by the Create group form and the Settings tab's General section. Controlled:
 * the parent owns the pair. Picking another country clears the region (a region belongs to one country), and the pair is only complete with both.
 * Reads the reference data itself (`useGroupGeoFieldsData`); the select components and their strings are the ones sign-up and profile edit use.
 */
export function GroupGeoFields({ value, onChange, idPrefix, blinkCountry = false, blinkRegion = false, layout = 'stacked', leading, prefillSingleOption = false, onPrefill }: GroupGeoFieldsProps) {
  const { t } = useTranslation();
  const data = useGroupGeoFieldsData(value.countryId);
  const touched = useRef({ country: false, region: false });
  useEffect(() => {
    if (!prefillSingleOption) return;
    if (value.countryId === null && !touched.current.country && data.countries.length === 1) {
      (onPrefill ?? onChange)({ countryId: data.countries[0].id, regionId: null });
    } else if (value.countryId !== null && value.regionId === null && !touched.current.region && data.regions.length === 1) {
      (onPrefill ?? onChange)({ countryId: value.countryId, regionId: data.regions[0].id });
    }
  }, [prefillSingleOption, value.countryId, value.regionId, data.countries, data.regions, onChange, onPrefill]);
  return (
    <div className={layout === 'row' ? (leading ? 'grid grid-cols-1 gap-3 sm:grid-cols-3' : 'grid grid-cols-1 gap-3 sm:grid-cols-2') : 'flex flex-col gap-3'} data-testid={`${idPrefix}-geo`}>
      <GeoLocaleReferenceError isReferenceError={data.isReferenceError} />
      {leading}
      <div className={blinkCountry ? 'settings-blink' : ''} data-blink={blinkCountry ? 'true' : undefined}>
        <Label htmlFor={`${idPrefix}-country`}>{t('geoLocaleFields.country')}</Label>
        <GeoLocaleCountrySelect
          idPrefix={idPrefix}
          countries={data.countries}
          isReferenceError={data.isReferenceError}
          countryId={value.countryId}
          onCountryChange={(countryId) => {
            touched.current = { country: true, region: false };
            onChange({ countryId, regionId: null });
          }}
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
          onRegionChange={(regionId) => {
            touched.current.region = true;
            onChange({ countryId: value.countryId, regionId });
          }}
        />
      </div>
    </div>
  );
}
