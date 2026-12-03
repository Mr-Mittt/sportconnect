import { useTranslation } from 'react-i18next';
import type { HeadToHeadRecord } from '@/shared/types/headToHead';

interface HeadToHeadRecordMeterProps {
  record: HeadToHeadRecord;
  /** Hides the games count on the right (the partner summary writes it in its own line). */
  hideGames?: boolean;
}

const BAR = 'block h-full';

/**
 * CLIENT-SESSION-56 (`design-reference-head-to-head.html`): one head-to-head result, always written out ("7 W · 3 L", with "· 1 D" only in a sport that
 * keeps draws) beside a won / drawn / lost bar and the games count, so colour is never the only signal. The visible numbers are hidden from a screen
 * reader and replaced by one full sentence ("7 won, 3 lost, 10 games"), because "W" and "L" alone read badly.
 */
export function HeadToHeadRecordMeter({ record, hideGames = false }: HeadToHeadRecordMeterProps) {
  const { t } = useTranslation('statistics');
  const draws = record.draws ?? 0;
  const hasDraws = record.draws !== null;
  const total = record.games > 0 ? record.games : 1;
  const sentence = hasDraws
    ? t('h2h.recordAriaDraws', {
        wins: record.wins,
        draws,
        losses: record.losses,
        games: record.games,
      })
    : t('h2h.recordAria', { wins: record.wins, losses: record.losses, games: record.games });

  return (
    <div className="flex items-center gap-2.5" data-testid="h2h-record">
      <span className="sr-only">{sentence}</span>
      <span
        className="text-2xs whitespace-nowrap text-text-secondary tabular-nums"
        aria-hidden="true"
      >
        <b className="font-semibold text-text-primary">{record.wins}</b> {t('h2h.won')}
        {hasDraws && (
          <>
            {' · '}
            <b className="font-semibold text-text-primary">{draws}</b> {t('h2h.drawn')}
          </>
        )}
        {' · '}
        <b className="font-semibold text-text-primary">{record.losses}</b> {t('h2h.lost')}
      </span>
      <span
        className="border-hairline flex h-2 min-w-15 flex-1 overflow-hidden rounded-sm border-border bg-surface-1"
        aria-hidden="true"
        data-testid="h2h-bar"
      >
        <i
          className={`${BAR} bg-text-success`}
          style={{ width: `${(record.wins / total) * 100}%` }}
        />
        <i className={`${BAR} bg-border-strong`} style={{ width: `${(draws / total) * 100}%` }} />
        <i
          className={`${BAR} bg-text-danger`}
          style={{ width: `${(record.losses / total) * 100}%` }}
        />
      </span>
      {!hideGames && (
        <span className="ml-auto text-2xs whitespace-nowrap text-text-muted tabular-nums">
          {t('h2h.games', { count: record.games })}
        </span>
      )}
    </div>
  );
}
