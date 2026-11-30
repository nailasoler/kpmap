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

- A single genome, provided by Naila (GBFF file).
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
│  KpMap       │  [Genome ▾]  [Replicon ▾]  [search gene/locus] [go to pos]│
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

### 3.3 Genome view

- **Gene blocks:** rectangles with an arrowhead showing the strand; the + strand sits above the axis and the − strand below. Overlapping genes are stacked into rows.
- **Colors by feature type:** CDS, tRNA, rRNA, ncRNA/misc_RNA, pseudogene, repeat_region, mobile_element. A legend is always visible.
- **Labels:** gene name (`/gene`), or the `locus_tag` when there is none; shown only when they fit inside the block.
- **Ruler:** coordinates in bp/kb that adapt to the zoom level.
- **Minimap:** the whole replicon with the current window highlighted; clicking or dragging on it moves the view.
- **Navigation:**
  - mouse drag = pan;
  - mouse wheel / + and − buttons = zoom;
  - search box for `gene`, `locus_tag` or `product`;
  - "go to" box for a coordinate (`1200000` or `1.2Mb`).
- **Replicon selector:** chromosome and plasmids, when the GBFF has more than one record.

### 3.4 Tooltip (hover)

Shows everything available in the GBFF for the feature:

- type, `locus_tag`, `gene`, `product`;
- replicon, **start**, **end**, **strand** (+/−), length in bp (and in aa for CDS);
- all other qualifiers present (`old_locus_tag`, `protein_id`, `EC_number`, `db_xref`, `note`, `inference`, `GO_*`, etc.), except `translation` (too long for a tooltip).

### 3.5 Details panel (click)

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
│       ├── vendor/       # d3.min.js
│       └── ...           # viewer modules
├── data/                 # processed data loaded by the site (JSON + sequence)
├── raw/                  # original files (GBFF, GFF)
├── scripts/              # Python data-preparation scripts
├── notes/
│   └── PROJECT.md        # this file
├── environment.yml
├── README.md
└── LICENSE
```

---

## 6. Data model

`scripts/gbff_to_json.py` reads `raw/<genome>.gbff` and writes:

```
data/<genome_id>/
├── genome.json           # metadata + replicons + features
└── <replicon_id>.seq     # each replicon's sequence, plain text, no line breaks
```

`genome.json`:

```json
{
  "id": "kpn_XXXX",
  "organism": "Klebsiella pneumoniae",
  "strain": "XXXX",
  "source_file": "raw/XXXX.gbff",
  "replicons": [
    { "id": "NZ_CP000000.1", "name": "chromosome", "type": "chromosome",
      "length": 5333942, "topology": "circular", "seq_file": "NZ_CP000000.1.seq" }
  ],
  "features": [
    {
      "id": "KP_00001",
      "replicon": "NZ_CP000000.1",
      "type": "CDS",
      "start": 190, "end": 255, "strand": 1,
      "parts": [[190, 255]],
      "locus_tag": "KP_00001", "gene": "thrL", "product": "thr operon leader peptide",
      "pseudo": false,
      "qualifiers": { "protein_id": ["WP_..."], "inference": ["..."] },
      "translation": "MNRISTTTITTITITTGNGAG"
    }
  ]
}
```

Conventions:

- **1-based, inclusive coordinates**, as in GenBank. `start` < `end` always; strand goes in `strand` (1 or −1).
- **Compound locations** (`join`, features spanning the origin of circular replicons) are stored in `parts`, a list of intervals in biological order.
- **Qualifiers** are stored as lists, exactly as in the GBFF; `locus_tag`, `gene`, `product` and `translation` are also copied to the top level for quick access.
- `gene` features that only duplicate a CDS/RNA are merged into it; `source` is not drawn.
- A gene's nucleotide sequence is extracted from the `.seq` file in the browser (using `parts` and reverse complement), so sequence data is not duplicated in the JSON.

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
- **Data validation:** after generating the JSON, check that:
  - feature counts per type match the GBFF;
  - a few + strand and − strand genes have coordinates and sequences matching NCBI;
  - the translation (if generated) matches `/translation`.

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

- [ ] Which genome/strain goes into v1 (NCBI accession or own file)?
- [ ] Is the annotation from NCBI (PGAP) or our own (Bakta/Prokka)?
- [ ] License (suggestion: MIT).
- [ ] Color palette for feature types.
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
