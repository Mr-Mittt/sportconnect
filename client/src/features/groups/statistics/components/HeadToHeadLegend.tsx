import { useTranslation } from 'react-i18next';

interface HeadToHeadLegendProps {
  /** The sport keeps draws: the grey "Drawn" swatch shows. */
  hasDraws: boolean;
}

/** CLIENT-SESSION-56: the colour key of the won / drawn / lost bars. Decorative: every row writes its numbers out as text. */
export function HeadToHeadLegend({ hasDraws }: HeadToHeadLegendProps) {
  const { t } = useTranslation('statistics');
  const swatch = 'inline-block size-2 rounded-xs';
  return (
    <p
      className="mb-2 flex flex-wrap gap-3 text-2xs text-text-muted"
      aria-hidden="true"
      data-testid="h2h-legend"
    >
      <span className="inline-flex items-center gap-1">
        <i className={`${swatch} bg-text-success`} />
        {t('h2h.legend.won')}
      </span>
      {hasDraws && (
        <span className="inline-flex items-center gap-1">
          <i className={`${swatch} bg-border-strong`} />
          {t('h2h.legend.drawn')}
        </span>
      )}
      <span className="inline-flex items-center gap-1">
        <i className={`${swatch} bg-text-danger`} />
        {t('h2h.legend.lost')}
      </span>
    </p>
  );
}
