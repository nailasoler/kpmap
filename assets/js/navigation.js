// Map controls: zoom buttons, whole-replicon button, visible-window readout
// and keyboard shortcuts on the map. Search, go-to and the replicon selector
// join here in v0.4.

import { formatInt } from "./format.js";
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
 * @param {HTMLElement} container - toolbar controls element
 * @param {HTMLElement} mapElement - focusable map element for keyboard shortcuts
 * @param {object} viewport - from createViewport()
 * @param {object} replicon - replicon entry from genome.json
 * @returns {{update: () => void}}
 */
export function createNavigation(container, mapElement, viewport, replicon) {
  const repliconLabel = document.createElement("span");
  repliconLabel.className = "replicon-label";
  repliconLabel.textContent = `${replicon.name} · ${replicon.id}`;

  const zoomOut = button("−", "Zoom out", () => viewport.zoomBy(1 / ZOOM_STEP));
  const zoomIn = button("+", "Zoom in", () => viewport.zoomBy(ZOOM_STEP));
  const whole = button("Whole replicon", "Show the whole replicon", () => viewport.showAll());
  whole.classList.add("is-text");

  const group = document.createElement("div");
  group.className = "tool-group";
  group.append(zoomOut, zoomIn, whole);

  const readout = document.createElement("output");
  readout.className = "window-readout";
  readout.setAttribute("aria-live", "polite");

  container.replaceChildren(repliconLabel, group, readout);

  mapElement.addEventListener("keydown", (event) => {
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
  });

  return {
    update() {
      const { start, end, span } = viewport.window();
      readout.textContent = `${formatInt(start)}–${formatInt(end)} (${formatSpan(span)})`;
      zoomIn.disabled = viewport.atMaxZoom;
      zoomOut.disabled = viewport.atMinZoom;
    },
  };
}
