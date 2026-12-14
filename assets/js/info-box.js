// Genome info box: fixed summary of the loaded assembly, shown above the
// genome view, for the selected dataset (assembly + annotation). Content comes
// from data/<accession>/metadata.json, built by scripts/ncbi_metadata.py from
// the NCBI Datasets reports plus one "annotations" entry per annotation
// (provenance, counts computed from its genome.json, RefSeq cross-reference).
// Gene and feature counts come from the selected annotation; the NCBI
// report's own counts are only a fallback.
// Fields missing from the metadata are simply not shown.

import { loadMetadata } from "./data.js";
import { capitalize, formatInt, formatLength, formatPercent, labelReplicons, repliconLabel } from "./format.js";

const REPLICON_CHIPS_SHOWN = 12; // longer lists (draft assemblies) are collapsed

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
  } else if (strain && strain.includes(";")) {
    // Several strain names (e.g. "ATCC 700721; MGH 78578"): use the one ending the organism name.
    const names = strain.split(/;\s*/);
    const own = names.find((n) => organism.endsWith(` ${n}`));
    if (own) {
      taxon = organism.slice(0, -own.length - 1);
      suffix = own;
    }
  } else if (strain && !organism.includes(strain)) {
    suffix = strain; // e.g. NCBI organism "Klebsiella pneumoniae" + strain "ATCC 10031"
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

function render(box, meta, annotationId) {
  const { assembly = {}, stats = {}, annotation = {}, checkm = {} } = meta;
  const build = (meta.annotations ?? []).find((a) => a.id === annotationId) ?? null;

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

  const counts = build?.counts;
  const genes = counts
    ? `${formatInt(counts.genes_total)} (` +
      [
        `${formatInt(counts.genes_protein_coding)} protein-coding`,
        `${formatInt(counts.genes_rna)} RNA`,
        counts.pseudogenes ? `${formatInt(counts.pseudogenes)} pseudogenes` : null,
      ]
        .filter(Boolean)
        .join(", ") +
      ")"
    : annotation.genes_total != null
      ? `${formatInt(annotation.genes_total)}` +
        (annotation.genes_protein_coding != null
          ? ` (${formatInt(annotation.genes_protein_coding)} protein-coding` +
            (annotation.genes_non_coding != null ? `, ${formatInt(annotation.genes_non_coding)} non-coding)` : ")")
          : "")
      : null;

  const features = counts
    ? `${formatInt(counts.features_total)} · ${formatInt(counts.features_with_gene_symbol)} with a gene symbol`
    : null;
  const featuresTitle = counts
    ? Object.entries(counts.features_by_type)
        .map(([type, n]) => `${type}: ${formatInt(n)}`)
        .join("\n")
    : null;

  // Annotation actually used by the build (e.g. a reannotation), else the NCBI one.
  const tool = build?.tool && build.tool !== build.label ? join([build.tool, build.version], " ") : build?.version;
  const annotationText = build?.label
    ? join([build.label, tool, build.date], " · ") + (build.based_on ? ` (based on ${build.based_on})` : "")
    : join([annotation.provider, annotation.release_date]);

  const xref = build?.crossref;
  const xrefText = xref
    ? `${formatInt(xref.matched)} of ${formatInt(xref.gene_like_features)} genes linked to ${xref.source_annotation} ` +
      `(${formatInt(xref["identical coordinates"])} identical coordinates, ${formatInt(xref["same strand and stop codon"])} same stop codon)`
    : null;
  const annotationTitle = build?.provenance ? `Provenance: ${build.provenance}` : annotation.name ?? null;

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
    assembly.level && assembly.level !== "Complete Genome"
      ? item(
          "Pieces",
          join([
            meta.replicons?.length ? `${formatInt(meta.replicons.length)} scaffolds` : null,
            stats.number_of_contigs != null ? `${formatInt(stats.number_of_contigs)} contigs` : null,
            stats.contig_n50 != null ? `contig N50 ${formatLength(stats.contig_n50)}` : null,
          ]),
          "Draft assembly: replicons are unplaced scaffolds, not complete molecules",
          true,
        )
      : null,
    item("Genes", genes, counts ? "Counted from the KpMap build" : "From the NCBI assembly report", true),
    item("Features", features, featuresTitle, true),
    item("Annotation", annotationText, annotationTitle, true),
    item("Cross-ref", xrefText, xref ? `Searchable qualifiers: ${xref.qualifiers.join(", ")}` : null, true),
    meta.strain && meta.strain.includes(";") ? item("Strain", meta.strain, "Strain names in the NCBI assembly report") : null,
    meta.tracks?.length
      ? item(
          "Tracks",
          tracksSummary(meta.tracks),
          meta.tracks.map((t) => `${t.label} · ${formatInt(t.count)}: doi ${t.doi}`).join("\n"),
          true,
        )
      : null,
    item("Released", assembly.release_date),
    item("BioProject", assembly.bioproject),
    item("BioSample", assembly.biosample),
    item("CheckM", checkmText, checkm.marker_set ? join([`Marker set: ${checkm.marker_set}`, checkm.version]) : null, true),
    item("Submitter", assembly.submitter, null, true),
  ]);

  const replicons = labelReplicons((meta.replicons ?? []).map((r) => ({ ...r }))).map((r) =>
    el("li", { class: `replicon-chip is-${r.type ?? "other"}`, title: join([r.id, r.genbank_accession, r.length != null ? `${formatInt(r.length)} bp` : null]) }, [
      el("span", { class: "replicon-name", text: repliconLabel(r) }),
      el("span", { class: "replicon-meta", text: join([r.length != null ? formatLength(r.length) : null,
                                                        r.gc_percent != null ? `${formatPercent(r.gc_percent)} GC` : null]) }),
    ]),
  );

  let repliconRow = null;
  if (replicons.length && replicons.length <= REPLICON_CHIPS_SHOWN) {
    repliconRow = el("div", { class: "info-replicons" }, [
      el("span", { class: "info-replicons-label", text: `Replicons (${replicons.length})` }),
      el("ul", { class: "replicon-list" }, replicons),
    ]);
  } else if (replicons.length) {
    const lengths = (meta.replicons ?? []).map((r) => r.length ?? 0).sort((a, b) => b - a);
    const details = el("details", { class: "info-replicons-more" }, [
      el("summary", {
        text: `Replicons (${replicons.length}) · largest ${formatLength(lengths[0])}, smallest ${formatLength(lengths[lengths.length - 1])} · show all`,
      }),
      el("ul", { class: "replicon-list" }, replicons),
    ]);
    repliconRow = el("div", { class: "info-replicons" }, [details]);
  }

  box.replaceChildren(...[header, items, repliconRow].filter(Boolean));
  box.setAttribute("aria-busy", "false");
}

/**
 * Render the info box for a catalog dataset into `box`.
 * @param {HTMLElement} box
 * @param {object} dataset - catalog entry
 */
export async function renderInfoBox(box, dataset) {
  box.setAttribute("aria-busy", "true");
  box.replaceChildren(el("p", { class: "info-status", text: "Loading genome information…" }));
  try {
    const meta = await loadMetadata(dataset);
    if (box.dataset.dataset && box.dataset.dataset !== dataset.id) return; // a newer dataset was selected
    render(box, meta, dataset.annotation.id);
  } catch (err) {
    console.error(err);
    box.setAttribute("aria-busy", "false");
    box.replaceChildren(el("p", { class: "info-status is-error", text: `Genome information for ${dataset.accession} could not be loaded.` }));
  }
}

/** "Kim 2012: TSS (Kim 2012) · 3,143; Seo 2012: 7 tracks" (one entry per source). */
function tracksSummary(tracks) {
  const by = new Map();
  for (const t of tracks) {
    if (!by.has(t.study)) by.set(t.study, []);
    by.get(t.study).push(t);
  }
  return [...by.values()]
    .map((ts) => `${ts[0].short ?? ts[0].study}: ${ts.length === 1 ? `${ts[0].label} · ${formatInt(ts[0].count)}` : `${ts.length} tracks`}`)
    .join("; ");
}
