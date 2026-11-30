import type { ReactNode } from 'react';

interface StatsEmptyStateProps {
  icon: ReactNode;
  title: string;
  hint?: string;
  /** A button or link under the text (a group owner's way to the settings). */
  action?: ReactNode;
}

/** CLIENT-SESSION-41 and 65: the centred empty or off state of a statistics screen: an icon, a title, a hint and an optional action. */
export function StatsEmptyState({ icon, title, hint, action }: StatsEmptyStateProps) {
  return (
    <div className="px-2 py-5 text-center text-2sm text-text-muted" data-testid="stats-empty-state">
      <div className="mb-1.5 flex justify-center">{icon}</div>
      <p className="font-medium text-text-secondary">{title}</p>
      {hint !== undefined && <p className="mt-0.5 text-2xs">{hint}</p>}
      {action !== undefined && <div className="mt-3 flex justify-center">{action}</div>}
    </div>
  );
}
