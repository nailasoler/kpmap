// Loads the dataset catalog and dataset files from ./data/ and caches them.
// Paths are relative so the site works under /kpmap/ on GitHub Pages.
//
// data/catalog.json                      every dataset (assembly + annotation)
// data/<accession>/metadata.json         assembly facts + one entry per annotation
// data/<accession>/<annotation>/genome.json
// data/<accession>/<replicon>.seq        shared by all annotations of the assembly

import { labelReplicons } from "./format.js";

const cache = new Map();

function cached(key, loader) {
  if (!cache.has(key)) {
    const promise = loader().catch((err) => {
      cache.delete(key); // allow a retry after a failure
      throw err;
    });
    cache.set(key, promise);
  }
  return cache.get(key);
}

async function fetchOk(url, as) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return as === "text" ? response.text() : response.json();
}

// Catalog paths are relative to data/; each segment is URL-encoded.
const dataUrl = (path) => `./data/${path.split("/").map(encodeURIComponent).join("/")}`;

/** data/catalog.json: { default, datasets: [...] }. */
export function loadCatalog() {
  return cached("catalog", () => fetchOk("./data/catalog.json"));
}

/** Assembly metadata (NCBI reports + annotations) for a catalog dataset. */
export function loadMetadata(dataset) {
  return cached(`meta:${dataset.paths.metadata}`, () => fetchOk(dataUrl(dataset.paths.metadata)));
}

/** Replicons and features of one dataset. */
export function loadGenome(dataset) {
  return cached(`genome:${dataset.paths.genome}`, async () => {
    const genome = await fetchOk(dataUrl(dataset.paths.genome));
    labelReplicons(genome.replicons); // short display names (display only)
    return genome;
  });
}

/** A built track (data/<accession>/tracks/<id>.json); features get a `track` back-reference. */
export function loadTrack(trackMeta) {
  return cached(`track:${trackMeta.path}`, async () => {
    const track = await fetchOk(dataUrl(trackMeta.path));
    const info = {
      ...trackMeta,
      type: track.type,
      kind: track.kind,
      study: track.study,
      score_label: track.score_label,
      region: track.region,
      derived_rules: track.derived_rules,
      header: track.header,
      sheet: track.sheet,
      reported_gene: track.reported_gene,
      sources: track.sources, // interval tracks: {S1: {file, sheet, label, header}}
      phases: track.phases, // interval tracks: {exp: "exponential phase", ...}
      stranded: track.stranded,
      conditions: track.conditions, // peak tracks: per-phase replicate stats
    };
    for (const f of track.features) Object.defineProperty(f, "track", { value: info, enumerable: false });
    track.info = info;
    track.features.sort((a, b) => (a.replicon < b.replicon ? -1 : a.replicon > b.replicon ? 1 : a.start - b.start));
    return track;
  });
}

/** Plain uppercase sequence of one replicon (shared by the assembly's annotations). */
export function loadSequence(dataset, seqFile) {
  const path = `${dataset.paths.sequences.replace(/\/?$/, "/")}${seqFile}`;
  return cached(`seq:${path}`, () => fetchOk(dataUrl(path), "text"));
}
