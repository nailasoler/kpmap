// Sequence view: drawn below the gene lanes, aligned base by base with the
// ruler, only for the visible bases.
//   rows: genome + strand, genome − strand (complement), then feature rows
//   (every feature over its own parts; − strand features show complement
//   bases), with a protein row under each translated CDS (amino acids centred
//   under their codons, in reading direction).
// Modes by pixels per base: letters (>= 8 px), bars (>= 2 px), hidden.

import { featureName } from "./format.js";
import { inkOn, styleFor } from "./palette.js";
import { visibleFeatures } from "./layout.js";
import { formatSpan } from "./scale.js";

export const LETTERS_PX = 8; // px per base for letters and protein rows
export const BARS_PX = 2; // px per base for coloured bars

// Base colours: checked with the dataviz validator against every pair
// (colour-blind ΔE >= 10.2, normal vision >= 21.8); N and other codes grey.
export const BASE_COLORS = { A: "#00b894", C: "#257de0", G: "#f2a600", T: "#ec4647", N: "#9a9a9a" };
const OTHER_BASE = "#c8ccd1";
const COMPLEMENT = { A: "T", C: "G", G: "C", T: "A", R: "Y", Y: "R", S: "S", W: "W", K: "M", M: "K", B: "V", V: "B", D: "H", H: "D", N: "N" };

const SIZES = {
  letters: { top: 8, genome: 16, gap: 8, label: 12, nt: 16, aa: 16, rowGap: 5, bottom: 6 },
  bars: { top: 8, genome: 6, gap: 6, label: 12, nt: 6, aa: 0, rowGap: 3, bottom: 6 },
};
const HIDDEN_HEIGHT = 24;

export function sequenceMode(pxPerBase) {
  if (pxPerBase >= LETTERS_PX) return "letters";
  if (pxPerBase >= BARS_PX) return "bars";
  return "hidden";
}

const baseColor = (c) => BASE_COLORS[c] ?? OTHER_BASE;
const complement = (c) => COMPLEMENT[c] ?? "N";

/** Height of the sequence view for a mode and number of feature rows (+ interval strips). */
export function sequenceHeight(mode, rowCount, stripsHeight = 0) {
  if (mode === "hidden") return HIDDEN_HEIGHT;
  const s = SIZES[mode];
  return s.top + 2 * s.genome + s.gap + stripsHeight + rowCount * (s.label + s.nt + s.aa + s.rowGap) + s.bottom;
}

// Interval strips (enabled interval tracks), between the genome rows and the
// feature rows: thin bars aligned with the bases, one row per packing row
// (+ strand rows first, then unstranded, then −).
const STRIP_ROW = 4;
const STRIP_BAR = 3;
const STRIP_PAD = 3;

function stripRows(strip) {
  const c = strip.packing.count;
  return c[1] + c[0] + c[-1];
}

export function stripsHeight(strips) {
  return strips.reduce((h, st) => h + STRIP_PAD + Math.max(stripRows(st), 1) * STRIP_ROW, 0) + (strips.length ? STRIP_PAD : 0);
}

/**
 * Codons of a translated CDS, biological order: [{min, max, aa}] in genomic
 * positions (min..max covers the codon's bases, also across a join).
 */
function codonLayout(f) {
  const positions = [];
  for (const [start, end] of f.parts) {
    if (f.strand === 1) for (let p = start; p <= end; p++) positions.push(p);
    else for (let p = end; p >= start; p--) positions.push(p);
  }
  const offset = Math.max(0, Number(f.qualifiers?.codon_start?.[0] ?? 1) - 1);
  const codons = [];
  for (let i = offset, k = 0; i + 2 < positions.length; i += 3, k++) {
    const trio = positions.slice(i, i + 3);
    const aa = k < f.translation.length ? f.translation[k] : k === f.translation.length ? "*" : null;
    if (!aa) break;
    codons.push({ min: Math.min(...trio), max: Math.max(...trio), aa, k });
  }
  return codons;
}

function join(layer, tag, cls, data, key) {
  return layer
    .selectAll(`${tag}.${cls.trim().split(/\s+/).join(".")}`) // "a b" -> "tag.a.b"
    .data(data, key)
    .join(tag)
    .attr("class", cls);
}

/**
 * @param {d3.Selection} layer - group inside the map's clipped plot area
 * @param {d3.Selection} marginLayer - group in the left margin (strand labels)
 * @param {object} prepared - from prepareReplicon()
 */
export function createSequenceView(layer, marginLayer, prepared) {
  const codonCache = new Map();
  const codons = (f) => {
    if (!codonCache.has(f.id)) codonCache.set(f.id, codonLayout(f));
    return codonCache.get(f.id);
  };
  const g = {
    frame: layer.append("line").attr("class", "seq-frame"),
    hint: layer.append("text").attr("class", "seq-hint"),
    genome: layer.append("g").attr("class", "seq-genome"),
    features: layer.append("g").attr("class", "seq-features"),
    protein: layer.append("g").attr("class", "seq-protein"),
    letters: layer.append("g").attr("class", "seq-letters"),
    labels: layer.append("g").attr("class", "seq-labels"),
    selection: layer.append("g").attr("class", "seq-selection"),
    marks: layer.append("g").attr("class", "seq-marks"),
    strips: layer.append("g").attr("class", "seq-strips"),
  };
  const margin = marginLayer.append("g").attr("class", "seq-margin");

  function clear() {
    for (const key of ["genome", "features", "protein", "letters", "labels", "selection", "marks", "strips"]) g[key].selectAll("*").remove();
    margin.selectAll("*").remove();
  }

  /**
   * Draw for the current scale. Returns the height used.
   * @param {d3.ScaleLinear} x
   * @param {number} width - plot width (px)
   * @param {number} top - y where the view starts
   * @param {{sequence: string|null, selectedId: string|null, marks?: object[], strips?: object[]}} state
   *   strips: enabled interval tracks {color, packing, features (this replicon)}
   *   marks: TSS from enabled tracks: {position, strand, region: [start, end] | null, color, selected}
   */
  function draw(x, width, top, { sequence, selectedId, marks = [], strips = [] }) {
    const [a, b] = x.domain();
    const pxPerBase = width / (b - a);
    const mode = sequenceMode(pxPerBase);
    const length = prepared.replicon.length;
    const stripsH = stripsHeight(strips);
    const height = sequenceHeight(mode, prepared.seqRowCount, stripsH);
    g.frame.attr("x1", 0).attr("x2", width).attr("y1", top + 0.5).attr("y2", top + 0.5);

    if (mode === "hidden") {
      clear();
      g.hint
        .attr("display", null)
        .attr("x", 8)
        .attr("y", top + 16)
        .text(`Zoom in to see the sequence (windows of ${formatSpan(Math.floor(width / BARS_PX))} or less)`);
      return { height, mode };
    }
    const s = SIZES[mode];
    const from = Math.max(1, Math.floor(a) + 1);
    const to = Math.min(length, Math.ceil(b));
    const cell = (p) => [x(p - 1), x(p)];
    const inset = mode === "letters" ? 0.5 : 0;
    const yPlus = top + s.top;
    const yMinus = yPlus + s.genome;
    const yStrips = yMinus + s.genome + s.gap;
    const yRows = yStrips + stripsH;
    const rowY = (r) => yRows + r * (s.label + s.nt + s.aa + s.rowGap);

    margin.selectAll("*").remove();
    margin.append("text").attr("class", "seq-strand").attr("y", yPlus + s.genome / 2).attr("dy", "0.35em").text("+");
    margin.append("text").attr("class", "seq-strand").attr("y", yMinus + s.genome / 2).attr("dy", "0.35em").text("−");

    // ---- Genome rows: one path per colour and strand (cheap at any zoom).
    if (!sequence) {
      g.hint.attr("display", null).attr("x", 8).attr("y", yPlus + s.genome).text("Loading sequence…");
      for (const key of ["genome", "features", "protein", "letters", "labels", "selection", "marks", "strips"]) g[key].selectAll("*").remove();
      return { height, mode };
    }
    g.hint.attr("display", "none");
    const paths = new Map(); // colour -> path data
    const add = (color, x0, y, w, h) => paths.set(color, (paths.get(color) ?? "") + `M${x0.toFixed(2)},${y}h${w.toFixed(2)}v${h}h${(-w).toFixed(2)}Z`);
    const letters = [];
    for (let p = from; p <= to; p++) {
      const c = sequence[p - 1];
      const comp = complement(c);
      const [x0, x1] = cell(p);
      const w = Math.max(x1 - x0 - 2 * inset, 0.5);
      add(baseColor(c), x0 + inset, yPlus + 1, w, s.genome - 2);
      add(baseColor(comp), x0 + inset, yMinus + 1, w, s.genome - 2);
      if (mode === "letters") {
        const cx = (x0 + x1) / 2;
        letters.push({ k: `+${p}`, x: cx, y: yPlus + s.genome / 2, ch: c, fill: inkOn(baseColor(c)), cls: "seq-base" });
        letters.push({ k: `-${p}`, x: cx, y: yMinus + s.genome / 2, ch: comp, fill: inkOn(baseColor(comp)), cls: "seq-base" });
      }
    }
    join(g.genome, "path", "seq-genome-bases", [...paths.entries()], (d) => d[0])
      .attr("fill", (d) => d[0])
      .attr("d", (d) => d[1]);

    // ---- Feature rows (+ protein rows in letters mode).
    const feats = visibleFeatures(prepared.features, from, to, prepared.maxFeatureLength);
    const partRects = [];
    const labels = [];
    const cells = [];
    for (const f of feats) {
      const r = prepared.seqRows.get(f.id) ?? 0;
      const y = rowY(r) + s.label;
      const style = styleFor(f);
      for (const [ps, pe] of f.parts) {
        if (pe < from || ps > to) continue;
        partRects.push({ f, k: `${f.id}:${ps}`, x0: x(ps - 1), x1: x(pe), y, h: s.nt, color: style.color });
        if (mode === "letters") {
          for (let p = Math.max(ps, from); p <= Math.min(pe, to); p++) {
            const base = sequence[p - 1];
            const ch = f.strand === -1 ? complement(base) : base;
            const [x0, x1] = cell(p);
            letters.push({ k: `${f.id}:${p}`, x: (x0 + x1) / 2, y: y + s.nt / 2, ch, fill: "#1f2328", cls: "seq-feature-base" });
          }
        }
      }
      const visibleStart = Math.max(x(f.start - 1), 0);
      labels.push({ k: f.id, x: visibleStart + 3, y: rowY(r) + s.label - 3, text: `${featureName(f)} ${f.strand === 1 ? "→" : "←"}` });

      if (mode === "letters" && f.type === "CDS" && f.translation) {
        const ya = y + s.nt;
        for (const c of codons(f)) {
          if (c.max < from || c.min > to) continue;
          const x0 = x(c.min - 1);
          const x1 = x(c.max);
          cells.push({ f, k: `${f.id}:aa${c.k}`, x0, x1, y: ya, h: s.aa, odd: c.k % 2 === 1, color: style.color });
          letters.push({ k: `${f.id}:aa${c.k}`, x: (x0 + x1) / 2, y: ya + s.aa / 2, ch: c.aa, fill: c.aa === "*" ? "#cf222e" : "#1f2328", cls: "seq-aa" });
        }
      }
    }

    join(g.features, "rect", "seq-feature", partRects, (d) => d.k)
      .attr("x", (d) => d.x0)
      .attr("width", (d) => Math.max(d.x1 - d.x0, 1))
      .attr("y", (d) => d.y)
      .attr("height", (d) => d.h)
      .attr("fill", (d) => d.color)
      .attr("fill-opacity", mode === "letters" ? 0.28 : 0.85)
      .attr("stroke", (d) => d.color); // datum.f is the feature (read by click/hover handlers)
    join(g.protein, "rect", "seq-feature seq-codon", cells, (d) => d.k)
      .attr("x", (d) => d.x0 + 0.5)
      .attr("width", (d) => Math.max(d.x1 - d.x0 - 1, 1))
      .attr("y", (d) => d.y + 1)
      .attr("height", (d) => d.h - 2)
      .attr("fill", (d) => d.color)
      .attr("fill-opacity", (d) => (d.odd ? 0.12 : 0.22));
    join(g.labels, "text", "seq-label", labels, (d) => d.k)
      .attr("x", (d) => d.x)
      .attr("y", (d) => d.y)
      .text((d) => d.text);
    join(g.letters, "text", "seq-letter", letters, (d) => d.k)
      .attr("class", (d) => `seq-letter ${d.cls}`)
      .attr("x", (d) => d.x)
      .attr("y", (d) => d.y)
      .attr("fill", (d) => d.fill)
      .text((d) => d.ch);

    // ---- TSS marks from enabled tracks, on the genome row of their strand:
    // the region (e.g. −50..−1) as a thin bar just outside the row, the +1 base outlined.
    const markShapes = [];
    for (const m of marks) {
      const plus = m.strand !== -1;
      const rowTop = plus ? yPlus : yMinus;
      if (m.region && m.region[1] >= from && m.region[0] <= to) {
        const x0 = x(Math.max(m.region[0], from) - 1);
        const x1 = x(Math.min(m.region[1], to));
        markShapes.push({ k: `r${m.position}${m.strand}`, cls: "seq-mark-region", x: x0, w: Math.max(x1 - x0, 1), y: plus ? yPlus - 4 : yMinus + s.genome + 1, h: 3, color: m.color });
      }
      if (m.position >= from && m.position <= to) {
        const [x0, x1] = cell(m.position);
        markShapes.push({ k: `p${m.position}${m.strand}`, cls: `seq-mark-tss${m.selected ? " is-selected" : ""}`, x: x0 - 1, w: x1 - x0 + 2, y: rowTop - 0.5, h: s.genome + 1, color: m.color });
      }
    }
    g.marks
      .selectAll("rect")
      .data(markShapes, (d) => d.k)
      .join("rect")
      .attr("class", (d) => d.cls)
      .attr("x", (d) => d.x)
      .attr("width", (d) => d.w)
      .attr("y", (d) => d.y)
      .attr("height", (d) => d.h)
      .style("fill", (d) => (d.cls === "seq-mark-region" ? d.color : "none"))
      .style("stroke", (d) => (d.cls === "seq-mark-region" ? "none" : d.color));

    // ---- Interval strips: one thin bar per visible interval, over its bases.
    const stripBars = [];
    let sy = yStrips + STRIP_PAD;
    for (const st of strips) {
      const c = st.packing.count;
      for (const f of st.features) {
        if (f.end < from || f.start > to) continue;
        const r = st.packing.rows.get(f.id) ?? 0;
        const row = f.strand === 1 ? c[1] - 1 - r : f.strand === -1 ? c[1] + c[0] + r : c[1] + r;
        const x0 = x(Math.max(f.start, from) - 1);
        const x1 = x(Math.min(f.end, to));
        const p = f.phases ?? [];
        stripBars.push({
          k: f.id, f, x: x0, w: Math.max(x1 - x0, 1), y: sy + row * STRIP_ROW, color: st.color,
          light: p.length === 1 && p[0] === "exp", outline: p.length === 1 && p[0] === "stat", selected: f.id === selectedId,
        });
      }
      sy += Math.max(stripRows(st), 1) * STRIP_ROW + STRIP_PAD;
    }
    g.strips
      .selectAll("rect")
      .data(stripBars, (d) => d.k)
      .join("rect")
      .attr("class", (d) => `seq-interval${d.selected ? " is-selected" : ""}`)
      .attr("x", (d) => d.x)
      .attr("width", (d) => d.w)
      .attr("y", (d) => d.y)
      .attr("height", STRIP_BAR)
      .style("fill", (d) => (d.outline ? "#ffffff" : d.color))
      .style("fill-opacity", (d) => (d.light ? 0.45 : 1))
      .style("stroke", (d) => (d.selected ? null : d.outline ? d.color : "none"));

    // ---- Selected feature: outline over its parts (and protein row).
    const sel = selectedId ? feats.find((f) => f.id === selectedId) : null;
    const outline = [];
    if (sel) {
      const r = prepared.seqRows.get(sel.id) ?? 0;
      const y = rowY(r) + s.label;
      const h = s.nt + (mode === "letters" && sel.type === "CDS" && sel.translation ? s.aa : 0);
      for (const [ps, pe] of sel.parts) {
        if (pe < from || ps > to) continue;
        outline.push({ k: ps, x0: Math.max(x(ps - 1), -4), x1: Math.min(x(pe), width + 4), y, h });
      }
    }
    join(g.selection, "rect", "seq-selected", outline, (d) => d.k)
      .attr("x", (d) => d.x0 - 1.5)
      .attr("width", (d) => d.x1 - d.x0 + 3)
      .attr("y", (d) => d.y - 1.5)
      .attr("height", (d) => d.h + 3);

    return { height, mode };
  }

  return { draw };
}
