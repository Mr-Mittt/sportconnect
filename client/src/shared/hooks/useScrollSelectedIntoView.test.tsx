import { render } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it } from 'vitest';
import { useScrollSelectedIntoView } from './useScrollSelectedIntoView';

const KEYS = ['a', 'b', 'c'] as const;
type Key = (typeof KEYS)[number];

function Row({ selected, align }: { selected: Key; align?: 'center' }) {
  const ref = useRef<HTMLDivElement>(null);
  useScrollSelectedIntoView(ref, selected, align);
  return (
    <div ref={ref} data-testid="row">
      {KEYS.map((key) => (
        <button key={key} type="button" role="tab" data-testid={key} aria-selected={key === selected} />
      ))}
    </div>
  );
}

/** jsdom has no layout: the row is 0..100 wide, and each item's box is given by the test. */
function setBoxes(boxes: Record<Key, { left: number; right: number }>) {
  const rows = document.querySelectorAll<HTMLElement>('[data-testid="row"]');
  const row = rows[rows.length - 1];
  row.getBoundingClientRect = () => ({ left: 0, right: 100 }) as DOMRect;
  for (const key of KEYS) {
    const item = row.querySelector<HTMLElement>(`[data-testid="${key}"]`)!;
    item.getBoundingClientRect = () => boxes[key] as DOMRect;
  }
  let scrollLeft = 0;
  Object.defineProperty(row, 'scrollLeft', { configurable: true, get: () => scrollLeft, set: (value: number) => (scrollLeft = value) });
  return row;
}

describe('useScrollSelectedIntoView (CLIENT-MOBILE-SUPPORT-3)', () => {
  it('scrolls the row right just enough to show a selected item that sits past its right edge', () => {
    const view = render(<Row selected="a" />);
    const row = setBoxes({ a: { left: 0, right: 40 }, b: { left: 50, right: 90 }, c: { left: 150, right: 200 } });

    view.rerender(<Row selected="c" />);

    expect(row.scrollLeft).toBe(100);
  });

  it('scrolls the row left just enough to show a selected item that sits before its left edge', () => {
    const view = render(<Row selected="c" />);
    const row = setBoxes({ a: { left: -30, right: 10 }, b: { left: 20, right: 60 }, c: { left: 70, right: 100 } });
    row.scrollLeft = 70;

    view.rerender(<Row selected="a" />);

    expect(row.scrollLeft).toBe(40);
  });

  it('leaves the row alone when the selected item is already in view, and never calls scrollIntoView (the page must not move)', () => {
    let pageScrolls = 0;
    HTMLElement.prototype.scrollIntoView = () => {
      pageScrolls += 1;
    };
    const view = render(<Row selected="a" />);
    const row = setBoxes({ a: { left: 0, right: 40 }, b: { left: 50, right: 90 }, c: { left: 150, right: 200 } });

    view.rerender(<Row selected="b" />);

    expect(row.scrollLeft).toBe(0);
    expect(pageScrolls).toBe(0);
  });

  it("with align 'center' scrolls so the selected item's middle meets the row's middle, even when it was already in view",() => {
    const view = render(<Row selected="a" align="center" />);
    const row = setBoxes({ a: { left: 0, right: 40 }, b: { left: 50, right: 90 }, c: { left: 150, right: 200 } });

    view.rerender(<Row selected="b" align="center" />);

    expect(row.scrollLeft).toBe(20);
  });
});
