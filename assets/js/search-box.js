// Search box (next to "Whole replicon"): coordinates or features of every
// replicon of the selected dataset. Ranked dropdown with keyboard support.
// Logic lives in search.js; this module is only the UI.

import { featureName, formatInt, repliconLabel } from "./format.js";
import { phaseText, trackFeatureTitle } from "./track-format.js";
import { MIN_PARTIAL, parseCoordinates, searchIndex, searchTracks, tracksAtCoordinates } from "./search.js";

const DEBOUNCE_MS = 150;
const LIMIT = 50;
const TRACK_LIMIT = 20; // track features (e.g. TSS) listed after the genes
const SNIPPET = 70;
let instance = 0;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Text with the [index, index + length) part wrapped in <mark>. */
function highlighted(value, index, length, className) {
  const span = el("span", className);
  let start = 0;
  let end = value.length;
  if (value.length > SNIPPET) {
    start = Math.max(0, index - 25);
    end = Math.min(value.length, Math.max(index + length + 40, start + SNIPPET));
  }
  const before = value.slice(start, index);
  span.append(
    `${start > 0 ? "…" : ""}${before}`,
    el("mark", null, value.slice(index, index + length)),
    `${value.slice(index + length, end)}${end < value.length ? "…" : ""}`,
  );
  return span;
}

function location(feature, replicons) {
  const r = replicons?.get(feature.replicon);
  const strand = feature.strand === 1 ? "+" : "−";
  const span = feature.start === feature.end ? formatInt(feature.start) : `${formatInt(feature.start)}–${formatInt(feature.end)}`;
  return `${r ? repliconLabel(r) : feature.replicon}:${span}(${strand})`;
}

/**
 * @param {HTMLElement} container
 * @param {object} options
 * @param {() => {index: object|null, trackIndex?: object|null, genome: object|null, repliconId: string|null}} options.getContext
 * @param {(feature: object) => void} options.onFeature
 * @param {(target: {replicon, start, end, kind}) => void} options.onCoordinates
 */
export function createSearchBox(container, { getContext, onFeature, onCoordinates }) {
  const id = `search-${++instance}`;
  const wrap = el("div", "search");
  const input = el("input", "search-input");
  input.type = "search";
  input.placeholder = "Gene, locus tag, product, EC… or 1.2Mb, pKPHS1:5000";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-label", "Search features or go to a position");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-controls", `${id}-list`);

  const panel = el("div", "search-panel");
  panel.hidden = true;
  const list = el("ul", "search-results");
  list.id = `${id}-list`;
  list.setAttribute("role", "listbox");
  const status = el("p", "search-status");
  status.setAttribute("aria-live", "polite");
  panel.append(list, status);
  wrap.append(input, panel);
  container.replaceChildren(wrap);

  let items = []; // [{kind: "feature"|"coords", payload}]
  let active = -1;
  let timer = 0;
  let last = null; // last computed result for the current input

  function place() {
    // Up to 560 px wide, opening rightwards from the input, or leftwards when there is
    // more room on that side; never over the sidebar or past the window edge.
    const r = wrap.getBoundingClientRect();
    const mainLeft = (wrap.closest(".main") ?? document.body).getBoundingClientRect().left + 8;
    const roomRight = document.documentElement.clientWidth - r.left - 16;
    const roomLeft = r.right - mainLeft;
    const rightwards = roomRight >= 420 || roomRight >= roomLeft;
    panel.style.left = rightwards ? "0" : "auto";
    panel.style.right = rightwards ? "auto" : "0";
    panel.style.width = `${Math.max(r.width, Math.min(560, rightwards ? roomRight : roomLeft))}px`;
  }

  function open(isOpen) {
    if (isOpen) place();
    panel.hidden = !isOpen;
    input.setAttribute("aria-expanded", String(isOpen));
    if (!isOpen) setActive(-1);
  }

  function setActive(i) {
    active = i;
    [...list.children].forEach((li, j) => {
      li.classList.toggle("is-active", j === i);
      li.setAttribute("aria-selected", String(j === i));
    });
    if (i >= 0 && list.children[i]) {
      input.setAttribute("aria-activedescendant", list.children[i].id);
      list.children[i].scrollIntoView({ block: "nearest" });
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  }

  function compute() {
    const query = input.value.trim();
    const { index, trackIndex, genome, repliconId } = getContext();
    if (!query) return { query, empty: true };
    if (!genome) return { query, message: "Loading dataset…" };
    const coords = parseCoordinates(query, genome.replicons, repliconId);
    if (coords?.error) return { query, message: coords.error };
    if (coords) return { query, coords, trackHits: tracksAtCoordinates(trackIndex, coords), replicons: index?.replicons };
    if (!index) return { query, message: "Building search index…" };
    const result = searchIndex(index, query, LIMIT);
    const tracks = searchTracks(trackIndex, query, TRACK_LIMIT);
    return { query, result, tracks, replicons: index.replicons, short: query.length < MIN_PARTIAL };
  }

  function render(state) {
    last = state;
    items = [];
    list.replaceChildren();
    status.classList.remove("is-empty");
    if (state.empty) {
      open(false);
      return;
    }
    if (state.message) {
      status.textContent = state.message;
      open(true);
      return;
    }
    if (state.coords) {
      const { replicon, start, end, kind } = state.coords;
      const li = el("li", "search-item is-coords");
      li.id = `${id}-opt-0`;
      li.setAttribute("role", "option");
      const head = el("div", "search-head");
      head.append(
        el("span", "search-name", "Go to"),
        el("span", "search-coords", `${repliconLabel(replicon)} (${replicon.id}): ${formatInt(start)}${kind === "range" ? `–${formatInt(end)}` : ""}`),
      );
      li.append(head);
      list.append(li);
      items.push({ kind: "coords", payload: state.coords });
      for (const f of state.trackHits ?? []) addTrackItem(f, null, state.replicons);
      status.textContent = state.trackHits?.length
        ? `Press Enter to jump · ${state.trackHits.length} track feature${state.trackHits.length > 1 ? "s" : ""} here`
        : "Press Enter to jump";
      open(true);
      return;
    }
    const { result, replicons, tracks } = state;
    if (!result.total && !tracks?.total) {
      status.textContent = state.short ? `No exact matches (type at least ${MIN_PARTIAL} characters to search text)` : "No matches";
      status.classList.add("is-empty");
      open(true);
      return;
    }
    result.results.forEach((hit, i) => {
      const f = hit.feature;
      const li = el("li", "search-item");
      li.id = `${id}-opt-${i}`;
      li.setAttribute("role", "option");

      const head = el("div", "search-head");
      const name = featureName(f);
      if (hit.field === "gene") head.append(highlighted(name, hit.index, hit.length, "search-name"));
      else head.append(el("span", "search-name", name));
      if (f.gene && f.locus_tag) {
        if (hit.field === "locus_tag") head.append(highlighted(f.locus_tag, hit.index, hit.length, "search-tag"));
        else head.append(el("span", "search-tag", f.locus_tag));
      }
      head.append(el("span", "search-loc", location(f, replicons)));
      li.append(head);

      const product = f.product ?? f.qualifiers?.note?.[0] ?? f.type;
      if (hit.field === "product") li.append(highlighted(f.product, hit.index, hit.length, "search-product"));
      else li.append(el("span", "search-product", product));

      if (!["gene", "product"].includes(hit.field) && !(hit.field === "locus_tag" && f.gene)) {
        const match = el("div", "search-match");
        match.append(el("span", "search-field", `${hit.field}: `), highlighted(hit.value, hit.index, hit.length));
        li.append(match);
      } else {
        li.append(el("div", "search-match", `matched ${hit.field === "gene" ? "gene symbol" : hit.field}`));
      }
      list.append(li);
      items.push({ kind: "feature", payload: f });
    });
    for (const hit of tracks?.results ?? []) addTrackItem(hit.feature, hit, replicons);
    const genes =
      result.total > result.results.length
        ? `${result.results.length} of ${formatInt(result.total)} results`
        : `${formatInt(result.total)} result${result.total === 1 ? "" : "s"}`;
    const trackText = tracks?.total
      ? ` · ${tracks.total > tracks.results.length ? `${tracks.results.length} of ` : ""}${formatInt(tracks.total)} track feature${tracks.total === 1 ? "" : "s"}`
      : "";
    status.textContent = genes + trackText;
    open(true);
  }

  /** A track feature (e.g. TSS) row: "TSS 189 (+) · TSS (Kim 2012)", location and matched field. */
  function addTrackItem(f, hit, replicons) {
    const li = el("li", "search-item is-track");
    li.id = `${id}-opt-${items.length}`;
    li.setAttribute("role", "option");
    const head = el("div", "search-head");
    head.append(
      el("span", "search-name", trackFeatureTitle(f)),
      el("span", "search-track", f.track.label),
      el("span", "search-loc", location(f, replicons)),
    );
    li.append(head);
    if (hit) {
      const match = el("div", "search-match");
      match.append(el("span", "search-field", `${hit.field}: `), highlighted(hit.value, hit.index, hit.length));
      li.append(match);
    } else if (f.position != null && f.name) {
      li.append(el("div", "search-match", `reported gene: ${f.name}`));
    } else if (f.position == null) {
      li.append(el("div", "search-match", `covers this position${f.phases?.length ? ` · ${phaseText(f)}` : ""}`));
    }
    list.append(li);
    items.push({ kind: "feature", payload: f });
  }

  function choose(i) {
    const item = items[i];
    if (!item) return;
    open(false);
    input.blur();
    if (item.kind === "coords") onCoordinates(item.payload);
    else onFeature(item.payload);
  }

  function refreshNow() {
    clearTimeout(timer);
    render(compute());
  }

  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => render(compute()), DEBOUNCE_MS);
  });

  input.addEventListener("keydown", (event) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (panel.hidden) refreshNow();
        if (items.length) setActive((active + 1) % items.length);
        break;
      case "ArrowUp":
        event.preventDefault();
        if (items.length) setActive(active <= 0 ? items.length - 1 : active - 1);
        break;
      case "Enter": {
        event.preventDefault();
        if (!last || last.query !== input.value.trim()) refreshNow();
        if (active >= 0) {
          choose(active);
        } else if (last?.coords) {
          choose(0);
        } else if (last?.result) {
          const { result, tracks } = last;
          // One exact gene (symbol, locus_tag, protein_id, RefSeq tag), or a single result: jump.
          // Track features (listed after the genes) jump only when no gene matches.
          if (result.exactCount === 1 || (result.total === 1 && !tracks?.total)) choose(0);
          else if (!result.total && (tracks?.exactCount === 1 || tracks?.total === 1)) choose(0);
          else if (items.length) setActive(0);
        }
        break;
      }
      case "Escape":
        if (!panel.hidden) {
          event.preventDefault();
          open(false);
        } else if (input.value) {
          input.value = "";
          last = null;
        }
        break;
      default:
    }
  });

  list.addEventListener("mousedown", (event) => event.preventDefault()); // keep focus in the input
  list.addEventListener("click", (event) => {
    const li = event.target.closest("li.search-item");
    if (li) choose([...list.children].indexOf(li));
  });
  list.addEventListener("mousemove", (event) => {
    const li = event.target.closest("li.search-item");
    if (li) setActive([...list.children].indexOf(li));
  });
  input.addEventListener("focus", () => {
    if (input.value.trim()) refreshNow();
  });
  input.addEventListener("blur", () => setTimeout(() => open(false), 120));

  return {
    /** Recompute after the dataset changes (e.g. the index became available). */
    refresh() {
      if (!panel.hidden) refreshNow();
      else last = null;
    },
    get input() {
      return input;
    },
  };
}
