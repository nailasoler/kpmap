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

/** Plain uppercase sequence of one replicon (shared by the assembly's annotations). */
export function loadSequence(dataset, seqFile) {
  const path = `${dataset.paths.sequences.replace(/\/?$/, "/")}${seqFile}`;
  return cached(`seq:${path}`, () => fetchOk(dataUrl(path), "text"));
}
