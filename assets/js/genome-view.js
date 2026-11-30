// Genome view feature: info box, toolbar, legend and the linear genome map.
// v0.3: ruler, gene blocks by strand, colours + legend, pan and zoom.
// Minimap, search/go-to and replicon selector come in v0.4; tooltip and
// details panel in v0.5; sequences in v0.6.

import d3 from "./d3.js";
import { loadGenome } from "./data.js";
import { renderInfoBox } from "./info-box.js";
import { prepareReplicon, visibleFeatures } from "./layout.js";
import { createViewport } from "./scale.js";
import { drawRuler } from "./ruler.js";
import { drawGenes, drawLane, geometry } from "./features.js";
import { renderLegend } from "./legend.js";
import { createNavigation } from "./navigation.js";

const DEFAULT_REPLICON = "NC_016845.1"; // HS11286 chromosome
const INITIAL_WINDOW = [1, 20000]; // 1-based inclusive
const MARGIN_LEFT = 28; // room for the strand labels
const MARGIN_RIGHT = 12;
const RENDER_MARGIN = 0.25; // fraction of the window rendered beyond each edge

/**
 * Render the Genome view into the main area.
 * @param {HTMLElement} main
 * @param {{genomeId: string, repliconId?: string}} context
 */
export function renderGenomeView(main, { genomeId, repliconId = DEFAULT_REPLICON }) {
  main.replaceChildren();

  const view = document.createElement("section");
  view.className = "genome-view";
  view.setAttribute("aria-labelledby", "genome-view-title");
  view.innerHTML = `
    <section class="info-box" id="info-box" aria-label="Genome information"></section>

    <header class="toolbar">
      <h1 id="genome-view-title" class="view-title">Genome view</h1>
      <div class="toolbar-controls" id="toolbar-controls"></div>
    </header>

    <div class="viewer" id="viewer">
      <ul class="legend" id="legend" aria-label="Feature types"></ul>
      <div class="map" id="map" tabindex="0" aria-label="Genome map. Drag or use the arrow keys to move, scroll or press + and − to zoom.">
        <p class="map-status">Loading genome…</p>
      </div>
      <p class="map-hint">Drag to move · scroll or +/− to zoom · ←/→ keys to pan · 0 for the whole replicon</p>
    </div>

    <section class="details" id="details" aria-label="Feature details">
      <p class="details-placeholder">Select a gene to see its annotation and sequences.</p>
    </section>
  `;

  main.append(view);
  renderInfoBox(view.querySelector("#info-box"), genomeId);
  initMap(view, genomeId, repliconId);
}

async function initMap(view, genomeId, repliconId) {
  const mapEl = view.querySelector("#map");
  let prepared;
  try {
    const genome = await loadGenome(genomeId);
    prepared = prepareReplicon(genome, repliconId);
  } catch (err) {
    console.error(err);
    mapEl.innerHTML = `<p class="map-status is-error">The genome map could not be loaded.</p>`;
    return;
  }
  if (!mapEl.isConnected) return; // the user navigated away while loading

  const { replicon } = prepared;
  const geo = geometry(prepared.rowCount);
  renderLegend(view.querySelector("#legend"), prepared.features);

  // ---- SVG skeleton
  mapEl.replaceChildren();
  const svg = d3.select(mapEl).append("svg").attr("class", "map-svg").attr("height", geo.height);
  const clipId = "kpmap-map-clip";
  const clipRect = svg.append("defs").append("clipPath").attr("id", clipId).append("rect").attr("height", geo.height);

  svg.append("text").attr("class", "strand-label").attr("x", MARGIN_LEFT / 2).attr("y", geo.plusCenter).attr("dy", "0.35em").text("+");
  svg.append("text").attr("class", "strand-label").attr("x", MARGIN_LEFT / 2).attr("y", geo.minusCenter).attr("dy", "0.35em").text("−");

  const plot = svg.append("g").attr("class", "plot").attr("transform", `translate(${MARGIN_LEFT},0)`);
  const hitArea = plot.append("rect").attr("class", "hit-area").attr("height", geo.height);
  const rulerLayer = plot.append("g").attr("class", "ruler");
  const clipped = plot.append("g").attr("clip-path", `url(#${clipId})`);
  const axis = clipped.append("line").attr("class", "axis").attr("y1", geo.axisY).attr("y2", geo.axisY);
  const laneLayer = clipped.append("g").attr("class", "lane");
  const geneLayer = clipped.append("g").attr("class", "genes");

  // ---- Viewport, navigation, rendering
  let frame = 0;
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(render);
  };

  const viewport = createViewport(plot.node(), {
    length: replicon.length,
    initialWindow: INITIAL_WINDOW,
    onChange: schedule,
  });
  const nav = createNavigation(view.querySelector("#toolbar-controls"), mapEl, viewport, replicon);

  function render() {
    frame = 0;
    const width = viewport.width;
    if (!width) return;
    const x = viewport.xScale();
    const [a, b] = x.domain();
    const margin = (b - a) * RENDER_MARGIN;
    const from = Math.floor(a - margin) + 1;
    const to = Math.ceil(b + margin);

    drawRuler(rulerLayer, x, width, replicon.length);
    axis.attr("x1", Math.max(0, x(0))).attr("x2", Math.min(width, x(replicon.length)));
    drawLane(laneLayer, visibleFeatures(prepared.lane, from, to, prepared.maxLaneLength), x, geo, width);
    drawGenes(geneLayer, visibleFeatures(prepared.genes, from, to, prepared.maxGeneLength), x, geo, prepared.rows, width);
    nav.update();
  }

  const resize = () => {
    const width = Math.max(100, mapEl.clientWidth - MARGIN_LEFT - MARGIN_RIGHT);
    svg.attr("width", mapEl.clientWidth);
    clipRect.attr("width", width);
    hitArea.attr("width", width);
    viewport.setSize(width, geo.height);
    schedule();
  };

  const observer = new ResizeObserver(() => {
    if (!mapEl.isConnected) {
      observer.disconnect();
      return;
    }
    resize();
  });
  observer.observe(mapEl);
  resize();
}

