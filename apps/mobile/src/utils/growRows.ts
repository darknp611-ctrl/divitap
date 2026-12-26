/** Rows drawn at first, and added each time the end of the page comes near. */
export const ROW_PAGE = 30;

export interface ScrollSpot {
  readonly offsetY: number;
  readonly viewHeight: number;
  readonly pageHeight: number;
}

/**
 * True when more rows should be drawn: less than two screens are left below. `grownAt` is the page height at the
 * last growth; when it did not change there were no more rows, so scrolling at the end draws nothing again.
 */
export function shouldGrow(spot: ScrollSpot, grownAt: number | null): boolean {
  return spot.pageHeight !== grownAt && spot.pageHeight - spot.offsetY - spot.viewHeight < spot.viewHeight * 2;
}
