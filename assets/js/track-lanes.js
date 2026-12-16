// Extra track lanes (TSS, regions), drawn below the gene lanes and above the
// sequence view, aligned with the ruler. One lane per enabled track:
//   tss:    + strand above the lane's midline, − below; a bent arrow at the +1
//           position pointing in the transcription direction, its height on a
//           log scale of the score (reads); a faint bar over the track's
//           region relative to the TSS (e.g. −50..−1).
//   region: thin bars (+ above, − below, unstranded on the midline).
//   interval: bars in rows (+ strand above the midline, − below, unstranded
//           between), overlapping intervals stacked (packing computed once per
//           replicon by packIntervals); phases: both / none = solid, exponential
//           only = light fill, stationary only = outline.
// Wide zoom (>= COARSE_BP_PER_PX): one tick path per strand (TSS), or one merged
// path per interval row, without hover.

import { visibleFeatures } from "./layout.js";

// Dataviz categorical colours, ordered so neighbouring tracks pass the
// colour-vision checks (validate_palette.py, adjacent pairs); lanes are labelled too.
export const TRACK_COLORS = ["#6a4ce2", "#c45f00", "#257de0", "#d6249f", "#008a17", "#ec4647", "#00a888", "#8a6d00"];
const COARSE_BP_PER_PX = 200;
const LABEL = 13;
const HALF = 22; // px per strand half
const PAD = 6;
const ARROW_MIN = 5;
const ARROW_MAX = 17;
const HEAD = 5;
export const LANE_HEIGHT = LABEL + 2 * HALF + PAD;
const ROW = 9; // interval row height
const BAR = 7;

/**
 * Rows for an interval track on one replicon: greedy packing per strand
 * (features sorted by start). Returns {rows: Map(id -> row), count: {1, -1, 0}}.
 */
export function packIntervals(features) {
  const rows = new Map();
  const ends = { 1: [], [-1]: [], 0: [] };
  for (const f of features) {
    const lane = ends[f.strand] ?? ends[0];
    let r = lane.findIndex((end) => end < f.start);
    if (r < 0) {
      r = lane.length;
      lane.push(0);
    }
    lane[r] = f.end;
    rows.set(f.id, r);
  }
  return { rows, count: { 1: ends[1].length, [-1]: ends[-1].length, 0: ends[0].length } };
}

/** Height of one lane. */
export function laneHeight(t) {
  if (t.meta.type !== "interval") return LANE_HEIGHT;
  const c = t.packing?.count ?? { 1: 1, [-1]: 1, 0: 0 };
  return LABEL + (Math.max(c[1], 1) + Math.max(c[-1], 1) + c[0]) * ROW + 2 + PAD;
}

/** y of an interval's bar inside a lane starting at y0. */
function intervalY(t, f, y0) {
  const c = t.packing.count;
  const r = t.packing.rows.get(f.id) ?? 0;
  const mid = y0 + LABEL + Math.max(c[1], 1) * ROW + 1;
  if (f.strand === 1) return mid - (r + 1) * ROW + (ROW - BAR) / 2;
  if (f.strand === -1) return mid + 1 + c[0] * ROW + r * ROW + (ROW - BAR) / 2;
  return mid + 1 + r * ROW + (ROW - BAR) / 2;
}

/** Phase encoding of an interval bar: solid (both or none), light fill (exponential only), outline (stationary only). */
export function phaseStyle(f, color) {
  const p = f.phases ?? [];
  if (p.length === 1 && p[0] === "exp") return { fill: color, fillOpacity: 0.45, stroke: color };
  if (p.length === 1 && p[0] === "stat") return { fill: "#ffffff", fillOpacity: 1, stroke: color };
  return { fill: color, fillOpacity: 1, stroke: color };
}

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
    let y0 = top;
    lanes.forEach((lane) => {
      const isInterval = lane.meta.type === "interval";
      const h = laneHeight(lane);
      const mid = isInterval ? y0 + LABEL + Math.max(lane.packing.count[1], 1) * ROW + 1 : y0 + LABEL + HALF;
      const laneTop = y0;
      y0 += h;
      const g = lane.g;
      const coarse = bpPerPx >= COARSE_BP_PER_PX;
      g.selectAll("text.track-title").data([lane.meta.label]).join("text").attr("class", "track-title")
        .attr("x", 4).attr("y", laneTop + LABEL - 3).text((d) => `${d}${coarse ? (isInterval ? " · zoom in for details" : " · zoom in for arrows") : ""}`);
      g.selectAll("line.track-mid").data([null]).join("line").attr("class", "track-mid")
        .attr("x1", 0).attr("x2", width).attr("y1", mid).attr("y2", mid);
      const visible = visibleFeatures(lane.features, Math.floor(a - margin), Math.ceil(b + margin), lane.maxLength);

      if (isInterval) {
        drawIntervals(g, lane, visible, x, width, laneTop, coarse, selectedId);
        return;
      }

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
    return y0 - top;
  }

  return { draw };
}

function drawIntervals(g, lane, visible, x, width, laneTop, coarse, selectedId) {
  if (coarse) {
    g.selectAll("g.track-feature").remove();
    // One merged path per row: neighbouring bars closer than 1 px are joined.
    const paths = new Map();
    for (const f of visible) {
      const y = intervalY(lane, f, laneTop);
      const x0 = Math.max(x(f.start - 1), -2);
      const x1 = Math.min(x(f.end), width + 2);
      if (x1 < -1 || x0 > width + 1) continue;
      const key = y;
      const p = paths.get(key) ?? { y, segs: [] };
      const last = p.segs[p.segs.length - 1];
      if (last && x0 <= last[1] + 1) last[1] = Math.max(last[1], x1);
      else p.segs.push([x0, Math.max(x1, x0 + 1)]);
      paths.set(key, p);
    }
    const data = [...paths.values()].map((p) => ({ y: p.y, d: p.segs.map(([a, b]) => `M${a},${p.y}h${b - a}v${BAR}h${a - b}Z`).join("") }));
    g.selectAll("path.track-ticks").data(data).join("path").attr("class", "track-ticks is-interval")
      .attr("d", (d) => d.d).style("fill", lane.color).style("stroke", "none");
    return;
  }
  g.selectAll("path.track-ticks").remove();
  const groups = g.selectAll("g.track-feature").data(visible, (f) => f.id).join((enter) => {
    const e = enter.append("g").attr("class", "track-feature is-interval");
    e.append("rect").attr("class", "track-region").attr("display", "none");
    e.append("rect").attr("class", "track-mark");
    e.append("rect").attr("class", "track-hit");
    return e;
  });
  groups.classed("is-selected", (f) => f.id === selectedId);
  groups.each(function (f) {
    const summitMark = this.children[0];
    const mark = this.children[1];
    const hit = this.children[2];
    const x0 = x(f.start - 1);
    const x1 = x(f.end);
    const w = Math.max(x1 - x0 - (x1 - x0 > 4 ? 1 : 0), 1); // 1 px gap between touching intervals
    const y = intervalY(lane, f, laneTop);
    mark.setAttribute("x", x0);
    mark.setAttribute("width", w);
    mark.setAttribute("y", y);
    mark.setAttribute("height", BAR);
    const st = phaseStyle(f, lane.color);
    mark.style.fill = st.fill;
    mark.style.fillOpacity = st.fillOpacity;
    mark.style.stroke = st.stroke;
    // Peaks: a tick at the summit, inside the bar.
    const summit = f.derived?.summit;
    if (summit != null) {
      const sx = x(summit - 0.5);
      summitMark.setAttribute("x", Math.max(x0, Math.min(sx - 0.75, x0 + w - 1.5)));
      summitMark.setAttribute("width", 1.5);
      summitMark.setAttribute("y", y - 1);
      summitMark.setAttribute("height", BAR + 2);
      summitMark.style.fill = lane.color;
      summitMark.style.opacity = 1;
      summitMark.removeAttribute("display");
    }
    hit.setAttribute("x", x0 - 1);
    hit.setAttribute("width", w + 2);
    hit.setAttribute("y", y - 1);
    hit.setAttribute("height", BAR + 2);
  });
}
