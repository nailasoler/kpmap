// KpMap entry point: defines the sidebar features and routes between them.
// The URL hash carries the view and its state (see url-state.js):
//   #view=<feature>&...   (view omitted = Genome view)

import { renderSidebar } from "./sidebar.js";
import { renderGenomeView } from "./genome-view.js";
import { readHash } from "./url-state.js";

// Sidebar items, in display order. Set `enabled: true` and add a `render`
// function when a feature is ready (PROJECT.md 3.2). A render function gets
// the parsed hash and may return {onRoute(params)} to handle later hash changes.
const FEATURES = [
  { id: "genome", label: "Genome view", enabled: true, render: renderGenomeView },
  { id: "feature-2", label: "Feature 2", enabled: false },
  { id: "feature-3", label: "Feature 3", enabled: false },
];

const DEFAULT_FEATURE = "genome";
let current = null; // {id, controller}

function route() {
  const params = readHash();
  const wanted = params.view || DEFAULT_FEATURE;
  const feature =
    FEATURES.find((f) => f.id === wanted && f.enabled) ?? FEATURES.find((f) => f.id === DEFAULT_FEATURE);
  renderSidebar(document.getElementById("sidebar-menu"), FEATURES, feature.id);

  if (current?.id === feature.id && current.controller?.onRoute) {
    current.controller.onRoute(params);
    return;
  }
  current = { id: feature.id, controller: feature.render(document.getElementById("main"), { params }) };
}

window.addEventListener("hashchange", route);
route();
