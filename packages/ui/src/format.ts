const symbolCache = new Map<string, string>();

/** Narrow currency symbol ("$", "€", "₹"); falls back to the ISO code when Intl cannot say. */
export function currencySymbol(currency: string): string {
  const cached = symbolCache.get(currency);
  if (cached) return cached;
  let symbol = currency;
  try {
    const part = new Intl.NumberFormat('en', {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
    })
      .formatToParts(0)
      .find((p) => p.type === 'currency');
    if (part?.value) symbol = part.value;
  } catch {
    symbol = currency;
  }
  symbolCache.set(currency, symbol);
  return symbol;
}
