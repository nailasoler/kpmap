// View state in the URL hash, so reloading or sharing a link opens the same view:
//   #dataset=GCF_000240185.1/pgap-2025&replicon=NC_016845.1&start=1&end=20000&feature=pgaptmp_000263
// `view` selects the sidebar feature (omitted for the Genome view, the default).
// Updates use history.replaceState, so panning does not flood the history.

const ORDER = ["view", "dataset", "replicon", "start", "end", "tracks", "feature"];

// Keep "/" and ":" readable in dataset ids and coordinates.
const encode = (v) => encodeURIComponent(v).replace(/%2F/gi, "/").replace(/%3A/gi, ":");

/** Parse the current hash into a plain object of strings. */
export function readHash(hash = window.location.hash) {
  const params = {};
  const text = hash.replace(/^#/, "");
  if (!text) return params;
  for (const part of text.split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    const key = decodeURIComponent(eq === -1 ? part : part.slice(0, eq));
    const value = eq === -1 ? "" : decodeURIComponent(part.slice(eq + 1));
    params[key] = value;
  }
  // Legacy links like "#genome" (v0.1–v0.3) mean the Genome view.
  if (params.genome === "") {
    delete params.genome;
  }
  return params;
}

/** Serialise state (null/undefined values are dropped) in a stable key order. */
export function formatHash(state) {
  const keys = [...ORDER.filter((k) => k in state), ...Object.keys(state).filter((k) => !ORDER.includes(k))];
  return keys
    .filter((k) => state[k] !== null && state[k] !== undefined && state[k] !== "")
    .map((k) => `${encode(k)}=${encode(String(state[k]))}`)
    .join("&");
}

/** Replace the hash without adding a history entry or firing hashchange. */
export function writeHash(state) {
  const hash = formatHash(state);
  const url = `${window.location.pathname}${window.location.search}${hash ? `#${hash}` : ""}`;
  if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    history.replaceState(null, "", url);
  }
}

/** Parse a positive integer parameter, or null. */
export function intParam(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}
