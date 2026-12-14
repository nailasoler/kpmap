// Search logic (no DOM): coordinate parsing, a per-dataset index and ranked queries.
//
// Order of interpretation for a query:
//   1. coordinates: "1200000", "1.2Mb", "850kb", "100000-120000", "1.2Mb..1.3Mb",
//      "NC_016845.1:100000-120000", "pKPHS1:5000", "contig_7:1000" (replicon id, id without
//      version, name, or short display label);
//      unqualified positions refer to the current replicon, or to the chromosome when they
//      do not fit there; numbers larger than any of these are searched as text;
//   2. features of every replicon of the dataset, ranked by tier:
//      0 exact gene symbol
//      1 exact locus_tag / protein_id / RefSeq cross-reference (refseq_locus_tag, refseq_protein_id)
//      2 gene symbol prefix                      (partial matches need >= 2 characters)
//      3 product substring
//      4 substring in any other qualifier (EC_number, note, db_xref, inference, old_locus_tag, ...)
//   All matching is case-insensitive. Translations and sequences are never searched.

import { reportedTexts } from "./track-format.js";

export const MIN_PARTIAL = 2;
export const TIER_LABELS = ["gene symbol", "identifier", "symbol prefix", "product", "qualifier"];

const EXACT_FIELDS = ["locus_tag", "protein_id", "refseq_locus_tag", "refseq_protein_id"];
const SKIP_FIELDS = new Set(["translation"]);

// ---------------------------------------------------------------------------
// Coordinates

const NUMBER = String.raw`(\d[\d,]*(?:\.\d+)?)\s*(bp|kb|k|mb|m)?`;
const POSITION_RE = new RegExp(String.raw`^${NUMBER}$`, "i");
const RANGE_RE = new RegExp(String.raw`^${NUMBER}\s*(?:-|–|\.\.)\s*${NUMBER}$`, "i");
const UNIT = { bp: 1, k: 1e3, kb: 1e3, m: 1e6, mb: 1e6 };

function toBp(number, unit) {
  const value = Number(number.replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  const bp = value * (UNIT[(unit || "bp").toLowerCase()] ?? 1);
  // Plain numbers must be whole bases ("2.7" is not a coordinate, e.g. part of an EC number).
  if (!unit && !Number.isInteger(value)) return null;
  return Math.round(bp);
}

/** Find a replicon by id, id without version, name or display label (case-insensitive). */
export function findReplicon(replicons, text) {
  const t = text.trim().toLowerCase();
  return (
    replicons.find((r) => r.id.toLowerCase() === t) ||
    replicons.find((r) => r.id.toLowerCase().replace(/\.\d+$/, "") === t) ||
    replicons.find((r) => (r.name || "").toLowerCase() === t) ||
    replicons.find((r) => (r.label || "").toLowerCase() === t) ||
    null
  );
}

function parseSpan(text) {
  let m = text.match(RANGE_RE);
  if (m) {
    const a = toBp(m[1], m[2] || m[4]); // "1.2-1.3Mb": the end's unit applies to both
    const b = toBp(m[3], m[4] || m[2]); // "1.2Mb-1.3": the start's unit carries over
    if (a === null || b === null) return null;
    return { start: Math.min(a, b), end: Math.max(a, b), kind: "range" };
  }
  m = text.match(POSITION_RE);
  if (m) {
    const p = toBp(m[1], m[2]);
    return p === null ? null : { start: p, end: p, kind: "position" };
  }
  return null;
}

/**
 * Parse a coordinate query.
 * @returns {null | {replicon, start, end, kind} | {error: string}}
 *   null = not a coordinate (search features instead).
 */
export function parseCoordinates(query, replicons, currentRepliconId) {
  const text = query.trim();
  if (!text) return null;

  const colon = text.lastIndexOf(":");
  if (colon > 0) {
    const replicon = findReplicon(replicons, text.slice(0, colon));
    const span = parseSpan(text.slice(colon + 1).trim());
    if (!replicon || !span) return null; // e.g. "GeneID:123" -> text search
    if (span.start < 1 || span.end > replicon.length) {
      return { error: `${replicon.label || replicon.name} (${replicon.id}) is ${replicon.length.toLocaleString("en-US")} bp long` };
    }
    return { replicon, ...span };
  }

  const span = parseSpan(text);
  if (!span || span.start < 1) return null;
  // Unqualified: the current replicon if the position fits, else the chromosome(s), in order.
  const current = replicons.find((r) => r.id === currentRepliconId) || replicons[0];
  const candidates = [current, ...replicons.filter((r) => r.type === "chromosome" && r !== current)];
  const replicon = candidates.find((r) => span.end <= r.length);
  return replicon ? { replicon, ...span } : null; // too large (e.g. a GeneID number): text search
}

// ---------------------------------------------------------------------------
// Index

function exactVariants(value) {
  const v = value.toLowerCase();
  const out = new Set([v]);
  const afterColon = v.includes(":") ? v.slice(v.lastIndexOf(":") + 1) : null; // extdb:pgaptmp_1 -> pgaptmp_1
  for (const x of [v, afterColon]) {
    if (!x) continue;
    out.add(x);
    out.add(x.replace(/\.\d+$/, "")); // YP_005224301.1 -> YP_005224301
  }
  return out;
}

/**
 * Build the search index of a dataset once (all replicons).
 * @param {object} genome - genome.json
 */
export function buildIndex(genome) {
  const repliconOrder = new Map(genome.replicons.map((r, i) => [r.id, i]));
  const replicons = new Map(genome.replicons.map((r) => [r.id, r]));
  const exact = new Map(); // lowercased value -> [{entry, field, value, tier}]
  const entries = [];

  const addExact = (key, hit) => {
    let list = exact.get(key);
    if (!list) exact.set(key, (list = []));
    if (!list.some((h) => h.entry === hit.entry)) list.push(hit);
  };

  for (const f of genome.features) {
    const entry = {
      feature: f,
      order: repliconOrder.get(f.replicon) ?? 0,
      symbol: f.gene ? f.gene.toLowerCase() : null,
      product: f.product ? f.product.toLowerCase() : null,
      texts: [], // [field, lowercased, original] for tier-4 substring search
    };
    if (f.gene) addExact(f.gene.toLowerCase(), { entry, field: "gene", value: f.gene, tier: 0 });
    for (const field of EXACT_FIELDS) {
      for (const value of f.qualifiers?.[field] ?? (field === "locus_tag" && f.locus_tag ? [f.locus_tag] : [])) {
        for (const key of exactVariants(value)) addExact(key, { entry, field, value, tier: 1 });
      }
    }
    for (const [field, values] of Object.entries(f.qualifiers ?? {})) {
      if (SKIP_FIELDS.has(field) || field === "product") continue;
      for (const value of values) {
        if (value) entry.texts.push([field, String(value).toLowerCase(), String(value)]);
      }
    }
    entries.push(entry);
  }
  return { entries, exact, replicons, size: entries.length };
}

// ---------------------------------------------------------------------------
// Query

function compareHits(a, b) {
  return a.tier - b.tier || a.entry.order - b.entry.order || a.entry.feature.start - b.entry.feature.start;
}

/**
 * Search the index.
 * @returns {{total: number, results: object[], exactCount: number}}
 *   results: [{feature, tier, field, value, index, length}] (index/length of the match in value)
 */
export function searchIndex(index, query, limit = 50) {
  // exactCount: number of distinct genes with an exact match. Several features
  // of one gene (e.g. a CDS and its Rfam element sharing the locus_tag) count once;
  // the first-ranked one (lowest tier, then position) is the jump target.
  const q = query.trim().toLowerCase();
  if (!q) return { total: 0, results: [], exactCount: 0 };

  const best = new Map(); // entry -> hit
  const consider = (hit) => {
    const prev = best.get(hit.entry);
    if (!prev || hit.tier < prev.tier) best.set(hit.entry, hit);
  };

  const genes = new Set(); // distinct genes among exact hits (features sharing a locus_tag count once)
  for (const hit of index.exact.get(q) ?? []) {
    const at = hit.value.toLowerCase().indexOf(q);
    consider({ ...hit, index: Math.max(at, 0), length: at >= 0 ? q.length : hit.value.length });
    genes.add(hit.entry.feature.locus_tag || hit.entry.feature.id);
  }
  const exactCount = genes.size;

  if (q.length >= MIN_PARTIAL) {
    for (const entry of index.entries) {
      const prev = best.get(entry);
      if (prev && prev.tier <= 2) continue;
      const f = entry.feature;
      if (entry.symbol && entry.symbol.startsWith(q)) {
        consider({ entry, tier: 2, field: "gene", value: f.gene, index: 0, length: q.length });
        continue;
      }
      if (prev && prev.tier <= 3) continue;
      const at = entry.product ? entry.product.indexOf(q) : -1;
      if (at >= 0) {
        consider({ entry, tier: 3, field: "product", value: f.product, index: at, length: q.length });
        continue;
      }
      if (prev) continue;
      for (const [field, lower, original] of entry.texts) {
        const i = lower.indexOf(q);
        if (i >= 0) {
          consider({ entry, tier: 4, field, value: original, index: i, length: q.length });
          break;
        }
      }
    }
  }

  const hits = [...best.values()].sort(compareHits);
  return {
    total: hits.length,
    exactCount,
    results: hits.slice(0, limit).map((h) => ({
      feature: h.entry.feature,
      tier: h.tier,
      field: h.field,
      value: h.value,
      index: h.index,
      length: h.length,
    })),
  };
}

/** Window (1-based) to show a feature with padding on both sides. */
export function paddedWindow(feature, repliconLength, minWindow = 100) {
  const len = feature.end - feature.start + 1;
  const pad = Math.max(Math.round(len * 0.5), 150);
  let start = Math.max(1, feature.start - pad);
  let end = Math.min(repliconLength, feature.end + pad);
  if (end - start + 1 < minWindow) {
    const mid = Math.round((feature.start + feature.end) / 2);
    start = Math.max(1, mid - minWindow / 2);
    end = Math.min(repliconLength, start + minWindow - 1);
  }
  return [start, end];
}

// ---------------------------------------------------------------------------
// Track features (e.g. TSS): searched separately and listed after genes, so a
// gene query still jumps to the gene. Matching is on the reported name and
// identifier columns (e.g. Table S1 "Gene name", "Gene ID") and the product;
// exact matches rank first, then substrings (>= 2 characters).

/** @param {{meta: object, features: object[]}[]} tracks */
export function buildTrackIndex(tracks) {
  const entries = [];
  for (const { meta, features } of tracks) {
    if (!features) continue; // not loaded yet
    const keys = meta.search_columns ?? null;
    for (const f of features) {
      const texts = [];
      if (Array.isArray(f.reported)) {
        // Interval tracks: name, id, then every text cell of the source rows.
        if (f.name) texts.push(["name", f.name.toLowerCase(), f.name]);
        texts.push(["id", f.id.toLowerCase(), f.id]);
        for (const [col, value] of reportedTexts(f)) texts.push([col, value.toLowerCase(), value]);
        entries.push({ feature: f, texts });
        continue;
      }
      for (const [col, value] of Object.entries(f.reported ?? {})) {
        if (value === null || value === "" || typeof value === "number") continue;
        if (keys && !keys.includes(col)) continue;
        if (/sequence/i.test(col) || col === "Chromosome" || col === "Strand") continue;
        texts.push([col, String(value).toLowerCase(), String(value)]);
      }
      entries.push({ feature: f, texts });
    }
  }
  const byPosition = new Map(); // "replicon:position" -> features
  for (const { features } of tracks) {
    for (const f of features ?? []) {
      if (f.position == null) continue;
      const k = `${f.replicon}:${f.position}`;
      if (!byPosition.has(k)) byPosition.set(k, []);
      byPosition.get(k).push(f);
    }
  }
  return { entries, byPosition, tracks };
}

export function searchTracks(index, query, limit = 20) {
  const q = query.trim().toLowerCase();
  if (!index || !q) return { total: 0, exactCount: 0, results: [] };
  const hits = [];
  for (const e of index.entries) {
    let best = null;
    for (const [field, lower, original] of e.texts) {
      if (lower === q) {
        best = { tier: 0, field, value: original, index: 0, length: original.length };
        break;
      }
      if (!best && q.length >= MIN_PARTIAL) {
        const i = lower.indexOf(q);
        if (i >= 0) best = { tier: 1, field, value: original, index: i, length: q.length };
      }
    }
    if (best) hits.push({ feature: e.feature, ...best });
  }
  hits.sort((a, b) => a.tier - b.tier || (a.feature.replicon < b.feature.replicon ? -1 : a.feature.replicon > b.feature.replicon ? 1 : a.feature.start - b.feature.start));
  return { total: hits.length, exactCount: hits.filter((h) => h.tier === 0).length, results: hits.slice(0, limit) };
}

/** Track features at a searched position or inside a searched range (max `limit`). */
export function tracksAtCoordinates(index, { replicon, start, end, kind }, limit = 20) {
  if (!index) return [];
  const out = [];
  if (kind === "position") {
    // TSSs at the position, then intervals covering it.
    out.push(...(index.byPosition.get(`${replicon.id}:${start}`) ?? []));
    for (const { meta, features } of index.tracks) {
      if (meta.type !== "interval") continue;
      for (const f of features ?? []) {
        if (out.length >= limit) return out;
        if (f.replicon === replicon.id && f.start <= start && f.end >= start) out.push(f);
      }
    }
    return out.slice(0, limit);
  }
  for (const { features } of index.tracks) {
    for (const f of features ?? []) {
      if (f.replicon === replicon.id && f.start <= end && f.end >= start) out.push(f);
      if (out.length >= limit) return out;
    }
  }
  return out;
}
