// Tracks panel (above the legend): the tracks of the current dataset grouped
// by source ("Kim et al. 2012", "Seo et al. 2012"), each group with a short
// citation and a DOI link, one checkbox per track with a one-line legend of how
// it is drawn. Hidden when the dataset has no tracks.

import { formatInt } from "./format.js";
import { fdrText, replicateText, sourceNote } from "./track-format.js";

const PHASES = "solid: both phases · light: exponential only · outline: stationary only";

function describe(t) {
  if (t.type === "tss") {
    const region = t.region ? `, faint bar over ${t.region.label ?? `${t.region.from}..${t.region.to}`}` : "";
    return `bent arrow at +1 pointing in the transcription direction (+ strand above, − below); height ∝ log(${t.score_label ?? "score"})${region}`;
  }
  if (t.kind === "peak") {
    return "bars: peak intervals with a tick at the summit; height ∝ fold enrichment";
  }
  if (t.type === "interval") {
    const what = {
      rts: "transcript segments",
      srna: "Rfam hits",
      porf: "putative ORFs",
      antisense: "antisense RTSs",
      binding: "ChIP-chip sites",
    }[t.kind] ?? "intervals";
    return `bars: ${what}`;
  }
  return "bars over each region (+ strand above, − below)";
}

function link(href, text, title) {
  const a = document.createElement("a");
  a.className = "ext-link track-doi";
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.textContent = text;
  if (title) a.title = title;
  return a;
}

/**
 * @param {HTMLElement} container
 * @param {{meta: object, color: string}[]} tracks - tracks of the dataset (meta from the catalog, then the loaded track)
 * @param {Set<string>} enabled
 * @param {(id: string, on: boolean) => void} onToggle
 */
export function renderTracksPanel(container, tracks, enabled, onToggle) {
  container.replaceChildren();
  container.hidden = !tracks.length;
  if (!tracks.length) return;
  const title = document.createElement("span");
  title.className = "tracks-title";
  title.textContent = "Tracks";
  container.append(title);

  const groups = new Map();
  for (const t of tracks) {
    const key = t.meta.study?.id ?? t.meta.study;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  for (const [, members] of groups) {
    const m = members[0].meta;
    const group = document.createElement("div");
    group.className = "track-group";
    const head = document.createElement("div");
    head.className = "track-group-head";
    const name = document.createElement("span");
    name.className = "track-group-name";
    name.textContent = m.study_label ?? m.short ?? String(m.study);
    head.append(name);
    if (m.study_citation) {
      const cite = document.createElement("span");
      cite.className = "track-group-cite";
      cite.textContent = m.study_citation;
      head.append(cite);
    }
    if (m.doi) head.append(link(`https://doi.org/${m.doi}`, "doi", `${m.study_label ?? m.short}: doi ${m.doi}`));
    else if (m.study?.url) head.append(link(m.study.url, m.study.accession ?? "source", m.study.citation ?? ""));
    if (m.study?.unpublished) {
      const flag = document.createElement("span");
      flag.className = "track-group-flag";
      flag.textContent = "unpublished";
      flag.title = m.study.status_note ?? "Unpublished dataset";
      head.append(flag);
    }
    group.append(head);
    const note = sourceNote(m);
    if (note) {
      const p = document.createElement("div");
      p.className = "track-legend track-group-note";
      p.textContent = note;
      group.append(p);
    }
    if (members.some((t) => t.meta.type === "interval")) {
      const note = document.createElement("div");
      note.className = "track-legend track-group-note";
      note.textContent = `Bars: + strand above the lane's midline, − below, overlapping intervals stacked; ${PHASES}.`;
      group.append(note);
    }

    for (const { meta, color } of members) {
      const label = document.createElement("label");
      label.className = "track-toggle";
      label.title = describe(meta);
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = enabled.has(meta.id);
      box.dataset.track = meta.id;
      box.addEventListener("change", () => onToggle(meta.id, box.checked));
      const swatch = document.createElement("span");
      swatch.className = "track-swatch";
      swatch.style.setProperty("--swatch", color);
      swatch.setAttribute("aria-hidden", "true");
      const text = document.createElement("span");
      text.textContent = `${meta.label} · ${formatInt(meta.count)}`;
      label.append(box, swatch, text);
      const legend = document.createElement("span");
      legend.className = "track-legend";
      legend.textContent = describe(meta);
      const row = document.createElement("div");
      row.className = "track-row";
      row.append(label, legend);
      // Peak tracks: replicate agreement per condition, low agreement flagged.
      for (const [name, cond] of Object.entries(meta.conditions ?? {})) {
        const r = cond.coverage_correlation_between_replicates;
        const fdr = cond.permutation?.empirical_fdr;
        const low = (r !== null && r !== undefined && r < 0.3) || (fdr !== null && fdr !== undefined && fdr >= 0.1);
        const chip = document.createElement("span");
        chip.className = `track-condition${low ? " is-low" : ""}`;
        chip.textContent = [`${meta.phases?.[name] ?? name}: ${formatInt(cond.kept)} peaks`,
          replicateText(cond) ?? "replicates not compared", fdrText(cond)].filter(Boolean).join(" · ");
        chip.title = `${cond.peaks_per_replicate?.join(" and ")} peaks per replicate; kept when both agree`
          + (cond.permutation ? `; shuffling one replicate ${cond.permutation.rounds} times pairs `
             + `${cond.permutation.chance_kept_mean} peaks by chance (window ${cond.permutation.window} bp)` : "")
          + (low ? " — read these peaks with care; this is about reproducibility, not about whether the sites are real" : "");
        row.append(chip);
      }
      group.append(row);
    }
    container.append(group);
  }
}
