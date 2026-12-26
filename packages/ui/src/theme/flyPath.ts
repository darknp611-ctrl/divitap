export interface FlyRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** How far a card moves so that its middle lands on the target. */
export function flyPath(from: FlyRect, to: { readonly x: number; readonly y: number }): { dx: number; dy: number } {
  return { dx: to.x - (from.x + from.width / 2), dy: to.y - (from.y + from.height / 2) };
}

/** Middle of a tab in the floating bottom bar, in window coordinates. */
export function tabCenterX(
  index: number,
  screenWidth: number,
  bar: { readonly count: number; readonly margin: number; readonly pad: number; readonly gap: number; readonly rtl?: boolean }
): number {
  const inner = screenWidth - 2 * (bar.margin + bar.pad);
  const tab = (inner - bar.gap * (bar.count - 1)) / bar.count;
  const slot = bar.rtl ? bar.count - 1 - index : index;
  return bar.margin + bar.pad + slot * (tab + bar.gap) + tab / 2;
}
