// Genome/annotation selector: every dataset of data/catalog.json, grouped by
// organism/strain (<optgroup>). Option text: "HS11286 · GCF_000240185.1 · NCBI RefSeq (2020)".

// strain_label (build.json) is a display name for NCBI strain fields that list
// several names, e.g. "ATCC 700721; MGH 78578" -> "MGH 78578".
const strainOf = (d) => d.strain_label || d.strain;

function groupLabel(d) {
  const organism = d.organism || d.accession;
  const strain = strainOf(d);
  return strain && !organism.endsWith(strain) ? `${organism} ${strain}` : organism;
}

export function datasetLabel(d) {
  return [strainOf(d) || d.organism || d.accession, d.accession, d.annotation.short_label || d.annotation.label || d.annotation.id]
    .filter(Boolean)
    .join(" · ");
}

/**
 * @param {HTMLSelectElement} select
 * @param {{datasets: object[]}} catalog
 * @param {(datasetId: string) => void} onChange
 */
export function renderDatasetSelector(select, catalog, onChange) {
  select.replaceChildren();
  const groups = new Map();
  for (const d of catalog.datasets) {
    const label = groupLabel(d);
    if (!groups.has(label)) {
      const optgroup = document.createElement("optgroup");
      optgroup.label = label;
      groups.set(label, optgroup);
      select.append(optgroup);
    }
    const option = document.createElement("option");
    option.value = d.id;
    option.textContent = datasetLabel(d);
    if (d.annotation.description) option.title = d.annotation.description;
    groups.get(label).append(option);
  }
  select.onchange = () => onChange(select.value);
}
