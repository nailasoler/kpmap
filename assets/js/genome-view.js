// Genome view: dataset selector, info box, toolbar (replicon, zoom, search),
// legend, minimap + linear map, hover tooltip and details panel (annotation and
// sequences). State lives in the URL hash:
//   #dataset=<accession>/<annotation>&replicon=<id>&start=<n>&end=<n>&tracks=<ids|none>&feature=<id>

import { loadCatalog, loadGenome, loadSequence, loadTrack } from "./data.js";
import { renderTracksPanel } from "./tracks-panel.js";
import { TRACK_COLORS, packIntervals } from "./track-lanes.js";
import { downloadText, toFasta } from "./sequence.js";
import { formatInt, repliconLabel } from "./format.js";
import { formatSpan } from "./scale.js";
import { BASE_COLORS } from "./sequence-view.js";
import { renderDatasetSelector } from "./dataset-selector.js";
import { renderInfoBox } from "./info-box.js";
import { prepareReplicon } from "./layout.js";
import { createMap } from "./genome-map.js";
import { renderLegend } from "./legend.js";
import { createNavigation } from "./navigation.js";
import { createSearchBox } from "./search-box.js";
import { buildIndex, buildTrackIndex, paddedWindow } from "./search.js";
import { renderDetails as renderPanel } from "./details.js";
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
      <div class="tracks-panel" id="tracks-panel" hidden></div>
      <ul class="legend" id="legend" aria-label="Feature types"></ul>
      <div class="map" id="map" tabindex="0" aria-label="Genome map. Drag or use the arrow keys to move, scroll or press + and − to zoom. Click a gene to select it.">
        <p class="map-status">Loading…</p>
      </div>
      <div class="map-actions">
        <button type="button" class="tool-button is-text" id="download-replicon" disabled>Download replicon FASTA</button>
        <span class="map-actions-status" id="download-status" aria-live="polite"></span>
        <span class="base-key" aria-label="Base colours in the sequence view">${Object.entries(BASE_COLORS)
          .map(([b, c]) => `<span class="base-key-item"><span class="base-swatch" style="background:${c}"></span>${b}</span>`)
          .join("")}</span>
      </div>
      <p class="map-hint">Zoom in for the sequence view · drag to move · scroll or +/− to zoom · ←/→ keys to pan · 0 for the whole replicon · click a gene for details, empty space or Esc to clear · drag the overview to pan</p>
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
    tracks: $("#tracks-panel"),
    map: $("#map"),
    details: $("#details"),
    download: $("#download-replicon"),
    downloadStatus: $("#download-status"),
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
    tracks: [], // [{meta, features, color, maxScore}] of the current dataset
    enabledTracks: new Set(),
    trackById: new Map(),
    trackIndex: null,
  };
  const indexCache = new Map(); // dataset id -> search index (built once per dataset)

  const search = createSearchBox($("#search-slot"), {
    getContext: () => ({ index: state.index, trackIndex: state.trackIndex, genome: state.genome, repliconId: state.repliconId }),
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
        tracks: state.tracks.length ? [...state.enabledTracks].join(",") || "none" : null,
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
      tracks: initial.tracks,
    });
  }

  function switchDataset(id) {
    const dataset = state.catalog.datasets.find((d) => d.id === id);
    if (!dataset || dataset.id === state.dataset?.id) return;
    notice("");
    // Same assembly: keep replicon and visible region, so annotations can be compared in place.
    const sameAssembly = state.dataset && dataset.accession === state.dataset.accession;
    const keep =
      sameAssembly && state.window
        ? { repliconId: state.repliconId, start: state.window.start, end: state.window.end, tracks: [...state.enabledTracks].join(",") || "none" }
        : {};
    loadDataset(dataset, keep);
  }

  async function loadDataset(dataset, wanted = {}) {
    const token = ++state.loadToken;
    state.dataset = dataset;
    state.genome = null;
    state.index = null;
    state.trackIndex = null;
    state.tracks = [];
    state.trackById = new Map();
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

    setupTracks(dataset, wanted);
    let genome;
    try {
      // The genome and the enabled tracks first; the other tracks load after the map is up.
      [genome] = await Promise.all([loadGenome(dataset), ...state.tracks.filter((t) => state.enabledTracks.has(t.meta.id)).map(ensureTrack)]);
    } catch (err) {
      console.error(err);
      if (token === state.loadToken) ui.map.innerHTML = `<p class="map-status is-error">The genome map could not be loaded.</p>`;
      return;
    }
    if (token !== state.loadToken || !view.isConnected) return; // superseded

    state.genome = genome;
    renderTracks(); // the loaded tracks carry counts and per-condition stats the catalog does not
    const selected = wanted.selectedId ? findFeature(wanted.selectedId) : null;
    // No replicon in the URL: open the selected feature's replicon.
    const replicon =
      genome.replicons.find((r) => r.id === (wanted.repliconId || selected?.replicon)) ||
      genome.replicons.find((r) => r.type === "chromosome") ||
      genome.replicons[0];
    if (wanted.repliconId && replicon.id !== wanted.repliconId) notice(`Replicon “${wanted.repliconId}” is not in this dataset.`);

    const onReplicon = selected && selected.replicon === replicon.id ? selected : null;
    let win = clampWindow(wanted.start, wanted.end, replicon.length);
    if (!win && onReplicon) win = windowFor(onReplicon, replicon.length);
    showReplicon(replicon.id, win, onReplicon ? onReplicon.id : null);
    syncUrl(true);

    // Search index: once per dataset, after the map is up; track features once all tracks are loaded.
    setTimeout(() => {
      if (token !== state.loadToken) return;
      if (!indexCache.has(dataset.id)) indexCache.set(dataset.id, buildIndex(genome));
      state.index = indexCache.get(dataset.id);
      search.refresh();
      if (!state.tracks.length) return;
      Promise.all(state.tracks.map(ensureTrack))
        .then(() => {
          if (token !== state.loadToken) return;
          state.trackIndex = buildTrackIndex(state.tracks);
          search.refresh();
        })
        .catch((err) => console.error(err));
    }, 0);
  }

  // ---- Tracks -------------------------------------------------------------
  // state.tracks: one entry per track of the dataset, in catalog order:
  //   {meta (catalog summary, then the loaded track info), color, features (null until loaded), maxScore, byReplicon}
  function setupTracks(dataset, wanted) {
    state.tracks = (dataset.tracks ?? []).map((m, i) => {
      const color = TRACK_COLORS[i % TRACK_COLORS.length];
      return { meta: { ...m, color }, color, features: null, maxScore: 0, byReplicon: new Map(), promise: null };
    });
    state.trackById = new Map();
    const ids = new Set(state.tracks.map((t) => t.meta.id));
    const param = wanted.tracks;
    if (param === "none") state.enabledTracks = new Set();
    else if (param) state.enabledTracks = new Set(param.split(",").filter((id) => ids.has(id)));
    else state.enabledTracks = new Set(state.tracks.filter((t) => t.meta.default_on).map((t) => t.meta.id));
    // A selected track feature in the URL turns its track on.
    const owner = wanted.selectedId ? trackOf(wanted.selectedId) : null;
    if (owner) state.enabledTracks.add(owner.meta.id);
    renderTracks();
  }

  function renderTracks() {
    renderTracksPanel(ui.tracks, state.tracks, state.enabledTracks, (id, on) => toggleTrack(id, on));
  }

  /** The track a feature id belongs to ("<track_id>-00012"). */
  function trackOf(featureId) {
    return state.tracks.find((t) => featureId.startsWith(`${t.meta.id}-`)) ?? null;
  }

  /** Load a track once; features get indexed by id. */
  function ensureTrack(t) {
    if (t.features) return Promise.resolve(t);
    t.promise ??= loadTrack(t.meta).then((track) => {
      const info = track.info;
      info.color = t.color;
      t.meta = info;
      t.features = track.features;
      t.maxScore = track.features.reduce((m, f) => Math.max(m, f.score ?? 0), 0);
      for (const f of track.features) state.trackById.set(f.id, f);
      return t;
    });
    return t.promise;
  }

  function enableTrack(id) {
    state.enabledTracks.add(id);
    renderTracks();
  }

  async function toggleTrack(id, on) {
    const token = state.loadToken;
    const t = state.tracks.find((x) => x.meta.id === id);
    if (on) state.enabledTracks.add(id);
    else state.enabledTracks.delete(id);
    syncUrl(true);
    if (on && t && !t.features) {
      try {
        await ensureTrack(t);
      } catch (err) {
        console.error(err);
        notice(`The track “${t.meta.label}” could not be loaded.`);
        return;
      }
      if (token !== state.loadToken || !state.enabledTracks.has(id)) return;
    }
    let selected = state.selectedId;
    const sel = selected ? findFeature(selected) : null;
    if (sel?.track && !state.enabledTracks.has(sel.track.id)) selected = null;
    showReplicon(state.repliconId, state.window ? [state.window.start, state.window.end] : null, selected);
    syncUrl(true);
  }

  /** Enabled (and loaded) tracks, restricted to one replicon, for the map; interval rows packed once per replicon. */
  function tracksFor(repliconId) {
    return state.tracks
      .filter((t) => state.enabledTracks.has(t.meta.id) && t.features)
      .map((t) => {
        if (!t.byReplicon.has(repliconId)) {
          const features = t.features.filter((f) => f.replicon === repliconId);
          const maxLength = features.reduce((m, f) => Math.max(m, f.end - f.start + 1, f.derived?.region ? f.derived.region[1] - f.derived.region[0] + 1 : 0), 1);
          const packing = t.meta.type === "interval" ? packIntervals(features) : null;
          t.byReplicon.set(repliconId, { features, maxLength, packing });
        }
        const r = t.byReplicon.get(repliconId);
        return { meta: t.meta, features: r.features, maxLength: r.maxLength, packing: r.packing, maxScore: t.maxScore, color: t.color };
      });
  }

  /** Select a feature of any track (loading and turning on its track first). */
  async function showTrackFeature(trackId, id) {
    const t = state.tracks.find((x) => x.meta.id === trackId) ?? trackOf(id);
    if (!t) return;
    await ensureTrack(t);
    const f = findFeature(id);
    if (f) showFeature(f);
  }

  /** A genome feature or a track feature by id. */
  function findFeature(id) {
    return state.trackById.get(id) ?? state.genome?.features.find((f) => f.id === id) ?? null;
  }

  /** Window for showing a feature: genes padded; a TSS as 81 bp (−60..+20) so letters show at 1024 px. */
  function windowFor(feature, length) {
    if (feature.track && feature.position != null) {
      const p = feature.position;
      const [s, e] = feature.strand === -1 ? [p - 20, p + 60] : [p - 60, p + 20];
      return [Math.max(1, s), Math.min(length, e)];
    }
    return paddedWindow(feature, length);
  }

  function clampWindow(start, end, length) {
    if (!start || !end) return null;
    const s = Math.max(1, Math.min(start, end));
    const e = Math.min(length, Math.max(start, end));
    return e > s ? [s, e] : null;
  }

  /** Same dataset, new URL: tracks, replicon, window, selection (loads newly enabled tracks first). */
  async function applyRoute(next) {
    const token = state.loadToken;
    let rebuild = false;
    if (state.tracks.length && next.tracks !== undefined) {
      const ids = new Set(state.tracks.map((t) => t.meta.id));
      const want = next.tracks === "none" || !next.tracks ? [] : next.tracks.split(",").filter((id) => ids.has(id));
      const owner = next.feature ? trackOf(next.feature) : null;
      if (owner && !want.includes(owner.meta.id)) want.push(owner.meta.id);
      if ([...want].sort().join(",") !== [...state.enabledTracks].sort().join(",")) {
        state.enabledTracks = new Set(want);
        renderTracks();
        rebuild = true;
      }
    }
    await Promise.all(state.tracks.filter((t) => state.enabledTracks.has(t.meta.id)).map(ensureTrack));
    if (token !== state.loadToken) return;
    const replicon = state.genome.replicons.find((r) => r.id === (next.replicon ?? state.repliconId));
    const win = replicon ? clampWindow(intParam(next.start), intParam(next.end), replicon.length) : null;
    if (replicon && (rebuild || replicon.id !== state.repliconId)) {
      const keepWin = win ?? (replicon.id === state.repliconId && state.window ? [state.window.start, state.window.end] : null);
      showReplicon(replicon.id, keepWin, next.feature || null);
    } else if (win) state.map?.goTo(win[0], win[1]);
    if ((next.feature || null) !== state.selectedId) {
      select(next.feature ? findFeature(next.feature) : null);
    }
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
    const selectedFeature = selectedId ? findFeature(selectedId) : null;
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
      loadSequence: () => loadSequence(state.dataset, p.replicon.seq_file),
      tracks: tracksFor(repliconId),
      annotationId: state.dataset.annotation.id,
    });
    ui.download.disabled = false;
    ui.download.textContent = `Download replicon FASTA (${repliconLabel(p.replicon)}, ${formatSpan(length)})`;
    ui.download.title = `${p.replicon.id}.fna: the whole ${p.replicon.type} sequence, 60 characters per line`;
    ui.downloadStatus.textContent = "";
    state.nav = createNavigation(ui.nav, ui.readout, ui.map, state.map, state.genome.replicons, (id) => {
      showReplicon(id, null);
      syncUrl(true);
    });
    renderDetails(selectedFeature && selectedFeature.replicon === repliconId ? selectedFeature : null);
  }

  function select(feature) {
    state.selectedId = feature ? feature.id : null;
    state.map?.select(state.selectedId);
    renderDetails(feature);
    syncUrl(true);
  }

  function showFeature(feature) {
    const replicon = state.genome.replicons.find((r) => r.id === feature.replicon);
    const [s, e] = windowFor(feature, replicon.length);
    const needsTrack = feature.track && !state.enabledTracks.has(feature.track.id);
    if (needsTrack) enableTrack(feature.track.id);
    if (feature.replicon !== state.repliconId || needsTrack) {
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

  // ---- Details panel ----------------------------------------------------
  function renderDetails(feature) {
    renderPanel(ui.details, feature, {
      genome: state.genome,
      dataset: state.dataset,
      onClear: () => select(null),
      onSelectGene: (id) => {
        const gene = state.genome.features.find((f) => f.id === id);
        if (gene) showFeature(gene);
      },
      onSelectTrackFeature: (trackId, id) => showTrackFeature(trackId, id).catch((err) => console.error(err)),
      findFeature: (id) => state.trackById.get(id) ?? null,
    });
  }

  // ---- Replicon FASTA ----------------------------------------------------
  ui.download.addEventListener("click", async () => {
    const replicon = state.genome?.replicons.find((r) => r.id === state.repliconId);
    if (!replicon) return;
    const dataset = state.dataset;
    ui.download.disabled = true;
    ui.downloadStatus.textContent = "Preparing…";
    try {
      const seq = await loadSequence(dataset, replicon.seq_file);
      // Header: accession, name and length.
      const header = `>${replicon.id} ${replicon.name} ${replicon.length} bp`;
      downloadText(`${replicon.id}.fna`, toFasta(header, seq));
      ui.downloadStatus.textContent = `${replicon.id}.fna · ${formatInt(seq.length)} bp`;
    } catch (err) {
      console.error(err);
      ui.downloadStatus.textContent = "The sequence could not be loaded.";
    } finally {
      ui.download.disabled = false;
    }
  });

  // Esc clears the selection (unless typing in a field; the search box handles its own Esc).
  const onKey = (event) => {
    if (!view.isConnected) return document.removeEventListener("keydown", onKey);
    if (event.key !== "Escape" || !state.selectedId) return;
    if (event.target.closest?.("input, select, textarea")) return;
    select(null);
  };
  document.addEventListener("keydown", onKey);

  ui.details.innerHTML = `<p class="details-placeholder">Select a gene (click it on the map or search) to see its annotation and sequences.</p>`;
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
            tracks: next.tracks,
          });
        }
        return;
      }
      if (!state.genome) return;
      applyRoute(next).catch((err) => console.error(err));
    },
  };
}
