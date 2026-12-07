import { IconBallFootball, IconX } from '@tabler/icons-react';
import { createElement, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { SportIcon } from './SportIcon';

interface PostSportPickerProps {
  /** The sports the author holds an active profile for: the only ones the server accepts on a post (B9). */
  options: SportProfile[];
  value: SportKey | null;
  onChange: (next: SportKey | null) => void;
  /** Label of the empty button; the composer passes its own `tagSport` copy so an override prefix still applies. */
  emptyLabel: string;
}

/**
 * FEED-13: the sport of a post, one chip in the composer. Empty it reads "Tag sport"; set it shows the sport's own icon and name with a red cross
 * that clears it. Clicking opens the author's sport profiles to choose from. Controlled: the composer owns the value.
 */
export function PostSportPicker({ options, value, onChange, emptyLabel }: PostSportPickerProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const chosen = options.find((sport) => sport.key === value) ?? null;

  return (
    <div className="flex shrink-0 items-center gap-1" data-testid="post-sport-picker">
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={chosen === null ? emptyLabel : t('postSportPicker.chosen', { sport: chosen.label })}
            data-testid="post-sport-trigger"
            className={cn(
              'flex cursor-pointer items-center gap-1.5 rounded p-0.5 text-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent',
              chosen === null ? 'text-text-secondary' : 'font-medium text-text-accent',
            )}
          >
            {chosen === null
              ? createElement(IconBallFootball, { className: 'size-4', 'aria-hidden': true })
              : <SportIcon iconUrl={chosen.iconUrl} className="size-4" />}
            {chosen === null ? emptyLabel : chosen.label}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="max-h-72 w-52 overflow-y-auto p-1.5" data-testid="post-sport-options">
          <div role="group" aria-label={t('postSportPicker.options')}>
            {options.length === 0 && <p className="px-2 py-1 text-2xs text-text-muted">{t('postSportPicker.none')}</p>}
            {options.map((sport) => (
              <button
                key={sport.key}
                type="button"
                aria-pressed={sport.key === value}
                onClick={() => {
                  onChange(sport.key);
                  setIsOpen(false);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-text-primary hover:bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
              >
                <SportIcon iconUrl={sport.iconUrl} className="size-4" />
                {sport.label}
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      {chosen !== null && (
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label={t('postSportPicker.clear')}
          data-testid="post-sport-clear"
          className="cursor-pointer rounded p-0.5 text-text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
        >
          {createElement(IconX, { className: 'size-3.5', 'aria-hidden': true })}
        </button>
      )}
    </div>
  );
}
