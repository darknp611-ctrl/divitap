/** Drawing instructions for a printed report, in points from the top left of an A4 page. The phone turns them into a PDF. */
export type DrawOp =
  | { readonly op: 'rect'; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly r?: number; readonly c: string }
  /** `y` is the baseline. `x` is the left, middle or right end, by `a`. Longer than `w` is cut with an ellipsis. */
  | { readonly op: 'text'; readonly x: number; readonly y: number; readonly s: number; readonly c: string; readonly t: string; readonly w: number; readonly b?: boolean; readonly a?: 'c' | 'r' }
  | { readonly op: 'arc'; readonly x: number; readonly y: number; readonly r: number; readonly sw: number; readonly from: number; readonly sweep: number; readonly c: string };

export interface ReportDoc {
  readonly w: number;
  readonly h: number;
  readonly pages: ReadonlyArray<readonly DrawOp[]>;
}

export interface ReportTheme {
  readonly ink: string;
  readonly muted: string;
  readonly line: string;
  readonly soft: string;
  readonly card: string;
  readonly brand: string;
  readonly onBrand: string;
  readonly good: string;
  readonly bad: string;
  readonly paid: string;
  readonly share: string;
  readonly colorOf: (category: string) => string;
}

export interface TableColumn {
  readonly label: string;
  /** Share of the width; all columns add up to 1. */
  readonly part: number;
  readonly right?: boolean;
}
export interface TableCell {
  readonly t: string;
  readonly c?: string;
  readonly b?: boolean;
  /** A coloured dot in front. */
  readonly dot?: string;
}
export type TableRow = { readonly head: string; readonly total: string } | { readonly cells: readonly TableCell[] };

const W = 595;
const H = 842;
const M = 36;
const IN = W - 2 * M;
const BOTTOM = H - 48;

/** Lays blocks out from top to bottom and starts a new page when one does not fit. */
export class ReportWriter {
  private pages: DrawOp[][] = [[]];
  private y = 0;

  constructor(
    private readonly theme: ReportTheme,
    private readonly title: string,
    subtitle: string
  ) {
    const { brand, onBrand, paid, share } = theme;
    this.rect(0, 0, W, 112, brand);
    this.rect(0, 112, W * 0.62, 5, paid);
    this.rect(W * 0.62, 112, W * 0.38, 5, share);
    this.text(M, 52, 24, onBrand, title, { w: IN - 110, b: true });
    this.text(M, 76, 11, onBrand, subtitle, { w: IN - 110 });
    this.text(W - M, 52, 14, onBrand, 'DiviTap', { w: 100, b: true, a: 'r' });
    this.y = 137;
  }

  private get page(): DrawOp[] {
    return this.pages[this.pages.length - 1];
  }
  private rect(x: number, y: number, w: number, h: number, c: string, r?: number): void {
    if (w > 0 && h > 0) this.page.push({ op: 'rect', x, y, w, h, c, ...(r ? { r } : {}) });
  }
  private text(x: number, y: number, s: number, c: string, t: string, o: { w: number; b?: boolean; a?: 'c' | 'r' }): void {
    this.page.push({ op: 'text', x, y, s, c, t, ...o });
  }
  private newPage(): void {
    this.pages.push([]);
    this.rect(0, 0, W, 6, this.theme.brand);
    this.text(M, 30, 9, this.theme.muted, this.title, { w: IN, b: true });
    this.y = 44;
  }
  private fit(height: number): void {
    if (this.y + height > BOTTOM) this.newPage();
  }
  private heading(title: string): void {
    this.rect(M, this.y + 1, 4, 14, this.theme.brand, 2);
    this.text(M + 12, this.y + 13, 13, this.theme.ink, title, { w: IN - 12, b: true });
    this.y += 26;
  }

  tiles(items: ReadonlyArray<{ readonly label: string; readonly value: string; readonly color: string; readonly note?: string }>): this {
    const w = (IN - (items.length - 1) * 10) / items.length;
    this.fit(76);
    items.forEach((t, i) => {
      const x = M + i * (w + 10);
      this.rect(x, this.y, w, 62, this.theme.soft, 10);
      this.rect(x, this.y + 12, 4, 38, t.color, 2);
      this.text(x + 14, this.y + 20, 9, this.theme.muted, t.label, { w: w - 22 });
      this.text(x + 14, this.y + 39, 16, this.theme.ink, t.value, { w: w - 22, b: true });
      if (t.note) this.text(x + 14, this.y + 53, 8, this.theme.muted, t.note, { w: w - 22 });
    });
    this.y += 78;
    return this;
  }

  /** One stacked column per period, with an optional second column beside it. */
  columns(
    title: string,
    legend: ReadonlyArray<{ readonly label: string; readonly color: string }>,
    cols: ReadonlyArray<{ readonly label: string; readonly value: string; readonly parts: ReadonlyArray<{ readonly minor: number; readonly color: string }>; readonly beside?: { readonly minor: number; readonly color: string } }>
  ): this {
    const plot = 130;
    const rows = Math.ceil(legend.length / 4);
    this.fit(26 + 14 + plot + 24 + rows * 15 + 14);
    this.heading(title);
    const top = this.y + 14;
    const base = top + plot;
    const sum = (c: (typeof cols)[number]) => c.parts.reduce((a, p) => a + p.minor, 0);
    const max = Math.max(1, ...cols.map((c) => Math.max(sum(c), c.beside?.minor ?? 0)));
    for (const q of [0, 0.5]) this.rect(M, top + plot * q, IN, 0.6, this.theme.line);
    const slot = IN / cols.length;
    const pair = cols.some((c) => c.beside);
    const bar = Math.min(26, slot * (pair ? 0.3 : 0.5));
    cols.forEach((c, i) => {
      const mid = M + slot * (i + 0.5);
      const x = pair ? mid + 1.5 : mid - bar / 2;
      let y = base;
      for (const p of c.parts) {
        const h = (p.minor / max) * plot;
        y -= h;
        this.rect(x, y, bar, Math.max(0.5, h - 1), p.color);
      }
      if (c.beside) {
        const h = (c.beside.minor / max) * plot;
        this.rect(mid - 1.5 - bar, base - h, bar, h, c.beside.color);
        y = Math.min(y, base - h);
      }
      this.text(mid, y - 4, cols.length > 8 ? 6 : 7.5, this.theme.muted, c.value, { w: slot, a: 'c' });
      this.text(mid, base + 13, 8.5, this.theme.ink, c.label, { w: slot - 2, a: 'c' });
    });
    this.rect(M, base, IN, 1, this.theme.muted);
    legend.forEach((l, i) => {
      const x = M + (i % 4) * (IN / 4);
      const y = base + 26 + Math.floor(i / 4) * 15;
      this.rect(x, y, 8, 8, l.color, 4);
      this.text(x + 13, y + 7.5, 8.5, this.theme.ink, l.label, { w: IN / 4 - 18 });
    });
    this.y = base + 24 + rows * 15 + 18;
    return this;
  }

  /** A ring with its total in the middle and one line per part. */
  ring(title: string, total: string, parts: ReadonlyArray<{ readonly label: string; readonly minor: number; readonly value: string; readonly color: string }>): this {
    const body = Math.max(132, parts.length * 21 + 8);
    this.fit(26 + body + 14);
    this.heading(title);
    const all = parts.reduce((a, p) => a + p.minor, 0);
    const cx = M + 66;
    const cy = this.y + body / 2;
    let from = -90;
    const gap = parts.length > 1 ? 2 : 0;
    for (const p of parts) {
      const sweep = (p.minor / Math.max(1, all)) * 360;
      this.page.push({ op: 'arc', x: cx, y: cy, r: 52, sw: 20, from, sweep: Math.max(0.5, sweep - gap), c: p.color });
      from += sweep;
    }
    this.text(cx, cy + 4, 11, this.theme.ink, total, { w: 78, b: true, a: 'c' });
    const x = M + 158;
    const width = W - M - x;
    parts.forEach((p, i) => {
      const y = this.y + (body - parts.length * 21) / 2 + i * 21;
      this.rect(x, y + 2, 9, 9, p.color, 4.5);
      this.text(x + 16, y + 10, 10, this.theme.ink, p.label, { w: width * 0.5 });
      this.text(x + width * 0.68, y + 10, 9, this.theme.muted, `${Math.round((p.minor * 100) / Math.max(1, all))}%`, { w: 40, a: 'r' });
      this.text(x + width, y + 10, 10, this.theme.ink, p.value, { w: width * 0.3, b: true, a: 'r' });
      this.rect(x + 16, y + 16, width - 16, 0.5, this.theme.line);
    });
    this.y += body + 18;
    return this;
  }

  /** Two bars per person on one scale. */
  pairs(title: string, series: readonly [{ readonly label: string; readonly color: string }, { readonly label: string; readonly color: string }], rows: ReadonlyArray<{ readonly name: string; readonly minor: readonly [number, number]; readonly value: readonly [string, string] }>): this {
    const max = Math.max(1, ...rows.flatMap((r) => r.minor));
    this.fit(26 + 18 + 34);
    this.heading(title);
    series.forEach((s, i) => {
      this.rect(M + i * 130, this.y, 8, 8, s.color, 4);
      this.text(M + 13 + i * 130, this.y + 7.5, 8.5, this.theme.ink, s.label, { w: 112 });
    });
    this.y += 18;
    for (const r of rows) {
      this.fit(34);
      this.text(M, this.y + 17, 10, this.theme.ink, r.name, { w: 118, b: true });
      r.minor.forEach((minor, i) => {
        const y = this.y + 3 + i * 13;
        this.rect(M + 128, y, IN - 128 - 88, 9, this.theme.soft, 4.5);
        this.rect(M + 128, y, minor > 0 ? Math.max(4, (minor / max) * (IN - 128 - 88)) : 0, 9, series[i].color, 4.5);
        this.text(W - M, y + 8, 8.5, this.theme.ink, r.value[i], { w: 82, a: 'r' });
      });
      this.y += 34;
    }
    this.y += 12;
    return this;
  }

  /** The header row comes back on every page. */
  table(title: string, cols: readonly TableColumn[], rows: readonly TableRow[]): this {
    const at: number[] = [];
    cols.reduce((x, c) => (at.push(x), x + c.part * IN), M);
    const cell = (i: number, t: string, y: number, s: number, c: string, b?: boolean, dot?: string) => {
      const width = cols[i].part * IN - 12;
      const lead = dot ? 11 : 0;
      if (dot) this.rect(at[i] + 6, y - 7, 7, 7, dot, 3.5);
      if (cols[i].right) this.text(at[i] + width + 6, y, s, c, t, { w: width, b, a: 'r' });
      else this.text(at[i] + 6 + lead, y, s, c, t, { w: width - lead, b });
    };
    const header = () => {
      this.rect(M, this.y, IN, 20, this.theme.brand, 5);
      cols.forEach((c, i) => cell(i, c.label, this.y + 13.5, 8.5, this.theme.onBrand, true));
      this.y += 22;
    };
    this.fit(26 + 22 + 44);
    this.heading(title);
    header();
    let shade = false;
    for (const row of rows) {
      // A month's name never stands alone at the foot of a page.
      if (this.y + ('head' in row ? 40 : 18) > BOTTOM) {
        this.newPage();
        header();
        shade = false;
      }
      if ('head' in row) {
        this.text(M + 6, this.y + 15, 9.5, this.theme.brand, row.head, { w: IN * 0.6, b: true });
        this.text(W - M - 6, this.y + 15, 9.5, this.theme.brand, row.total, { w: IN * 0.35, b: true, a: 'r' });
        this.y += 21;
        shade = false;
        continue;
      }
      if (shade) this.rect(M, this.y, IN, 18, this.theme.soft, 3);
      shade = !shade;
      row.cells.forEach((c, i) => cell(i, c.t, this.y + 12.5, 9, c.c ?? this.theme.ink, c.b, c.dot));
      this.y += 18;
    }
    this.y += 20;
    return this;
  }

  note(t: string): this {
    this.fit(16);
    this.text(M, this.y + 9, 8.5, this.theme.muted, t, { w: IN });
    this.y += 20;
    return this;
  }

  done(generated: string): ReportDoc {
    this.pages.forEach((page, i) => {
      page.push(
        { op: 'rect', x: M, y: H - 36, w: IN, h: 0.6, c: this.theme.line },
        { op: 'text', x: M, y: H - 22, s: 8, c: this.theme.muted, t: `DiviTap  |  ${generated}`, w: IN / 2 },
        { op: 'text', x: W - M, y: H - 22, s: 8, c: this.theme.muted, t: `${i + 1} / ${this.pages.length}`, w: 100, a: 'r' }
      );
    });
    return { w: W, h: H, pages: this.pages };
  }
}
