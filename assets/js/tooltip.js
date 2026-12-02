// Hover tooltip for map features: everything in the annotation except the
// translation, long values truncated. One shared element, position: fixed,
// pointer-events: none (it never blocks dragging), kept inside the viewport.

import { featureName, formatInt, repliconLabel } from "./format.js";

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

/** Tooltip content for one feature (DOM node). */
export function tooltipContent(feature, replicon) {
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
    hover(feature, replicon, x, y) {
      last = { x, y };
      if (feature.id === currentId) {
        if (!el.hidden) place();
        return;
      }
      currentId = feature.id;
      clearTimeout(timer);
      const wasVisible = !el.hidden;
      const show = () => {
        el.replaceChildren(tooltipContent(feature, replicon));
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
