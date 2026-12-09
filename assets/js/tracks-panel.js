// Tracks panel (above the legend): one checkbox per track of the current
// dataset, with a short legend of how the track is drawn. Hidden when the
// dataset has no tracks.

import { formatInt } from "./format.js";

function describe(t) {
  if (t.type === "tss") {
    const region = t.region ? `, faint bar over ${t.region.label ?? `${t.region.from}..${t.region.to}`}` : "";
    return `bent arrow at +1 pointing in the transcription direction (+ strand above, − below); height ∝ log(${t.score_label ?? "score"})${region}`;
  }
  return "bars over each region (+ strand above, − below)";
}

/**
 * @param {HTMLElement} container
 * @param {{meta: object, color: string}[]} tracks - tracks of the dataset (meta from the catalog + study)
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
  for (const { meta, color } of tracks) {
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
    const doi = document.createElement("a");
    doi.className = "ext-link track-doi";
    doi.href = `https://doi.org/${meta.doi}`;
    doi.target = "_blank";
    doi.rel = "noopener noreferrer";
    doi.textContent = "doi";
    doi.title = `${meta.short ?? meta.study}: doi ${meta.doi}`;
    const legend = document.createElement("span");
    legend.className = "track-legend";
    legend.textContent = describe(meta);
    const row = document.createElement("div");
    row.className = "track-row";
    row.append(label, doi, legend);
    container.append(row);
  }
}
