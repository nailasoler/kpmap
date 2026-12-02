// Map controls: replicon selector, zoom buttons, whole-replicon button,
// visible-window readout and keyboard shortcuts on the map. Rebuilt with the
// map; the search box (search-box.js) sits next to these controls.

import { formatInt, repliconLabel } from "./format.js";
import { formatSpan } from "./scale.js";

const ZOOM_STEP = 2;

function button(label, title, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "tool-button";
  b.textContent = label;
  b.title = title;
  b.setAttribute("aria-label", title);
  b.addEventListener("click", onClick);
  return b;
}

/**
 * @param {HTMLElement} navEl - container for the replicon selector and buttons
 * @param {HTMLElement} readoutEl - persistent <output> for the visible window
 * @param {HTMLElement} mapEl - focusable map element (keyboard shortcuts)
 * @param {object} map - from createMap()
 * @param {object[]} replicons - genome.json replicons
 * @param {(repliconId: string) => void} onRepliconChange
 * @returns {{update: (win) => void}}
 */
export function createNavigation(navEl, readoutEl, mapEl, map, replicons, onRepliconChange) {
  const viewport = map.viewport;

  const select = document.createElement("select");
  select.className = "replicon-select";
  select.setAttribute("aria-label", "Replicon");
  for (const r of replicons) {
    const option = document.createElement("option");
    option.value = r.id;
    option.textContent = repliconLabel(r) === r.id ? r.id : `${repliconLabel(r)} · ${r.id}`;
    option.title = `${r.type}, ${formatSpan(r.length)}, ${r.topology}`;
    select.append(option);
  }
  select.value = map.replicon.id;
  select.addEventListener("change", () => onRepliconChange(select.value));

  const zoomOut = button("−", "Zoom out", () => viewport.zoomBy(1 / ZOOM_STEP));
  const zoomIn = button("+", "Zoom in", () => viewport.zoomBy(ZOOM_STEP));
  const whole = button("Whole replicon", "Show the whole replicon", () => viewport.showAll());
  whole.classList.add("is-text");

  const group = document.createElement("div");
  group.className = "tool-group";
  group.append(zoomOut, zoomIn, whole);
  navEl.replaceChildren(select, group);

  // Property handler (not addEventListener) so a rebuilt map replaces it.
  mapEl.onkeydown = (event) => {
    const actions = {
      ArrowLeft: () => viewport.panBy(-0.2),
      ArrowRight: () => viewport.panBy(0.2),
      "+": () => viewport.zoomBy(ZOOM_STEP),
      "=": () => viewport.zoomBy(ZOOM_STEP),
      "-": () => viewport.zoomBy(1 / ZOOM_STEP),
      "0": () => viewport.showAll(),
    };
    const action = actions[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  };

  return {
    update({ start, end, span }) {
      readoutEl.textContent = `${formatInt(start)}–${formatInt(end)} (${formatSpan(span)})`;
      zoomIn.disabled = viewport.atMaxZoom;
      zoomOut.disabled = viewport.atMinZoom;
    },
  };
}
