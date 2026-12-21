import { useCallback, useEffect, useId, useRef, type MouseEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/app/authStore';
import { useUserCardStore } from '@/app/userCardStore';
import { UserInfoCardContainer } from '@/features/friends/components/UserInfoCardContainer';
import { useMinWidth } from '@/shared/hooks/useMinWidth';
import { cn } from '@/shared/lib/utils';
import { Popover, PopoverAnchor, PopoverContent } from '@/shared/ui/popover';

/** FRIEND-4: how long the pointer rests on a name before its card opens by itself (1 second; first filed as 3). */
export const USER_CARD_HOVER_DELAY_MS = 1000;

interface UserNameProps {
  /** The person's id; without one (a removed account, a system line) the name stays plain text. */
  userId: string | null | undefined;
  /** The name to show. */
  name: string;
  className?: string;
  /** Overrides the button's accessible name (a mention chip is named "Mention: <name>"). */
  ariaLabel?: string;
}

type Origin = 'hover' | 'click' | 'keyboard';

/**
 * FRIEND-4: a user's name that opens the user info card (cover, avatar, bio, sports and the friend actions). It opens on
 * a click or tap at once, from the keyboard (Enter / Space), and by itself after the mouse rests on it for 1 second;
 * the card appears at the pointer, or under the name when there is no pointer. A click does not reach the row or card
 * around the name, so the name never also triggers that row's own action. The card mounts only while open, so a name
 * nobody opens costs nothing (no request). Do not put it inside another button, link or label (a picker row): the
 * interactive element would be nested.
 */
export function UserName({ userId, name, className, ariaLabel }: UserNameProps) {
  const { t } = useTranslation('sharedComponents');
  const isSignedIn = useAuthStore((state) => state.user !== null);
  // At most one card is open in the whole app: the open one is held in a store, so opening this one closes the other.
  const cardId = useId();
  const open = useUserCardStore((state) => state.openCardId === cardId);
  const setOpen = useCallback(
    (next: boolean) => {
      const { open: openCard, close } = useUserCardStore.getState();
      if (next) openCard(cardId);
      else close(cardId);
    },
    [cardId],
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const originRef = useRef<Origin>('click');
  // Below `md` the card is centered across the viewport (the pointer's height is kept), not placed at the pointer.
  const isDesktop = useMinWidth(768);
  const isDesktopRef = useRef(isDesktop);
  useEffect(() => {
    isDesktopRef.current = isDesktop;
  }, [isDesktop]);
  const pointRef = useRef<{ x: number; y: number } | null>(null);
  const timerRef = useRef<number | undefined>(undefined);

  // The card sits at the pointer when there is one: a virtual anchor Radix measures when it places the content.
  const anchorRef = useRef({
    getBoundingClientRect: () => {
      const point = pointRef.current;
      const trigger = triggerRef.current?.getBoundingClientRect() ?? DOMRect.fromRect();
      if (!isDesktopRef.current) {
        // Narrow screen: a zero-width anchor on the viewport's vertical centre line, at the pointer's (or the name's) height.
        const y = point !== null ? point.y : trigger.bottom;
        return DOMRect.fromRect({ x: window.innerWidth / 2, y, width: 0, height: 0 });
      }
      if (point !== null) return DOMRect.fromRect({ x: point.x, y: point.y, width: 0, height: 0 });
      return trigger;
    },
  });

  const clearTimer = useCallback(() => {
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
  }, []);
  useEffect(() => {
    // A name that unmounts (its row is gone) must not leave its card marked open.
    return () => {
      clearTimer();
      useUserCardStore.getState().close(cardId);
    };
  }, [clearTimer, cardId]);

  // The card is anchored to a point on the page, so scrolling would leave it hanging over other content: any scroll
  // closes it. Captured on the window so a scroll inside a nested panel (a dialog body, a list) counts too; a scroll
  // inside the card itself does not.
  useEffect(() => {
    if (!open) return;
    const closeOnScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-slot="popover-content"]') !== null)
        return;
      useUserCardStore.getState().close(cardId);
    };
    window.addEventListener('scroll', closeOnScroll, true);
    return () => window.removeEventListener('scroll', closeOnScroll, true);
  }, [open, cardId]);

  // No id (a removed account, a system line) or nobody signed in (a public shared page, where the card's requests would
  // be refused): the name stays plain text.
  if (!isSignedIn || userId === null || userId === undefined || userId === '') {
    return <span className={className}>{name}</span>;
  }

  const handlePointerEnter = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType !== 'mouse' || open) return;
    pointRef.current = { x: event.clientX, y: event.clientY };
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      originRef.current = 'hover';
      setOpen(true);
    }, USER_CARD_HOVER_DELAY_MS);
  };
  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && timerRef.current !== undefined) {
      pointRef.current = { x: event.clientX, y: event.clientY };
    }
  };
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    event.preventDefault();
    clearTimer();
    // `detail` is 0 for a click made with the keyboard (Enter / Space): no pointer, so the card goes under the name.
    const fromKeyboard = event.detail === 0;
    originRef.current = fromKeyboard ? 'keyboard' : 'click';
    pointRef.current = fromKeyboard ? null : { x: event.clientX, y: event.clientY };
    setOpen(!open);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor virtualRef={anchorRef} />
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={handleClick}
        onPointerEnter={handlePointerEnter}
        onPointerMove={handlePointerMove}
        onPointerLeave={clearTimer}
        className={cn(
          'cursor-pointer rounded-sm text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent',
          className,
        )}
      >
        {name}
      </button>
      <PopoverContent
        align={isDesktop ? 'start' : 'center'}
        side="bottom"
        aria-label={t('userCard.cardLabel', { name })}
        className="w-72 p-0"
        onOpenAutoFocus={(event) => {
          // A card that opened by itself must not take focus from what the user is doing.
          if (originRef.current === 'hover') event.preventDefault();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // Focus returns to the name only when no other card has just taken over: giving focus back here while another
          // card is opening would read as focus leaving that card, and it would dismiss itself.
          if (originRef.current !== 'hover' && useUserCardStore.getState().openCardId === null) {
            triggerRef.current?.focus();
          }
        }}
      >
        <UserInfoCardContainer userId={userId} name={name} onClose={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}
