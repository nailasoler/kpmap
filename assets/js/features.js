// Gene blocks (DNAPlotter style): + strand above the axis with arrowheads
// pointing right, − strand below with arrowheads pointing left; overlapping
// features stacked in rows; labels (gene symbol, else locus_tag) only when they fit.
// misc_feature is drawn as a thin, faint mark in a lane next to the axis.

import d3 from "./d3.js";
import { RULER_HEIGHT } from "./ruler.js";
import { inkOn, styleFor } from "./palette.js";
import { featureName } from "./format.js";

const ROW_HEIGHT = 16;
const ROW_GAP = 5;
const LANE_HEIGHT = 4; // misc_feature lane
const AXIS_GAP = 3;
const TOP_PAD = 10;
const BOTTOM_PAD = 10;
const HEAD_MAX = 8; // arrowhead length, px
const LABEL_FONT = "11px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const LABEL_PAD = 6;
const MIN_LABEL_PX = 40; // narrower blocks are never labelled (skip measuring)
const OFFSCREEN = 50; // px drawn beyond the plot edges
// Above this many bp per pixel (median gene < ~4 px), genes are drawn as a few
// merged paths (one per strand, row and colour): no arrowheads, labels or
// per-gene hover. Keeps the whole-chromosome view fast.
export const COARSE_BP_PER_PX = 200;

/** Vertical layout for a replicon with the given row counts. */
export function geometry(rowCount) {
  const plusHeight = rowCount.plus * ROW_HEIGHT + (rowCount.plus - 1) * ROW_GAP;
  const minusHeight = rowCount.minus * ROW_HEIGHT + (rowCount.minus - 1) * ROW_GAP;
  const inner = AXIS_GAP + LANE_HEIGHT + AXIS_GAP; // axis to first row
  const axisY = RULER_HEIGHT + TOP_PAD + plusHeight + inner;
  return {
    axisY,
    height: axisY + inner + minusHeight + BOTTOM_PAD,
    plusCenter: axisY - inner - plusHeight / 2,
    minusCenter: axisY + inner + minusHeight / 2,
    rowY(strand, row) {
      return strand === 1
        ? axisY - inner - ROW_HEIGHT - row * (ROW_HEIGHT + ROW_GAP)
        : axisY + inner + row * (ROW_HEIGHT + ROW_GAP);
    },
    laneY(strand) {
      return strand === 1 ? axisY - AXIS_GAP - LANE_HEIGHT : axisY + AXIS_GAP;
    },
  };
}

/** Vertical box of a feature: its gene row, or the axis lane for lane features. */
export function rowBox(feature, rows, geo) {
  if (rows.has(feature.id)) return { y: geo.rowY(feature.strand, rows.get(feature.id)), height: ROW_HEIGHT };
  return { y: geo.laneY(feature.strand), height: LANE_HEIGHT };
}

// ---- Label measuring (canvas, cached per string)

const measureCtx = document.createElement("canvas").getContext("2d");
measureCtx.font = LABEL_FONT;
const widthCache = new Map();
function textWidth(text) {
  let w = widthCache.get(text);
  if (w === undefined) {
    w = measureCtx.measureText(text).width;
    widthCache.set(text, w);
  }
  return w;
}

/** Pentagon (or plain rectangle when too narrow) pointing in the strand direction. */
function blockPath(x0, x1, y, strand) {
  const w = x1 - x0;
  const y1 = y + ROW_HEIGHT;
  const ym = y + ROW_HEIGHT / 2;
  if (w < 4) return `M${x0},${y}H${x1}V${y1}H${x0}Z`;
  const head = Math.min(HEAD_MAX, w * 0.45);
  return strand === 1
    ? `M${x0},${y}H${x1 - head}L${x1},${ym}L${x1 - head},${y1}H${x0}Z`
    : `M${x1},${y}H${x0 + head}L${x0},${ym}L${x0 + head},${y1}H${x1}Z`;
}

/** Native hover title (replaced by the full tooltip in v0.5): name first, locus_tag in brackets. */
function featureTitle(f) {
  const name = featureName(f);
  const tag = f.gene && f.locus_tag ? ` (${f.locus_tag})` : "";
  const what = f.product ?? f.qualifiers?.note?.[0] ?? "";
  const kind = f.pseudo ? `${f.type}, pseudogene` : f.type;
  const strand = f.strand === 1 ? "+" : "−";
  return `${name}${tag} · ${kind}${what ? ` · ${what}` : ""}\n${f.start.toLocaleString("en-US")}–${f.end.toLocaleString("en-US")} (${strand})`;
}

/** Pixel span of a feature, with at least 1 px and clamped near the plot. */
function span(x, f, width) {
  let x0 = x(f.start - 1);
  let x1 = x(f.end);
  if (x1 - x0 < 1) {
    const mid = (x0 + x1) / 2;
    x0 = mid - 0.5;
    x1 = mid + 0.5;
  }
  const clamp = (v) => Math.min(Math.max(v, -OFFSCREEN), width + OFFSCREEN);
  return [clamp(x0), clamp(x1)];
}

/**
 * Draw gene blocks.
 * @param {d3.Selection} layer
 * @param {object[]} genes - visible genes
 * @param {d3.ScaleLinear} x
 * @param {object} geo - from geometry()
 * @param {Map<string, number>} rows
 * @param {number} width - plot width
 */
export function drawGenes(layer, genes, x, geo, rows, width) {
  const bpPerPx = (x.domain()[1] - x.domain()[0]) / width;
  const detail = layer.selectAll("g.detail").data([null]).join("g").attr("class", "detail");
  const coarse = layer.selectAll("g.coarse").data([null]).join("g").attr("class", "coarse");

  if (bpPerPx >= COARSE_BP_PER_PX) {
    detail.selectAll("*").remove();
    drawCoarse(coarse, genes, x, geo, rows, width);
    return;
  }
  coarse.selectAll("*").remove();

  const groups = detail
    .selectAll("g.feature")
    .data(genes, (f) => f.id)
    .join((enter) => {
      const g = enter.append("g").attr("class", (f) => `feature${f.pseudo ? " is-pseudo" : ""}`);
      g.append("path").attr("class", "feature-block");
      g.append("text").attr("class", "feature-label").attr("dy", "0.35em").attr("text-anchor", "middle");
      g.append("title").text(featureTitle);
      return g;
    });

  groups.each(function (f) {
    const style = styleFor(f);
    const y = geo.rowY(f.strand, rows.get(f.id) ?? 0);
    const [x0, x1] = span(x, f, width);
    const g = d3.select(this);

    g.select("path")
      .attr("d", blockPath(x0, x1, y, f.strand))
      .attr("fill", style.color)
      .attr("stroke-dasharray", style.dashed ? "3 2" : null);

    // Label: centred on the visible part of the block body, only if it fits.
    const text = g.select("text");
    const label = featureName(f);
    const fullWidth = (f.end - f.start + 1) / bpPerPx;
    let shown = false;
    if (fullWidth >= MIN_LABEL_PX) {
      const head = Math.min(HEAD_MAX, (x1 - x0) * 0.45);
      const bodyL = Math.max(f.strand === 1 ? x0 : x0 + head, 0);
      const bodyR = Math.min(f.strand === 1 ? x1 - head : x1, width);
      if (bodyR - bodyL >= textWidth(label) + LABEL_PAD) {
        text
          .attr("x", (bodyL + bodyR) / 2)
          .attr("y", y + ROW_HEIGHT / 2)
          .attr("fill", inkOn(style.color))
          .text(label);
        shown = true;
      }
    }
    text.attr("display", shown ? null : "none");
  });
}

/** Wide zoom: one path per (strand, row, colour) made of plain rectangles. */
function drawCoarse(layer, genes, x, geo, rows, width) {
  const groups = new Map();
  for (const f of genes) {
    const style = styleFor(f);
    const row = rows.get(f.id) ?? 0;
    const key = `${f.strand}:${row}:${style.color}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, color: style.color, y: geo.rowY(f.strand, row), d: [] };
      groups.set(key, group);
    }
    const [x0, x1] = span(x, f, width);
    group.d.push(`M${x0.toFixed(1)},${group.y}h${(x1 - x0).toFixed(1)}v${ROW_HEIGHT}h${(x0 - x1).toFixed(1)}Z`);
  }
  layer
    .selectAll("path.coarse-block")
    .data([...groups.values()], (g) => g.key)
    .join("path")
    .attr("class", "coarse-block")
    .attr("fill", (g) => g.color)
    .attr("d", (g) => g.d.join(""));
}

/** Draw misc_feature (and other lane types) as thin, faint bars next to the axis. */
export function drawLane(layer, features, x, geo, width) {
  layer
    .selectAll("rect.lane-feature")
    .data(features, (f) => f.id)
    .join((enter) => {
      const r = enter.append("rect").attr("class", "lane-feature").attr("height", LANE_HEIGHT);
      r.append("title").text(featureTitle);
      return r;
    })
    .each(function (f) {
      const [x0, x1] = span(x, f, width);
      d3.select(this)
        .attr("x", x0)
        .attr("width", x1 - x0)
        .attr("y", geo.laneY(f.strand))
        .attr("fill", styleFor(f).color);
    });
}
