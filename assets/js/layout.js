// Row layout and visibility queries for one replicon.
// Overlapping features on the same strand are stacked into rows (greedy
// interval packing). misc_feature and assembly_gap are not stacked: they go
// in a thin lane next to the axis so they never push or hide genes.

const LANE_TYPES = new Set(["misc_feature", "assembly_gap"]);

function packRows(features) {
  const rowEnds = []; // last occupied base per row
  const rows = new Map();
  for (const f of features) {
    let row = rowEnds.findIndex((end) => end < f.start);
    if (row === -1) {
      row = rowEnds.length;
      rowEnds.push(f.end);
    } else {
      rowEnds[row] = f.end;
    }
    rows.set(f.id, row);
  }
  return { rows, count: rowEnds.length };
}

/**
 * Prepare a replicon once: split genes and lane features, assign rows.
 * Features must be sorted by start (genome.json already is).
 */
export function prepareReplicon(genome, repliconId) {
  const replicon = genome.replicons.find((r) => r.id === repliconId);
  if (!replicon) throw new Error(`Unknown replicon ${repliconId}`);

  const all = genome.features.filter((f) => f.replicon === repliconId);
  const genes = all.filter((f) => !LANE_TYPES.has(f.type));
  const lane = all.filter((f) => LANE_TYPES.has(f.type));

  const plus = packRows(genes.filter((f) => f.strand === 1));
  const minus = packRows(genes.filter((f) => f.strand === -1));

  const maxLength = (list) => list.reduce((m, f) => Math.max(m, f.end - f.start + 1), 0);

  // Sequence view: every feature of the replicon (both strands, genes and lane
  // features) packed into one set of rows, once, so rows do not jump while panning.
  const seq = packRows(all);

  return {
    replicon,
    features: all,
    seqRows: seq.rows,
    seqRowCount: seq.count,
    maxFeatureLength: maxLength(all),
    genes,
    lane,
    rows: new Map([...plus.rows, ...minus.rows]),
    rowCount: { plus: Math.max(1, plus.count), minus: Math.max(1, minus.count) },
    maxGeneLength: maxLength(genes),
    maxLaneLength: maxLength(lane),
  };
}

/** Index of the first feature with start >= value (features sorted by start). */
function lowerBound(features, value) {
  let lo = 0;
  let hi = features.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (features[mid].start < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Features overlapping [from, to] (1-based inclusive), plus a margin.
 * `maxLength` bounds how far left a still-overlapping feature can start.
 */
export function visibleFeatures(features, from, to, maxLength) {
  const out = [];
  for (let i = lowerBound(features, from - maxLength); i < features.length; i++) {
    const f = features[i];
    if (f.start > to) break;
    if (f.end >= from) out.push(f);
  }
  return out;
}
