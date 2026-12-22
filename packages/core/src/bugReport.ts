/** Pure helpers for the in-app "Report a bug" packet. No financial data may leave through it. */

// Bounded so a long run of '+' or '.' cannot make the match quadratic (CodeQL js/polynomial-redos).
const EMAIL = /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const MONEY = /[$€£¥₹]\s?\d[\d.,]*|\d[\d.,]*\s?(?:USD|EUR|GBP|CAD|INR|JPY)\b/gi;
const NUMBER = /\d[\d.,\s]*\d|\d/g;

/** Strips emails, ids, currency amounts and every other number. Keeps words so the log stays useful. */
export function scrubText(text: string, max = 200): string {
  return text
    .replace(EMAIL, '[email]')
    .replace(UUID, '[id]')
    .replace(MONEY, '[amount]')
    .replace(NUMBER, '#')
    .slice(0, max);
}

/** ERR-YYYY-MM-DD-XXXX. `rand` is injectable so tests are deterministic. */
export function makeErrorId(now: Date, rand: () => number = Math.random): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const suffix = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(rand() * 32)]).join('');
  return `ERR-${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}-${suffix}`;
}

export interface ReportInput {
  readonly errorId?: string;
  readonly appVersion: string;
  readonly build: string;
  readonly deviceModel: string;
  readonly osVersion: string;
  readonly logLines: readonly string[];
  readonly note?: string;
}

/** Text the user copies. Only the last 5 log lines, each scrubbed. */
export function buildReportPacket(input: ReportInput): string {
  const lines = input.logLines.slice(-5).map((l) => `  ${scrubText(l)}`);
  return [
    'DiviTap bug report',
    input.errorId ? `Error ID: ${input.errorId}` : 'Error ID: none',
    `App: ${input.appVersion} (${input.build})`,
    `Device: ${input.deviceModel}, ${input.osVersion}`,
    input.note ? `Note: ${scrubText(input.note, 500)}` : 'Note: none',
    'Recent log (numbers, emails and amounts removed):',
    ...(lines.length ? lines : ['  none']),
    'Attach a screenshot yourself after checking it shows no private data.',
  ].join('\n');
}
