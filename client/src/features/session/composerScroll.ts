/** The part of a `DOMRect` the rule reads. */
export interface VerticalBox {
  top: number;
  height: number;
}

/**
 * CLIENT-SESSION-79: how far the dialog body should scroll so the focused comment composer ends up near the middle of the
 * dialog. Returns 0 when there is nothing to scroll (`canScroll` false) or the composer is already in the upper half;
 * otherwise the distance from the composer's centre to the body's centre (positive: scroll down). The browser clamps the
 * result at the end of the content.
 */
export function composerScrollDelta(
  body: VerticalBox,
  composer: VerticalBox,
  canScroll: boolean,
): number {
  if (!canScroll) return 0;
  const bodyMiddle = body.top + body.height / 2;
  const composerMiddle = composer.top + composer.height / 2;
  return composerMiddle > bodyMiddle ? composerMiddle - bodyMiddle : 0;
}
