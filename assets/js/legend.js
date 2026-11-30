// Feature-type legend (always visible above the map).

import { legendEntries } from "./palette.js";

/**
 * @param {HTMLElement} container
 * @param {object[]} features - features of the shown replicon
 */
export function renderLegend(container, features) {
  container.replaceChildren();
  for (const entry of legendEntries(features)) {
    const item = document.createElement("li");
    item.className = "legend-item";

    const swatch = document.createElement("span");
    swatch.className = `legend-swatch${entry.faint ? " is-faint" : ""}${entry.dashed ? " is-dashed" : ""}`;
    swatch.style.setProperty("--swatch", entry.color);
    swatch.setAttribute("aria-hidden", "true");

    item.append(swatch, entry.label);
    container.append(item);
  }
}
