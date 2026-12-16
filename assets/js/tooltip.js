// Hover tooltip for map features: everything in the annotation except the
// translation, long values truncated. One shared element, position: fixed,
// pointer-events: none (it never blocks dragging), kept inside the viewport.

import { featureName, formatInt, repliconLabel } from "./format.js";
import { CHANCE_NOTE, conditionOf, fdrText, lowConfidenceReason, intervalText, isEmptyCell, isLowConfidence, phaseText, replicateText, reportedRows, sourceNote, trackFeatureTitle } from "./track-format.js";

const SHOW_DELAY_MS = 250;
const MAX_VALUE = 140; // characters per value before truncation
const OFFSET = 14; // px from the pointer
const SHOWN_SEPARATELY = new Set(["gene", "locus_tag", "product", "translation"]);
const XREF_PREFIX = "refseq_";

function truncate(text) {
  const t = String(text);
  return t.length > MAX_VALUE ? `${t.slice(0, MAX_VALUE - 1)}…` : t;
}

function row(table, key, value, className) {
  if (value === null || value === undefined || value === "") return;
  const tr = document.createElement("tr");
  if (className) tr.className = className;
  const th = document.createElement("th");
  th.textContent = key;
  const td = document.createElement("td");
  td.textContent = truncate(value);
  tr.append(th, td);
  table.append(tr);
}

/** One line describing a TSS's link to the current annotation. */
export function trackLinkText(link) {
  if (!link) return null;
  const g = link.gene;
  const name = g ? (g.gene ? `${g.gene} (${g.locus_tag})` : g.locus_tag || g.id) : null;
  const utr = link.utr_length != null ? `, 5′UTR ${formatInt(link.utr_length)} nt${link.leaderless ? " (leaderless)" : ""}` : "";
  return `${link.classes.join(" + ")}${name ? ` → ${name}` : ""}${utr}`;
}

/** Tooltip content for an interval-track feature (e.g. an RTS or a binding site). */
function intervalTooltipContent(f, replicon, annotationId) {
  const box = document.createElement("div");
  const head = document.createElement("div");
  head.className = "tip-head";
  const name = document.createElement("strong");
  name.textContent = trackFeatureTitle(f);
  const badge = document.createElement("span");
  badge.className = "tip-badge is-track";
  badge.textContent = f.track.label;
  head.append(name, badge);
  const reason = lowConfidenceReason(f);
  if (reason) {
    const low = document.createElement("span");
    low.className = "tip-badge is-flag";
    low.textContent = reason;
    low.title = CHANCE_NOTE;
    head.append(low);
  }
  box.append(head);
  const table = document.createElement("table");
  table.className = "tip-table";
  const d = f.derived ?? {};
  const cond = conditionOf(f);
  row(table, "replicon", replicon ? `${repliconLabel(replicon)} (${replicon.id})` : f.replicon);
  if (d.summit != null) row(table, "summit", formatInt(d.summit));
  row(table, "location", `${intervalText(f)} · ${formatInt(f.end - f.start + 1)} bp`);
  row(table, "phase", phaseText(f));
  if (d.replicates) {
    row(table, "replicates", d.replicates.map((r) => `${r.sample} fold ${r.fold}, q ${r.q}`).join(" · "));
    row(table, "summits apart", `${formatInt(d.summit_distance_between_replicates)} bp`);
  }
  if (cond) {
    row(table, "replicate agreement", `${replicateText(cond)} (coverage, ${f.track.label.split(" ")[0]} ${phaseText(f)})`,
      isLowConfidence(f) ? "is-flag" : null);
    row(table, "chance pairing", fdrText(cond) && `${fdrText(cond)} (${cond.permutation.chance_kept_mean} of `
      + `${formatInt(cond.kept)} peaks pair by chance, ${cond.permutation.rounds} shuffles) — `
      + "chance agreement between replicates, not a test of the site itself",
      cond.permutation?.empirical_fdr >= 0.1 ? "is-flag" : null);
  }
  if (d.called_by) row(table, "peaks", `called by ${d.called_by}`);
  if (sourceNote(f.track)) row(table, "source", sourceNote(f.track));
  if (f.score != null) row(table, f.track.score_label ?? "score", String(f.score));
  const link = d.links?.[annotationId] ?? Object.values(d.links ?? {})[0];
  if (link) {
    const n = link.same_strand?.length ?? 0;
    const o = link.opposite_strand?.length ?? 0;
    row(table, "current genes", `${n} on the same strand, ${o} on the opposite strand`, "is-xref");
    if (link.current_cds) row(table, "current CDS", link.current_cds[1] ? `${link.current_cds[0]} (${link.current_cds[1]})` : link.current_cds[0], "is-xref");
  }
  if (d.tss_s2?.length) row(table, "TSSs (S2)", d.tss_s2.map(formatInt).join(", "));
  if (d.fits_genome !== undefined) row(table, "genome check", d.fits_genome ? `fits (start ${d.start_codon}, stop ${d.stop_codon})` : `does not fit exactly (${d.length_check})`);
  if (f.related?.length) {
    const counts = new Map();
    for (const r of f.related) counts.set(r.relation, (counts.get(r.relation) ?? 0) + 1);
    row(table, "linked", [...counts].map(([k, v]) => (v > 1 ? `${v} × ${k}` : k)).join(" · "));
  }
  for (const r of reportedRows(f).slice(0, 3)) {
    for (const [key, value] of r.pairs) {
      if (isEmptyCell(value)) continue;
      row(table, `${r.source} ${key}`, value);
    }
  }
  if (f.reported.length > 3) row(table, "…", `${f.reported.length - 3} more source rows in the details panel`);
  box.append(table);
  return box;
}

/** Tooltip content for a track feature (TSS or region). */
function trackTooltipContent(f, replicon, annotationId) {
  if (f.track.type === "interval") return intervalTooltipContent(f, replicon, annotationId);
  const box = document.createElement("div");
  const head = document.createElement("div");
  head.className = "tip-head";
  const name = document.createElement("strong");
  const strand = f.strand === 1 ? "+" : f.strand === -1 ? "−" : "";
  name.textContent = f.position != null ? `TSS ${formatInt(f.position)} (${strand})` : `${formatInt(f.start)}–${formatInt(f.end)} (${strand || "·"})`;
  const badge = document.createElement("span");
  badge.className = "tip-badge is-track";
  badge.textContent = f.track.label;
  head.append(name, badge);
  box.append(head);
  const table = document.createElement("table");
  table.className = "tip-table";
  const d = f.derived ?? {};
  const link = d.links?.[annotationId] ?? Object.values(d.links ?? {})[0];
  row(table, "replicon", replicon ? `${repliconLabel(replicon)} (${replicon.id})` : f.replicon);
  if (f.score != null) row(table, f.track.score_label ?? "score", formatInt(f.score));
  if (d.region) row(table, "region", `${formatInt(d.region[0])}–${formatInt(d.region[1])} (${f.track.region?.label ?? "upstream"})`);
  row(table, "current gene", trackLinkText(link), "is-xref");
  if (link?.reported_gene_vs_annotation) row(table, "reported gene", link.reported_gene_vs_annotation);
  if (d.sequence_check) row(table, "sequence check", d.sequence_check === "match" ? "table sequence = genome" : "MISMATCH with genome");
  for (const [key, value] of Object.entries(f.reported ?? {})) {
    if (value === null || value === "") continue;
    row(table, key, value);
  }
  box.append(table);
  return box;
}

/** Tooltip content for one feature (DOM node). */
export function tooltipContent(feature, replicon, annotationId) {
  if (feature.track) return trackTooltipContent(feature, replicon, annotationId);
  const q = feature.qualifiers ?? {};
  const box = document.createElement("div");

  const head = document.createElement("div");
  head.className = "tip-head";
  const name = document.createElement("strong");
  name.textContent = featureName(feature);
  head.append(name);
  const flags = [feature.type, feature.pseudo ? "pseudogene" : null, feature.partial ? "partial" : null].filter(Boolean);
  for (const flag of flags) {
    const badge = document.createElement("span");
    badge.className = `tip-badge${flag === "pseudogene" || flag === "partial" ? " is-flag" : ""}`;
    badge.textContent = flag;
    head.append(badge);
  }
  box.append(head);

  const table = document.createElement("table");
  table.className = "tip-table";
  const strand = feature.strand === 1 ? "+" : "−";
  const bp = feature.end - feature.start + 1;
  row(table, "gene", feature.gene);
  row(table, "locus_tag", feature.locus_tag);
  row(table, "product", feature.product);
  row(table, "replicon", replicon ? `${repliconLabel(replicon)} (${replicon.id})` : feature.replicon);
  row(table, "start", formatInt(feature.start));
  row(table, "end", formatInt(feature.end));
  row(table, "strand", strand);
  row(table, "length", `${formatInt(bp)} bp${feature.type === "CDS" && feature.translation ? ` · ${formatInt(feature.translation.length)} aa` : ""}`);
  if (feature.parts?.length > 1) {
    row(table, "parts", feature.parts.map(([a, b]) => `${formatInt(a)}–${formatInt(b)}`).join(", "));
  }

  // RefSeq cross-reference (KpMap-derived), shown together.
  const xref = [q.refseq_locus_tag?.join(", "), q.refseq_protein_id?.join(", ")].filter(Boolean).join(" · ");
  if (xref) row(table, "RefSeq", `${xref}${q.refseq_match ? ` (${q.refseq_match[0]})` : ""}`, "is-xref");

  for (const [key, values] of Object.entries(q)) {
    if (SHOWN_SEPARATELY.has(key) || key.startsWith(XREF_PREFIX)) continue;
    row(table, key, values.map((v) => (v === "" ? "(present)" : v)).join(" · "));
  }
  box.append(table);
  return box;
}

/** Shared tooltip controller. */
export function createTooltip() {
  let el = document.querySelector(".kp-tooltip");
  if (!el) {
    el = document.createElement("div");
    el.className = "kp-tooltip";
    el.setAttribute("role", "tooltip");
    el.hidden = true;
    document.body.append(el);
  }
  let timer = 0;
  let currentId = null;
  let last = { x: 0, y: 0 };

  function place() {
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const r = el.getBoundingClientRect();
    let left = last.x + OFFSET;
    let top = last.y + OFFSET;
    if (left + r.width > vw - 8) left = Math.max(8, last.x - OFFSET - r.width);
    if (top + r.height > vh - 8) top = Math.max(8, last.y - OFFSET - r.height);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }

  return {
    /** Pointer over a feature: show after a short delay (or update if already shown). */
    hover(feature, replicon, x, y, annotationId) {
      last = { x, y };
      if (feature.id === currentId) {
        if (!el.hidden) place();
        return;
      }
      currentId = feature.id;
      clearTimeout(timer);
      const wasVisible = !el.hidden;
      const show = () => {
        el.replaceChildren(tooltipContent(feature, replicon, annotationId));
        el.hidden = false;
        place();
      };
      if (wasVisible) show();
      else timer = setTimeout(show, SHOW_DELAY_MS);
    },
    move(x, y) {
      last = { x, y };
      if (!el.hidden) place();
    },
    hide() {
      clearTimeout(timer);
      currentId = null;
      el.hidden = true;
    },
  };
}
