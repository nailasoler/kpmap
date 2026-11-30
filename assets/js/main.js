// KpMap entry point: defines the sidebar features and routes between them.

import { renderSidebar } from "./sidebar.js";
import { renderGenomeView } from "./genome-view.js";

// Genome shown by default: folder name under data/ (the NCBI assembly accession).
const DEFAULT_GENOME_ID = "GCF_000240185.1"; // K. pneumoniae HS11286, RefSeq reference genome

// Sidebar items, in display order. Set `enabled: true` and add a `render`
// function when a feature is ready (PROJECT.md 3.2).
const FEATURES = [
  { id: "genome", label: "Genome view", enabled: true, render: renderGenomeView },
  { id: "feature-2", label: "Feature 2", enabled: false },
  { id: "feature-3", label: "Feature 3", enabled: false },
];

const DEFAULT_FEATURE = "genome";

function currentFeature() {
  const id = window.location.hash.slice(1);
  const match = FEATURES.find((f) => f.id === id && f.enabled);
  return match ?? FEATURES.find((f) => f.id === DEFAULT_FEATURE);
}

function route() {
  const feature = currentFeature();
  renderSidebar(document.getElementById("sidebar-menu"), FEATURES, feature.id);
  feature.render(document.getElementById("main"), { genomeId: DEFAULT_GENOME_ID });
}

window.addEventListener("hashchange", route);
route();
