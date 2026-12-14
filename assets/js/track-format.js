// Small helpers shared by the tooltip, details panel and search for track
// features (TSS and interval tracks).

import { formatInt } from "./format.js";

/** "exponential + stationary phase" for an interval feature (or ""). */
export function phaseText(f) {
  const labels = f.track?.phases ?? {};
  const names = (f.phases ?? []).map((p) => (labels[p] ?? p).replace(/ phase$/, ""));
  if (!names.length) return "";
  return `${names.join(" + ")} phase`;
}

/** Display title of a track feature: "TSS 189 (+)", or the interval's name. */
export function trackFeatureTitle(f) {
  const strand = f.strand === 1 ? "+" : f.strand === -1 ? "−" : "·";
  if (f.position != null) return `TSS ${formatInt(f.position)} (${strand})`;
  return f.name ?? `${formatInt(f.start)}–${formatInt(f.end)} (${strand})`;
}

/** "1,234–5,678 (+)" */
export function intervalText(f) {
  const strand = f.strand === 1 ? "+" : f.strand === -1 ? "−" : "·";
  return f.start === f.end ? `${formatInt(f.start)} (${strand})` : `${formatInt(f.start)}–${formatInt(f.end)} (${strand})`;
}

/**
 * Reported rows of a feature as [{source, row, title, pairs: [[column, value]]}].
 * TSS tracks keep one row as an object; interval tracks keep {source, row, values}.
 */
export function reportedRows(f) {
  const t = f.track ?? {};
  if (Array.isArray(f.reported)) {
    return f.reported.map((r) => {
      const src = t.sources?.[r.source] ?? {};
      const header = src.header ?? r.values.map((_, i) => `column ${i + 1}`);
      return {
        source: r.source,
        row: r.row,
        title: `${r.source} row ${r.row}${src.sheet ? ` (${src.sheet})` : ""}`,
        pairs: header.map((h, i) => [h, r.values[i]]),
      };
    });
  }
  return [{ source: null, row: null, title: null, pairs: (t.header ?? Object.keys(f.reported ?? {})).filter(Boolean).map((h) => [h, f.reported?.[h]]) }];
}

/** Text values of a feature's reported cells (for search), with their column names. */
export function reportedTexts(f) {
  const out = [];
  for (const r of reportedRows(f)) {
    for (const [h, v] of r.pairs) {
      if (v === null || v === undefined || v === "" || typeof v === "number") continue;
      out.push([r.source ? `${r.source} ${h}` : h, String(v)]);
    }
  }
  return out;
}

/** Empty cell? ("-" is how the Seo tables mark a missing value). */
export const isEmptyCell = (v) => v === null || v === undefined || v === "" || v === "-";
