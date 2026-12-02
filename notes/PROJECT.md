# KpMap — Project document

> Read this file at the start of every work session. It holds the project's vision, scope and decisions.
> When a decision changes, update this file in the same commit.

- **Repository:** https://github.com/nailasoler/kpmap
- **Site (GitHub Pages):** https://nailasoler.github.io/kpmap/
- **Owner:** Naila Soler (Fredy Lab)
- **Local folder:** `~/kpmap`
- **Language:** everything in this project is written in **English**: code, comments, documentation, UI text, commit messages, issues and release notes.

---

## 1. Vision

KpMap is a simple, interactive genome browser for *Klebsiella pneumoniae*, built to **visualize genome architecture and annotation** directly in the browser, with no installation and no server.

Interface references:

- SubtiWiki Genome Browser — https://www.subtiwiki.uni-goettingen.de/v5/genome
- BioCyc Genome Browser — https://biocyc.org/genbro/genbro.shtml
- DNAPlotter / the "block" style of Python's `dna_features_viewer`

Users should be able to:

- "walk through the genome": drag sideways, zoom, and jump to a position or a gene;
- hover over a gene and see **all annotation available in the GBFF**;
- click a gene and get its **nucleotide and amino acid sequences** to copy or download.

---

## 2. Version 1 scope (MVP)

**In scope:**

- A single genome: the RefSeq reference genome of *K. pneumoniae* subsp. *pneumoniae* HS11286, assembly **GCF_000240185.1** (ASM24018v2), downloaded from NCBI Datasets, shown with Naila's PGAP reannotation (2025-05-06.build7983), which adds gene symbols (see `raw/GCF_000240185.1/ANNOTATION.md`).
- Layout with a fixed left sidebar and a main area.
- **Genome view** as the home page and the only active feature.
- Genes drawn as blocks over genomic coordinates, split by strand.
- Navigation: drag (pan), zoom, search by gene/locus_tag, and go to a coordinate.
- Tooltip on hover and a details panel on click.
- Nucleotide and amino acid sequences: copy and download as FASTA.

**Not yet (see roadmap, section 9):**

- Multiple genomes, user GBFF upload, downloadable local version.
- Extra tracks (promoters from GFF, etc.). Space for the tracks panel is already reserved in the layout.

---

## 3. Interface

### 3.1 Overall layout

```
┌──────────────┬────────────────────────────────────────────────────────┐
│  KpMap       │  Genome info box: organism, strain, accession, size, GC, │
│              │  genes, annotation, replicons (from metadata.json)       │
│              ├────────────────────────────────────────────────────────┤
│              │  [Genome ▾]  [Replicon ▾]  [search gene/locus] [go to pos]│
│              ├────────────────────────────────────────────────────────┤
│ ▸ Genome view│  Minimap of the whole replicon (current window marked)  │
│   Feature 2  │  ──────────────────────────────────────────────────────  │
│   Feature 3  │  Coordinate ruler (bp / kb)                              │
│              │  + strand   ▭▭▶  ▭▭▭▶   ▭▶      ▭▭▭▭▶                    │
│              │  ─────────────── axis ───────────────────────────────── │
│              │  − strand      ◀▭▭▭    ◀▭▭      ◀▭▭▭▭                     │
│              │  [ extra tracks, later ]                                 │
│              ├────────────────────────────────────────────────────────┤
│              │  Details panel for the selected gene                     │
└──────────────┴────────────────────────────────────────────────────────┘
```

### 3.2 Left sidebar

- Fixed, simple, always visible (about 200–220 px wide).
- Items:
  - **Genome view**: active and selected; it is the home page.
  - **Feature 2**, **Feature 3**: light grey and not clickable (`aria-disabled="true"`, `cursor: not-allowed`, no link). Placeholders for upcoming features.
- New features are added as new items; when one is ready, its item stops being grey.

### 3.3 Genome info box

- Fixed box at the top of the Genome view, above the toolbar and the map. Always shown (not collapsible) and independent of the selected gene. It scrolls with the page (not sticky), so it does not take vertical space from the map.
- Content comes from `data/<accession>/metadata.json` (section 6); fields missing there are not shown, never guessed. Assembly facts come from the NCBI reports; **gene and feature counts and the annotation label come from the build** (`build` section), so they always describe the annotation actually drawn. The NCBI report's gene counts are used only when a build has no `build` section.
- Header: organism name (taxon in italics, rank words such as `subsp.` upright, strain in bold), badges for RefSeq category and assembly level, and an **NCBI ↗** link to the assembly page (a plain link: the site makes no external requests).
- Grid of key/value pairs: assembly accession and name, paired GenBank accession, total size, GC%, genes (total, protein-coding, RNA, pseudogenes), features (total, how many with a gene symbol; per-type counts on hover), annotation (label · tool version · date, "based on …"; e.g. *Reannotated · NCBI PGAP 2025-05-06.build7983 · 2026-12-01 (based on NCBI RefSeq 2020-06-02)*), assembly release date, BioProject, BioSample, CheckM completeness/contamination, submitter.
- Replicon row: one chip per replicon (name, length, GC%), chromosome highlighted. Later these chips can double as the replicon selector.
- If `metadata.json` cannot be loaded, the box shows a short error message and the rest of the view still works.

### 3.4 Genome view

- **Start view:** chromosome `NC_016845.1`, bases 1–20,000.
- **Gene blocks (DNAPlotter style):** pentagons whose point shows the strand: the + strand sits above the axis with arrowheads pointing right, the − strand below with arrowheads pointing left. Blocks narrower than 4 px are plain rectangles. Overlapping features on a strand are stacked into rows (greedy packing; HS11286 needs at most 2 rows per strand). The map height is fixed per replicon, so it does not jump while panning.
- **misc_feature:** not stacked with genes. Drawn as a thin (4 px), faint (45% opacity) bar in its own lane right next to the axis, on its strand's side, so it never hides or displaces genes.
- **Colours by feature type** (proposed palette, built from the dataviz reference palette and checked with its validator). A legend above the map lists the types present in the replicon.

  | Type | Colour | Note |
  |---|---|---|
  | CDS | `#257de0` blue | |
  | tRNA | `#f47230` orange | |
  | rRNA | `#00b894` aqua | |
  | tmRNA | `#a23b72` plum | these four pass every pairwise check (colour-blind ΔE ≥ 12.6, normal vision ΔE ≥ 21) |
  | ncRNA / misc_RNA | `#008a17` green | not in HS11286 |
  | repeat_region | `#f2a600` yellow | not in HS11286 |
  | mobile_element | `#6a4ce2` violet | not in HS11286 |
  | pseudogene | `#9a9a9a` grey, dashed outline | any type with `pseudo: true`; none in HS11286 |
  | misc_feature | `#7d7366` at 45% opacity | thin mark in the axis lane |
  | other | `#b5b0aa` | any other type |

  The last group is not pairwise-safe with the first four, so those types rely on secondary cues (legend, labels, tooltip, dashed outline). Label text is white or dark, whichever contrasts more with the fill.
- **Feature names (everywhere):** the gene symbol (`/gene`) when present, else `locus_tag`, else the feature `id` (`featureName()` in `assets/js/format.js`). Used by map labels, hover titles, the tooltip and search results.
- **Labels:** the feature name, centred on the visible part of the block, shown only when it fits.
- **Legend:** the "other" entry lists the types it covers (e.g. `other (regulatory)`).
- **Ruler:** ticks on base centres, labels in bp, kb or Mb with just enough decimals for the zoom level; edge labels stay inside the map.
- **Wide zoom:** above 200 bp per pixel (median gene under ~4 px), genes are drawn as one merged path per strand, row and colour (no arrowheads, labels or per-gene hover). The whole chromosome then redraws within a frame. Zoom in for per-gene detail.
- **Rendering:** SVG with D3; only features overlapping the window (plus 25% on each side) are drawn, redrawn in `requestAnimationFrame`. Canvas was not needed (see decision log).
- **Minimap:** the whole replicon with the current window highlighted; clicking or dragging on it moves the view.
- **Navigation:**
  - mouse drag = pan; horizontal wheel / trackpad swipe = pan;
  - mouse wheel (zooms around the pointer) / + and − buttons (×2 around the centre) = zoom; **Whole replicon** button;
  - keyboard on the focused map: ←/→ pan 20% of the window, + / − zoom, 0 whole replicon;
  - zoom is clamped to the replicon and to a minimum window of 100 bp; a readout shows the visible window (`1–20,000 (20.0 kb)`);
  - search box for `gene`, `locus_tag` or `product` (v0.4): matches on the gene symbol rank first, then `locus_tag`, then `product`; results show the gene symbol with the `locus_tag` beside it (or the `locus_tag` alone);
  - "go to" box for a coordinate (`1200000` or `1.2Mb`).
- **Replicon selector:** chromosome and plasmids, when the GBFF has more than one record.

### 3.5 Tooltip (hover)

Shows everything available in the GBFF for the feature:

- heading: the feature name (gene symbol, else `locus_tag`), with the `locus_tag` beside it when a symbol is shown;
- type (and "pseudogene"), `locus_tag`, `gene`, `product`;
- replicon, **start**, **end**, **strand** (+/−), length in bp (and in aa for CDS);
- all other qualifiers present (`old_locus_tag`, `protein_id`, `EC_number`, `db_xref`, `note`, `inference`, `GO_*`, etc.), except `translation` (too long for a tooltip).

### 3.6 Details panel (click)

- Full table with every qualifier.
- **Nucleotide sequence**:
  - extracted from the replicon by coordinates, reverse-complemented for the − strand;
  - **Copy** and **Download FASTA** buttons.
- **Amino acid sequence** (CDS):
  - uses the GBFF `/translation`; if missing, translates with genetic code table 11;
  - **Copy** and **Download FASTA** buttons.
- FASTA header: `>locus_tag gene product [replicon:start-end(strand)]`.

---

## 4. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Hosting | GitHub Pages (root of the `main` branch) | free, static site |
| Front end | Plain HTML + CSS + JavaScript (ES modules) | no build step; can even be opened locally |
| Rendering | D3.js v7 (SVG; Canvas if performance requires it) | full control over the block layout |
| Data preparation | Python 3 + Biopython | reliable GBFF parsing |
| Environment | conda/mamba (`environment.yml`) | reproducible |

Decisions:

- **No build step and no framework** (React, Vue, etc.) in v1. The site must open straight from GitHub Pages and, later, from a downloaded folder.
- **D3 vendored into the repository** (`assets/js/vendor/`) instead of loaded from a CDN, so the downloadable version works offline.
- **Custom viewer instead of igv.js/JBrowse:** the fixed sidebar, DNAPlotter-style blocks and sequence panel are simpler to control this way. This decision can be revisited.

---

## 5. Folder structure

```
kpmap/
├── index.html            # single page (GitHub Pages serves the root)
├── assets/
│   ├── css/              # styles
│   └── js/
│       ├── vendor/       # d3.min.js (D3 v7.9.2, classic script) + d3.LICENSE.txt
│       ├── main.js, sidebar.js, genome-view.js, info-box.js
│       ├── data.js, format.js, d3.js (hands the D3 global to modules)
│       └── scale.js, ruler.js, layout.js, features.js, palette.js, legend.js, navigation.js
├── data/
│   └── <accession>/      # processed data loaded by the site (section 6)
├── raw/
│   └── <accession>/      # one folder per genome, named by NCBI assembly accession
│       ├── genomic.gbff                # NCBI original: annotation + sequence (never edited)
│       ├── assembly_data_report.jsonl  # NCBI original: assembly metadata
│       ├── sequence_report.jsonl       # NCBI original: one line per replicon
│       ├── genomic.<variant>.gbff      # derived annotation, e.g. genomic.reannotated.gbff (never edited)
│       ├── ANNOTATION.md               # provenance of every derived annotation
│       └── build.json                  # which annotation the build uses (optional)
├── scripts/
│   ├── gbff_to_json.py   # GBFF -> data/<accession>/genome.json + .seq
│   ├── ncbi_metadata.py  # jsonl reports (+ build counts) -> data/<accession>/metadata.json
│   ├── validate_data.py  # checks a data build against the GBFF it came from
│   ├── build_genome.py   # runs the three steps above for one accession, per build.json
│   └── compare_builds.py # differences between two builds (counts, tags, coordinates, translations)
├── notes/
│   └── PROJECT.md        # this file
├── environment.yml
├── README.md
└── LICENSE
```

---

## 6. Data model

**Raw input convention:**

- Each genome lives in `raw/<accession>/`, where `<accession>` is the NCBI assembly accession (e.g. `GCF_000240185.1`). The accession is also the **genome id**, so `raw/<accession>/` maps to `data/<accession>/`.
- **Originals are untouched:** `genomic.gbff`, `assembly_data_report.jsonl` and `sequence_report.jsonl` stay exactly as downloaded from NCBI Datasets.
- **Derived annotations get their own file** next to the original, `genomic.<variant>.gbff` (e.g. `genomic.reannotated.gbff`), and are never edited either. A new run means a new file, or replacing the file together with an updated `ANNOTATION.md`.
- **`ANNOTATION.md`** records, for every derived annotation: tool, version, date, who ran it, run details, known artifacts and what changed compared with the original (from `scripts/compare_builds.py`).
- **`build.json`** (optional) says which annotation the build uses. Without it the build uses `genomic.gbff`. With a derived annotation it also names the original as `reference_file` and carries the provenance shown in the info box:

  ```json
  { "annotation_file": "genomic.reannotated.gbff", "reference_file": "genomic.gbff",
    "annotation": { "label": "Reannotated", "tool": "NCBI PGAP", "version": "2025-05-06.build7983",
                    "date": "2026-12-01", "based_on": "NCBI RefSeq 2020-06-02",
                    "provenance": "raw/GCF_000240185.1/ANNOTATION.md" } }
  ```

- With a `reference_file`, the build takes replicon names, types, topology, descriptions, organism and strain from the original (PGAP output marks every record linear, drops `/plasmid` and strain) and **stops if any sequence differs**.

Build and check one genome (from the repository root, in the `kpmap` conda environment):

```bash
python scripts/build_genome.py GCF_000240185.1        # gbff_to_json + ncbi_metadata + validate_data
python scripts/compare_builds.py <old>/genome.json data/GCF_000240185.1/genome.json   # after an annotation change
```

Output:

```
data/<accession>/
├── genome.json           # replicons + features
├── metadata.json         # assembly summary for the info box (from the jsonl reports)
└── <replicon_id>.seq     # each replicon's sequence, plain uppercase text, no line breaks
```

`genome.json` (excerpt, compact in the actual file; the feature below is from the earlier RefSeq build, kept to show the shape):

```json
{
  "id": "GCF_000240185.1",
  "organism": "Klebsiella pneumoniae subsp. pneumoniae HS11286",
  "strain": "HS11286",
  "source_file": "raw/GCF_000240185.1/genomic.reannotated.gbff",
  "annotation": {
    "label": "Reannotated", "tool": "NCBI PGAP", "version": "2025-05-06.build7983", "date": "2026-12-01",
    "based_on": "NCBI RefSeq 2020-06-02", "provenance": "raw/GCF_000240185.1/ANNOTATION.md",
    "source_file": "raw/GCF_000240185.1/genomic.reannotated.gbff", "reference_file": "raw/GCF_000240185.1/genomic.gbff",
    "counts": { "features_total": 5710, "features_by_type": { "CDS": 5569, "...": 0 }, "genes_total": 5694,
                "genes_protein_coding": 5384, "genes_rna": 125, "pseudogenes": 185,
                "features_with_gene_symbol": 2455, "genes_with_gene_symbol": 2454 }
  },
  "replicons": [
    { "id": "NC_016845.1", "name": "chromosome", "type": "chromosome",
      "length": 5333942, "topology": "circular", "seq_file": "NC_016845.1.seq",
      "description": "Klebsiella pneumoniae subsp. pneumoniae HS11286 chromosome, complete genome" }
  ],
  "features": [
    {
      "id": "KPHS_00010",
      "replicon": "NC_016845.1",
      "type": "CDS",
      "start": 382, "end": 822, "strand": -1,
      "parts": [[382, 822]],
      "locus_tag": "KPHS_00010", "gene": null, "product": "flavodoxin",
      "pseudo": false,
      "qualifiers": { "locus_tag": ["KPHS_00010"], "codon_start": ["1"], "transl_table": ["11"],
                      "product": ["flavodoxin"], "protein_id": ["YP_005224301.1"], "db_xref": ["GeneID:11849782"] },
      "translation": "MADITLISGSTLGSAEYVAE..."
    }
  ]
}
```

Conventions:

- **1-based, inclusive coordinates**, as in GenBank. `start` < `end` always; strand goes in `strand` (1 or −1).
- **Compound locations** (`join`, features spanning the origin of circular replicons) are stored in `parts`, a list of intervals in biological order.
- **Qualifiers** are stored as lists, exactly as in the GBFF; `locus_tag`, `gene` and `product` are also copied to the top level (first value, `null` when absent). `translation` is stored **only** at the top level (not repeated inside `qualifiers`) to keep the file small; it exists on CDS features only (`null` for pseudogenes). A translation computed because `/translation` was missing is marked `"translation_note": "computed"`.
- `gene` features are merged into the CDS/RNA (CDS, tRNA, rRNA, tmRNA, ncRNA, misc_RNA) with the same `locus_tag` (union of qualifiers, CDS/RNA wins on conflict); unpaired `gene` features are kept. `source` is not stored. Other types (e.g. `misc_feature`) are kept as annotated.
- Feature `id` is the `locus_tag`, else `<replicon>_<type>_<start>` (e.g. `NC_016845.1_misc_feature_290585`); ids are unique.
- `pseudo: true` when the feature has `/pseudo` or `/pseudogene`; `partial: true` when a location is fuzzy (`<`/`>`).
- Origin-spanning features get `"wraps_origin": true`; their `start`/`end` are only the bounding span, and `parts` must be used for drawing and sequences.
- Sequences may contain IUPAC ambiguity codes (HS11286 has one `N` in the chromosome), so the browser's reverse complement must handle them.
- A gene's nucleotide sequence is extracted from the `.seq` file in the browser (using `parts` and reverse complement), so sequence data is not duplicated in the JSON.

Gene counts in `annotation.counts`: genes = CDS + RNA features (tRNA, rRNA, tmRNA, ncRNA, misc_RNA) + unpaired `gene` features; protein-coding = non-pseudo CDS; RNA = non-pseudo RNA features; pseudogenes = pseudo genes of any type. For the PGAP build these equal PGAP's own summary (5,694 = 5,384 + 125 + 185).

`metadata.json` (built by `scripts/ncbi_metadata.py`, indented, ~3 KB) holds a `build` section (a copy of `genome.json` `annotation`, plus `genome_file`) and otherwise only values present in the NCBI reports: `accession`, `paired_accession`, `organism`, `strain`, `tax_id`, `assembly` (name, level, status, RefSeq category, release date, submitter, BioProject, BioSample), `stats` (total length, GC%, replicon/contig counts, N50), `annotation` (provider, release date, gene counts), `checkm`, `ani_best_match`, `replicons` (RefSeq id matching `genome.json`, name, type, GenBank accession, length, GC%), `ncbi_url` and `source_files`.

---

## 7. Working conventions

- **Language:** English for everything: code, comments, docs, UI text, commit messages.
- **Git:** Claude commits in the local folder; Naila reviews and runs `git push`.
- **Credentials:** this repository uses the personal account `nailasoler` through `gh` (local config in `.git/config`: empty `credential.helper` + `!gh auth git-credential`). The global git config keeps the lab account (LaPAM-USP). Do not change the global config.
- **Commits:** small, with imperative English messages (`Add genome view ruler`).
- **Code:** JavaScript split into small modules by responsibility (data loading, scale/ruler, feature rendering, navigation, tooltip, details panel, sequences).
- **Testing:** before each commit, serve locally and check in the browser:
  ```bash
  python -m http.server 8000   # open http://localhost:8000
  ```
- **Data validation:** after every data build run `scripts/validate_data.py` (exit code 0 = pass). It checks that:
  - feature counts per type match the GBFF;
  - a few + strand and − strand genes have coordinates and sequences matching NCBI;
  - every translation matches `/translation` (honouring `/transl_except`, e.g. selenocysteine; partial CDS are checked without start/stop rules);
  - every feature is inside its replicon, ids are unique, and `metadata.json` (replicons, build counts) agrees with `genome.json`.

---

## 8. Milestones to v1

| Version | Deliverable |
|---|---|
| v0.1 | Layout: fixed sidebar (Genome view active, Feature 2 and 3 disabled) and an empty main area, published on Pages |
| v0.2 | `environment.yml` and `scripts/gbff_to_json.py`; genome data in `data/` |
| v0.3 | Genome view: ruler, blocks by strand, colors, legend, pan and zoom |
| v0.4 | Minimap, replicon selector, search and "go to position" |
| v0.5 | Full tooltip and details panel |
| v0.6 | nt/aa sequences: copy and download FASTA |
| v1.0 | Visual polish, README with instructions and screenshots, GitHub release |

---

## 9. Roadmap after v1

- **Extra tracks with checkboxes:** promoters (GFF), terminators, regulatory sites, GC content/GC skew, mobile elements, resistance and virulence genes.
- **More *K. pneumoniae* genomes** in the genome selector.
- **User GBFF upload**, parsed in the browser (JavaScript parser), no server.
- **Downloadable version** that runs locally.
- **Circular view** of the chromosome and plasmids.
- **Features 2 and 3** in the sidebar, to be defined.

---

## 10. Open questions

- [x] Which genome/strain goes into v1? → *K. pneumoniae* subsp. *pneumoniae* HS11286, RefSeq reference genome **GCF_000240185.1** (ASM24018v2): 1 chromosome (5,333,942 bp) + 6 plasmids (pKPHS1–6), 5,682,322 bp in total. Closed 2026-11-30.
- [x] Is the annotation from NCBI (PGAP) or our own? → Our own: Naila's PGAP 2025-05-06.build7983 reannotation of GCF_000240185.1 (2026-12-01), with gene symbols; the RefSeq file stays as reference. Closed 2026-12-02.
- [ ] The reannotation uses PGAP's temporary locus tags (`pgaptmp_*`), unrelated to RefSeq `KPHS_*`. Rerun with a permanent prefix, add a cross-reference to the RefSeq tags, or keep them?
- [ ] pKPHS2's replication initiation gene crosses the origin and is split into two partial CDS because PGAP treated the plasmid as linear. Fix upstream (circular topology in the PGAP input) or accept?
- [ ] License (suggestion: MIT).
- [ ] Color palette for feature types: **proposed in v0.3** (table in 3.4, including tmRNA and misc_feature); waiting for Naila's approval. The reannotation adds `ncRNA` (11, green), pseudogenes (185, grey dashed) and `regulatory` riboswitches (9, drawn as "other").
- [ ] What will Feature 2 and Feature 3 be?

---

## 11. Decision log

| Date | Decision |
|---|---|
| 2026-11-30 | Public repository `nailasoler/kpmap` created; GitHub Pages enabled from the root of `main`. |
| 2026-11-30 | Custom viewer (HTML + JS + D3, no build) instead of igv.js/JBrowse. |
| 2026-11-30 | Data prepared in Python (Biopython), converted from GBFF to JSON + plain-text sequence. |
| 2026-11-30 | English is the project language for code, docs, UI and commits. |
| 2026-11-30 | v0.1: sidebar features are declared in one list in `assets/js/main.js` (`enabled` + `render`) with hash routing (`#genome`); each feature lives in its own module (`genome-view.js`). Unknown or disabled hashes fall back to Genome view. `.nojekyll` added at the root. D3 is vendored in v0.3, when it is first needed. |
| 2026-11-30 | v0.2: v1 genome is HS11286, GCF_000240185.1. Raw files go in `raw/<accession>/` as downloaded from NCBI Datasets; the assembly accession is the genome id and the `data/` folder name. |
| 2026-11-30 | v0.2: `translation` is stored only at the top level of a feature, not duplicated in `qualifiers` (~2 MB saved). Top-level `locus_tag`/`gene`/`product` are `null` when absent. |
| 2026-11-30 | v0.2: `data/<accession>/metadata.json` built from the NCBI jsonl reports feeds a fixed genome info box above the genome view. |
| 2026-11-30 | v0.3: D3 v7.9.2 vendored as a classic script (`assets/js/vendor/d3.min.js`, ISC licence kept next to it); modules get it through `assets/js/d3.js`. |
| 2026-11-30 | v0.3: map coordinate space: base *i* occupies [*i*−1, *i*], so a feature spans [start−1, end]; pan/zoom via `d3.zoom`, clamped to the replicon and a 100 bp minimum window. |
| 2026-11-30 | v0.3: SVG kept (no Canvas). Measured in headless Chromium (wheel step until the second animation frame, whose floor is ≈ 33 ms): whole chromosome with 5,404 individual blocks ≈ 65 ms; with merged paths above 200 bp/px ≈ 33 ms, i.e. the redraw fits in one frame. |
| 2026-11-30 | v0.3: misc_feature drawn in a thin, faint lane next to the axis instead of being stacked with genes; labels use `locus_tag`. |
| 2026-12-02 | Raw convention: NCBI originals in `raw/<accession>/` are never modified; derived annotations live in their own file (`genomic.<variant>.gbff`) with provenance in `ANNOTATION.md`, and `build.json` selects the annotation the build uses. |
| 2026-12-02 | GCF_000240185.1 is built from `genomic.reannotated.gbff` (PGAP 2025-05-06.build7983, run by Naila, 2026-12-01). Replicon names, topology, organism and strain come from `genomic.gbff`; the build stops if sequences differ (all 7 identical). |
| 2026-12-02 | Info box gene/feature counts and annotation label come from the build (`metadata.json` `build`), not from the NCBI assembly report. |
| 2026-12-02 | Feature names: gene symbol, else `locus_tag`, else id, for labels, hover titles, tooltip and search (reverts the v0.3 locus_tag-only labels now that symbols exist). |
| 2026-12-02 | New scripts `build_genome.py` (one-command build per `build.json`) and `compare_builds.py`; `validate_data.py` now handles `/transl_except` and partial CDS. |
