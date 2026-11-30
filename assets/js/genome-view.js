// Genome view feature.
// v0.1: empty layout regions only (toolbar, viewer, details panel).
// Ruler, gene blocks, minimap and navigation arrive in v0.3–v0.6.

/**
 * Render the Genome view into the main area.
 * @param {HTMLElement} main
 */
export function renderGenomeView(main) {
  main.replaceChildren();

  const view = document.createElement("section");
  view.className = "genome-view";
  view.setAttribute("aria-labelledby", "genome-view-title");
  view.innerHTML = `
    <header class="toolbar">
      <h1 id="genome-view-title" class="view-title">Genome view</h1>
      <div class="toolbar-controls" id="toolbar-controls">
        <!-- Genome / replicon selectors, search and go-to (v0.4) -->
      </div>
    </header>

    <div class="viewer" id="viewer">
      <div class="empty-state">
        <p class="empty-title">No genome loaded yet</p>
        <p class="empty-text">
          The genome map (ruler, gene blocks by strand, minimap) will be drawn here.
        </p>
      </div>
    </div>

    <section class="details" id="details" aria-label="Feature details">
      <p class="details-placeholder">Select a gene to see its annotation and sequences.</p>
    </section>
  `;

  main.append(view);
}
