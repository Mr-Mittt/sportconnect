import type { ReactNode } from 'react';
import type { HeadToHeadRecord } from '@/shared/types/headToHead';
import { HeadToHeadRecordMeter } from './HeadToHeadRecordMeter';

interface HeadToHeadRowProps {
  /** Who the result is against: an opponent, or the two players of an opposing pair. */
  who: ReactNode;
  record: HeadToHeadRecord;
}

/**
 * CLIENT-SESSION-56: one row of a head-to-head list: who on the left and the result on the right from a 520px-wide card on, the result on its own line
 * under the name below that (`design-reference-head-to-head.html`). The card is the size container, so it is the card's width that decides, not the screen's.
 */
export function HeadToHeadRow({ who, record }: HeadToHeadRowProps) {
  return (
    <li
      className="border-hairline-t grid gap-1.5 border-border py-2 first:border-t-0 first:pt-0 @[520px]:grid-cols-[minmax(0,1fr)_minmax(200px,280px)] @[520px]:items-center @[520px]:gap-4"
      data-testid="h2h-row"
    >
      <div className="min-w-0">{who}</div>
      <HeadToHeadRecordMeter record={record} />
    </li>
  );
}
