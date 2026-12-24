import { IconMapPin } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';

interface RegionCommunityLineProps {
  countryName: string;
  regionName: string;
  count: number;
  /** The page's sport key: picks a sport-specific noun (`regionCount_<key>_*`, e.g. Shuttlers for badminton); any other sport uses the default "players". */
  sportKey?: string;
  className?: string;
}

/**
 * SPORT-20: the small muted line under the wordmark, `📍 Country – Region · N players`, in italics (below `md` the country is dropped: `📍 Region · N players`). N is how many
 * sport profiles the active sport has in the user's region, followed by the sport's noun ("players", "shuttlers" for
 * badminton) on the line itself, not in a tooltip. The pin is decorative. Long names truncate.
 */
export function RegionCommunityLine({ countryName, regionName, count, sportKey, className }: RegionCommunityLineProps) {
  const { t } = useTranslation('shell');
  const label = t('topBar.regionCount', { count, context: sportKey });
  return (
    <div
      className={cn('mt-0.5 flex min-w-0 items-center gap-1 text-2xs leading-tight italic text-text-muted', className)}
    >
      <IconMapPin className="size-3 shrink-0" aria-hidden="true" />
      <span className="truncate">
        {/* Below `md` the country is dropped: the line is the region and the count only. */}
        <span className="hidden md:inline">{countryName} – </span>
        {regionName} · {label}
      </span>
    </div>
  );
}
