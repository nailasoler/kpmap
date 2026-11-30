// Genome info box: fixed summary of the loaded assembly, shown above the
// genome view. Content comes from data/<genome_id>/metadata.json, which is
// built from the NCBI Datasets reports (scripts/ncbi_metadata.py).
// Fields missing from the metadata are simply not shown.

import { loadMetadata } from "./data.js";
import { capitalize, formatInt, formatLength, formatPercent } from "./format.js";

// Rank words that stay upright inside an italic organism name.
const UPRIGHT_WORDS = new Set(["subsp.", "var.", "pv.", "bv.", "sv.", "serovar", "strain", "str."]);

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) {
    if (child == null) continue;
    node.append(child instanceof Node ? child : document.createTextNode(child));
  }
  return node;
}

/** "Klebsiella pneumoniae subsp. pneumoniae HS11286" -> italic taxon, upright rank and strain. */
function organismName(organism, strain) {
  let taxon = organism;
  let suffix = "";
  if (strain && organism.endsWith(` ${strain}`)) {
    taxon = organism.slice(0, -strain.length - 1);
    suffix = strain;
  }
  const nodes = [];
  taxon.split(" ").forEach((word, i) => {
    if (i > 0) nodes.push(" ");
    nodes.push(UPRIGHT_WORDS.has(word) ? word : el("em", { text: word }));
  });
  if (suffix) nodes.push(" ", el("span", { class: "info-strain", text: suffix }));
  return nodes;
}

/** One term/value pair; skipped when the value is missing. */
function item(term, value, title, wide = false) {
  if (value == null || value === "") return null;
  const dd = el("dd", title ? { title } : {}, value);
  return el("div", { class: wide ? "info-item is-wide" : "info-item" }, [el("dt", { text: term }), dd]);
}

function join(parts, sep = " · ") {
  return parts.filter((p) => p != null && p !== "").join(sep) || null;
}

function render(box, meta) {
  const { assembly = {}, stats = {}, annotation = {}, checkm = {} } = meta;

  const badges = [assembly.refseq_category, assembly.level]
    .filter(Boolean)
    .map((label) => el("span", { class: "badge", text: capitalize(label) }));

  const header = el("div", { class: "info-header" }, [
    el("h2", { class: "info-title" }, organismName(meta.organism ?? meta.accession, meta.strain)),
    ...badges,
    meta.ncbi_url
      ? el("a", { class: "info-link", href: meta.ncbi_url, target: "_blank", rel: "noopener noreferrer", text: "NCBI ↗" })
      : null,
  ]);

  const genes =
    annotation.genes_total != null
      ? `${formatInt(annotation.genes_total)}` +
        (annotation.genes_protein_coding != null
          ? ` (${formatInt(annotation.genes_protein_coding)} protein-coding` +
            (annotation.genes_non_coding != null ? `, ${formatInt(annotation.genes_non_coding)} non-coding)` : ")")
          : "")
      : null;

  const checkmText =
    checkm.completeness != null
      ? join([`${formatPercent(checkm.completeness)} complete`,
              checkm.contamination != null ? `${formatPercent(checkm.contamination)} contamination` : null], ", ")
      : null;

  const items = el("dl", { class: "info-grid" }, [
    item("Assembly", join([meta.accession, assembly.name], " · ")),
    item("GenBank", meta.paired_accession),
    item("Size", stats.total_length != null ? formatLength(stats.total_length) : null,
         stats.total_length != null ? `${formatInt(stats.total_length)} bp` : null),
    item("GC", stats.gc_percent != null ? formatPercent(stats.gc_percent) : null),
    item("Genes", genes, null, true),
    item("Annotation", join([annotation.provider, annotation.release_date])),
    item("Released", assembly.release_date),
    item("BioProject", assembly.bioproject),
    item("BioSample", assembly.biosample),
    item("CheckM", checkmText, checkm.marker_set ? join([`Marker set: ${checkm.marker_set}`, checkm.version]) : null, true),
    item("Submitter", assembly.submitter, null, true),
  ]);

  const replicons = (meta.replicons ?? []).map((r) =>
    el("li", { class: `replicon-chip is-${r.type ?? "other"}`, title: join([r.id, r.genbank_accession, r.length != null ? `${formatInt(r.length)} bp` : null]) }, [
      el("span", { class: "replicon-name", text: r.name ?? r.id }),
      el("span", { class: "replicon-meta", text: join([r.length != null ? formatLength(r.length) : null,
                                                        r.gc_percent != null ? `${formatPercent(r.gc_percent)} GC` : null]) }),
    ]),
  );

  const repliconRow = replicons.length
    ? el("div", { class: "info-replicons" }, [
        el("span", { class: "info-replicons-label", text: `Replicons (${replicons.length})` }),
        el("ul", { class: "replicon-list" }, replicons),
      ])
    : null;

  box.replaceChildren(...[header, items, repliconRow].filter(Boolean));
  box.setAttribute("aria-busy", "false");
}

/**
 * Render the info box for a genome into `box`.
 * @param {HTMLElement} box
 * @param {string} genomeId
 */
export async function renderInfoBox(box, genomeId) {
  box.setAttribute("aria-busy", "true");
  box.replaceChildren(el("p", { class: "info-status", text: "Loading genome information…" }));
  try {
    render(box, await loadMetadata(genomeId));
  } catch (err) {
    console.error(err);
    box.setAttribute("aria-busy", "false");
    box.replaceChildren(el("p", { class: "info-status is-error", text: `Genome information for ${genomeId} could not be loaded.` }));
  }
}
