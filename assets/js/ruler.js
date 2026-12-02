// Coordinate ruler. Ticks mark 1-based base positions and sit on the centre
// of their base; labels switch between bp, kb and Mb with the zoom level.

import d3 from "./d3.js";
import { formatTick } from "./scale.js";

export const RULER_HEIGHT = 28;

/**
 * @param {d3.Selection} g - ruler group (already positioned)
 * @param {d3.ScaleLinear} x - current x scale (continuous coordinates)
 * @param {number} width - plot width in px
 * @param {number} length - replicon length
 */
export function drawRuler(g, x, width, length) {
  const [a, b] = x.domain();
  const count = Math.max(2, Math.floor(width / 110));
  const ticks = d3.ticks(Math.max(1, a + 0.5), Math.min(length, b + 0.5), count).filter((v) => v >= 1 && v <= length && x(v - 0.5) >= 0 && x(v - 0.5) <= width);
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : d3.tickStep(a, b, count);

  g.selectAll("line.ruler-base")
    .data([null])
    .join("line")
    .attr("class", "ruler-base")
    .attr("x1", 0)
    .attr("x2", width)
    .attr("y1", RULER_HEIGHT - 0.5)
    .attr("y2", RULER_HEIGHT - 0.5);

  const tick = g
    .selectAll("g.ruler-tick")
    .data(ticks, (v) => v)
    .join((enter) => {
      const t = enter.append("g").attr("class", "ruler-tick");
      t.append("line").attr("y1", RULER_HEIGHT - 6).attr("y2", RULER_HEIGHT);
      t.append("text").attr("y", RULER_HEIGHT - 10);
      return t;
    });

  // Keep edge labels inside the plot instead of clipping them.
  const EDGE = 24;
  // Close zoom (>= 8 px per base): a small tick on every base.
  const pxPerBase = width / (b - a);
  const from = Math.max(1, Math.floor(a) + 1);
  const to = Math.min(length, Math.ceil(b));
  const baseTicks = pxPerBase >= 8 ? [null] : [];
  g.selectAll("path.ruler-bases")
    .data(baseTicks)
    .join("path")
    .attr("class", "ruler-bases")
    .attr("d", () => {
      let d = "";
      for (let p = from; p <= to; p++) d += `M${x(p - 0.5).toFixed(2)},${RULER_HEIGHT - 3}V${RULER_HEIGHT}`;
      return d;
    });

  tick.attr("transform", (v) => `translate(${x(v - 0.5)},0)`);
  tick
    .select("text")
    .text((v) => formatTick(v, step))
    .attr("text-anchor", (v) => {
      const px = x(v - 0.5);
      return px < EDGE ? "start" : px > width - EDGE ? "end" : "middle";
    });
}
