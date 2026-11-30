import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { isRankedGame, type SessionRecord } from '../resultTypes';

/** How many of the latest games of each group the collapsed section lists. */
export const LATEST_PER_GROUP = 3;

interface RecordGroupsProps {
  /** The games to show (the "my results" narrowing already applied), oldest first. */
  records: SessionRecord[];
  /** The Result section is collapsed: plain text titles with counts and only the latest games of each group. */
  collapsed: boolean;
  text: {
    ranked: (count: number) => string;
    normal: (count: number) => string;
    collapseGroup: (title: string) => string;
    expandGroup: (title: string) => string;
  };
  /** Draws one group's rows. */
  renderList: (list: SessionRecord[]) => ReactNode;
}

/**
 * CLIENT-SESSION-54: the Result section's (and the record dialog's) two groups, Ranked games on top and Normal games
 * below. Collapsed section: each title is plain text with its count ("Ranked games (5)") over the group's 3 latest games.
 * Open section: each group has a chevron header, can be folded, and starts open. A group with no games is left out.
 */
export function RecordGroups({ records, collapsed, text, renderList }: RecordGroupsProps) {
  const [rankedOpen, setRankedOpen] = useState(true);
  const [normalOpen, setNormalOpen] = useState(true);
  const ranked = records.filter(isRankedGame);
  const normal = records.filter((record) => !isRankedGame(record));

  const group = (
    key: 'ranked' | 'normal',
    list: SessionRecord[],
    title: string,
    open: boolean,
    setOpen: (open: boolean) => void,
  ) => {
    if (list.length === 0) return null;
    if (collapsed) {
      return (
        <div key={key} data-group={key} className="flex flex-col gap-1">
          <p className="px-1 text-2xs font-medium text-text-secondary">{title}</p>
          {renderList(list.slice(-LATEST_PER_GROUP))}
        </div>
      );
    }
    return (
      <div key={key} data-group={key} className="flex flex-col gap-1">
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? text.collapseGroup(title) : text.expandGroup(title)}
          onClick={() => setOpen(!open)}
          className="flex w-full items-center gap-1 rounded-md px-1 py-1 text-left text-2xs font-medium text-text-primary hover:bg-surface-1 focus-visible:outline-2 focus-visible:outline-border-accent"
        >
          {open ? (
            <IconChevronDown className="size-3.5 text-text-secondary" aria-hidden="true" />
          ) : (
            <IconChevronRight className="size-3.5 text-text-secondary" aria-hidden="true" />
          )}
          {title}
        </button>
        {open && renderList(list)}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-2">
      {group('ranked', ranked, text.ranked(ranked.length), rankedOpen, setRankedOpen)}
      {group('normal', normal, text.normal(normal.length), normalOpen, setNormalOpen)}
    </div>
  );
}
