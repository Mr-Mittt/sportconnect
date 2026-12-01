import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';
import type { LeaderboardKind } from '@/shared/types/leaderboard';

interface KindPillsProps {
  kind: LeaderboardKind;
  onChange: (kind: LeaderboardKind) => void;
}

/** CLIENT-SESSION-42: the Single / Pairs switch of a board (a group of toggle buttons, not tabs: the board under it is one region). */
export function KindPills({ kind, onChange }: KindPillsProps) {
  const { t } = useTranslation('statistics');
  const options: Array<{ key: LeaderboardKind; label: string }> = [
    { key: 'SINGLE', label: t('board.single') },
    { key: 'PARTNER', label: t('board.pairs') },
  ];
  return (
    <div
      role="group"
      aria-label={t('board.kindAria')}
      className="mb-3 flex flex-wrap gap-1.5"
      data-testid="kind-pills"
    >
      {options.map((option) => {
        const active = option.key === kind;
        return (
          <button
            key={option.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.key)}
            className={cn(
              'border-hairline cursor-pointer rounded-full border-border-strong px-3 py-1 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none',
              active
                ? 'border-border-accent bg-bg-accent font-medium text-text-accent'
                : 'bg-surface-2 text-text-secondary hover:bg-surface-1',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
