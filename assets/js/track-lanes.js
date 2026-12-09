// Extra track lanes (TSS, regions), drawn below the gene lanes and above the
// sequence view, aligned with the ruler. One lane per enabled track:
//   tss:    + strand above the lane's midline, − below; a bent arrow at the +1
//           position pointing in the transcription direction, its height on a
//           log scale of the score (reads); a faint bar over the track's
//           region relative to the TSS (e.g. −50..−1).
//   region: thin bars (+ above, − below, unstranded on the midline).
// Wide zoom (>= COARSE_BP_PER_PX): one tick path per strand instead.

import { visibleFeatures } from "./layout.js";

export const TRACK_COLORS = ["#6a4ce2", "#d6249f", "#008a17", "#c45f00"];
const COARSE_BP_PER_PX = 200;
const LABEL = 13;
const HALF = 22; // px per strand half
const PAD = 6;
const ARROW_MIN = 5;
const ARROW_MAX = 17;
const HEAD = 5;
export const LANE_HEIGHT = LABEL + 2 * HALF + PAD;

/** Arrow height (px) for a score: log scale between ARROW_MIN and ARROW_MAX. */
export function arrowHeight(score, maxScore) {
  if (!score || !maxScore) return ARROW_MIN;
  return ARROW_MIN + (ARROW_MAX - ARROW_MIN) * (Math.log1p(score) / Math.log1p(maxScore));
}

/**
 * @param {d3.Selection} layer - group inside the clipped plot area
 * @param {{meta: object, features: object[], maxLength: number, maxScore: number, color: string}[]} tracks
 *   enabled tracks with the features of the current replicon (sorted by start)
 */
export function createTrackLanes(layer, tracks) {
  const lanes = tracks.map((t) => ({ ...t, g: layer.append("g").attr("class", "track-lane") }));

  function draw(x, width, top, { selectedId }) {
    const [a, b] = x.domain();
    const bpPerPx = (b - a) / width;
    const margin = (b - a) * 0.1;
    lanes.forEach((lane, i) => {
      const y0 = top + i * LANE_HEIGHT;
      const mid = y0 + LABEL + HALF;
      const g = lane.g;
      g.selectAll("text.track-title").data([lane.meta.label]).join("text").attr("class", "track-title")
        .attr("x", 4).attr("y", y0 + LABEL - 3).text((d) => `${d}${bpPerPx >= COARSE_BP_PER_PX ? " · zoom in for arrows" : ""}`);
      g.selectAll("line.track-mid").data([null]).join("line").attr("class", "track-mid")
        .attr("x1", 0).attr("x2", width).attr("y1", mid).attr("y2", mid);
      const visible = visibleFeatures(lane.features, Math.floor(a - margin), Math.ceil(b + margin), lane.maxLength);

      if (bpPerPx >= COARSE_BP_PER_PX) {
        g.selectAll("g.track-feature, rect.track-region-bar").remove();
        const ticks = { 1: "", [-1]: "", 0: "" };
        const seen = new Set();
        for (const f of visible) {
          const px = Math.round(x((f.start + f.end) / 2 - 0.5));
          const key = `${px}:${f.strand}`;
          if (seen.has(key)) continue;
          seen.add(key);
          ticks[f.strand] += f.strand === -1 ? `M${px + 0.5},${mid + 2}V${mid + HALF - 4}` : f.strand === 1 ? `M${px + 0.5},${mid - 2}V${mid - HALF + 4}` : `M${px + 0.5},${mid - 5}V${mid + 5}`;
        }
        g.selectAll("path.track-ticks").data(Object.entries(ticks)).join("path").attr("class", "track-ticks")
          .attr("stroke", lane.color).attr("d", (d) => d[1]);
        return;
      }
      g.selectAll("path.track-ticks").remove();

      const groups = g.selectAll("g.track-feature").data(visible, (f) => f.id).join((enter) => {
        const e = enter.append("g").attr("class", "track-feature");
        e.append("rect").attr("class", "track-region");
        e.append("path").attr("class", "track-mark");
        e.append("rect").attr("class", "track-hit");
        return e;
      });
      groups.classed("is-selected", (f) => f.id === selectedId);
      groups.each(function (f) {
        const s = f.strand === -1 ? -1 : 1;
        const node = this;
        const region = node.children[0];
        const mark = node.children[1];
        const hit = node.children[2];
        if (lane.meta.type === "tss") {
          const px = x(f.position - 0.5);
          const h = arrowHeight(f.score, lane.maxScore);
          const tipY = mid - s * h;
          const dx = s * Math.max(8, Math.min(14, 0.4 * h + 6));
          mark.setAttribute("d", `M${px},${mid}V${tipY}H${px + dx}M${px + dx - s * HEAD},${tipY - HEAD + 1}L${px + dx},${tipY}L${px + dx - s * HEAD},${tipY + HEAD - 1}`);
          mark.style.stroke = lane.color;
          mark.style.fill = "none";
          const r = f.derived?.region;
          if (r) {
            const rx0 = x(r[0] - 1);
            const rx1 = x(r[1]);
            region.setAttribute("x", rx0);
            region.setAttribute("width", Math.max(rx1 - rx0, 1));
            region.setAttribute("y", s === 1 ? mid - 4 : mid + 1);
            region.setAttribute("height", 3);
            region.style.fill = lane.color;
            region.removeAttribute("display");
          } else region.setAttribute("display", "none");
          const hx0 = Math.min(px, px + dx) - 3;
          hit.setAttribute("x", hx0);
          hit.setAttribute("width", Math.abs(dx) + 6);
          hit.setAttribute("y", s === 1 ? tipY - HEAD : mid);
          hit.setAttribute("height", h + HEAD);
        } else {
          const x0 = x(f.start - 1);
          const x1 = x(f.end);
          const y = f.strand === 1 ? mid - 10 : f.strand === -1 ? mid + 4 : mid - 3;
          mark.setAttribute("d", `M${x0},${y}h${Math.max(x1 - x0, 1)}v6h${-Math.max(x1 - x0, 1)}Z`);
          mark.style.fill = lane.color;
          mark.style.stroke = "none";
          region.setAttribute("display", "none");
          hit.setAttribute("x", x0 - 2);
          hit.setAttribute("width", Math.max(x1 - x0, 1) + 4);
          hit.setAttribute("y", y - 2);
          hit.setAttribute("height", 10);
        }
      });
    });
    return lanes.length * LANE_HEIGHT;
  }

  return { draw, height: lanes.length * LANE_HEIGHT };
}
