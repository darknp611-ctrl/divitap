export function joinCodeFrom(url: string | null | undefined): string | null {
  return /^divitap:\/\/join\/([A-Za-z0-9-]+)/.exec(url ?? '')?.[1] ?? null;
}
