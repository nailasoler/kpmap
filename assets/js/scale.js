// X scale, zoom/pan state and coordinate formatting.
//
// Continuous coordinate space: base i (1-based) occupies [i - 1, i], so a
// feature start..end spans [start - 1, end] and the replicon spans [0, length].
// d3.zoom provides drag-to-pan and wheel zoom; the transform is clamped to the
// replicon and to a minimum window of MIN_WINDOW_BP.

import d3 from "./d3.js";
import { formatInt } from "./format.js";

// 40 bp: at 1024 px window width the plot is ~720 px, i.e. ~18 px per base,
// enough for readable letters in the sequence view.
export const MIN_WINDOW_BP = 40;

/**
 * Attach zoom/pan to `target` (an SVG <g> with a background rect).
 * @param {SVGGElement} target
 * @param {{length: number, initialWindow: [number, number], onChange: () => void}} options
 *   initialWindow is 1-based inclusive [start, end].
 */
export function createViewport(target, { length, initialWindow, onChange }) {
  const selection = d3.select(target);
  const base = d3.scaleLinear().domain([0, length]);
  let width = 0;
  let height = 0;
  let transform = d3.zoomIdentity;
  let pending = [initialWindow[0] - 1, initialWindow[1]]; // applied on first resize

  const zoom = d3
    .zoom()
    .scaleExtent([1, Math.max(1, length / MIN_WINDOW_BP)])
    .clickDistance(4) // a click that moves less than 4 px still selects a feature
    .on("start", () => selection.classed("is-dragging", true))
    .on("end", () => selection.classed("is-dragging", false))
    .on("zoom", (event) => {
      transform = event.transform;
      onChange();
    });

  selection.call(zoom).on("dblclick.zoom", null);

  // Horizontal wheel / trackpad swipe pans instead of zooming.
  target.addEventListener(
    "wheel",
    (event) => {
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        zoom.translateBy(selection, -event.deltaX / transform.k, 0);
      }
    },
    { capture: true, passive: false },
  );

  function xScale() {
    return transform.rescaleX(base);
  }

  /** Show the continuous interval [a, b] (0-based boundaries). */
  function showInterval(a, b, duration = 0) {
    if (!width) {
      pending = [a, b];
      return;
    }
    const k = Math.min(Math.max(length / Math.max(b - a, 1), 1), length / MIN_WINDOW_BP);
    const t = d3.zoomIdentity.scale(k).translate(-base(a), 0);
    (duration ? selection.transition().duration(duration) : selection).call(zoom.transform, t);
  }

  return {
    xScale,
    get width() {
      return width;
    },

    /** Resize the plot area while keeping the visible interval. */
    setSize(w, h) {
      const keep = width ? xScale().domain() : pending;
      width = w;
      height = h;
      base.range([0, w]);
      zoom.extent([[0, 0], [w, h]]).translateExtent([[0, 0], [w, h]]);
      showInterval(keep[0], keep[1]);
    },

    /** Visible window, 1-based inclusive, clamped to the replicon. */
    window() {
      const [a, b] = xScale().domain();
      const start = Math.max(1, Math.round(a) + 1);
      const end = Math.min(length, Math.max(start, Math.round(b)));
      return { start, end, span: end - start + 1 };
    },

    /** Go to a 1-based inclusive window. */
    goTo(start, end, duration = 250) {
      showInterval(start - 1, end, duration);
    },

    zoomBy(factor, duration = 200) {
      selection.transition().duration(duration).call(zoom.scaleBy, factor);
    },

    /** Pan by a fraction of the visible window (positive = towards the end). */
    panBy(fraction, duration = 150) {
      const dx = (fraction * width) / transform.k;
      selection.transition().duration(duration).call(zoom.translateBy, -dx, 0);
    },

    showAll(duration = 250) {
      showInterval(0, length, duration);
    },

    get atMaxZoom() {
      return transform.k >= length / MIN_WINDOW_BP - 1e-6;
    },
    get atMinZoom() {
      return transform.k <= 1 + 1e-6;
    },
  };
}

// ---------------------------------------------------------------------------
// Formatting

/** Format a ruler tick given the tick step: bp, kb or Mb with just enough decimals. */
export function formatTick(value, step) {
  const unit = step >= 1e5 ? [1e6, "Mb"] : step >= 100 ? [1e3, "kb"] : null;
  if (!unit) return `${formatInt(value)}`;
  const [size, suffix] = unit;
  const decimals = Math.max(0, Math.ceil(-Math.log10(step / size) - 1e-9));
  return `${(value / size).toFixed(decimals)} ${suffix}`;
}

/** Window span for display: 950 bp, 20.0 kb, 1.25 Mb. */
export function formatSpan(bp) {
  if (bp >= 1e6) return `${(bp / 1e6).toFixed(2)} Mb`;
  if (bp >= 1e4) return `${(bp / 1e3).toFixed(1)} kb`;
  if (bp >= 1e3) return `${(bp / 1e3).toFixed(2)} kb`;
  return `${formatInt(bp)} bp`;
}
