/** How far a row has moved: with the finger, to the right only, never past its own width. */
export function slideOffset(dx: number, width: number): number {
  return Math.max(0, Math.min(dx, width));
}

/** A short nudge is not a choice: the row has to travel 40% of its width. */
export function slideAccepted(dx: number, width: number): boolean {
  return width > 0 && dx >= width * 0.4;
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
