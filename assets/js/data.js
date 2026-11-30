// Loads genome data from ./data/<genome_id>/ and caches it.
// Paths are relative so the site works under /kpmap/ on GitHub Pages.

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

const base = (genomeId) => `./data/${encodeURIComponent(genomeId)}`;

/** Assembly metadata built from the NCBI reports (data/<id>/metadata.json). */
export function loadMetadata(genomeId) {
  return cached(`meta:${genomeId}`, () => fetchOk(`${base(genomeId)}/metadata.json`));
}

/** Replicons and features (data/<id>/genome.json). */
export function loadGenome(genomeId) {
  return cached(`genome:${genomeId}`, () => fetchOk(`${base(genomeId)}/genome.json`));
}

/** Plain uppercase sequence of one replicon (data/<id>/<seq_file>). */
export function loadSequence(genomeId, seqFile) {
  return cached(`seq:${genomeId}:${seqFile}`, () =>
    fetchOk(`${base(genomeId)}/${encodeURIComponent(seqFile)}`, "text"),
  );
}
