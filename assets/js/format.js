// Small display formatters shared by the UI.

const integer = new Intl.NumberFormat("en-US");

/** 5779 -> "5,779" */
export function formatInt(value) {
  return integer.format(value);
}

/** Genomic length: 1308 -> "1.31 kb", 5333942 -> "5.33 Mb", 950 -> "950 bp". */
export function formatLength(bp) {
  if (bp >= 1e6) return `${(bp / 1e6).toFixed(2)} Mb`;
  if (bp >= 1e3) return `${(bp / 1e3).toFixed(bp >= 1e5 ? 1 : 2)} kb`;
  return `${formatInt(bp)} bp`;
}

/** 57.5 -> "57.5%", 52 -> "52%" */
export function formatPercent(value) {
  return `${Number(value.toFixed(2))}%`;
}

/** "reference genome" -> "Reference genome" */
export function capitalize(text) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

/**
 * Display name of a feature: gene symbol (/gene), else locus_tag, else id.
 * Used for map labels and hover titles (and by search results in v0.4).
 */
export function featureName(feature) {
  return feature.gene || feature.locus_tag || feature.id;
}

const SEPARATOR = /[_\s|.\-]/;

/**
 * Short display names for replicons: strip the prefix all names share
 * (draft assemblies: "DVT3089_S244_R1_001_(paired)_contig_1" -> "contig_1").
 * The prefix is cut at a separator so no token is split; names are unchanged
 * when there is no long common prefix (e.g. "chromosome", "pKPHS1").
 * Sets `label` on each replicon object (in place) and returns the list.
 */
export function labelReplicons(replicons) {
  const names = replicons.map((r) => r.name || r.id);
  let prefix = names.length > 1 ? names[0] : "";
  for (const n of names) {
    while (prefix && !n.startsWith(prefix)) prefix = prefix.slice(0, -1);
  }
  // Drop a trailing partial token: back up to the last separator before the end.
  let cut = prefix.replace(/[_\s|.\-]+$/, "");
  const lastSep = Math.max(...[...cut].map((c, i) => (SEPARATOR.test(c) ? i : -1)));
  cut = lastSep >= 0 ? prefix.slice(0, lastSep + 1) : "";
  for (const r of replicons) {
    const name = r.name || r.id;
    r.label = cut.length >= 4 && name.length > cut.length ? name.slice(cut.length) : name;
  }
  return replicons;
}

/** Display name of a replicon (short label when available). */
export function repliconLabel(replicon) {
  return replicon?.label || replicon?.name || replicon?.id || "";
}
