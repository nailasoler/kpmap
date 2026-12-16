// Details panel (under the map) for the selected feature: summary, full
// qualifier table with links to NCBI for known identifiers (plain links,
// nothing is requested on load), and nucleotide / amino acid sequences with
// Copy and Download FASTA.

import { loadSequence } from "./data.js";
import { featureName, formatInt, repliconLabel } from "./format.js";
import { trackLinkText } from "./tooltip.js";
import { CHANCE_NOTE, conditionOf, fdrText, isLowConfidence, lowConfidenceReason, phaseText, replicateText, reportedRows, sourceNote, trackFeatureTitle } from "./track-format.js";
import {
  ambiguousCount, copyText, downloadText, fastaFileName, fastaHeader, featureSequence, toFasta, wrap,
} from "./sequence.js";

const NCBI = "https://www.ncbi.nlm.nih.gov";
const ACCESSION = /\b([A-Z]{2}_\d+(?:\.\d+)?)\b/g; // RefSeq-style accessions (WP_, YP_, NP_, NC_, NZ_...)
const XREF_LABELS = { refseq_locus_tag: "RefSeq locus_tag", refseq_protein_id: "RefSeq protein_id", refseq_match: "RefSeq match" };
let renderToken = 0;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function link(href, text) {
  const a = el("a", "ext-link", text);
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.title = `Open in a new tab: ${href}`;
  return a;
}

const proteinUrl = (id) => `${NCBI}/protein/${encodeURIComponent(id)}`;
const geneSearchUrl = (tag) => `${NCBI}/gene/?term=${encodeURIComponent(tag)}`;

/** Text with RefSeq-style accessions turned into NCBI links (for /inference etc.). */
function withAccessionLinks(text, kind = "protein") {
  const frag = document.createDocumentFragment();
  let last = 0;
  for (const m of text.matchAll(ACCESSION)) {
    frag.append(text.slice(last, m.index));
    const id = m[1];
    const isNucleotide = /^(NC|NZ|NG|NT|NW)_/.test(id);
    frag.append(link(isNucleotide ? `${NCBI}/nuccore/${id}` : kind === "protein" ? proteinUrl(id) : geneSearchUrl(id), id));
    last = m.index + id.length;
  }
  frag.append(text.slice(last));
  return frag;
}

/** One qualifier value as DOM, with links for identifiers NCBI knows. */
function qualifierValue(key, value, feature) {
  if (value === "") return el("span", "muted", "(present)");
  if (key === "protein_id" || key === "refseq_protein_id") {
    return /^[A-Z]{2}_\d+(\.\d+)?$/.test(value) ? link(proteinUrl(value), value) : document.createTextNode(value);
  }
  if (key === "refseq_locus_tag" || key === "old_locus_tag") return link(geneSearchUrl(value), value);
  if (key === "locus_tag" && !/^pgaptmp_/i.test(value)) return link(geneSearchUrl(value), value); // temporary tags are not in NCBI
  if (key === "db_xref") {
    const [db, id] = value.split(/:(.*)/s);
    if (db === "GeneID") return link(`${NCBI}/gene/${encodeURIComponent(id)}`, value);
    if (db === "taxon") return link(`${NCBI}/Taxonomy/Browser/wwwtax.cgi?id=${encodeURIComponent(id)}`, value);
    return document.createTextNode(value);
  }
  if (key === "inference" || key === "note") return withAccessionLinks(value);
  return document.createTextNode(value);
}

function summaryRow(dl, label, content) {
  if (content === null || content === undefined || content === "") return;
  dl.append(el("dt", null, label));
  const dd = el("dd");
  dd.append(typeof content === "string" ? document.createTextNode(content) : content);
  dl.append(dd);
}

function noProteinReason(feature) {
  if (feature.type !== "CDS") return `No protein sequence: ${feature.type} feature.`;
  if (feature.pseudo) {
    const note = feature.qualifiers?.note?.find((n) => /frameshift|incomplete|internal stop|missing/i.test(n));
    const why = note ? note.match(/frameshifted|incomplete|internal stop|missing[^;.]*/i)?.[0] : null;
    return `No protein sequence: pseudogene${why ? ` (${why})` : ""}; the annotation has no translation.`;
  }
  return "No protein sequence in the annotation.";
}

/** A sequence block: title, info, Copy, Download FASTA and the wrapped sequence. */
function sequenceBlock({ title, info, seq, header, filename, kind }) {
  const block = el("section", `seq-block is-${kind}`);
  const head = el("div", "seq-head");
  head.append(el("h3", "seq-title", title), el("span", "seq-info", info));
  const fasta = toFasta(header, seq);
  const status = el("span", "seq-status");
  status.setAttribute("aria-live", "polite");
  const copy = el("button", "tool-button is-text", "Copy");
  copy.type = "button";
  copy.addEventListener("click", async () => {
    const ok = await copyText(fasta);
    status.textContent = ok ? "Copied as FASTA" : "Copy failed: select the text below instead";
    setTimeout(() => (status.textContent = ""), 2500);
  });
  const download = el("button", "tool-button is-text", "Download FASTA");
  download.type = "button";
  download.addEventListener("click", () => downloadText(filename, fasta));
  head.append(copy, download, status);
  const pre = el("pre", "seq-text");
  pre.textContent = `${header}\n${wrap(seq)}`;
  pre.dataset.sequence = seq; // plain sequence, for tests and selection tools
  block.append(head, pre);
  return block;
}

/** Details for a track feature (TSS or region): study, derived links, reported columns, region sequence. */
/** "KPN_00005 5,354–5,710 (reported) · same stop, different start · current KPN_RS00025 5,332–5,710". */
function reportedVsCurrent(f, link) {
  const cols = f.track?.reported_gene ?? {};
  const r = f.reported ?? {};
  const id = cols.id ? r[cols.id] ?? "" : "";
  const gs = cols.start ? r[cols.start] : null;
  const ge = cols.end ? r[cols.end] : null;
  const parts = [];
  if (gs != null && ge != null) parts.push(`${id ? `${id} ` : ""}${formatInt(gs)}–${formatInt(ge)} (reported)`);
  parts.push(link.reported_gene_vs_annotation);
  const m = link.reported_gene_match;
  if (m) parts.push(`current ${m.locus_tag ?? m.id}${m.gene ? ` (${m.gene})` : ""} ${formatInt(m.start)}–${formatInt(m.end)}`);
  return parts.join(" · ");
}

function renderTrackDetails(container, f, { genome, dataset, onClear, onSelectGene }) {
  const token = ++renderToken;
  const replicon = genome.replicons.find((r) => r.id === f.replicon);
  const t = f.track;
  const d = f.derived ?? {};
  const strand = f.strand === 1 ? "+" : f.strand === -1 ? "−" : "·";

  const head = el("div", "details-head");
  head.append(el("h2", "details-title", f.position != null ? `TSS at ${formatInt(f.position)} (${strand})` : `${formatInt(f.start)}–${formatInt(f.end)} (${strand})`));
  head.append(el("span", "tip-badge is-track", t.label));
  if (d.links && Object.values(d.links).some((l) => l.leaderless)) head.append(el("span", "tip-badge is-flag", "leaderless"));
  const clear = el("button", "tool-button is-text details-clear", "Clear selection (Esc)");
  clear.type = "button";
  clear.addEventListener("click", onClear);
  head.append(clear);

  const dl = el("dl", "details-grid");
  const study = document.createDocumentFragment();
  study.append(`${t.study?.citation ?? t.short ?? t.study} `, link(`https://doi.org/${t.doi ?? t.study?.doi}`, `doi:${t.doi ?? t.study?.doi}`));
  summaryRow(dl, "Study", study);
  if (t.study?.method) summaryRow(dl, "Method", `${t.study.method}${t.study.condition ? ` · ${t.study.condition}` : ""}`);
  const loc = document.createDocumentFragment();
  loc.append(`${repliconLabel(replicon)} (`, link(`${NCBI}/nuccore/${encodeURIComponent(replicon.id)}`, replicon.id), `): ${f.position != null ? formatInt(f.position) : `${formatInt(f.start)}–${formatInt(f.end)}`} (${strand})`);
  summaryRow(dl, "Location", loc);
  if (f.score != null) summaryRow(dl, t.score_label ?? "Score", formatInt(f.score));
  if (d.region) summaryRow(dl, "Region", `${formatInt(d.region[0])}–${formatInt(d.region[1])} · ${t.region?.label ?? ""}`);
  const ann = dataset.annotation.id;
  const linkInfo = d.links?.[ann];
  if (linkInfo) {
    const frag = document.createDocumentFragment();
    frag.append(trackLinkText(linkInfo));
    if (linkInfo.gene && onSelectGene) {
      const go = el("button", "tool-button is-text details-goto", "Show gene");
      go.type = "button";
      go.addEventListener("click", () => onSelectGene(linkInfo.gene.id));
      frag.append(" ", go);
    }
    summaryRow(dl, `Current gene (${dataset.annotation.label ?? ann})`, frag);
    if (linkInfo.internal_to?.length) summaryRow(dl, "Inside", linkInfo.internal_to.join(", "));
    if (linkInfo.antisense_to?.length) summaryRow(dl, "Antisense to", linkInfo.antisense_to.join(", "));
    if (linkInfo.reported_gene_vs_annotation) summaryRow(dl, "Reported gene vs current", reportedVsCurrent(f, linkInfo));
  }
  if (d.reported_utr_rule) summaryRow(dl, "Reported 5′UTR", d.reported_utr_rule);
  if (d.sequence_check) summaryRow(dl, "Sequence check", d.sequence_check === "match" ? "the table's sequence equals the genome" : "MISMATCH with the genome");
  if (d.plus1_base) summaryRow(dl, "+1 base", d.plus1_base);

  const table = el("table", "qual-table");
  table.append(el("caption", null, `As reported (${t.short ?? t.label}${t.sheet ? `, ${t.sheet}` : ""})`));
  for (const key of t.header ?? Object.keys(f.reported ?? {})) {
    if (!key) continue;
    const value = f.reported?.[key];
    const tr = el("tr");
    tr.append(el("th", null, key), el("td", null, value === null || value === undefined ? "—" : String(value)));
    table.append(tr);
  }

  const seqs = el("div", "details-seqs");
  container.replaceChildren(head, dl, table, el("p", "muted rules-note", `Derived by the KpMap build, by coordinates only: ${t.derived_rules?.classes ?? ""}`), seqs);

  // Sequence of the region + the TSS (e.g. −50..+1), read on the TSS strand.
  if (d.region && f.position != null) {
    seqs.append(el("p", "muted", "Loading sequence…"));
    loadSequence(dataset, replicon.seq_file).then((repliconSeq) => {
      if (token !== renderToken) return;
      const lo = Math.min(d.region[0], f.position);
      const hi = Math.max(d.region[1], f.position);
      const seq = featureSequence(repliconSeq, [[lo, hi]], f.strand);
      const header = `>${f.id} TSS ${f.name ?? ""} ${t.label} [${replicon.id}:${lo}-${hi}(${f.strand === -1 ? "-" : "+"})]`.replace(/\s+/g, " ");
      seqs.replaceChildren(sequenceBlock({
        title: "Upstream region + TSS",
        info: `${formatInt(seq.length)} nt · ${t.region?.label ?? "region"} and the +1 base, on the TSS strand`,
        seq, header, filename: fastaFileName({ id: f.id }, "fna"), kind: "nt",
      }));
    });
  }
}

const MAX_LISTED = 12;

/** Buttons for a list of current genes (by id), at most MAX_LISTED. */
function geneButtons(ids, genome, onSelectGene) {
  const frag = document.createDocumentFragment();
  ids.slice(0, MAX_LISTED).forEach((id, i) => {
    const g = genome.features.find((x) => x.id === id);
    const b = el("button", "tool-button is-text details-goto", g ? featureName(g) : id);
    b.type = "button";
    b.title = g ? `${g.locus_tag ?? g.id}${g.product ? ` · ${g.product}` : ""}` : id;
    b.addEventListener("click", () => onSelectGene?.(id));
    if (i) frag.append(" ");
    frag.append(b);
  });
  if (ids.length > MAX_LISTED) frag.append(` … and ${ids.length - MAX_LISTED} more`);
  return frag;
}

/** Details for an interval-track feature (e.g. an RTS, a binding site, an sRNA). */
function renderIntervalDetails(container, f, { genome, dataset, onClear, onSelectGene, onSelectTrackFeature, findFeature }) {
  const token = ++renderToken;
  const replicon = genome.replicons.find((r) => r.id === f.replicon);
  const t = f.track;
  const d = f.derived ?? {};
  const strand = f.strand === 1 ? "+" : f.strand === -1 ? "−" : "·";

  const head = el("div", "details-head");
  head.append(el("h2", "details-title", trackFeatureTitle(f)));
  head.append(el("span", "tip-badge is-track", t.label));
  if (f.phases?.length) head.append(el("span", "tip-badge", phaseText(f)));
  if (d.fits_genome === false) head.append(el("span", "tip-badge is-flag", "does not fit exactly"));
  const reason = lowConfidenceReason(f);
  if (reason) {
    const badge = el("span", "tip-badge is-flag", reason);
    badge.title = CHANCE_NOTE;
    head.append(badge);
  }
  const clear = el("button", "tool-button is-text details-clear", "Clear selection (Esc)");
  clear.type = "button";
  clear.addEventListener("click", onClear);
  head.append(clear);

  const dl = el("dl", "details-grid");
  const st = t.study ?? {};
  const study = document.createDocumentFragment();
  study.append(`${st.citation ?? t.short ?? ""} `);
  const doi = st.doi ?? t.doi;
  if (doi) study.append(link(`https://doi.org/${doi}`, `doi:${doi}`));
  else if (st.url) study.append(link(st.url, st.accession ?? "source"));
  summaryRow(dl, "Study", study);
  if (sourceNote(t)) summaryRow(dl, "Status", sourceNote(t));
  if (st.method) summaryRow(dl, "Method", st.method);
  if (st.condition) summaryRow(dl, "Condition", st.condition);
  if (st.genome_reference) summaryRow(dl, "Reference used", st.genome_reference);
  if (st.peaks) {
    summaryRow(dl, "Peaks", `${st.peaks}${st.peak_caller ? ` · ${st.peak_caller}` : ""}`);
    if (st.peak_command) summaryRow(dl, "Peak caller command", st.peak_command);
    if (st.thresholds) {
      summaryRow(dl, "Thresholds", `fold ≥ ${st.thresholds.min_fold_both} and q ≤ ${st.thresholds.max_q_both} in both `
        + `replicates, summits within ${st.thresholds.max_summit_distance} bp`);
    }
    if (st.peak_method?.reads) summaryRow(dl, "Reads", st.peak_method.reads);
  }
  const loc = document.createDocumentFragment();
  loc.append(`${repliconLabel(replicon)} (`, link(`${NCBI}/nuccore/${encodeURIComponent(replicon.id)}`, replicon.id), `): ${formatInt(f.start)}–${formatInt(f.end)} (${strand})`);
  summaryRow(dl, "Location", loc);
  summaryRow(dl, "Length", `${formatInt(f.end - f.start + 1)} bp`);
  summaryRow(dl, "Phase", phaseText(f));
  if (d.summit != null) summaryRow(dl, "Summit", formatInt(d.summit));
  if (f.score != null) summaryRow(dl, t.score_label ?? "Score", String(f.score));
  if (d.replicates) {
    const table = el("table", "qual-table is-inline");
    const head2 = el("tr");
    head2.append(el("th", null, "replicate"), el("th", null, "summit"), el("th", null, "peak"), el("th", null, "fold"), el("th", null, "q"));
    table.append(head2);
    for (const r of d.replicates) {
      const tr = el("tr");
      tr.append(el("td", null, `${r.replicate} · ${r.sample}`), el("td", null, formatInt(r.summit)),
        el("td", null, `${formatInt(r.start)}–${formatInt(r.end)}`), el("td", null, String(r.fold)), el("td", null, String(r.q)));
      table.append(tr);
    }
    summaryRow(dl, "Replicate support", table);
    summaryRow(dl, "Summits apart", `${formatInt(d.summit_distance_between_replicates)} bp`);
  }
  const cond = conditionOf(f);
  if (cond) {
    const text = `${replicateText(cond)} · ${formatInt(cond.kept)} peaks kept of ${cond.peaks_per_replicate?.join(" and ")} `
      + `called per replicate · fold correlation ${cond.fold_correlation_between_replicates}`;
    summaryRow(dl, `Replicate agreement (${phaseText(f)})`,
      lowConfidenceReason(f) === "low replicate agreement"
        ? `${text} — below 0.3: the two replicates of this condition agree poorly, read these peaks with care`
        : text);
    const perm = cond.permutation;
    if (perm) {
      summaryRow(dl, "Chance pairing", `${fdrText(cond)}: shuffling one replicate's peaks ${perm.rounds} times `
        + `pairs ${perm.chance_kept_mean} peaks by chance (95% ${perm.chance_kept_95?.join("–")}) against `
        + `${formatInt(perm.observed_kept)} observed, at a ${perm.window} bp window. This measures chance `
        + "co-occurrence between the two replicates; it is not a test of whether the site is a real binding site.");
    }
    if (cond.sensitivity) {
      summaryRow(dl, "At other thresholds", Object.entries(cond.sensitivity).map(([k, v]) => `${k}: ${formatInt(v)}`).join(" · "));
    }
  }
  if (d.tss_s2?.length) summaryRow(dl, "TSSs (S2)", d.tss_s2.map(formatInt).join(", "));
  if (d.relative_position_check) summaryRow(dl, "Position check", d.relative_position_check === "match" ? "Start/End relative to the RTS give the genomic position" : d.relative_position_check);
  if (d.fits_genome !== undefined) {
    summaryRow(dl, "Genome check", `${d.fits_genome ? "fits" : "does not fit exactly"}: start codon ${d.start_codon}, ${d.stop_codon ? `stop ${d.stop_codon}` : "no stop at the end"}, ${d.length_check}`);
    summaryRow(dl, "Strand vs its RTS", d.strand_vs_rts);
  }
  if (d.pairs) summaryRow(dl, "Pairs in S5", String(d.pairs));
  if (d.rts_note) summaryRow(dl, "Note", d.rts_note);
  if (d.id_correction) summaryRow(dl, "Id correction", d.id_correction);

  const ann = dataset.annotation.id;
  const linkInfo = d.links?.[ann];
  if (linkInfo) {
    const label = dataset.annotation.label ?? ann;
    if (linkInfo.current_cds) {
      const [verdict, id] = linkInfo.current_cds;
      summaryRow(dl, `Current CDS (${label})`, id ? (() => { const fr = document.createDocumentFragment(); fr.append(`${verdict}: `, geneButtons([id], genome, onSelectGene)); return fr; })() : verdict);
    }
    if (linkInfo.overlapping) {
      summaryRow(dl, `Genes under the peak (${label})`, linkInfo.overlapping.length ? geneButtons(linkInfo.overlapping, genome, onSelectGene) : "none");
    }
    for (const [key, name] of [["downstream_plus", "+ strand"], ["downstream_minus", "− strand"]]) {
      const g = linkInfo[key];
      if (!g) continue;
      const frag = document.createDocumentFragment();
      frag.append(geneButtons([g.id], genome, onSelectGene), ` ${formatInt(g.distance)} bp downstream of the summit`);
      summaryRow(dl, `Nearest gene start, ${name} (${label})`, frag);
    }
    if (linkInfo.same_strand) summaryRow(dl, `Genes, same strand (${label})`, linkInfo.same_strand.length ? geneButtons(linkInfo.same_strand, genome, onSelectGene) : "none");
    if (linkInfo.opposite_strand) summaryRow(dl, `Genes, opposite strand (${label})`, linkInfo.opposite_strand.length ? geneButtons(linkInfo.opposite_strand, genome, onSelectGene) : "none");
  }
  if (f.related?.length) {
    const list = el("ul", "related-list");
    f.related.slice(0, 40).forEach((r) => {
      const li = el("li");
      const other = findFeature?.(r.id);
      const b = el("button", "tool-button is-text details-goto related-goto", other ? trackFeatureTitle(other) : r.id);
      b.type = "button";
      b.dataset.feature = r.id;
      b.addEventListener("click", () => onSelectTrackFeature?.(r.track, r.id));
      li.append(`${r.relation}: `, b);
      list.append(li);
    });
    if (f.related.length > 40) list.append(el("li", "muted", `… and ${f.related.length - 40} more`));
    summaryRow(dl, "Linked features", list);
  }

  const tables = el("div", "reported-tables");
  for (const r of (f.reported?.length ? reportedRows(f) : [])) {
    const table = el("table", "qual-table");
    const src = t.sources?.[r.source];
    table.append(el("caption", null, `As reported: ${r.title}${src?.label ? ` · ${src.label}` : ""}`));
    for (const [key, value] of r.pairs) {
      const tr = el("tr");
      tr.append(el("th", null, key), el("td", null, value === null || value === undefined ? "—" : String(value)));
      table.append(tr);
    }
    tables.append(table);
  }
  const rules = Object.entries(t.derived_rules ?? {}).map(([k, v]) => `${k}: ${v}`).join(" · ");
  const seqs = el("div", "details-seqs");
  container.replaceChildren(head, dl, tables, el("p", "muted rules-note", `Derived by the KpMap build: ${rules}`), seqs);

  if (f.end - f.start + 1 > 100000) {
    seqs.append(el("p", "muted", "Interval longer than 100 kb: use the replicon FASTA download."));
    return;
  }
  seqs.append(el("p", "muted", "Loading sequence…"));
  loadSequence(dataset, replicon.seq_file).then((repliconSeq) => {
    if (token !== renderToken) return;
    const seq = featureSequence(repliconSeq, [[f.start, f.end]], f.strand === -1 ? -1 : 1);
    const where = `[${replicon.id}:${f.start}-${f.end}(${f.strand === -1 ? "-" : "+"})]`;
    const blocks = [sequenceBlock({
      title: "Nucleotide sequence",
      info: `${formatInt(seq.length)} nt${f.strand === -1 ? " · reverse complement (− strand)" : ""}`,
      seq, header: `>${f.id} ${f.name ?? ""} ${t.label} ${where}`.replace(/\s+/g, " "), filename: fastaFileName({ id: f.id }, "fna"), kind: "nt",
    })];
    if (d.peptide) {
      blocks.push(sequenceBlock({
        title: "Peptide (translation of the interval)",
        info: `${formatInt(d.peptide.length)} aa · table 11, computed by KpMap`,
        seq: d.peptide, header: `>${f.id} ${f.name ?? ""} ${t.label} ${where}`.replace(/\s+/g, " "), filename: fastaFileName({ id: f.id }, "faa"), kind: "aa",
      }));
    }
    seqs.replaceChildren(...blocks);
  });
}

/**
 * Render the details panel.
 * @param {HTMLElement} container
 * @param {object|null} feature - a genome feature or a track feature (has .track)
 * @param {{genome: object, dataset: object, onClear: () => void, onSelectGene?: (id: string) => void}} ctx
 */
export function renderDetails(container, feature, ctx) {
  if (feature?.track?.type === "interval") return renderIntervalDetails(container, feature, ctx);
  if (feature?.track) return renderTrackDetails(container, feature, ctx);
  const { genome, dataset, onClear } = ctx;
  const token = ++renderToken;
  if (!feature) {
    container.replaceChildren(
      el("p", "details-placeholder", "Select a gene (click it on the map or search) to see its annotation and sequences."),
    );
    return;
  }
  const replicon = genome.replicons.find((r) => r.id === feature.replicon);
  const q = feature.qualifiers ?? {};
  const strand = feature.strand === 1 ? "+" : "−";

  // ---- Header
  const head = el("div", "details-head");
  head.append(el("h2", "details-title", featureName(feature)));
  if (feature.gene && feature.locus_tag) head.append(el("span", "details-tag", feature.locus_tag));
  for (const flag of [feature.type, feature.pseudo ? "pseudogene" : null, feature.partial ? "partial" : null].filter(Boolean)) {
    head.append(el("span", `tip-badge${flag === feature.type ? "" : " is-flag"}`, flag));
  }
  const clear = el("button", "tool-button is-text details-clear", "Clear selection (Esc)");
  clear.type = "button";
  clear.addEventListener("click", onClear);
  head.append(clear);

  // ---- Summary
  const dl = el("dl", "details-grid");
  summaryRow(dl, "Product", feature.product ?? q.note?.[0]);
  const loc = document.createDocumentFragment();
  loc.append(
    `${repliconLabel(replicon)} (`,
    link(`${NCBI}/nuccore/${encodeURIComponent(replicon.id)}`, replicon.id),
    `): ${formatInt(feature.start)}–${formatInt(feature.end)} (${strand})`,
  );
  summaryRow(dl, "Location", loc);
  if (feature.parts.length > 1) {
    summaryRow(dl, "Parts", feature.parts.map(([a, b]) => `${formatInt(a)}–${formatInt(b)}`).join(", ") + " (biological order)");
  }
  const bp = feature.end - feature.start + 1;
  summaryRow(dl, "Length", `${formatInt(bp)} bp${feature.translation ? ` · ${formatInt(feature.translation.length)} aa` : ""}`);
  // RefSeq cross-reference: ids with how the link was made, side by side.
  if (q.refseq_locus_tag || q.refseq_protein_id) {
    const xr = document.createDocumentFragment();
    const ids = [...(q.refseq_locus_tag ?? []).map((t) => link(geneSearchUrl(t), t)), ...(q.refseq_protein_id ?? []).map((p) => link(proteinUrl(p), p))];
    ids.forEach((node, i) => xr.append(...(i ? [" · ", node] : [node])));
    if (q.refseq_match) xr.append(el("span", "xref-match", ` — match: ${q.refseq_match.join(", ")}`));
    summaryRow(dl, "RefSeq link", xr);
  }

  // ---- Qualifier table (every qualifier; translation is in the sequences below)
  const table = el("table", "qual-table");
  const caption = el("caption", null, "All qualifiers");
  table.append(caption);
  for (const [key, values] of Object.entries(q)) {
    if (key === "translation") continue;
    const tr = el("tr");
    const th = el("th", null, XREF_LABELS[key] ?? key);
    if (XREF_LABELS[key]) th.title = "Added by the KpMap build (cross-reference), not in the GBFF";
    const td = el("td");
    values.forEach((v, i) => {
      if (i) td.append(el("br"));
      td.append(qualifierValue(key, v, feature));
      if (key === "refseq_protein_id" && q.refseq_match) td.append(el("span", "xref-match", ` (${q.refseq_match[0]})`));
    });
    tr.append(th, td);
    table.append(tr);
  }

  // ---- Sequences (nucleotide loaded from the shared .seq file)
  const seqs = el("div", "details-seqs");
  seqs.append(el("p", "muted", "Loading sequence…"));

  container.replaceChildren(head, dl, table, seqs);

  loadSequence(dataset, replicon.seq_file)
    .then((repliconSeq) => {
      if (token !== renderToken) return; // another feature was selected meanwhile
      const nt = featureSequence(repliconSeq, feature.parts, feature.strand);
      const header = fastaHeader(feature, replicon);
      const amb = ambiguousCount(nt);
      const blocks = [
        sequenceBlock({
          title: "Nucleotide sequence",
          info: `${formatInt(nt.length)} bp${feature.strand === -1 ? " · reverse complement (− strand)" : ""}${amb ? ` · ${amb} ambiguous base${amb > 1 ? "s" : ""} (N or IUPAC)` : ""}`,
          seq: nt,
          header,
          filename: fastaFileName(feature, "fna"),
          kind: "nt",
        }),
      ];
      if (feature.translation) {
        blocks.push(
          sequenceBlock({
            title: "Amino acid sequence",
            info: `${formatInt(feature.translation.length)} aa · from the annotation's /translation`,
            seq: feature.translation,
            header,
            filename: fastaFileName(feature, "faa"),
            kind: "aa",
          }),
        );
      } else {
        blocks.push(el("p", "seq-note", noProteinReason(feature)));
      }
      seqs.replaceChildren(...blocks);
    })
    .catch((err) => {
      console.error(err);
      if (token === renderToken) seqs.replaceChildren(el("p", "seq-note is-error", "The sequence could not be loaded."));
    });
}
