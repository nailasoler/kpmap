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
