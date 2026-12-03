import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LoadMoreButton } from '@/shared/components/stats/LoadMoreButton';
import { StatsPlayers } from '@/shared/components/stats/StatsPlayers';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { Select } from '@/shared/ui/select';
import type { StatsEntry } from '@/shared/types/statistics';
import { sumRecords } from '../headToHeadTiles';
import { useHeadToHeadPairs } from '../useHeadToHead';
import { HeadToHeadLegend } from './HeadToHeadLegend';
import { HeadToHeadRecordMeter } from './HeadToHeadRecordMeter';
import { HeadToHeadRow } from './HeadToHeadRow';

/** How many opposing pairs show before "Load more", and how many each click adds (all are already loaded: the summary needs them). */
export const PAIRS_SHOWN = 10;

/** The rest of the member's partners, which the member detail pages 20 at a time: the select needs them all. */
export interface MorePartners {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  /** The last page failed: stop asking (the select keeps the partners already loaded). */
  isPageError: boolean;
  fetchNextPage: () => void;
}

interface HeadToHeadWithPartnerProps {
  groupId: number;
  userId: string;
  seasonId?: number;
  /** The member's partners as the member detail has loaded them (one player each), most games first. */
  partners: readonly StatsEntry[];
  /** How to load the partners that are not in yet; this part asks for them all as soon as it is shown. */
  morePartners?: MorePartners;
  memberName: string;
  /** The sport keeps draws. */
  hasDraws: boolean;
}

/**
 * CLIENT-SESSION-56: "With a partner" (a sport grouped by partner, doubles): a select of the member's partners, beside it one summary line (games, wins and
 * losses against all the opposing pairs, the sum of the list) and under it that pair's result against every opposing pair, each pair as two players with
 * their own avatar and name. Says "older games may not be listed" when the server reports the member's row is at its limit of 1,000 pair entries.
 */
export function HeadToHeadWithPartner({
  groupId,
  userId,
  seasonId,
  partners,
  morePartners,
  memberName,
  hasDraws,
}: HeadToHeadWithPartnerProps) {
  const { t } = useTranslation('statistics');
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const [shown, setShown] = useState(PAIRS_SHOWN);
  const options = partners.flatMap((entry) => (entry.players[0] ? [entry] : []));
  const partnerId =
    chosen !== undefined && options.some((entry) => entry.players[0].id === chosen)
      ? chosen
      : options[0]?.players[0].id;
  const partner = options.find((entry) => entry.players[0].id === partnerId)?.players[0];
  const pairs = useHeadToHeadPairs(groupId, userId, partnerId, seasonId);
  const partnerName = partner?.fullName ?? t('groups.formerPlayer');
  const summary = sumRecords(pairs.items);

  // Every partner is wanted for the select: ask for the next page while there is one and none failed. The partner count is a dependency so a page
  // that arrives re-runs the effect even when a fast answer batched the "fetching" render away (the same trap as `useFetchEveryPage`).
  const nextPartners = morePartners?.fetchNextPage;
  const hasMorePartners = morePartners?.hasNextPage === true;
  const fetchingPartners = morePartners?.isFetchingNextPage === true;
  const partnersFailed = morePartners?.isPageError === true;
  useEffect(() => {
    if (hasMorePartners && !fetchingPartners && !partnersFailed) nextPartners?.();
  }, [hasMorePartners, fetchingPartners, partnersFailed, nextPartners, partners.length]);

  if (partnerId === undefined) return null;

  return (
    <div data-testid="h2h-partner">
      <div className="mb-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-2">
        <div className="flex min-w-0 items-center gap-2">
          <label htmlFor="h2h-partner-select" className="text-2xs text-text-secondary">
            {t('h2h.partner.select')}
          </label>
          <Select
            id="h2h-partner-select"
            className="w-auto max-w-full min-w-0"
            value={partnerId ?? ''}
            onChange={(event) => {
              setChosen(event.target.value);
              setShown(PAIRS_SHOWN);
            }}
          >
            {options.map((entry) => {
              const player = entry.players[0];
              const games = entry.values.games;
              const name = player.fullName ?? t('groups.formerPlayer');
              return (
                <option key={player.id} value={player.id}>
                  {games === null || games === undefined
                    ? name
                    : t('h2h.partner.option', { name, count: games })}
                </option>
              );
            })}
          </Select>
        </div>
        <div
          className="flex min-w-[220px] flex-1 items-center gap-2.5 text-2xs text-text-secondary tabular-nums"
          data-testid="h2h-partner-summary"
        >
          <span className="whitespace-nowrap text-text-muted">{t('h2h.partner.summary')}</span>
          {!pairs.isComplete ? (
            pairs.isPageError ? null : (
              <span role="status">{t('h2h.partner.summaryLoading')}</span>
            )
          ) : (
            <>
              <span className="font-semibold whitespace-nowrap text-text-primary">
                {t('h2h.games', { count: summary.games })}
              </span>
              <HeadToHeadRecordMeter record={summary} hideGames />
            </>
          )}
        </div>
      </div>
      <p className="mb-2 text-2xs text-text-muted">
        {t('h2h.partner.intro', { player: memberName, partner: partnerName })}
      </p>
      {pairs.isLoading && <p className="py-2 text-2sm text-text-muted">{t('loading')}</p>}
      {pairs.isError && (
        <div className="py-2 text-center">
          <p role="alert" className="text-2sm text-text-danger">
            {getCodedErrorMessage(pairs.error) ?? t('h2h.partner.error')}
          </p>
          <button
            type="button"
            className="mt-1 cursor-pointer text-2sm text-text-accent underline"
            onClick={pairs.refetch}
          >
            {t('retry')}
          </button>
        </div>
      )}
      {!pairs.isLoading && !pairs.isError && pairs.items.length === 0 && pairs.isComplete && (
        <p className="py-3 text-center text-2sm text-text-muted" data-testid="h2h-partner-empty">
          {t('h2h.partner.empty')}
        </p>
      )}
      {pairs.items.length > 0 && (
        <>
          <HeadToHeadLegend hasDraws={hasDraws} />
          <ul className="m-0 flex list-none flex-col p-0">
            {pairs.items.slice(0, shown).map((pair) => (
              <HeadToHeadRow
                key={pair.opposing.map((player) => player.id).join('+')}
                who={
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    {pair.opposing.map((player, index) => (
                      <span key={player.id} className="flex items-center gap-1.5">
                        {index > 0 && <span className="text-text-muted">&amp;</span>}
                        <StatsPlayers players={[player]} />
                      </span>
                    ))}
                  </div>
                }
                record={pair.record}
              />
            ))}
          </ul>
          <LoadMoreButton
            hasNextPage={shown < pairs.items.length}
            isFetching={false}
            isError={false}
            onLoadMore={() => setShown(shown + PAIRS_SHOWN)}
          />
        </>
      )}
      {pairs.isCompleting && !pairs.isPageError && (
        <p className="mt-2 text-2xs text-text-muted" role="status">
          {t('h2h.opponents.completing')}
        </p>
      )}
      {pairs.isPageError && (
        <div className="mt-2 flex flex-col items-center gap-1">
          <p role="alert" className="text-2xs text-text-danger">
            {t('h2h.partner.restError')}
          </p>
          <button
            type="button"
            className="cursor-pointer text-2xs text-text-accent underline"
            onClick={pairs.loadRest}
          >
            {t('retry')}
          </button>
        </div>
      )}
      {pairs.capped && (
        <div
          role="note"
          className="border-hairline mt-2.5 rounded-lg border-border bg-surface-1 px-2.5 py-2 text-2xs text-text-secondary"
          data-testid="h2h-capped-note"
        >
          {t('h2h.partner.capped')}
        </div>
      )}
    </div>
  );
}
