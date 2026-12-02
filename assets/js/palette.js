// Colours by feature type (PROJECT.md 3.4).
//
// CDS, tRNA, rRNA and tmRNA (the gene types in HS11286) were checked with the
// dataviz palette validator against every pair (any two types can sit side by
// side on the map): colour-blind ΔE >= 12.6, normal-vision ΔE >= 21, all
// inside the lightness band. The remaining types use further hues of the same
// reference palette; they are not all-pairs safe with the first four, so they
// rely on secondary cues (legend, labels, tooltip, dashed outline for
// pseudogenes). misc_feature and assembly_gap are thin, faint marks in the axis lane.

export const TYPE_STYLES = {
  CDS:            { label: "CDS",            color: "#257de0" },
  tRNA:           { label: "tRNA",           color: "#f47230" },
  rRNA:           { label: "rRNA",           color: "#00b894" },
  tmRNA:          { label: "tmRNA",          color: "#a23b72" },
  ncRNA:          { label: "ncRNA / misc_RNA", color: "#008a17" },
  repeat_region:  { label: "repeat_region",  color: "#f2a600" },
  mobile_element: { label: "mobile_element", color: "#6a4ce2" },
  pseudogene:     { label: "pseudogene",     color: "#9a9a9a", dashed: true },
  misc_feature:   { label: "misc_feature",   color: "#7d7366", faint: true },
  assembly_gap:   { label: "assembly gap (N)", color: "#cf222e", faint: true },
  other:          { label: "other",          color: "#b5b0aa" },
};

// Types that share a style.
const ALIASES = { misc_RNA: "ncRNA", mobile_genetic_element: "mobile_element" };

/** Style key for a feature: pseudogenes first, then type, then "other". */
export function styleKey(feature) {
  if (feature.pseudo) return "pseudogene";
  const type = ALIASES[feature.type] ?? feature.type;
  return type in TYPE_STYLES ? type : "other";
}

export function styleFor(feature) {
  return TYPE_STYLES[styleKey(feature)];
}

/** Legend entries for the style keys actually present, in TYPE_STYLES order. */
export function legendEntries(features) {
  const present = new Set(features.map(styleKey));
  return Object.entries(TYPE_STYLES)
    .filter(([key]) => present.has(key))
    .map(([key, style]) => ({ key, ...style }));
}

// ---- Label ink: whichever of white / dark text contrasts more with the fill.

const DARK_INK = "#1f2328";
const LIGHT_INK = "#ffffff";
const inkCache = new Map();

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const channel = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function inkOn(fill) {
  if (!inkCache.has(fill)) {
    const l = luminance(fill);
    const vsWhite = 1.05 / (l + 0.05);
    const vsDark = (l + 0.05) / (luminance(DARK_INK) + 0.05);
    inkCache.set(fill, vsWhite >= vsDark ? LIGHT_INK : DARK_INK);
  }
  return inkCache.get(fill);
}
