// Genome view feature.
// v0.2: genome info box (from metadata.json) above empty layout regions
// (toolbar, viewer, details panel). Ruler, gene blocks, minimap and
// navigation arrive in v0.3–v0.6.

import { renderInfoBox } from "./info-box.js";

/**
 * Render the Genome view into the main area.
 * @param {HTMLElement} main
 * @param {{genomeId: string}} context
 */
export function renderGenomeView(main, { genomeId }) {
  main.replaceChildren();

  const view = document.createElement("section");
  view.className = "genome-view";
  view.setAttribute("aria-labelledby", "genome-view-title");
  view.innerHTML = `
    <section class="info-box" id="info-box" aria-label="Genome information"></section>

    <header class="toolbar">
      <h1 id="genome-view-title" class="view-title">Genome view</h1>
      <div class="toolbar-controls" id="toolbar-controls">
        <!-- Genome / replicon selectors, search and go-to (v0.4) -->
      </div>
    </header>

    <div class="viewer" id="viewer">
      <div class="empty-state">
        <p class="empty-title">Genome map coming in v0.3</p>
        <p class="empty-text">
          The ruler, gene blocks by strand and the minimap will be drawn here.
        </p>
      </div>
    </div>

    <section class="details" id="details" aria-label="Feature details">
      <p class="details-placeholder">Select a gene to see its annotation and sequences.</p>
    </section>
  `;

  main.append(view);
  renderInfoBox(view.querySelector("#info-box"), genomeId);
}
