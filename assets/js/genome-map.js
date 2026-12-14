// Linear map of one replicon of one dataset: minimap, ruler, gene blocks,
// axis lane, sequence view (when zoomed in), selection outline, position
// marker and hover tooltip. Rebuilt when the dataset or the
// replicon changes; pan/zoom state lives in the viewport (scale.js).

import d3 from "./d3.js";
import { visibleFeatures } from "./layout.js";
import { createViewport } from "./scale.js";
import { drawRuler } from "./ruler.js";
import { drawGenes, drawLane, geometry, rowBox } from "./features.js";
import { createMinimap } from "./minimap.js";
import { createTooltip } from "./tooltip.js";
import { createSequenceView } from "./sequence-view.js";
import { createTrackLanes } from "./track-lanes.js";

const MARGIN_LEFT = 28; // room for the strand labels
const MARGIN_RIGHT = 12;
const RENDER_MARGIN = 0.25; // fraction of the window rendered beyond each edge
let clipCounter = 0;

/**
 * @param {HTMLElement} mapEl
 * @param {object} prepared - from prepareReplicon()
 * @param {object} options
 * @param {[number, number]} options.window - 1-based inclusive
 * @param {string|null} [options.selectedId]
 * @param {number|null} [options.marker] - 1-based position to mark
 * @param {(win: {start, end, span}) => void} options.onViewChange
 * @param {(feature: object|null) => void} options.onSelect - null when empty map space is clicked
 * @param {() => Promise<string>} options.loadSequence - the replicon sequence (loaded when first needed)
 * @param {object[]} [options.tracks] - enabled tracks for this replicon (see track-lanes.js)
 * @param {string} [options.annotationId] - annotation of the dataset (for TSS links in tooltips)
 */
export function createMap(mapEl, prepared, options) {
  const { replicon } = prepared;
  const geo = geometry(prepared.rowCount);
  const byId = new Map(prepared.features.map((f) => [f.id, f]));
  const tracks = options.tracks ?? [];
  for (const t of tracks) for (const f of t.features) byId.set(f.id, f);
  let selectedId = options.selectedId && byId.has(options.selectedId) ? options.selectedId : null;
  let marker = options.marker ?? null;

  mapEl.replaceChildren();
  const minimap = createMinimap(mapEl, prepared, {
    marginLeft: MARGIN_LEFT,
    onMoveWindow: (start) => {
      const { span } = viewport.window();
      viewport.goTo(start, start + span - 1, 0);
    },
  });
  const svg = d3.select(mapEl).append("svg").attr("class", "map-svg").attr("height", geo.height);
  const clipId = `kpmap-map-clip-${++clipCounter}`;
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
  const trackLayer = clipped.append("g").attr("class", "tracks");
  const trackLanes = createTrackLanes(trackLayer, tracks);
  const seqLayer = clipped.append("g").attr("class", "sequence");
  const overlay = clipped.append("g").attr("class", "overlay");
  const seqMargin = svg.append("g").attr("transform", `translate(${MARGIN_LEFT / 2},0)`);
  const seqView = createSequenceView(seqLayer, seqMargin, prepared);
  let sequence = null;
  let sequenceRequested = false;
  let totalHeight = geo.height;
  const markerLine = overlay.append("line").attr("class", "position-marker").attr("y1", 0).attr("y2", geo.height);
  const selectionBox = overlay.append("rect").attr("class", "selection-box").attr("rx", 3);

  let frame = 0;
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(render);
  };

  const viewport = createViewport(plot.node(), {
    length: replicon.length,
    initialWindow: options.window,
    onChange: schedule,
  });

  // Click on a gene (or lane feature) selects it; a click on empty space clears
  // the selection. Drags do not count as clicks (zoom.clickDistance).
  const featureAt = (target) => {
    const el = target.closest?.("g.feature, rect.lane-feature, rect.seq-feature, g.track-feature, rect.seq-interval");
    if (!el) return null;
    const datum = d3.select(el).datum();
    return datum?.f ?? datum; // sequence rows bind {f: feature, ...}
  };
  plot.on("click", (event) => {
    const feature = featureAt(event.target);
    if (feature) options.onSelect(feature);
    else if (event.target.closest?.(".plot") && !event.target.closest(".ruler")) options.onSelect(null);
  });

  // Hover tooltip: never while dragging or zooming; hidden on any press.
  const tooltip = createTooltip();
  plot.on("pointermove", (event) => {
    if (plot.classed("is-dragging") || event.buttons) return tooltip.hide();
    const feature = featureAt(event.target);
    if (feature) tooltip.hover(feature, replicon, event.clientX, event.clientY, options.annotationId);
    else tooltip.hide();
  });
  plot.on("pointerleave", () => tooltip.hide());
  plot.on("pointerdown", () => tooltip.hide());
  plot.on("wheel.tooltip", () => tooltip.hide());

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

    // Track lanes, then the sequence view, below the gene lanes; the SVG grows or shrinks with them.
    const tracksHeight = trackLanes.draw(x, width, geo.height, { selectedId });
    const seqTop = geo.height + tracksHeight;
    const marks = [];
    if (sequence) {
      const [ma, mb] = x.domain();
      for (const t of tracks) {
        if (t.meta.type !== "tss") continue;
        for (const f of visibleFeatures(t.features, Math.floor(ma) - 60, Math.ceil(mb) + 60, t.maxLength)) {
          marks.push({ position: f.position, strand: f.strand, region: f.derived?.region ?? null, color: t.color, selected: f.id === selectedId });
        }
      }
    }
    const [sa, sb] = x.domain();
    const strips = tracks
      .filter((t) => t.meta.type === "interval")
      .map((t) => ({ color: t.color, packing: t.packing, features: visibleFeatures(t.features, Math.floor(sa) - 1, Math.ceil(sb) + 1, t.maxLength) }));
    const seq = seqView.draw(x, width, seqTop, { sequence, selectedId, marks, strips });
    if (seq.mode !== "hidden" && !sequence && !sequenceRequested) {
      sequenceRequested = true;
      options
        .loadSequence()
        .then((text) => {
          sequence = text;
          schedule();
        })
        .catch((err) => {
          console.error(err);
          sequenceRequested = false;
        });
    }
    const height = seqTop + seq.height;
    if (height !== totalHeight) {
      totalHeight = height;
      svg.attr("height", height);
      clipRect.attr("height", height);
      hitArea.attr("height", height);
      markerLine.attr("y2", height);
    }

    // Selection outline (works at every zoom level, including merged blocks).
    const sel = selectedId ? byId.get(selectedId) : null;
    if (sel && !sel.track) {
      // (track features are outlined in their own lane)
      const box = rowBox(sel, prepared.rows, geo);
      const x0 = Math.max(x(sel.start - 1), -10);
      const x1 = Math.min(x(sel.end), width + 10);
      selectionBox
        .attr("display", x1 < 0 || x0 > width ? "none" : null)
        .attr("x", x0 - 3)
        .attr("width", Math.max(x1 - x0, 1) + 6)
        .attr("y", box.y - 3)
        .attr("height", box.height + 6);
    } else {
      selectionBox.attr("display", "none");
    }
    if (marker) {
      const px = x(marker - 0.5);
      markerLine.attr("display", px < 0 || px > width ? "none" : null).attr("x1", px).attr("x2", px);
    } else {
      markerLine.attr("display", "none");
    }
    const win = viewport.window();
    minimap.update(win);
    options.onViewChange(win);
  }

  const resize = () => {
    const width = Math.max(100, mapEl.clientWidth - MARGIN_LEFT - MARGIN_RIGHT);
    svg.attr("width", mapEl.clientWidth);
    clipRect.attr("width", width);
    hitArea.attr("width", width);
    minimap.resize(width, mapEl.clientWidth);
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

  return {
    replicon,
    viewport,
    window: () => viewport.window(),
    goTo(start, end, duration = 300) {
      viewport.goTo(start, end, duration);
    },
    select(id) {
      selectedId = id && byId.has(id) ? id : null;
      schedule();
    },
    setMarker(position) {
      marker = position ?? null;
      schedule();
    },
    get selectedId() {
      return selectedId;
    },
    destroy() {
      tooltip.hide();
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      mapEl.replaceChildren();
    },
  };
}
