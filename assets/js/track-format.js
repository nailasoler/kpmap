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

/** Phase label of one condition key ("exp" -> "exponential phase"). */
export function phaseLabel(track, phase) {
  return track?.phases?.[phase] ?? phase;
}

/** The condition block (replicate stats) of a peak feature, if the track has one. */
export function conditionOf(f) {
  const byName = f.track?.conditions ?? null;
  if (!byName) return null;
  const phase = f.phases?.[0];
  return byName[phase] ?? byName[phaseLabel(f.track, phase)] ?? null;
}

/** "r = 0.18 (low agreement)" for a condition, or null. */
export function replicateText(cond) {
  if (!cond) return null;
  const r = cond.coverage_correlation_between_replicates;
  if (r === null || r === undefined) return null;
  return `r = ${r}${r < 0.3 ? " (low agreement)" : ""}`;
}

/** "chance pairs 51% (200 shuffles)" for a condition, or null. */
export function fdrText(cond) {
  const p = cond?.permutation;
  if (!p || p.empirical_fdr === null || p.empirical_fdr === undefined) return null;
  return `empirical FDR ${(100 * p.empirical_fdr).toFixed(1)}%`;
}

/**
 * Why a condition is flagged, or null.
 *  - "low replicate agreement": the two replicates' coverage correlates below 0.3;
 *  - "high chance pairing": the permutation control pairs 10 % or more of the
 *    peaks by chance.
 * Both are about reproducibility, not about whether a site is real.
 */
export function lowConfidenceReason(f) {
  const cond = conditionOf(f);
  const r = cond?.coverage_correlation_between_replicates;
  const fdr = cond?.permutation?.empirical_fdr;
  if (r !== null && r !== undefined && r < 0.3) return "low replicate agreement";
  if (fdr !== null && fdr !== undefined && fdr >= 0.1) return "high chance pairing";
  return f.derived?.confidence === "low" ? "low replicate agreement" : null;
}

/** True when a feature's condition carries either flag. */
export function isLowConfidence(f) {
  return lowConfidenceReason(f) !== null;
}

/** What the permutation control does and does not say. */
export const CHANCE_NOTE =
  "the permutation control measures how often two replicates agree by chance; it does not test whether a site is real";

/** One short line naming the source of a track, with its status when unpublished. */
export function sourceNote(meta) {
  const st = meta?.study;
  if (!st) return null;
  if (st.status_note) return st.status_note;
  if (st.unpublished) return `Unpublished${st.accession ? ` (${st.accession})` : ""}`;
  return null;
}

/** Empty cell? ("-" is how the Seo tables mark a missing value). */
export const isEmptyCell = (v) => v === null || v === undefined || v === "" || v === "-";
