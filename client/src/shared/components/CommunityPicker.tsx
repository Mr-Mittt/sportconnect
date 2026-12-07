import { IconMapPin, IconX } from '@tabler/icons-react';
import { createElement, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import { useCountries } from '@/shared/hooks/useCountries';
import { useRegions } from '@/shared/hooks/useRegions';
import { NO_COMMUNITY, type CommunityValue } from '@/shared/lib/community';
import { cn } from '@/shared/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';

interface CommunityPickerProps {
  value: CommunityValue;
  onChange: (next: CommunityValue) => void;
  /** Disabled with a reason (the composer needs a sport first); the chip and the clear button stay visible but inert. */
  /** The reader's own place (profile country and region). With a country, the options are that country's regions, led by the two defaults
   * (the country, and the country and region of the profile); the country is not changed here. With none, the countries are listed first. */
  home?: CommunityValue;
  disabled?: boolean;
  disabledHint?: string;
  /** `data-testid` prefix. */
  testId?: string;
}

const optionClass =
  'w-full cursor-pointer rounded px-2 py-1.5 text-left text-xs text-text-primary hover:bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent';

/**
 * B9 / FEED-16: the community of a post (composer) and of the Home feed, shown as one chip. Empty it reads "Location"; set it reads
 * "{country}-{region}" (or just the country) with a red cross that clears it. Clicking opens the options:
 * - with a country on `home` (the reader's profile): that country's regions, led by two defaults, the country and, when the profile has a region,
 *   "{country}-{region}". The country cannot be changed here (a rare need, accepted by the owner, 2026-12-06);
 * - with no country on `home`: the countries first (with a filter), then the regions of the one picked.
 * Controlled: the parent owns the value. Reads the reference data itself (public reads, cached for the session by their hooks).
 */
export function CommunityPicker({ value, onChange, home = NO_COMMUNITY, disabled = false, disabledHint, testId = 'community' }: CommunityPickerProps) {
  const { t } = useTranslation();
  const locale = useLocaleStore((state) => state.locale);
  const countries = useCountries();
  const [isOpen, setIsOpen] = useState(false);
  // Only used when the reader has no country: the country picked in the first step, whose regions are listed in the second.
  const [pendingCountryId, setPendingCountryId] = useState<number | null>(null);
  const [countryFilter, setCountryFilter] = useState('');

  const browsingCountryId = home.countryId ?? pendingCountryId;
  const regions = useRegions(browsingCountryId);
  const valueRegions = useRegions(value.countryId);

  const countryLabel = (iso2: string, fallback: string) => new Intl.DisplayNames([locale], { type: 'region' }).of(iso2) ?? fallback;
  const regionLabel = (region: { name: string; nativeName: string }) => (locale === 'vi' ? region.nativeName : region.name);

  const sortedCountries = useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: 'region' });
    const collator = new Intl.Collator(locale);
    return countries.data
      .map((country) => ({ country, label: names.of(country.iso2) ?? country.name }))
      .sort((a, b) => collator.compare(a.label, b.label));
  }, [countries.data, locale]);

  const nameOfCountry = (countryId: number | null): string | null => {
    const country = countries.data.find((candidate) => candidate.id === countryId);
    return country === undefined ? null : countryLabel(country.iso2, country.name);
  };
  const nameOfRegion = (list: { id: number; name: string; nativeName: string }[], regionId: number | null): string | null => {
    const region = list.find((candidate) => candidate.id === regionId);
    return region === undefined ? null : regionLabel(region);
  };

  const chipCountry = nameOfCountry(value.countryId);
  const chipRegion = nameOfRegion(valueRegions.data, value.regionId);
  const chipLabel = chipCountry === null ? null : chipRegion === null ? chipCountry : `${chipCountry}-${chipRegion}`;

  const reset = () => {
    setPendingCountryId(null);
    setCountryFilter('');
  };
  const choose = (next: CommunityValue) => {
    onChange(next);
    setIsOpen(false);
    reset();
  };

  const showCountries = browsingCountryId === null;
  const filter = countryFilter.trim().toLocaleLowerCase(locale);
  const visibleCountries = filter === '' ? sortedCountries : sortedCountries.filter(({ label }) => label.toLocaleLowerCase(locale).includes(filter));
  const browsingCountryName = nameOfCountry(browsingCountryId);
  // With a profile country the profile's own region is already a default above, so it is not repeated among the others.
  const otherRegions = home.countryId !== null && home.regionId !== null ? regions.data.filter((region) => region.id !== home.regionId) : regions.data;
  const homeRegionName = home.countryId !== null ? nameOfRegion(regions.data, home.regionId) : null;

  return (
    <div className="flex shrink-0 items-center gap-1" data-testid={`${testId}-picker`}>
      <Popover
        open={isOpen && !disabled}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) reset();
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            title={disabled ? disabledHint : undefined}
            aria-label={chipLabel === null ? t('communityPicker.choose') : t('communityPicker.chosen', { place: chipLabel })}
            data-testid={`${testId}-trigger`}
            className={cn(
              'flex cursor-pointer items-center gap-1.5 rounded p-0.5 text-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent disabled:cursor-default disabled:opacity-50',
              chipLabel === null ? 'text-text-secondary' : 'font-medium text-text-accent',
            )}
          >
            {createElement(IconMapPin, { className: 'size-4', 'aria-hidden': true })}
            {chipLabel ?? t('communityPicker.location')}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="max-h-72 w-60 overflow-y-auto p-1.5" data-testid={`${testId}-options`}>
          {showCountries ? (
            <div role="group" aria-label={t('communityPicker.countries')}>
              <input
                type="text"
                value={countryFilter}
                onChange={(event) => setCountryFilter(event.target.value)}
                placeholder={t('communityPicker.searchCountry')}
                aria-label={t('communityPicker.searchCountry')}
                className="mb-1 h-8 w-full rounded border border-border bg-surface-2 px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
              />
              {countries.isError && <p role="alert" className="px-2 py-1 text-2xs text-text-danger">{t('geoLocaleFields.referenceLoadError')}</p>}
              {visibleCountries.map(({ country, label }) => (
                <button
                  key={country.id}
                  type="button"
                  className={optionClass}
                  onClick={() => {
                    setPendingCountryId(country.id);
                    setCountryFilter('');
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <div role="group" aria-label={t('communityPicker.regions')}>
              {/* The defaults: the country, then (when there is one) the country and region of the profile. */}
              <button type="button" className={optionClass} onClick={() => choose({ countryId: browsingCountryId, regionId: null })}>
                {browsingCountryName ?? t('communityPicker.wholeCountry')}
              </button>
              {home.regionId !== null && homeRegionName !== null && (
                <button type="button" className={optionClass} onClick={() => choose({ countryId: browsingCountryId, regionId: home.regionId })}>
                  {`${browsingCountryName ?? ''}-${homeRegionName}`}
                </button>
              )}
              {regions.isError && <p role="alert" className="px-2 py-1 text-2xs text-text-danger">{t('geoLocaleFields.regionsLoadError')}</p>}
              {!regions.isLoading && !regions.isError && regions.data.length === 0 && (
                <p className="px-2 py-1 text-2xs text-text-muted">{t('geoLocaleFields.noRegions')}</p>
              )}
              {/* The defaults above get their own block; the rest of the country's regions follow under "Other regions". */}
              {otherRegions.length > 0 && (
                <div role="group" aria-label={t('communityPicker.others')} className={home.countryId !== null ? 'mt-1 border-t border-border pt-1' : undefined}>
                  {home.countryId !== null && <p className="px-2 py-1 text-2xs font-medium text-text-muted">{t('communityPicker.others')}</p>}
                  {otherRegions.map((region) => (
                    <button key={region.id} type="button" className={optionClass} onClick={() => choose({ countryId: browsingCountryId, regionId: region.id })}>
                      {regionLabel(region)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </PopoverContent>
      </Popover>
      {chipLabel !== null && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(NO_COMMUNITY)}
          aria-label={t('communityPicker.clear')}
          data-testid={`${testId}-clear`}
          className="cursor-pointer rounded p-0.5 text-text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent disabled:cursor-default disabled:opacity-50"
        >
          {createElement(IconX, { className: 'size-3.5', 'aria-hidden': true })}
        </button>
      )}
    </div>
  );
}
