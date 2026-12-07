import { IconX } from '@tabler/icons-react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';
import { useMinWidth } from '@/shared/hooks/useMinWidth';
import { useModalAnchor } from '@/shared/lib/modalAnchor';
import { FloatingPortalContainerContext } from './floatingPortalContainer';

/** Gap (px) between the page anchor's bottom edge and an anchored modal's top edge. */
const ANCHOR_GAP_PX = 12;
/** Bottom margin (px) kept clear below an anchored modal, same visual breathing room as the default centered position. */
const ANCHOR_BOTTOM_MARGIN_PX = 16;
/** Below this width (the `md` breakpoint) every dialog is centered in the viewport, anchored or not (CLIENT-MOBILE-SUPPORT-2). */
const ANCHOR_MIN_WIDTH_PX = 768;
/** Fixed height for modals whose content amount varies a lot (CommentSection, JoinGroupModal — user decision). */
const FIXED_HEIGHT_VH = 60;

/*
 * shadcn/ui-style Dialog (Radix), hand-written (not CLI-generated — same
 * reasoning as dropdown-menu.tsx/AUTH-1's summary: the CLI writes to a
 * broken path on Windows) and restyled to the design tokens. Radix owns
 * focus trapping, Escape/outside-click dismissal, and scroll locking.
 */
function Dialog(props: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogPortal(props: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn('fixed inset-0 z-50 bg-overlay', className)}
      {...props}
    />
  );
}

interface DialogContentProps extends React.ComponentProps<typeof DialogPrimitive.Content> {
  /**
   * Fixed (not shrink-to-fit) height at `60vh` by default, for modals whose content amount
   * varies a lot — CommentSection, SessionDetailModal, and JoinGroupModal (user decision). Every
   * other modal keeps shrinking to fit its content, up to whatever ceiling applies (the anchored
   * available space, or `85vh` when centered).
   */
  fixedHeight?: boolean;
  /**
   * Override the `60vh` default (e.g. CommentSection/SessionDetailModal at `72` — 20% taller,
   * user decision). No effect unless `fixedHeight` is also set.
   */
  fixedHeightVh?: number;
  /**
   * Force the viewport-centered position even on a page that has a
   * `ModalAnchorProvider` (Home Feed, Groups, Profile, Friends). Small
   * confirm dialogs (`UnfriendConfirmDialog`, user decision) read better
   * dead-centre than pinned below the page's pill row. Ignored when there's
   * no anchor context — that's already centered.
   */
  centered?: boolean;
  /**
   * A dialog that opens over another fixed-height dialog (the record dialog over the session detail) and must leave
   * that one's title bar and footer in view: pass the heights (CSS lengths) to keep clear at the top and at the bottom.
   * It then takes the same `fixedHeightVh` box as the dialog underneath, minus the two insets, and sits inside it
   * (anchored like it on an anchored page, centered like it otherwise), so it follows the viewport when resized.
   * Only meaningful with `fixedHeight`.
   */
  insetTop?: string;
  insetBottom?: string;
}

/**
 * CLIENT-GL-50: Esc with a tag list (`MentionInput`'s `@` list) open closes the list, not the dialog. Radix reads Escape in the
 * capture phase before any handler of the box can stop it, so the dialog asks here: the focused box says it has a list open
 * through `aria-controls` (set only while the list shows).
 */
function isTagListOpen(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.getAttribute('aria-autocomplete') === 'list' && target.hasAttribute('aria-controls');
}

function DialogContent({
  className,
  children,
  style,
  fixedHeight = false,
  fixedHeightVh = FIXED_HEIGHT_VH,
  centered = false,
  insetTop,
  insetBottom,
  onEscapeKeyDown,
  ...props
}: DialogContentProps) {
  // Page-level anchor (user decision) — Home Feed positions modals below the
  // sport pill row, Groups below the group pill row specifically (even when
  // a group's cover banner also renders underneath it). `null` outside those
  // pages' `ModalAnchorProvider`, which keeps today's viewport-centered
  // position.
  const anchorBottom = useModalAnchor();
  // The anchor row can scroll out of the viewport if the caller scrolled the page before opening
  // a modal — anchorBottom then goes negative (found live: a rail "View details" click after
  // scrolling past the sport switcher), and positioning a `position: fixed` modal from it would
  // render the whole modal off-screen above the viewport, Close button included. Falls back to
  // the same centered treatment used when there's no anchor configured at all — the anchoring
  // context is equally unavailable either way, and this reuses an already-correct code path
  // instead of inventing a new "pinned near top" state. (anchorBottom > window.innerHeight is
  // the symmetric case — the anchor pushed below the viewport — included for completeness, not
  // reachable in practice today since the sport switcher/group pill row sit at the top of the
  // page layout and can only scroll up, never down, from their initial position.)
  // CLIENT-MOBILE-SUPPORT-2 (owner, 2026-12-07): on a small screen every dialog sits at the center of the viewport, so the
  // anchor is ignored below `md`.
  const isAnchorWidth = useMinWidth(ANCHOR_MIN_WIDTH_PX);
  const anchored =
    !centered && isAnchorWidth && anchorBottom !== null && anchorBottom > 0 && anchorBottom < window.innerHeight;

  // See floatingPortalContainer.ts's own doc comment — this Content node becomes the Portal
  // container any nested Popover renders into, so it stops fighting this Dialog's FocusScope
  // trap. State (not a plain ref) because Portal needs a re-render once the DOM node exists.
  const [contentEl, setContentEl] = React.useState<HTMLDivElement | null>(null);

  let computedStyle: React.CSSProperties | undefined;
  if (anchored) {
    const top = anchorBottom + ANCHOR_GAP_PX;
    const available = `calc(100vh - ${top}px - ${ANCHOR_BOTTOM_MARGIN_PX}px)`;
    const base = `min(${fixedHeightVh}vh, ${available})`;
    computedStyle = {
      top,
      // Fixed height is still capped by the space actually available below
      // the anchor, so it can never push past the viewport bottom.
      ...(fixedHeight
        ? {
            height: insetTop || insetBottom ? `calc(${base} - (${insetTop ?? '0px'} + ${insetBottom ?? '0px'}))` : base,
            ...(insetTop ? { marginTop: insetTop } : {}),
          }
        : { maxHeight: available }),
    };
  } else if (fixedHeight) {
    computedStyle = {
      height:
        insetTop || insetBottom
          ? `calc(${fixedHeightVh}vh - (${insetTop ?? '0px'} + ${insetBottom ?? '0px'}))`
          : `${fixedHeightVh}vh`,
      // Centered: shift by half the difference so the box sits where the dialog underneath has room.
      ...(insetTop || insetBottom ? { marginTop: `calc((${insetTop ?? '0px'} - ${insetBottom ?? '0px'}) / 2)` } : {}),
    };
  }

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={setContentEl}
        data-slot="dialog-content"
        style={{ ...computedStyle, ...style }}
        className={cn(
          // `max-w-md` (448px) is the default; CommentSection/SessionDetailModal override it via
          // `className="max-w-[35rem]"` (25% wider, user decision) — `cn()`'s tailwind-merge
          // correctly drops the base `max-w-md` when a caller's `className` sets another
          // max-width, same mechanism `fixedHeightVh` uses for height.
          'shadow-card fixed left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 flex-col overflow-hidden rounded-xl border-hairline border-border-strong bg-surface-2',
          !anchored && 'top-1/2 -translate-y-1/2',
          !anchored && !fixedHeight && 'max-h-[85vh]',
          className,
        )}
        {...props}
        onEscapeKeyDown={(event) => {
          if (isTagListOpen(event.target)) event.preventDefault();
          onEscapeKeyDown?.(event);
        }}
      >
        <FloatingPortalContainerContext.Provider value={contentEl}>
          {children}
        </FloatingPortalContainerContext.Provider>
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

/**
 * Radix requires an accessible Title somewhere in Content — visually
 * stylable, or pass `className="sr-only"` when a consumer's own header
 * markup (e.g. CommentSection's post-context header) already conveys the
 * dialog's purpose visually and a plain title would be redundant.
 */
function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      // Every dialog title is centered by default (owner rule, 2026-11-13): a title that must not be, passes its own alignment.
      className={cn('text-center text-sm font-semibold text-text-primary', className)}
      {...props}
    />
  );
}

function DialogClose({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return (
    <DialogPrimitive.Close
      data-slot="dialog-close"
      className={cn(
        'cursor-pointer rounded p-1 text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent',
        className,
      )}
      {...props}
    >
      <IconX className="size-4" aria-hidden="true" />
    </DialogPrimitive.Close>
  );
}

interface DialogHeaderProps {
  title: React.ReactNode;
  /** Applied to the header row itself — each modal's own border/padding treatment. */
  className?: string;
  /** Extra behavior beyond dismissing the dialog (e.g. SettingsUnsavedChangesDialog's onCancel). */
  onCloseClick?: () => void;
}

/**
 * Every modal's header, centered (user decision) — a 3-column grid (empty
 * spacer / centered title / close button) rather than `justify-between`,
 * which only looked centered by accident when the close button happened to
 * be the sole element on the right. Not used by `CommentSection`, whose
 * header shows post author/avatar/timestamp rather than a single title —
 * this component doesn't fit that shape.
 */
function DialogHeader({ title, className, onCloseClick }: DialogHeaderProps) {
  const { t } = useTranslation('common');
  return (
    <div className={cn('grid grid-cols-[1fr_auto_1fr] items-center', className)}>
      <span aria-hidden="true" />
      <DialogTitle className="text-center">{title}</DialogTitle>
      <DialogClose aria-label={t('close')} className="justify-self-end" onClick={onCloseClick} />
    </div>
  );
}

export { Dialog, DialogContent, DialogTitle, DialogClose, DialogHeader };
