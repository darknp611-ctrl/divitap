/** "#RRGGBB" + opacity 0..1 -> "#RRGGBBAA" (the mockups use tailwind's /30, /40 opacity suffixes). */
export function withAlpha(hex: string, opacity: number): string {
  const a = Math.round(Math.max(0, Math.min(1, opacity)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex.slice(0, 7)}${a}`;
}
