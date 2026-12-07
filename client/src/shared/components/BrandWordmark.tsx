import { BRAND_NAME, isBrandDecorationActive } from '@/shared/lib/brand';
import { cn } from '@/shared/lib/utils';

interface BrandWordmarkProps {
  className?: string;
  /** The clock for the seasonal decoration; tests and stories pass a fixed date. */
  now?: Date;
}

/**
 * The product name as drawn in the TopBar (CLIENT-BRAND-1; the login page shows the plain name, no hat). From 1 December to
 * 6 January a Santa hat sits on the top-left of the name, its brim over the left half of the "Y". The hat is decorative: it is `aria-hidden`,
 * positioned absolutely (the name's width never changes) and sized in `em`, so it scales with the text.
 * Outside the season, or with `VITE_BRAND_DECORATION=off`, only the plain name is rendered.
 */
export function BrandWordmark({ className, now }: BrandWordmarkProps) {
  const isDecorated = isBrandDecorationActive(now ?? new Date());
  return (
    <span className={cn('relative inline-block', className)}>
      {isDecorated && <SantaHat />}
      {BRAND_NAME}
    </span>
  );
}

function SantaHat() {
  return (
    <svg
      data-testid="brand-santa-hat"
      aria-hidden="true"
      viewBox="0 0 24 20"
      className="pointer-events-none absolute -top-[0.6em] -left-[0.7em] h-[1.35em] w-[1.6em] -rotate-12"
    >
      <path d="M3 15C4 7 11 2 19 5C17 7.5 18 11 21.5 15Z" className="fill-danger-solid" />
      <rect x="1.5" y="13.5" width="21" height="5" rx="2.5" className="fill-surface-2 stroke-border-strong" strokeWidth="1" />
      <circle cx="20" cy="5" r="3" className="fill-surface-2 stroke-border-strong" strokeWidth="1" />
    </svg>
  );
}
