/** How far a row has moved: with the finger, to the right only, never past its own width. */
export function slideOffset(dx: number, width: number): number {
  return Math.max(0, Math.min(dx, width));
}

/** A short nudge is not a choice: the row has to travel a third of its width, which is within reach from its middle. */
export function slideAccepted(dx: number, width: number): boolean {
  return width > 0 && dx >= width / 3;
}

export interface FromTo {
  readonly from: string | null;
  readonly to: string | null;
}

/** Tapping the chosen person clears them; choosing someone from the other side takes them off that side. */
export function pickOne(now: FromTo, side: 'from' | 'to', id: string): FromTo {
  const other = side === 'from' ? 'to' : 'from';
  const next = now[side] === id ? null : id;
  return { from: null, to: null, [side]: next, [other]: next !== null && now[other] === next ? null : now[other] };
}

/** The item in the middle of a row of `count` items that are `step` apart. */
export function stripIndex(x: number, step: number, count: number): number {
  return Math.min(count - 1, Math.max(0, Math.round(x / step)));
}
