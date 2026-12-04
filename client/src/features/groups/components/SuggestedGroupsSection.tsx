import { EmptyHint } from '@/shared/components/EmptyHint';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { SuggestedGroupsList, type SuggestedGroupsViewModel } from './SuggestedGroupsList';

interface SuggestedGroupsSectionProps {
  suggestions: SuggestedGroupsViewModel;
  sportsByKey: Record<SportKey, SportProfile>;
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-DISCOVERY-1: "Groups you may want to join", the last section of the All groups state. Hidden entirely when there is
 * nothing to show (not loading, not failed, no groups), the same convention as the Invitations and Join requests sections. Its title is a
 * centered hint (`EmptyHint`, the app's hint style), not a heading (owner, 2026-12-04). The body is `SuggestedGroupsList`, shared with the Join
 * Group dialog, which has no title.
 */
export function SuggestedGroupsSection({ suggestions, sportsByKey, i18nOverridePrefix }: SuggestedGroupsSectionProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  if (!suggestions.isLoading && !suggestions.isError && suggestions.groups.length === 0) return null;
  return (
    <section aria-label={t('discovery.suggested.title')} className="flex flex-col gap-2.5">
      <EmptyHint>{t('discovery.suggested.title')}</EmptyHint>
      <SuggestedGroupsList suggestions={suggestions} sportsByKey={sportsByKey} i18nOverridePrefix={i18nOverridePrefix} />
    </section>
  );
}
