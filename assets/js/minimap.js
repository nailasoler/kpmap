// Minimap: thin overview of the whole current replicon above the ruler.
// Features are faint ticks (+ strand above the midline, − strand below),
// binned per pixel; assembly gaps are red ticks across the full height.
// The visible window is a rectangle: click anywhere to centre the view
// there, drag (the rectangle or after a click) to pan.

import d3 from "./d3.js";

export const MINIMAP_HEIGHT = 30;
const PAD = 3;

/**
 * @param {HTMLElement} container - element the minimap SVG is appended to
 * @param {object} prepared - from prepareReplicon()
 * @param {object} options
 * @param {number} options.marginLeft - aligns the minimap with the map's plot area
 * @param {(start: number) => void} options.onMoveWindow - new 1-based window start (span kept)
 */
export function createMinimap(container, prepared, { marginLeft, onMoveWindow }) {
  const { replicon } = prepared;
  const svg = d3
    .select(container)
    .append("svg")
    .attr("class", "minimap")
    .attr("height", MINIMAP_HEIGHT)
    .attr("aria-label", `Overview of ${replicon.id}: click or drag to move the view`);
  const g = svg.append("g").attr("transform", `translate(${marginLeft},0)`);
  const track = g.append("rect").attr("class", "minimap-track").attr("y", 0.5).attr("height", MINIMAP_HEIGHT - 1).attr("rx", 3);
  const mid = g.append("line").attr("class", "minimap-mid").attr("y1", MINIMAP_HEIGHT / 2).attr("y2", MINIMAP_HEIGHT / 2);
  const plusTicks = g.append("path").attr("class", "minimap-ticks");
  const minusTicks = g.append("path").attr("class", "minimap-ticks");
  const gapTicks = g.append("path").attr("class", "minimap-gaps");
  const windowRect = g.append("rect").attr("class", "minimap-window").attr("y", 1).attr("height", MINIMAP_HEIGHT - 2).attr("rx", 2);

  const x = d3.scaleLinear().domain([0, replicon.length]);
  let width = 0;
  let current = { start: 1, end: replicon.length, span: replicon.length };

  function drawTicks() {
    const bins = (list) => {
      const seen = new Set();
      for (const f of list) {
        const a = Math.floor(x(f.start - 1));
        const b = Math.max(a, Math.floor(x(f.end)));
        for (let px = a; px <= b; px++) seen.add(px);
      }
      return [...seen];
    };
    const half = MINIMAP_HEIGHT / 2;
    const path = (pixels, y0, y1) => pixels.map((px) => `M${px + 0.5},${y0}V${y1}`).join("");
    plusTicks.attr("d", path(bins(prepared.genes.filter((f) => f.strand === 1)), PAD, half - 1));
    minusTicks.attr("d", path(bins(prepared.genes.filter((f) => f.strand === -1)), half + 1, MINIMAP_HEIGHT - PAD));
    gapTicks.attr("d", path(bins(prepared.lane.filter((f) => f.type === "assembly_gap")), 1, MINIMAP_HEIGHT - 1));
  }

  function windowPixels() {
    let x0 = x(current.start - 1);
    let x1 = x(current.end);
    if (x1 - x0 < 4) {
      const c = (x0 + x1) / 2;
      x0 = c - 2;
      x1 = c + 2;
    }
    return [x0, x1];
  }

  function drawWindow() {
    const [x0, x1] = windowPixels();
    windowRect.attr("x", x0).attr("width", x1 - x0);
  }

  // ---- Interaction: pointer capture keeps dragging smooth outside the strip.
  let dragOffset = null; // px from the pointer to the window's left edge
  const pointerX = (event) => d3.pointer(event, g.node())[0];

  function moveTo(px) {
    const leftPx = px - dragOffset;
    const start = Math.round(x.invert(leftPx)) + 1;
    onMoveWindow(Math.max(1, Math.min(start, replicon.length - current.span + 1)));
  }

  svg.on("pointerdown", (event) => {
    if (event.button !== 0 || !width) return;
    event.preventDefault();
    const px = pointerX(event);
    const [x0, x1] = windowPixels();
    if (px >= x0 - 3 && px <= x1 + 3) {
      dragOffset = px - x0; // grab the rectangle where it was clicked
    } else {
      dragOffset = (x1 - x0) / 2; // centre the view on the click, then keep dragging
      moveTo(px);
    }
    svg.classed("is-dragging", true);
    svg.node().setPointerCapture(event.pointerId);
  });
  svg.on("pointermove", (event) => {
    if (dragOffset !== null) moveTo(pointerX(event));
  });
  const end = (event) => {
    if (dragOffset === null) return;
    dragOffset = null;
    svg.classed("is-dragging", false);
    if (svg.node().hasPointerCapture?.(event.pointerId)) svg.node().releasePointerCapture(event.pointerId);
  };
  svg.on("pointerup", end).on("pointercancel", end);

  return {
    resize(plotWidth, totalWidth) {
      width = plotWidth;
      svg.attr("width", totalWidth);
      x.range([0, plotWidth]);
      track.attr("width", plotWidth);
      mid.attr("x1", 0).attr("x2", plotWidth);
      drawTicks();
      drawWindow();
    },
    update(win) {
      current = win;
      if (width) drawWindow();
    },
  };
}
