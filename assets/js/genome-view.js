// Genome view: dataset selector, info box, toolbar (replicon, zoom, search),
// legend, linear map and selection summary. State lives in the URL hash:
//   #dataset=<accession>/<annotation>&replicon=<id>&start=<n>&end=<n>&feature=<id>
// Tooltip and details panel come in v0.5, sequences in v0.6.

import { loadCatalog, loadGenome } from "./data.js";
import { renderDatasetSelector } from "./dataset-selector.js";
import { renderInfoBox } from "./info-box.js";
import { prepareReplicon } from "./layout.js";
import { createMap } from "./genome-map.js";
import { renderLegend } from "./legend.js";
import { createNavigation } from "./navigation.js";
import { createSearchBox } from "./search-box.js";
import { buildIndex, paddedWindow } from "./search.js";
import { featureName, formatInt } from "./format.js";
import { intParam, writeHash } from "./url-state.js";

const INITIAL_SPAN = 20000; // bp shown when a replicon opens without a window
const POSITION_SPAN = 20000; // max bp shown around a single searched position
const URL_DEBOUNCE_MS = 250;

/**
 * Render the Genome view into the main area.
 * @param {HTMLElement} main
 * @param {{params: object}} context - parsed URL hash
 * @returns {{onRoute: (params: object) => void}}
 */
export function renderGenomeView(main, { params }) {
  main.replaceChildren();
  const view = document.createElement("section");
  view.className = "genome-view";
  view.setAttribute("aria-labelledby", "genome-view-title");
  view.innerHTML = `
    <div class="dataset-bar">
      <label class="dataset-label" for="dataset-select">Genome / annotation</label>
      <select id="dataset-select" class="dataset-select"><option>Loading…</option></select>
      <p class="dataset-notice" id="dataset-notice" hidden></p>
    </div>

    <section class="info-box" id="info-box" aria-label="Genome information"></section>

    <header class="toolbar">
      <h1 id="genome-view-title" class="view-title">Genome view</h1>
      <div class="toolbar-controls">
        <div class="nav-controls" id="nav-controls"></div>
        <div class="search-slot" id="search-slot"></div>
        <output class="window-readout" id="window-readout" aria-live="polite"></output>
      </div>
    </header>

    <div class="viewer" id="viewer">
      <ul class="legend" id="legend" aria-label="Feature types"></ul>
      <div class="map" id="map" tabindex="0" aria-label="Genome map. Drag or use the arrow keys to move, scroll or press + and − to zoom. Click a gene to select it.">
        <p class="map-status">Loading…</p>
      </div>
      <p class="map-hint">Drag to move · scroll or +/− to zoom · ←/→ keys to pan · 0 for the whole replicon · click a gene to select it</p>
    </div>

    <section class="details" id="details" aria-label="Selected feature"></section>
  `;
  main.append(view);

  const $ = (sel) => view.querySelector(sel);
  const ui = {
    select: $("#dataset-select"),
    notice: $("#dataset-notice"),
    info: $("#info-box"),
    nav: $("#nav-controls"),
    readout: $("#window-readout"),
    legend: $("#legend"),
    map: $("#map"),
    details: $("#details"),
  };

  const state = {
    catalog: null,
    dataset: null,
    genome: null,
    index: null,
    prepared: new Map(), // replicon id -> prepared layout (current dataset)
    map: null,
    nav: null,
    repliconId: null,
    window: null,
    selectedId: null,
    loadToken: 0,
  };
  const indexCache = new Map(); // dataset id -> search index (built once per dataset)

  const search = createSearchBox($("#search-slot"), {
    getContext: () => ({ index: state.index, genome: state.genome, repliconId: state.repliconId }),
    onFeature: (feature) => showFeature(feature),
    onCoordinates: (target) => showCoordinates(target),
  });

  // ---- URL ---------------------------------------------------------------
  let urlTimer = 0;
  function syncUrl(now = false) {
    clearTimeout(urlTimer);
    const write = () => {
      if (!state.dataset || !view.isConnected) return;
      writeHash({
        dataset: state.dataset.id,
        replicon: state.repliconId,
        start: state.window?.start,
        end: state.window?.end,
        feature: state.selectedId,
      });
    };
    if (now) write();
    else urlTimer = setTimeout(write, URL_DEBOUNCE_MS);
  }

  function notice(text) {
    ui.notice.textContent = text || "";
    ui.notice.hidden = !text;
  }

  // ---- Datasets ----------------------------------------------------------
  async function start(initial) {
    try {
      state.catalog = await loadCatalog();
    } catch (err) {
      console.error(err);
      ui.map.innerHTML = `<p class="map-status is-error">The dataset catalog (data/catalog.json) could not be loaded.</p>`;
      return;
    }
    renderDatasetSelector(ui.select, state.catalog, (id) => switchDataset(id));
    const requested = initial.dataset && state.catalog.datasets.find((d) => d.id === initial.dataset);
    if (initial.dataset && !requested) notice(`Dataset “${initial.dataset}” is not available; showing the default.`);
    const dataset = requested || state.catalog.datasets.find((d) => d.id === state.catalog.default) || state.catalog.datasets[0];
    await loadDataset(dataset, {
      repliconId: initial.replicon,
      start: intParam(initial.start),
      end: intParam(initial.end),
      selectedId: initial.feature || null,
    });
  }

  function switchDataset(id) {
    const dataset = state.catalog.datasets.find((d) => d.id === id);
    if (!dataset || dataset.id === state.dataset?.id) return;
    notice("");
    // Same assembly: keep replicon and visible region, so annotations can be compared in place.
    const sameAssembly = state.dataset && dataset.accession === state.dataset.accession;
    const keep =
      sameAssembly && state.window ? { repliconId: state.repliconId, start: state.window.start, end: state.window.end } : {};
    loadDataset(dataset, keep);
  }

  async function loadDataset(dataset, wanted = {}) {
    const token = ++state.loadToken;
    state.dataset = dataset;
    state.genome = null;
    state.index = null;
    state.prepared = new Map();
    ui.select.value = dataset.id;
    ui.info.dataset.dataset = dataset.id;
    renderInfoBox(ui.info, dataset);
    if (state.map) {
      state.map.destroy();
      state.map = null;
    }
    ui.map.innerHTML = `<p class="map-status">Loading ${dataset.annotation.label ?? dataset.annotation.id}…</p>`;
    search.refresh();

    let genome;
    try {
      genome = await loadGenome(dataset);
    } catch (err) {
      console.error(err);
      if (token === state.loadToken) ui.map.innerHTML = `<p class="map-status is-error">The genome map could not be loaded.</p>`;
      return;
    }
    if (token !== state.loadToken || !view.isConnected) return; // superseded

    state.genome = genome;
    const replicon =
      genome.replicons.find((r) => r.id === wanted.repliconId) ||
      genome.replicons.find((r) => r.type === "chromosome") ||
      genome.replicons[0];
    if (wanted.repliconId && replicon.id !== wanted.repliconId) notice(`Replicon “${wanted.repliconId}” is not in this dataset.`);

    const selected = wanted.selectedId ? genome.features.find((f) => f.id === wanted.selectedId) : null;
    const onReplicon = selected && selected.replicon === replicon.id ? selected : null;
    let win = clampWindow(wanted.start, wanted.end, replicon.length);
    if (!win && onReplicon) win = paddedWindow(onReplicon, replicon.length);
    showReplicon(replicon.id, win, onReplicon ? onReplicon.id : null);
    syncUrl(true);

    // Search index: once per dataset, after the map is up.
    setTimeout(() => {
      if (token !== state.loadToken) return;
      if (!indexCache.has(dataset.id)) indexCache.set(dataset.id, buildIndex(genome));
      state.index = indexCache.get(dataset.id);
      search.refresh();
    }, 0);
  }

  function clampWindow(start, end, length) {
    if (!start || !end) return null;
    const s = Math.max(1, Math.min(start, end));
    const e = Math.min(length, Math.max(start, end));
    return e > s ? [s, e] : null;
  }

  // ---- Replicon + map ----------------------------------------------------
  function prepared(repliconId) {
    if (!state.prepared.has(repliconId)) state.prepared.set(repliconId, prepareReplicon(state.genome, repliconId));
    return state.prepared.get(repliconId);
  }

  function showReplicon(repliconId, win, selectedId = null, marker = null) {
    const p = prepared(repliconId);
    const length = p.replicon.length;
    state.repliconId = repliconId;
    state.selectedId = selectedId;
    renderLegend(ui.legend, p.features);
    if (state.map) state.map.destroy();
    state.map = createMap(ui.map, p, {
      window: win || [1, Math.min(INITIAL_SPAN, length)],
      selectedId,
      marker,
      onViewChange: (w) => {
        state.window = w;
        state.nav?.update(w);
        syncUrl();
      },
      onSelect: (feature) => select(feature),
    });
    state.nav = createNavigation(ui.nav, ui.readout, ui.map, state.map, state.genome.replicons, (id) => {
      showReplicon(id, null);
      syncUrl(true);
    });
    renderDetails(selectedId ? p.features.find((f) => f.id === selectedId) : null);
  }

  function select(feature) {
    state.selectedId = feature ? feature.id : null;
    state.map?.select(state.selectedId);
    renderDetails(feature);
    syncUrl(true);
  }

  function showFeature(feature) {
    const replicon = state.genome.replicons.find((r) => r.id === feature.replicon);
    const [s, e] = paddedWindow(feature, replicon.length);
    if (feature.replicon !== state.repliconId) {
      showReplicon(feature.replicon, [s, e], feature.id);
      syncUrl(true);
    } else {
      state.map.setMarker(null);
      state.map.goTo(s, e);
      select(feature);
    }
  }

  function showCoordinates({ replicon, start, end, kind }) {
    let s = start;
    let e = end;
    let marker = null;
    if (kind === "position") {
      const span = Math.min(state.window?.span ?? POSITION_SPAN, POSITION_SPAN);
      s = Math.max(1, Math.round(start - span / 2));
      e = Math.min(replicon.length, s + span - 1);
      s = Math.max(1, e - span + 1);
      marker = start;
    }
    if (replicon.id !== state.repliconId) {
      showReplicon(replicon.id, [s, e], null, marker);
    } else {
      state.map.setMarker(marker);
      state.map.goTo(s, e);
    }
    syncUrl(true);
    ui.map.focus({ preventScroll: true });
  }

  // ---- Selection summary (full details panel in v0.5) ---------------------
  function renderDetails(feature) {
    if (!feature) {
      ui.details.innerHTML = `<p class="details-placeholder">Select a gene (click it or search) to see a summary. Full details and sequences come in v0.5–v0.6.</p>`;
      return;
    }
    const replicon = state.genome.replicons.find((r) => r.id === feature.replicon);
    const q = feature.qualifiers ?? {};
    const rows = [
      ["Type", feature.pseudo ? `${feature.type} (pseudogene)` : feature.type],
      ["locus_tag", feature.locus_tag],
      ["Gene", feature.gene],
      ["Product", feature.product ?? q.note?.[0]],
      ["Location", `${replicon.name} (${replicon.id}): ${formatInt(feature.start)}–${formatInt(feature.end)} (${feature.strand === 1 ? "+" : "−"})`],
      ["Length", `${formatInt(feature.end - feature.start + 1)} bp${feature.translation ? ` · ${formatInt(feature.translation.length)} aa` : ""}`],
      ["protein_id", q.protein_id?.join(", ")],
      ["RefSeq locus_tag", q.refseq_locus_tag?.join(", ")],
      ["RefSeq protein_id", q.refseq_protein_id?.join(", ")],
      ["RefSeq match", q.refseq_match?.join(", ")],
    ].filter(([, v]) => v);

    const title = document.createElement("h2");
    title.className = "details-title";
    title.textContent = featureName(feature);
    const dl = document.createElement("dl");
    dl.className = "details-grid";
    for (const [k, v] of rows) {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = v;
      dl.append(dt, dd);
    }
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "tool-button is-text details-clear";
    clear.textContent = "Clear selection";
    clear.addEventListener("click", () => select(null));
    ui.details.replaceChildren(title, dl, clear);
  }

  renderDetails(null);
  start(params);

  return {
    /** Called when the hash is edited by hand or the history moves. */
    onRoute(next) {
      if (!state.catalog || !next.dataset) {
        syncUrl(true); // e.g. sidebar link "#view=genome": keep the current view
        return;
      }
      if (next.dataset !== state.dataset?.id) {
        const dataset = state.catalog.datasets.find((d) => d.id === next.dataset);
        if (dataset) {
          loadDataset(dataset, {
            repliconId: next.replicon,
            start: intParam(next.start),
            end: intParam(next.end),
            selectedId: next.feature,
          });
        }
        return;
      }
      if (!state.genome) return;
      const replicon = state.genome.replicons.find((r) => r.id === next.replicon);
      const win = replicon ? clampWindow(intParam(next.start), intParam(next.end), replicon.length) : null;
      if (replicon && replicon.id !== state.repliconId) showReplicon(replicon.id, win, next.feature || null);
      else if (win) state.map?.goTo(win[0], win[1]);
      if ((next.feature || null) !== state.selectedId) {
        select(next.feature ? state.genome.features.find((f) => f.id === next.feature) ?? null : null);
      }
    },
  };
}
