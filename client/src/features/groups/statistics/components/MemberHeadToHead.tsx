import { IconCalendar, IconInfinity, IconSwords } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatsEmptyState } from '@/shared/components/stats/StatsEmptyState';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import type { StatsEntry } from '@/shared/types/statistics';
import { useHeadToHeadOpponents } from '../useHeadToHead';
import { HeadToHeadOpponentsList } from './HeadToHeadOpponentsList';
import { HeadToHeadTiles } from './HeadToHeadTiles';
import { HeadToHeadWithPartner, type MorePartners } from './HeadToHeadWithPartner';
import { SegmentTabs } from './SegmentTabs';

interface MemberHeadToHeadProps {
  groupId: number;
  /** The member whose detail is open: the numbers are from their side. */
  userId: string;
  /** The member's name (a former player has none). */
  memberName: string | null;
  /** A season's head-to-head instead of the group's all-time one (the detail opened from a season's statistics). */
  seasonId?: number;
  /** That season's name, for the scope chip. */
  seasonName?: string;
  /** The member's partners as the detail has loaded them; the "With a partner" part shows only for a sport grouped by partner, so empty hides it. */
  partners: readonly StatsEntry[];
  /** How to load the partners the detail has not loaded yet (the partner pill asks for them all). */
  morePartners?: MorePartners;
  /** The signed-in user's id, so that opponent reads "(You)". */
  meId?: string;
}

/** The two views of a partner sport: the opponents list and "With a partner". */
type View = 'opponents' | 'partner';

/**
 * CLIENT-SESSION-56 (`design-reference-head-to-head.html`): the Head-to-head section of the member detail. Scope: the group's all-time head-to-head, or the
 * season's when `seasonId` is given. Reads the member against every opponent (all pages, 50 at a time) and shows "Most played against" and "Most lost to",
 * the opponents list and, for a partner sport, "With a partner". A member with no counted game (or a sport with statistics off) gets an empty state, not an
 * error. Reads its own data; the member detail owns no state of it.
 */
export function MemberHeadToHead({
  groupId,
  userId,
  memberName,
  seasonId,
  seasonName,
  partners,
  morePartners,
  meId,
}: MemberHeadToHeadProps) {
  const { t } = useTranslation('statistics');
  const opponents = useHeadToHeadOpponents(groupId, userId, seasonId);
  const [view, setView] = useState<View>('opponents');
  const name = memberName ?? t('groups.formerPlayer');
  const hasDraws = opponents.items.some((item) => item.record.draws !== null);
  // two views (pills) only for a sport grouped by partner; any other sport has the opponents list alone, under its own heading
  const hasPartnerView = partners.length > 0;

  const scope =
    seasonId === undefined ? (
      <span className="inline-flex items-center gap-1 rounded-full bg-bg-accent px-2 py-0.5 text-2xs text-text-accent">
        <IconInfinity className="size-3" aria-hidden="true" />
        {t('h2h.scopeAll')}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 rounded-full bg-bg-accent px-2 py-0.5 text-2xs text-text-accent">
        <IconCalendar className="size-3" aria-hidden="true" />
        {t('h2h.scopeSeason', { name: seasonName ?? String(seasonId) })}
      </span>
    );

  let body;
  if (opponents.isLoading) {
    body = (
      <p className="py-3 text-center text-2sm text-text-muted" role="status">
        {t('h2h.loading')}
      </p>
    );
  } else if (opponents.isError) {
    body = (
      <div className="py-3 text-center">
        <p role="alert" className="text-2sm text-text-danger">
          {getCodedErrorMessage(opponents.error) ?? t('h2h.error')}
        </p>
        <button
          type="button"
          className="mt-1 cursor-pointer text-2sm text-text-accent underline"
          onClick={opponents.refetch}
        >
          {t('retry')}
        </button>
      </div>
    );
  } else if (opponents.total === 0) {
    body = (
      <StatsEmptyState
        icon={<IconSwords className="size-6" aria-hidden="true" />}
        title={t('h2h.empty.title')}
        hint={t('h2h.empty.hint')}
      />
    );
  } else {
    body = (
      <div className="flex flex-col gap-3">
        <HeadToHeadTiles
          opponents={opponents.items}
          status={
            opponents.isComplete ? 'ready' : opponents.isPageError ? 'unavailable' : 'loading'
          }
          memberName={name}
        />
        {hasPartnerView && (
          <SegmentTabs
            segments={[
              { key: 'opponents', label: t('h2h.opponents.title') },
              { key: 'partner', label: t('h2h.partner.title') },
            ]}
            active={view}
            onChange={setView}
            ariaLabel={t('h2h.segments.ariaLabel')}
            testId="h2h-segments"
          />
        )}
        <div
          role="tabpanel"
          aria-label={view === 'partner' ? t('h2h.partner.title') : t('h2h.opponents.title')}
        >
          {hasPartnerView && view === 'partner' ? (
            <HeadToHeadWithPartner
              key={userId}
              groupId={groupId}
              userId={userId}
              seasonId={seasonId}
              partners={partners}
              morePartners={morePartners}
              memberName={name}
              hasDraws={hasDraws}
            />
          ) : (
            <HeadToHeadOpponentsList
              items={opponents.items}
              total={opponents.total}
              isCompleting={opponents.isCompleting}
              isPageError={opponents.isPageError}
              onRetry={opponents.loadRest}
              meId={meId}
              hasDraws={hasDraws}
              withTitle={!hasPartnerView}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <section
      className="border-hairline @container rounded-xl border-border bg-surface-2 p-3.5"
      aria-label={t('h2h.title')}
      data-testid="member-head-to-head"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-primary">{t('h2h.title')}</h3>
        {scope}
      </div>
      {body}
    </section>
  );
}
