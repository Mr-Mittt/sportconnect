import { useRegionCommunityLine } from '../useRegionCommunityLine';
import { RegionCommunityLine } from './RegionCommunityLine';

/** SPORT-20: the line, or nothing (no region, no sport selector on the page, loading or failed). Mounted by `AppShell`. */
export function RegionCommunityLineContainer() {
  const line = useRegionCommunityLine();
  if (line === null) {
    return null;
  }
  return <RegionCommunityLine {...line} />;
}
