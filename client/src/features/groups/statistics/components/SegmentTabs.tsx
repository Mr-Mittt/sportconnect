import { cn } from '@/shared/lib/utils';

interface SegmentTabsProps<K extends string> {
  segments: Array<{ key: K; label: string }>;
  active: K;
  onChange: (key: K) => void;
  ariaLabel: string;
  /** Overrides `segment-tabs` where a second control lives on the same screen (the member detail's head-to-head views). */
  testId?: string;
}

/**
 * CLIENT-SESSION-65: the pills of the group's Statistics tab (Members | Leaderboard | Seasons), **centred** in the card. Hidden while only one
 * segment exists (owner decision, 2026-11-30): CLIENT-SESSION-42 (Leaderboard) and 43 (Seasons) add their pills and the control appears.
 */
export function SegmentTabs<K extends string>({
  segments,
  active,
  onChange,
  ariaLabel,
  testId = 'segment-tabs',
}: SegmentTabsProps<K>) {
  if (segments.length < 2) return null;
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="mb-3 flex flex-wrap justify-center gap-1.5"
      data-testid={testId}
    >
      {segments.map((segment) => {
        const isActive = segment.key === active;
        return (
          <button
            key={segment.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(segment.key)}
            className={cn(
              'border-hairline cursor-pointer rounded-full border-border-strong px-3 py-1 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none',
              isActive
                ? 'border-border-accent bg-bg-accent font-medium text-text-accent'
                : 'bg-surface-2 text-text-secondary hover:bg-surface-1',
            )}
          >
            {segment.label}
          </button>
        );
      })}
    </div>
  );
}
