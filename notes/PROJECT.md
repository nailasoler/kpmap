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

- Two assemblies, three datasets:
  - *K. pneumoniae* subsp. *pneumoniae* HS11286, **GCF_000240185.1** (ASM24018v2, complete genome, RefSeq reference genome) with **two annotations**: the NCBI RefSeq annotation (2020-06-02, **site default**) and Naila's PGAP reannotation (2025-05-06.build7983, with gene symbols; see `raw/GCF_000240185.1/ANNOTATION.md`);
  - *K. pneumoniae* ATCC 10031, **GCF_051400875.1** (ASM5140087v1, **draft**: 60 unplaced scaffolds) with its NCBI RefSeq annotation (NCBI PGAP 6.10, 2025-07-19).
- **Datasets:** a dataset is one assembly + one annotation. A genome/annotation selector switches between them; more assemblies are added by data only (a new `raw/<accession>/` with `build.json`, then the build), with no code changes.
- Search across all replicons of a dataset (genes, identifiers, products, qualifiers, coordinates).
- Layout with a fixed left sidebar and a main area.
- **Genome view** as the home page and the only active feature.
- Genes drawn as blocks over genomic coordinates, split by strand.
- Navigation: drag (pan), zoom, search by gene/locus_tag, and go to a coordinate.
- Tooltip on hover and a details panel on click.
- Nucleotide and amino acid sequences: copy and download as FASTA.

**Not yet (see roadmap, section 9):**

- User GBFF upload, downloadable local version.
- Extra tracks (promoters from GFF, etc.). Space for the tracks panel is already reserved in the layout.

---

## 3. Interface

### 3.1 Overall layout

```
┌──────────────┬────────────────────────────────────────────────────────┐
│  KpMap       │  Genome / annotation [HS11286 · GCF_000240185.1 · NCBI RefSeq (2020) ▾] │
│              ├────────────────────────────────────────────────────────┤
│              │  Genome info box: organism, strain, accession, size, GC, │
│              │  genes, annotation, cross-ref, replicons (metadata.json) │
│              ├────────────────────────────────────────────────────────┤
│              │  Genome view [Replicon ▾] [−][+][Whole replicon] [search…] 1–20,000 │
│              ├────────────────────────────────────────────────────────┤
│ ▸ Genome view│  Legend · minimap (whole replicon, window rectangle)     │
│   Feature 2  │  Coordinate ruler (bp / kb / Mb)                         │
│   Feature 3  │  + strand   ▭▭▶  ▭▭▭▶   ▭▶      ▭▭▭▭▶                    │
│              │  ─────────────── axis ───────────────────────────────── │
│              │  − strand      ◀▭▭▭    ◀▭▭      ◀▭▭▭▭                     │
│              │  sequence (zoomed in): + / − genome, feature rows, aa    │
│              │  [Download replicon FASTA]                  A C G T N key│
│              │  [ extra tracks, later ]                                 │
│              ├────────────────────────────────────────────────────────┤
│              │  Details panel: summary, qualifiers, nt/aa sequences     │
└──────────────┴────────────────────────────────────────────────────────┘
```

**URL state.** The hash holds the view, so reloading or sharing a link opens the same place:
`#dataset=GCF_000240185.1/pgap-2025&replicon=NC_016845.1&start=1251826&end=1255644&feature=pgaptmp_001470`.
Keys: `view` (sidebar feature; omitted for the Genome view), `dataset`, `replicon`, `start`, `end` (1-based inclusive window), `feature` (selected feature id). Pan/zoom updates it with `history.replaceState` (debounced, no history spam); editing the hash by hand or moving through history applies it. Unknown datasets fall back to the catalog default with a notice; unknown replicons to the first chromosome; windows are clamped to the replicon. Legacy `#genome` links open the default view.

### 3.2 Left sidebar

- Fixed, simple, always visible (about 200–220 px wide).
- Items:
  - **Genome view**: active and selected; it is the home page.
  - **Feature 2**, **Feature 3**: light grey and not clickable (`aria-disabled="true"`, `cursor: not-allowed`, no link). Placeholders for upcoming features.
- New features are added as new items; when one is ready, its item stops being grey.

### 3.3 Genome info box

- Fixed box at the top of the Genome view, above the toolbar and the map. Always shown (not collapsible) and independent of the selected gene. It scrolls with the page (not sticky), so it does not take vertical space from the map.
- Shows the **selected dataset**. Content comes from `data/<accession>/metadata.json` (section 6); fields missing there are not shown, never guessed. Assembly facts come from the NCBI reports; **gene and feature counts, the annotation label and the cross-reference summary come from the selected annotation's entry** in `annotations`, so they always describe the annotation actually drawn. The NCBI report's gene counts are used only when that entry is missing.
- Header: organism name (taxon in italics, rank words such as `subsp.` upright, strain in bold), badges for RefSeq category and assembly level, and an **NCBI ↗** link to the assembly page (a plain link: the site makes no external requests).
- Grid of key/value pairs: assembly accession and name, paired GenBank accession, total size, GC%, genes (total, protein-coding, RNA, pseudogenes), features (total, how many with a gene symbol; per-type counts on hover), annotation (label · tool version · date, "based on …"; e.g. *PGAP reannotation · NCBI PGAP 2025-05-06.build7983 · 2026-12-01 (based on NCBI RefSeq 2020-06-02)*, or *NCBI RefSeq · 2020-06-02*), cross-ref (when the annotation has one: *5,440 of 5,694 genes linked to refseq (4,857 identical coordinates, 583 same stop codon)*), assembly release date, BioProject, BioSample, CheckM completeness/contamination, submitter.
- Header: when the NCBI organism name does not contain the strain (e.g. *Klebsiella pneumoniae* + ATCC 10031), the strain is appended in bold.
- **Strain** line when the NCBI strain field lists several names (MGH 78578: *ATCC 700721; MGH 78578*); the header then uses the name the organism ends with. **Tracks** line when the dataset has tracks (`TSS (Kim 2012) · 3,143`, DOI as tooltip).
- Draft assemblies (level other than *Complete Genome*) get a **Pieces** line: scaffolds · contigs · contig N50.
- Replicon row: one chip per replicon (display name, length, GC%), chromosome highlighted. With more than 12 replicons (draft assemblies) the chips are collapsed under *Replicons (N) · largest …, smallest … · show all*.
- If `metadata.json` cannot be loaded, the box shows a short error message and the rest of the view still works.

### 3.4 Genome / annotation selector

- A dropdown **above the info box** listing every dataset in `data/catalog.json`, grouped with `<optgroup>` by organism/strain. Option text: strain · accession · annotation short label, e.g. *HS11286 · GCF_000240185.1 · NCBI RefSeq (2020)* and *HS11286 · GCF_000240185.1 · PGAP reannotation (2025)*; the annotation description is the option's tooltip.
- The strain shown is `strain_label` from `build.json` when set (MGH 78578, whose NCBI strain field is *ATCC 700721; MGH 78578*), else the NCBI strain: *MGH 78578 · GCF_000016305.1 · NCBI RefSeq (2025)*.
- First visit: the catalog's `default` dataset (an assembly with `"site_default": true` in its `build.json`, with its `default_annotation`).
- Selecting a dataset reloads the info box, map, legend and search index.
- **Same assembly, other annotation:** the current replicon and visible region are kept, so two annotations can be compared at the same place. The selection is cleared (feature ids differ between annotations). Another assembly opens on its first chromosome, bases 1–20,000.

### 3.5 Genome view

- **Start view:** the dataset's first chromosome (HS11286: `NC_016845.1`), bases 1–20,000, unless the URL says otherwise.
- **Gene blocks (DNAPlotter style):** pentagons whose point shows the strand: the + strand sits above the axis with arrowheads pointing right, the − strand below with arrowheads pointing left. Blocks narrower than 4 px are plain rectangles. Overlapping features on a strand are stacked into rows (greedy packing; HS11286 needs at most 2 rows per strand). The map height is fixed per replicon, so it does not jump while panning.
- **misc_feature and assembly_gap:** not stacked with genes. Drawn as a thin (4 px), faint (45% opacity) bar in their own lane right next to the axis, on the strand's side, so they never hide or displace genes. Assembly gaps (runs of N in draft assemblies) are red.
- **Colours by feature type** (proposed palette, built from the dataviz reference palette and checked with its validator). A legend above the map lists the types present in the replicon.

  | Type | Colour | Note |
  |---|---|---|
  | CDS | `#257de0` blue | |
  | tRNA | `#f47230` orange | |
  | rRNA | `#00b894` aqua | |
  | tmRNA | `#a23b72` plum | these four pass every pairwise check (colour-blind ΔE ≥ 12.6, normal vision ΔE ≥ 21) |
  | ncRNA / misc_RNA | `#008a17` green | 11 in the PGAP annotation |
  | repeat_region | `#f2a600` yellow | not in HS11286 |
  | mobile_element | `#6a4ce2` violet | not in HS11286 |
  | pseudogene | `#9a9a9a` grey, dashed outline | any type with `pseudo: true`; 186 in the PGAP annotation, none in RefSeq |
  | misc_feature | `#7d7366` at 45% opacity | thin mark in the axis lane |
  | assembly_gap | `#cf222e` at 45% opacity | thin mark in the axis lane; 12 in ATCC 10031 |
  | other | `#b5b0aa` | any other type |

  The last group is not pairwise-safe with the first four, so those types rely on secondary cues (legend, labels, tooltip, dashed outline). Label text is white or dark, whichever contrasts more with the fill.
- **Feature names (everywhere):** the gene symbol (`/gene`) when present, else `locus_tag`, else the feature `id` (`featureName()` in `assets/js/format.js`). Used by map labels, hover titles, the tooltip and search results.
- **Labels:** the feature name, centred on the visible part of the block, shown only when it fits.
- **Legend:** the "other" entry lists the types it covers (e.g. `other (regulatory)`).
- **Ruler:** ticks on base centres, labels in bp, kb or Mb with just enough decimals for the zoom level; edge labels stay inside the map.
- **Wide zoom:** above 200 bp per pixel (median gene under ~4 px), genes are drawn as one merged path per strand, row and colour (no arrowheads, labels or per-gene hover). The whole chromosome then redraws within a frame. Zoom in for per-gene detail.
- **Rendering:** SVG with D3; only features overlapping the window (plus 25% on each side) are drawn, redrawn in `requestAnimationFrame`. Canvas was not needed (see decision log).
- **Minimap** (30 px, above the ruler, aligned with the plot area): the whole current replicon; every gene/RNA is a faint 1-px tick (binned per pixel), + strand above the midline and − strand below; assembly gaps are red full-height ticks. The visible window is a blue rectangle (at least 4 px wide).
  - click anywhere: the view is centred there (same span), and the drag continues from that point;
  - drag the rectangle: pans (span kept, clamped to the replicon); pointer capture keeps the drag going outside the strip;
  - updates live on pan, zoom, replicon change and dataset change (it is part of the map component and rebuilt with it).
- **Navigation:**
  - mouse drag = pan; horizontal wheel / trackpad swipe = pan;
  - mouse wheel (zooms around the pointer) / + and − buttons (×2 around the centre) = zoom; **Whole replicon** button;
  - keyboard on the focused map: ←/→ pan 20% of the window, + / − zoom, 0 whole replicon;
  - zoom is clamped to the replicon and to a minimum window of 40 bp (~18 px per base at 1024 px window width, so sequence letters are readable); a readout shows the visible window (`1–20,000 (20.0 kb)`);
  - search box next to **Whole replicon** (see *Search* below), which also replaces the planned "go to" box;
  - clicking a gene selects it (outlined; a click that moves less than 4 px is not a drag).
- **Replicon selector:** a dropdown in the toolbar (display name · id; type, length and topology as tooltip). Switching opens the replicon at bases 1–20,000.
- **Replicon display names:** when all replicon names of an assembly share a long prefix (draft assemblies: `DVT3089_S244_R1_001_(paired)_contig_1`), the prefix is dropped for display (`contig_1`), cut at a separator so no token is split (`labelReplicons()` in `format.js`). Display only: data keep the full names; search accepts the id, the full name or the short label (`contig_7:1000-5000`).
- **Selection:** click a gene (or lane feature) to select it: dark outline at every zoom level (also over merged blocks), details panel below the map, `feature=` in the URL. Clicking empty map space or pressing **Esc** (outside text fields) clears it.

#### Sequence view

Below the gene lanes, inside the map (same SVG, same pan/zoom, aligned base by base with the ruler; base *i* is drawn over [*i*−1, *i*]). Only the visible bases are drawn (`sequence-view.js`). The replicon sequence is loaded from the shared `.seq` file the first time it is needed (cached per replicon).

- **Zoom levels** (pixels per base in the plot):
  - **letters**, ≥ 8 px: monospace letters on coloured cells; protein rows shown; the ruler adds a tick on every base (labels every 5–10 bases);
  - **bars**, 2–8 px: thin coloured bars, no letters, no protein rows (feature rows become solid bars in their map colour);
  - **hidden**, < 2 px: a one-line hint, e.g. *Zoom in to see the sequence (windows of 482 bp or less)*.
  The request said "intermediate (under ~2 px per base)": read as the band down to ~2 px per base, hidden below that.
- **Rows:**
  1. genome + strand: the replicon/contig sequence;
  2. genome − strand: its complement, directly below (+ / − in the left margin);
  3. **feature rows**: every feature of the replicon (CDS, RNA, misc_feature, regulatory, assembly_gap, …) overlapping the view, its bases drawn only over its own `parts`; − strand features show the complement-strand bases. Overlapping features are stacked; the packing covers the whole replicon and is computed once, so rows do not jump while panning (HS11286 RefSeq chromosome: 4 rows, the others ≤ 2). Each feature has a small label (gene symbol or `locus_tag`, with → or ← for the strand) at the left of its visible part. Feature rows use the feature's map colour (tinted behind letters, solid as bars). The selected feature is outlined (bases and protein row).
  4. **protein rows** under each translated CDS: the amino acids of `/translation`, one per codon, centred under the codon's three bases, following the reading direction (left to right on +, right to left on −; codons of joins follow `parts`, `/codon_start` is honoured); codon cells alternate two tints so codon boundaries are visible; the stop codon is shown as a red `*`. Pseudogenes and features without a translation have no protein row.
- **Base colours** (validated with the dataviz palette script against every pair: colour-blind ΔE ≥ 10.2, normal vision ≥ 21.8; close to the usual nucleotide colours): A `#00b894` aqua, C `#257de0` blue, G `#f2a600` amber, T `#ec4647` red, N `#9a9a9a` grey, other IUPAC codes light grey. Letter colour (white or dark) is chosen for contrast; a small **A C G T N** key sits under the map. A and G are below 3:1 contrast on white, so letters (close zoom) and the key carry the identity too.
- **Interaction:** clicking a feature row (or protein row) selects that feature, like its block; hovering shows its tooltip; dragging and wheel zoom work over the whole sequence view.
- **Download replicon FASTA** button under the map, for the current chromosome/plasmid/contig: `<replicon id>.fna`, header `>accession name length bp` (e.g. `>NC_016841.1 pKPHS6 1308 bp`, `>NZ_JBPSDU010000052.1 DVT3089_S244_R1_001_(paired)_contig_52 1050 bp`), 60 characters per line, built in the browser from the `.seq` file.
- **Height:** the map grows by the sequence view's height (fixed per replicon and mode: letters ≈ 50 px + 49 px per feature row, bars ≈ 34 px + 21 px per row, hidden 24 px).
- **Performance:** genome rows are one SVG path per base colour; letters and cells are keyed d3 joins of the visible bases only (≈ 300 elements at close zoom), redrawn in `requestAnimationFrame`; panning stays within one frame in both modes (measured at 1280 and 1024 px).

#### Search

- Searches **every replicon of the selected dataset**. The index is built once per dataset in the browser (≈ 60–90 ms for HS11286) right after the map appears; queries take a few ms. Typing is debounced (150 ms).
- **Coordinates** jump directly (Enter): `1200000`, `1,200,000`, `1.2Mb`, `850kb`, `5 kb`, ranges `100000-120000`, `1.2Mb..1.25Mb`, `1.2-1.3Mb`, and replicon-qualified `NC_016845.1:100000-120000`, `NC_016845:5000`, `pKPHS1:5000` (replicon id, id without version, or name; case-insensitive). An unqualified position refers to the current replicon, or to the chromosome when it does not fit there; plain numbers must be whole bases and larger numbers than any replicon are searched as text (e.g. a GeneID). A position is shown centred in a window of the current span (at most 20 kb) with a dashed red marker; a range is shown exactly. A qualified position outside its replicon gives a clear message.
- **Features**, case-insensitive, ranked by tier, then replicon order, then position:
  1. exact gene symbol;
  2. exact `locus_tag`, `protein_id` (also without version or `extdb:` prefix) or RefSeq cross-reference (`refseq_locus_tag`, `refseq_protein_id`);
  3. gene symbol prefix;
  4. substring of `product`;
  5. substring of any other qualifier (`EC_number`, `note`, `db_xref`, `inference`, `old_locus_tag`, `gene_synonym`, …).
  Partial matches (tiers 3–5) need at least 2 characters. Translations and sequences are never searched.
- **Enter:** jumps directly when there is exactly one exact match (tiers 1–2; features of one gene sharing a `locus_tag`, e.g. dnaX's pseudogene CDS and its Rfam element, count once) or exactly one result; otherwise it highlights the first result.
- **Dropdown** under the box: name (symbol or `locus_tag`), the `locus_tag` beside a symbol, `replicon:start–end(strand)`, product, and which field matched, with the matched text highlighted. First 50 shown with "50 of N results"; "No matches" when empty. It opens to the right of the box, or to the left when there is more room there, and never covers the sidebar.
- **Keyboard:** ↑/↓ move, Enter chooses, Esc closes (a second Esc clears the box). Mouse hover and click work too.
- **Choosing a result** switches replicon if needed, zooms to the feature with padding on both sides (half the feature length, at least 150 bp), and selects it (outline + details panel + `feature=` in the URL).

### 3.6 Tooltip (hover)

Shown after a short delay (250 ms) when the pointer rests on a gene block or lane feature; moves with the pointer, flips to stay inside the viewport, `pointer-events: none` (never blocks dragging or clicks). Hidden on pointer down, wheel, drag/zoom and when leaving the map. Not available on merged blocks (wide zoom). The browser's native `<title>` tooltips were removed.

Content (`tooltip.js`):

- heading: the feature name (gene symbol, else `locus_tag`) with badges for the type and the **pseudogene** / **partial** flags;
- `gene`, `locus_tag`, `product`, replicon (display name and id), **start**, **end**, **strand** (+/−), length in bp (and aa for CDS with a translation), parts for compound locations;
- **RefSeq** cross-reference when present: `refseq_locus_tag` · `refseq_protein_id` (match type);
- then every other qualifier, values joined with " · ", except `translation`. Values longer than 140 characters are truncated with "…".

### 3.7 Details panel (click)

Below the map for the selected feature (`details.js`).

- **Header:** name, `locus_tag` beside a symbol, type / pseudogene / partial badges, **Clear selection (Esc)** button.
- **Summary:** product, location (replicon display name, id linked to NCBI Nucleotide, start–end, strand), parts for compound locations (biological order), length (bp, aa), and the **RefSeq link** (`refseq_locus_tag` · `refseq_protein_id` with the `refseq_match` type next to them).
- **Qualifier table:** every qualifier in file order (derived `refseq_*` qualifiers are labelled and marked as added by KpMap), multiple values on separate lines, `translation` left to the sequences.
- **Links to NCBI** (new tab, `rel="noopener noreferrer"`; plain links, nothing is requested on load): `protein_id` and `refseq_protein_id` (RefSeq-style accessions only; PGAP's local `extdb:` ids are not linked) → NCBI Protein; `db_xref` `GeneID:` → NCBI Gene, `taxon:` → NCBI Taxonomy; `locus_tag` (not temporary `pgaptmp_*`), `refseq_locus_tag`, `old_locus_tag` → NCBI Gene search; RefSeq accessions inside `inference`/`note` (e.g. `RefSeq:WP_…`) → NCBI Protein; replicon id → NCBI Nucleotide.
- **Nucleotide sequence** (v0.6): built in the browser from the shared `data/<accession>/<replicon>.seq` (loaded once per replicon and cached) using `parts` in biological order, each reverse-complemented on the − strand (IUPAC codes complemented, N stays N); the info line gives the length, "reverse complement (− strand)" and the number of ambiguous bases. Same rule as `validate_data.py`, which checks it against Biopython for every feature.
- **Amino acid sequence** (CDS): the annotation's `/translation` (the build computes one with table 11 only if a non-pseudo CDS lacks it, marked `translation_note: computed`). Pseudogenes and features without a translation show the nucleotide sequence only, with a short note (e.g. *No protein sequence: pseudogene (frameshifted); the annotation has no translation.*).
- **Copy** (Clipboard API, hidden-textarea fallback) and **Download FASTA** (Blob + object URL) for each sequence. FASTA header `>locus_tag gene product [replicon:start-end(strand)]` with the replicon id, `+`/`-`, missing parts omitted (e.g. `>pgaptmp_000263 mioC FMN-binding protein MioC [NC_016845.1:382-822(-)]`); 60 characters per line; files named after the `locus_tag` (or id): `<locus_tag>.fna` and `<locus_tag>.faa`.

### 3.8 Tracks (v0.8, interval tracks v0.9)

Extra data drawn over an assembly, independent of its annotations (transcription start sites, transcript segments, binding sites… from studies). Tracks belong to the assembly, so they appear for every annotation of it; links to genes are stored per annotation. Data model in section 6.

- **Tracks panel** above the legend (`tracks-panel.js`), only for datasets with tracks, **grouped by source**: a group head with the source (*Kim et al. 2012*, *Seo et al. 2012*), a short citation (*PLoS Genetics 8(8): e1002867*, *BMC Genomics 13: 679*) and a **doi** link; then one checkbox per track with a colour swatch, `label · count` and a one-line legend. Groups with interval tracks add a note on how bars are drawn. Tracks with `default_on` start enabled (Kim 2012 TSS); all Seo 2012 tracks start off.
- **Loading:** the genome and the enabled tracks load first; the other tracks load in the background after the map appears (they are needed for search). Turning a track on loads it if needed.
- **URL:** `tracks=kim2012_tss,seo2012_rts` (comma-separated ids) or `tracks=none`; omitted for datasets without tracks. Kept when switching annotation of the same assembly. Opening a `feature=` that is a track feature turns its track on (and loads it).
- **Info box:** one *Tracks* line per source (`Kim 2012: TSS (Kim 2012) · 3,143; Seo 2012: 7 tracks`).
- **Lane** under the gene lanes, above the sequence view (`track-lanes.js`), one per enabled track, with its title; the map grows by the lanes' height. Track colours by position in the dataset's track list, from the dataviz categorical palette ordered so neighbouring lanes pass the colour-vision check (`validate_palette.py`, adjacent pairs): `#6a4ce2`, `#c45f00`, `#257de0`, `#d6249f`, `#008a17`, `#ec4647`, `#00a888`, `#8a6d00`; lanes are labelled, so colour is never the only cue.
  - **TSS:** a bent arrow at +1 pointing in the transcription direction, + strand above the lane's midline, − below; arrow **height ∝ log(score)** (5–17 px; the score is the study's read count, e.g. *average reads over replicates*); a faint bar (30%) over the promoter region (−50..−1 for Kim 2012). Hover shows the tooltip, click selects (thicker outline, `feature=` in the URL).
  - Above 200 bp/px (wide zoom) the lane shows one tick per TSS (no hover).
  - **Peaks** (kind `peak`): like intervals, plus a 1.5 px tick at the summit inside the bar.
  - **Intervals** (type `interval`): 7 px bars in rows, + strand rows above the lane's midline, − below (unstranded between); overlapping intervals stacked by greedy packing computed once per replicon and track (no jumping); a 1 px gap separates touching intervals. **Phase** (exponential / stationary, Seo 2012): solid = both phases (or no phase), light fill = exponential only, white with an outline = stationary only. Hover: tooltip; click: select (dark outline). Above 200 bp/px one merged path per row, no hover.
- **Sequence view:** each visible TSS of an enabled track is marked on its strand's genome row: the +1 base outlined in the track colour (thicker when selected), the region as a 3 px bar just outside the row (above + / below −). Each enabled **interval track** gets a strip between the genome rows and the feature rows: 3 px bars aligned with the bases (base *i* over [*i*−1, *i*]), one row per packing row (+ rows first, then −), same phase encoding; the strip height is fixed per replicon; clicking or hovering a bar selects / shows the feature.
- **Tooltip:** `TSS 189 (+)` and the track badge, then replicon, score, region, current gene link (`primary → thrL (KPN_RS28480), 5′UTR 1 nt`), reported gene vs current, sequence check, and every reported column as in the table.
- **Details panel:** *TSS at N (strand)*, track badge, **leaderless** badge when it applies; study citation with DOI, method/condition, location (NCBI link), score, region, current gene with a **Show gene** button, *Inside* / *Antisense to*, *Reported gene vs current* (`KPN_00005 5,354–5,710 (reported) · same stop, different start · current KPN_RS00025 5,332–5,710`), reported 5′UTR check, sequence check, +1 base; the full **As reported** table; the rules of the derived fields; the region + TSS sequence (51 nt for Kim 2012, read on the TSS strand) with **Copy** and **Download FASTA** (`>kim2012_tss-00002 TSS thrL TSS (Kim 2012) [NC_009648.1:139-189(+)]`, file `<id>.fna`).
- **Peak tracks (v0.10):** tracks whose peaks KpMap called itself carry that everywhere. The tracks panel group shows the source, an **unpublished** chip when the study has no paper, the status line (accession, contributors, since when it is public, "peaks called by KpMap from the GEO signal files"), and per condition a chip with the peaks kept, the **replicate correlation** and the **empirical FDR** of the replicate-agreement filter, in yellow when the correlation is below 0.3 (*low replicate agreement*) or the FDR is 10 % or more (*high chance pairing*). Both flags are about reproducibility; the UI says so, because the permutation control measures chance co-occurrence between replicates and not whether a site is real. The tooltip repeats the condition's *r* and FDR, both replicates' fold and q, the summit distance between them, who called the peaks and the source status, and adds a **low confidence** badge. The details panel adds the status, the peak caller version and command, the thresholds, the note that the reads are a KpMap reconstruction, a per-replicate table, the replicate agreement, the chance pairing (how many peaks pair by chance over N shuffles, with the 95 % range and the window), the sensitivity counts at other thresholds, the genes under the peak and the nearest gene start downstream on each strand.
- **Interval tooltip:** the feature name (RTS id as in the paper, Rfam name, `pORF a~b`, `RNAP 5214-5464`), track badge, replicon, location and length, phase, score, count of current genes on each strand, current CDS (pORFs), TSSs from S2 (RTSs), genome check (pORFs), linked features by relation, and the cells of up to three source rows.
- **Interval details:** title, track and phase badges; study with DOI, method, condition, reference used by the paper; location, length, phase, score; kind-specific checks (TSSs from S2, sRNA position check, pORF codons and length, number of S5 pairs, notes and id corrections); current genes on the same and on the opposite strand as buttons (**by coordinates**, per annotation); **Linked features** (e.g. a binding site's RTS, an RTS's binding sites, sRNAs, pORFs, antisense transcripts) as buttons that load and turn on the other track and select the feature; one **As reported** table per source row (`S1 row 5 (combinedRTSwithGene) · Additional file 1…`); the derivation rules; the interval's nucleotide sequence on its strand (Copy / Download FASTA `<id>.fna`, up to 100 kb) and, for pORFs, the translated peptide (`<id>.faa`).
- **Search:** track features are found by their reported text columns (gene name, `Gene ID` such as `KPN_00001`, product; for intervals also the name, the KpMap id and every text cell of their source rows, e.g. `RyhB`, `RTS_NC_009648_5311_5720_+_exp`, `seo2012_rpos-00010`) and by position (`180`, `NC_009648.1:180`: TSSs at the position, then intervals covering it); listed after the genes with the track label and `replicon:start–end(strand)`. Up to 20 shown. Choosing one switches replicon, turns its track on if needed and opens an 81 bp window (−60..+20 on its strand) for a TSS, or the padded interval.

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
│       ├── main.js (routing), sidebar.js, url-state.js (hash state)
│       ├── genome-view.js (controller), dataset-selector.js, info-box.js
│       ├── genome-map.js (map of one replicon), scale.js, ruler.js, layout.js, features.js
│       ├── palette.js, legend.js, navigation.js (replicon select, zoom, readout)
│       ├── search.js (index + query logic, no DOM), search-box.js (search UI)
│       ├── minimap.js, tooltip.js, details.js (details panel), sequence.js (extraction, FASTA, copy, download)
│       ├── sequence-view.js (base-level rows under the map)
│       ├── track-lanes.js (track lanes in the map), tracks-panel.js (track checkboxes)
│       ├── track-format.js (titles, phases and reported rows of track features)
│       └── data.js, format.js, d3.js (hands the D3 global to modules)
├── data/
│   ├── catalog.json      # every dataset; generated from raw/*/build.json (section 6)
│   └── <accession>/      # sequences + metadata per assembly, one folder per annotation
├── raw/
│   └── <accession>/      # one folder per genome, named by NCBI assembly accession
│       ├── genomic.gbff                # NCBI original: annotation + sequence (never edited)
│       ├── assembly_data_report.jsonl  # NCBI original: assembly metadata
│       ├── sequence_report.jsonl       # NCBI original: one line per replicon
│       ├── genomic.<variant>.gbff      # derived annotation, e.g. genomic.reannotated.gbff (never edited)
│       ├── ANNOTATION.md               # provenance of every derived annotation
│       ├── build.json                  # the assembly's annotations (datasets) and defaults
│       ├── tracks.json                 # optional: extra tracks (studies, files, columns)
│       ├── TRACKS.md                   # provenance and checks of every track
│       ├── tracks/<source>/            # track source files as downloaded, one folder per source (never edited)
│       └── tracks/<source>/checksums.md5  # when the files are too large for git (fetched by a script)
├── scripts/
│   ├── build_genome.py   # the build: all annotations of an assembly + validation + data/catalog.json
│   ├── gbff_to_json.py   # one GBFF -> genome dict (+ .seq files)
│   ├── crossref.py       # cross-reference between two annotations of an assembly
│   ├── ncbi_metadata.py  # jsonl reports + annotation summaries -> data/<accession>/metadata.json
│   ├── validate_data.py  # checks one dataset against the GBFF it came from
│   ├── build_tracks.py   # raw/<acc>/tracks.json -> data/<acc>/tracks/<track_id>.json (run by build_genome.py)
│   ├── track_seo2012.py  # reader for the Seo 2012 tables (interval tracks, built together)
│   ├── fetch_chipexo2025.sh # downloads GEO GSE226119, checks checksums.md5, extracts (files not in git)
│   ├── chipexo_signal.py # GSE226119 coverage -> reconstructed read 5' ends (BED)
│   ├── chipexo_correlation.py # replicate agreement per condition
│   ├── chipexo_peaks.sh  # MACS3 per sample
│   ├── chipexo_merge.py  # keeps the peaks both replicates support (+ sensitivity check)
│   ├── chipexo_permutation.py # shuffles one replicate: chance pairing and empirical FDR per condition
│   ├── chipexo_enrichment.py # kept peaks vs Kim 2012 TSSs and Seo 2012 sites, against a shuffled baseline
│   ├── track_chipexo2025.py # reader: the called peaks -> interval tracks
│   ├── validate_tracks.py # checks a built track against its raw tables and the genome sequence
│   └── compare_builds.py # differences between two builds (counts, tags, coordinates, translations)
├── notes/
│   └── PROJECT.md        # this file
├── environment.yml
├── README.md
├── CITATION.cff        # how to cite the tool (the data sources are cited separately)
├── LICENSE             # MIT: the code
└── LICENSE-DATA        # CC BY 4.0: the data and documentation produced here
```

---

## 6. Data model

**Datasets.** A *dataset* is one assembly + one annotation, with id `<accession>/<annotation_id>` (e.g. `GCF_000240185.1/pgap-2025`). Sequences belong to the assembly and are shared; features belong to the annotation.

**Raw input convention:**

- Each assembly lives in `raw/<accession>/`, where `<accession>` is the NCBI assembly accession (e.g. `GCF_000240185.1`); it maps to `data/<accession>/`.
- **Originals are untouched:** `genomic.gbff`, `assembly_data_report.jsonl` and `sequence_report.jsonl` stay exactly as downloaded from NCBI Datasets.
- **Derived annotations get their own file** next to the original, `genomic.<variant>.gbff` (e.g. `genomic.reannotated.gbff`), and are never edited either. A new run means a new file, or replacing the file together with an updated `ANNOTATION.md`.
- **`ANNOTATION.md`** records, for every derived annotation: tool, version, date, who ran it, run details, known artifacts and what changed compared with the original (from `scripts/compare_builds.py`).
- **`build.json`** lists the assembly's annotations. Each needs `id` (folder name under `data/<accession>/`), `label` (info box), `short_label` (selector), `file` (GBFF in the same folder) and `description`; optional `tool`, `version`, `date`, `based_on`, `provenance`, and `crossref` (`{"annotation": <id>, "prefix": <p>}`). At the top: `default_annotation`, optional `reference_file` (the NCBI original: replicon names, types, topology, organism and strain come from it, because PGAP output marks every record linear and drops `/plasmid` and strain) and optional `"site_default": true` (this assembly opens first). Without `build.json`, `genomic.gbff` is built as a single annotation `ncbi`.

  ```json
  { "site_default": true, "reference_file": "genomic.gbff", "default_annotation": "refseq",
    "annotations": [
      { "id": "refseq", "label": "NCBI RefSeq", "short_label": "NCBI RefSeq (2020)", "file": "genomic.gbff",
        "description": "RefSeq annotation distributed with the assembly ...", "tool": "NCBI RefSeq", "date": "2020-06-02" },
      { "id": "pgap-2025", "label": "PGAP reannotation", "short_label": "PGAP reannotation (2025)",
        "file": "genomic.reannotated.gbff", "description": "...", "tool": "NCBI PGAP",
        "version": "2025-05-06.build7983", "date": "2026-12-01", "based_on": "NCBI RefSeq 2020-06-02",
        "provenance": "raw/GCF_000240185.1/ANNOTATION.md", "crossref": { "annotation": "refseq", "prefix": "refseq" } } ] }
  ```

**Build** (from the repository root, in the `kpmap` conda environment):

```bash
python scripts/build_genome.py --all                 # every raw/<accession>/, then data/catalog.json
python scripts/build_genome.py GCF_000240185.1       # one assembly, then data/catalog.json
python scripts/build_genome.py --catalog-only        # only rewrite data/catalog.json
python scripts/compare_builds.py data/<acc>/<a>/genome.json data/<acc>/<b>/genome.json   # compare two annotations
```

Per assembly the build:

1. checks that every annotation GBFF (and the reference) has the **same replicons with identical sequences**, and stops before writing anything if not, naming the replicon and the first differing position;
2. writes the shared `data/<accession>/<replicon>.seq` once;
3. converts every annotation to `data/<accession>/<annotation_id>/genome.json`;
4. adds cross-references (below) and re-checks every one against the source annotation;
5. writes `data/<accession>/metadata.json`;
6. runs `validate_data.py` for every dataset. The catalog is rewritten only if all pass. A legacy flat-layout `data/<accession>/genome.json` is removed.

**Replicon names and types:** assembled molecules (sequence report role `assembled-molecule`) keep the GBFF/reference logic (`/plasmid` → plasmid, else chromosome). Records the NCBI sequence report does **not** place on a molecule (draft assemblies: role `unplaced-scaffold`, all with `chrName` "chromosome", which is only their assigned location) get type `scaffold` and the report's `sequenceName` (the submitter's name, also `/submitter_seqid` in the GBFF) as name, in both `genome.json` and `metadata.json`. The build also checks that the NCBI annotation's `date` and `label` in `build.json` agree with the assembly report (`annotationInfo`) and prints a warning if not.

Then `data/catalog.json` is generated from every `raw/*/build.json` whose data exist. **Adding a genome needs no code change**: a new `raw/<accession>/` with the NCBI files and `build.json`, then `build_genome.py <accession>` (or `--all`).

Output:

```
data/
├── catalog.json
└── <accession>/
    ├── metadata.json            # assembly facts (NCBI reports) + one entry per annotation
    ├── <replicon_id>.seq        # shared sequences, plain uppercase text, no line breaks
    └── <annotation_id>/
        └── genome.json          # replicons + features of this annotation
```

`catalog.json`:

```json
{ "version": 1, "default": "GCF_000240185.1/refseq",
  "datasets": [
    { "id": "GCF_000240185.1/pgap-2025", "accession": "GCF_000240185.1",
      "organism": "Klebsiella pneumoniae subsp. pneumoniae HS11286", "strain": "HS11286",
      "annotation": { "id": "pgap-2025", "label": "PGAP reannotation", "short_label": "PGAP reannotation (2025)",
                      "description": "...", "tool": "NCBI PGAP", "version": "2025-05-06.build7983",
                      "date": "2026-12-01", "based_on": "NCBI RefSeq 2020-06-02" },
      "assembly_default": false,
      "paths": { "genome": "GCF_000240185.1/pgap-2025/genome.json",
                 "metadata": "GCF_000240185.1/metadata.json", "sequences": "GCF_000240185.1/" },
      "counts": { "genes_total": 5694, "features_total": 5710 } } ] }
```

Paths are relative to `data/`. The site reads only the catalog to know what exists.

`genome.json` (excerpt, compact in the actual file):

```json
{
  "id": "GCF_000240185.1/pgap-2025", "assembly": "GCF_000240185.1", "annotation_id": "pgap-2025",
  "organism": "Klebsiella pneumoniae subsp. pneumoniae HS11286", "strain": "HS11286",
  "source_file": "raw/GCF_000240185.1/genomic.reannotated.gbff",
  "annotation": {
    "id": "pgap-2025", "label": "PGAP reannotation", "short_label": "PGAP reannotation (2025)", "...": "build.json fields",
    "source_file": "raw/GCF_000240185.1/genomic.reannotated.gbff", "reference_file": "raw/GCF_000240185.1/genomic.gbff",
    "counts": { "features_total": 5710, "features_by_type": { "CDS": 5569, "...": 0 }, "genes_total": 5694,
                "genes_protein_coding": 5384, "genes_rna": 125, "pseudogenes": 185,
                "features_with_gene_symbol": 2455, "genes_with_gene_symbol": 2454 },
    "crossref": { "source_annotation": "refseq", "qualifiers": ["refseq_locus_tag", "refseq_protein_id", "refseq_match"],
                  "gene_like_features": 5694, "identical coordinates": 4857, "same strand and stop codon": 583,
                  "unmatched": 254, "multiple_source_matches": 0, "matched": 5440 }
  },
  "replicons": [
    { "id": "NC_016845.1", "name": "chromosome", "type": "chromosome",
      "length": 5333942, "topology": "circular", "seq_file": "NC_016845.1.seq",
      "description": "Klebsiella pneumoniae subsp. pneumoniae HS11286 chromosome, complete genome" }
  ],
  "features": [
    {
      "id": "pgaptmp_000263", "replicon": "NC_016845.1", "type": "CDS",
      "start": 382, "end": 822, "strand": -1, "parts": [[382, 822]],
      "locus_tag": "pgaptmp_000263", "gene": "mioC", "product": "FMN-binding protein MioC", "pseudo": false,
      "qualifiers": { "gene": ["mioC"], "locus_tag": ["pgaptmp_000263"], "protein_id": ["extdb:pgaptmp_000263"],
                      "...": ["..."],
                      "refseq_locus_tag": ["KPHS_00010"], "refseq_protein_id": ["YP_005224301.1"],
                      "refseq_match": ["identical coordinates"] },
      "translation": "M..."
    }
  ]
}
```

`seq_file` is relative to `data/<accession>/` (shared by all annotations).

**Tracks** (v0.8): data from studies drawn over an assembly (TSSs now; promoters, terminators, regions later). They belong to the assembly, not to an annotation, and are built and validated together with it.

- **Large sources stay out of git:** when a source is too large to commit (GEO GSE226119: a 196 MB tar of per-position signal), only its `checksums.md5` and a `scripts/fetch_<source>.sh` are committed; the script downloads from the public URL, checks every md5 and extracts into the source's folder, and `.gitignore` keeps the archive and the extracted files out. The build then reads them like any other source, and `TRACKS.md` records where they come from.
- **Raw:** **one subfolder per source** under `raw/<accession>/tracks/` (MGH 78578: `tracks/kim2012/pgen.1002867.s007.xlsx`, `tracks/seo2012/1471-2164-13-679-S1.xlsx` … `S10.xlsx`), **original file names kept, files never edited**; corrections (such as a typo in an id) are declared in `tracks.json` and recorded in the built data. Described in `raw/<accession>/tracks.json` and referenced from `build.json` (`"tracks": "tracks.json"`); provenance, processing and check results in `raw/<accession>/TRACKS.md`.
- **`tracks.json`:** `studies` (`id`, `short`, `citation`, `doi`, `method`, `condition`, `reuse`, optional `genome_reference`; build-only keys not copied into the track files: `display` {`label`, `citation`} for the tracks panel, `files` {`S1`: {`file`, `sheet`, `header_rows`, `label`}} for study readers, `replicon_map` {table name: {`id`, `genbank`}}, `id_corrections`) and `tracks`. A TSS track has `id`, `study`, `label`, `type` (`tss`), `default_on`, `file`, `format` (`xlsx`/`csv`/`tsv`), `sheet`, `header_row`, `expected_rows`, `coordinates` (`1-based`), `columns` (which table columns hold `replicon`, `position`, `strand`, `score`, `name`, `sequence`), `score_label`, `strand_values`, `replicon_map` (table name → replicon id), `sequence_check` (offsets of the table sequence, e.g. −50..0), `region` (offsets + label) and `reported_gene` (columns of the reported gene id, start, end, UTR). An **interval track** built by a study reader has `id`, `study`, `label`, `type: "interval"`, `reader` (`seo2012` → `scripts/track_seo2012.py`), `kind` (`rts`, `srna`, `porf`, `antisense`, `binding`), `tables` (the files it uses), `default_on`, `expected_features`, optional `score_label`, `table`/`factor` (binding sites) and `derived_rules`.
- **Called peaks:** when a source publishes signal rather than peaks, KpMap's own peak calls are committed as `raw/<accession>/tracks/<source>/kpmap_peaks.json` (clearly a KpMap product, not an original) so the site builds without the large source files; the scripts that produce it are in `scripts/` and the method, versions and parameters are in `TRACKS.md` and in the track's study block.
- **Output:** `data/<accession>/tracks/<track_id>.json` (compact): `id`, `label`, `type`, `study` (the study block), `source_file`, `sheet`, `header`, `score_label`, `region`, `columns`, `reported_gene`, `annotations`, `derived_rules` (text of every derivation rule), `counts`, `count` and `features`. Each feature: `id` (`<track_id>-00001`, table order), `replicon`, `strand`, `position`, `start`, `end`, `score`, `name`, **`reported`** (every column of the row, exactly as in the table, original header as key) and **`derived`** (KpMap-computed: `region`, `plus1_base`, `sequence_check`, `reported_utr_rule`, `leaderless_reported`, and `links.<annotation_id>` with `class`/`classes`, `gene`, `utr_length`, `leaderless`, `internal_to`, `antisense_to`, `reported_gene_vs_annotation`, `reported_gene_match`). Links to genes are made **by coordinates only**, never by name or old locus tag.
- **Interval track output** (type `interval`): `id`, `label`, `type`, `kind`, `study`, `sources` ({`S1`: {`file`, `sheet`, `label`, `header`}}, header names joined from the sheet's header rows using merged cells), `phases` ({`exp`: "exponential phase", `stat`: "stationary phase"}), `score_label`, `stranded`, `default_on`, `annotations`, `derived_rules`, `counts`, `unlinked_rows` (source rows kept but not attached, with the reason), `count` and `features`. Each feature: `id` (`<track_id>-00001`), `replicon`, `start`, `end` (1-based inclusive, start ≤ end), `strand` (1, −1 or 0 = unstranded), `name`, optional `score`, `phases` (list), `related` ([{`id`, `track`, `relation`}], e.g. *associated RTS (exponential)*), **`derived`** (`links.<annotation_id>` {`same_strand`, `opposite_strand`: current gene ids overlapping the interval; `current_cds` for pORFs} plus kind-specific fields: `tss_s2`, `relative_position_check`, `start_codon`, `stop_codon`, `length_check`, `fits_genome`, `peptide`, `strand_vs_rts`, `pairs`, `rts_note`, `id_correction`) and **`reported`** ([{`source`, `row` (Excel row number), `values` (every cell, in header order)}]).
- `metadata.json` and the catalog entry get `tracks`: `[{id, label, type, count, study, short, doi, default_on, path, kind?, study_label, study_citation}]` (path relative to `data/`); the catalog entry also gets `strain_label` when set. Datasets without tracks are unchanged.
- **Build:** `build_genome.py` runs `build_tracks.py` after the genomes and `validate_tracks.py` with the other validations; a track that cannot be mapped (unknown replicon, position outside the replicon, start > end, unreadable coordinate) stops the build, as do positions that do not fit the genome (Seo 2012: fewer than 90% of pORFs fitting start codon + stop codon + length or a best shift ≠ 0; fewer than 95% of S1 genes overlapping their RTS), and any failed check keeps the catalog unchanged.

**Cross-references** (`crossref` in `build.json`, `scripts/crossref.py`): a gene-like feature (CDS or RNA) of the annotation is linked to the source annotation when, on the same replicon and strand, its location is identical (all parts, same type) or, for CDS, it ends at the same stop codon. The source's `locus_tag` and `protein_id` go into three **KpMap-derived qualifiers** `<prefix>_locus_tag`, `<prefix>_protein_id` and `<prefix>_match` (`identical coordinates` or `same strand and stop codon`). They are lists like GBFF qualifiers, so they show up and are searchable; they are listed in `annotation.crossref.qualifiers` so the UI can tell them from GBFF qualifiers. Unmatched features get nothing. HS11286, PGAP → RefSeq: 5,440 of 5,694 genes linked. The RefSeq protein ids are `YP_*` (the RefSeq GBFF has no `WP_*` ids).

Conventions:

- **1-based, inclusive coordinates**, as in GenBank. `start` < `end` always; strand goes in `strand` (1 or −1).
- **Compound locations** (`join`, features spanning the origin of circular replicons) are stored in `parts`, a list of intervals in biological order.
- **Qualifiers** are stored as lists, exactly as in the GBFF (plus the derived cross-reference qualifiers above, when configured); `locus_tag`, `gene` and `product` are also copied to the top level (first value, `null` when absent). `translation` is stored **only** at the top level (not repeated inside `qualifiers`) to keep the file small; it exists on CDS features only (`null` for pseudogenes). A translation computed because `/translation` was missing is marked `"translation_note": "computed"`.
- `gene` features are merged into the CDS/RNA (CDS, tRNA, rRNA, tmRNA, ncRNA, misc_RNA) with the same `locus_tag` (union of qualifiers, CDS/RNA wins on conflict); unpaired `gene` features are kept. `source` is not stored. Other types (e.g. `misc_feature`) are kept as annotated.
- Feature `id` is the `locus_tag`, else `<replicon>_<type>_<start>` (e.g. `NC_016845.1_misc_feature_290585`); ids are unique.
- `pseudo: true` when the feature has `/pseudo` or `/pseudogene`; `partial: true` when a location is fuzzy (`<`/`>`).
- Origin-spanning features get `"wraps_origin": true`; their `start`/`end` are only the bounding span, and `parts` must be used for drawing and sequences.
- Sequences may contain IUPAC ambiguity codes (HS11286 has one `N` in the chromosome), so the browser's reverse complement must handle them.
- A gene's nucleotide sequence is extracted from the `.seq` file in the browser (using `parts` and reverse complement), so sequence data is not duplicated in the JSON.

Gene counts in `annotation.counts`: genes = CDS + RNA features (tRNA, rRNA, tmRNA, ncRNA, misc_RNA) + unpaired `gene` features; protein-coding = non-pseudo CDS; RNA = non-pseudo RNA features; pseudogenes = pseudo genes of any type. For the PGAP build these equal PGAP's own summary (5,694 = 5,384 + 125 + 185).

`metadata.json` (built by `scripts/ncbi_metadata.py`, indented, ~5 KB) holds `default_annotation`, an `annotations` list (one copy of each `genome.json` `annotation` block, plus `genome_file`) and otherwise only values present in the NCBI reports: `accession`, `paired_accession`, `organism`, `strain`, `tax_id`, `assembly` (name, level, status, RefSeq category, release date, submitter, BioProject, BioSample), `stats` (total length, GC%, replicon/contig counts, N50), `annotation` (provider, release date, gene counts), `checkm`, `ani_best_match`, `replicons` (RefSeq id matching `genome.json`, name, type, GenBank accession, length, GC%), `ncbi_url` and `source_files`.

---

## 7. Working conventions

- **Language:** English for everything: code, comments, docs, UI text, commit messages.
- **Licences (dual).** The **code** (`scripts/`, `assets/` except `assets/js/vendor/`, `index.html`) is MIT, © 2026 Naila Soler. The **data and documentation produced here** (`data/`, `raw/*/build.json`, `raw/*/tracks.json`, `raw/*/tracks/*/kpmap_peaks.json`, `notes/`, `TRACKS.md`, `ANNOTATION.md`, `README.md`) are CC BY 4.0. Third-party material keeps its own terms and neither licence can change that; `data/` is derived from it, so reusing KpMap data means citing the original source too. The site itself carries the attribution: a footer with both licences, a link to the repository and a link to the README's provenance section.
- **Before anything new is built** (a genome, an annotation, a track, a reprocessed dataset), its **source, terms and citation must be recorded**: a row in the README provenance table, and a licence line in that assembly's `TRACKS.md` or `ANNOTATION.md`, saying who produced it, its accession or DOI, the terms **as the source states them** (never a guessed licence version — if it cannot be verified, write that it is unverified), whether the files are redistributed here, and how to cite them. What KpMap derives from a source is CC BY 4.0 and is labelled as KpMap's own work.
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
  - every feature is inside its replicon, ids are unique, and `metadata.json` (replicons, this annotation's counts) agrees with `genome.json`;
  - the build re-checks every cross-reference against the source annotation.
- **Track validation:** `scripts/validate_tracks.py <accession> <track_id>` (also run by the build) checks row counts (built / raw / expected), that every reported value equals the raw cell, bounds and strands, the table sequence against the genome, +1 base composition (warning if A+G < 50%), the reported-UTR rule, class counts and unique ids. For interval tracks it checks, independently of the reader: replicon names against the NCBI sequence report and the GBFF ("identical to" the paper's GenBank ids), every reported row against the raw cells and that every row with data is used, bounds / start ≤ end / strands / unique ids / expected count, coordinates re-read from the reported text, related links, pORF codons and lengths with a −3..+3 shift scan for a systematic offset, sRNA relative positions, S1 `KPN_*` tags against `old_locus_tag` in each annotation, and (information) S2 TSSs against the Kim 2012 TSS track.

---

## 8. Milestones to v1

| Version | Deliverable |
|---|---|
| v0.1 | Layout: fixed sidebar (Genome view active, Feature 2 and 3 disabled) and an empty main area, published on Pages |
| v0.2 | `environment.yml` and `scripts/gbff_to_json.py`; genome data in `data/` |
| v0.3 | Genome view: ruler, blocks by strand, colors, legend, pan and zoom |
| v0.4 ✓ | Several annotations per assembly (datasets, catalog), genome/annotation selector, replicon selector, search incl. go-to-position, URL state; minimap (2026-12-02) |
| v0.5 ✓ | Full tooltip and details panel with NCBI links (2026-12-02) |
| v0.6 ✓ | nt/aa sequences: copy and download FASTA (2026-12-02) |
| v0.7 ✓ | Sequence view under the gene lanes (genome ±, feature and protein rows; letters / bars / hint by zoom), replicon FASTA download, 40 bp minimum window (2026-12-02) |
| v0.8 ✓ | Third assembly MGH 78578 (GCF_000016305.1); generic track data model (`tracks.json`, `build_tracks.py`, `validate_tracks.py`); Kim 2012 TSS track (3,143 TSSs) with tracks panel, lane, sequence-view marks, tooltip, details and search (2026-12-09) |
| v0.9 ✓ | Interval track type (lanes with stacking and phases, sequence-view strips, tooltip, details with linked features, search, grouped tracks panel, lazy loading); Seo et al. 2012 tracks for MGH 78578: RTS, putative sRNAs, putative ORFs, antisense transcripts, RNAP / RpoD / RpoS binding sites; Kim 2012 file moved to `tracks/kim2012/` (2026-12-14) |
| v0.10 ✓ | RpoD and RpoS ChIP-exo peaks for MGH 78578 from GEO GSE226119 (signal → reads → MACS3 → both replicates agree), with replicate agreement and the unpublished status shown in the UI; large sources fetched by script, not committed (2026-12-16) |
| v1.0 | Visual polish, README with instructions and screenshots, GitHub release |

---

## 9. Roadmap after v1

- **Extra tracks with checkboxes** (the track model exists since v0.8): the other MGH 78578 files of Kim 2012 and later studies (promoters, terminators, transcriptome), regulatory sites, GC content/GC skew, mobile elements, resistance and virulence genes.
- **More *K. pneumoniae* genomes** in the genome selector (data only: `raw/<accession>/` + `build.json`).
- **User GBFF upload**, parsed in the browser (JavaScript parser), no server.
- **Downloadable version** that runs locally.
- **Circular view** of the chromosome and plasmids.
- **Features 2 and 3** in the sidebar, to be defined.

---

## 10. Open questions

- [x] Which genome/strain goes into v1? → *K. pneumoniae* subsp. *pneumoniae* HS11286, RefSeq reference genome **GCF_000240185.1** (ASM24018v2): 1 chromosome (5,333,942 bp) + 6 plasmids (pKPHS1–6), 5,682,322 bp in total. Closed 2026-11-30.
- [x] Is the annotation from NCBI (PGAP) or our own? → Our own: Naila's PGAP 2025-05-06.build7983 reannotation of GCF_000240185.1 (2026-12-01), with gene symbols; the RefSeq file stays as reference. Closed 2026-12-02.
- [ ] The reannotation uses PGAP's temporary locus tags (`pgaptmp_*`). Since 2026-12-02 the build links 5,440 of 5,694 PGAP genes to RefSeq `KPHS_*` tags and `YP_*` protein ids (searchable). Rerun PGAP with a permanent prefix anyway?
- [x] Which dataset should the site open by default? → HS11286 · GCF_000240185.1 · NCBI RefSeq (`site_default` + `default_annotation: refseq`). Closed 2026-12-02.
- [x] Should PGAP pseudogenes linked to a full RefSeq CDS by stop codon keep `refseq_protein_id`? → Yes; `refseq_match` records how each link was made and the details panel shows it next to the id. Closed 2026-12-02.
- [ ] pKPHS2's replication initiation gene crosses the origin and is split into two partial CDS because PGAP treated the plasmid as linear. Fix upstream (circular topology in the PGAP input) or accept?
- [x] Licence? → **Dual**: code MIT (`LICENSE`), data and documentation produced here CC BY 4.0 (`LICENSE-DATA`), third-party material under its own terms, recorded per source in the README's *Licence and data provenance* table. `CITATION.cff` makes the tool citable. Closed 2026-12-16.
- [ ] ATCC 10031 is a draft (60 unplaced scaffolds named by the submitter). Keep it, or prefer a complete ATCC 10031 assembly if one appears? Scaffold order is NCBI's, not genomic order.
- [ ] Color palette for feature types: **proposed in v0.3** (table in 3.5, including tmRNA, misc_feature and, since v0.6, assembly_gap); waiting for Naila's approval. The reannotation adds `ncRNA` (11, green), pseudogenes (185, grey dashed) and `regulatory` riboswitches (9, drawn as "other").
- [ ] What will Feature 2 and Feature 3 be?
- [ ] TSS classes use fixed windows (primary: gene 5′ end 0–300 bp downstream; antisense: within 100 bp). Keep, or use the study's own rules when the other Kim 2012 files are added?
- [ ] Kim 2012 TSS track: which other supporting files (promoter motifs, transcription units, RNA-seq) come next, and should the *E. coli* sheet ever be shown (it needs an *E. coli* assembly)?
- [x] Where do track source files go? → One subfolder per source under `tracks/` (`tracks/kim2012/`, `tracks/seo2012/`), original names kept, never edited; the Kim 2012 table was moved to `tracks/kim2012/`. Closed 2026-12-14.
- [ ] Seo 2012 S6 (expression of sigma factors and virulence genes) and S7 (RTSs and binding sites of virulence genes): show them in the gene details panel, as proposed in `raw/GCF_000016305.1/TRACKS.md`?
- [x] GEO GSE226119 holds signal, not peaks → peaks called by KpMap (MACS3 3.1.0 on reconstructed read 5′ ends, both replicates agreeing within 50 bp, fold ≥ 4, q ≤ 0.01); 1,215–1,527 peaks per condition. Closed 2026-12-16.
- [x] **GSE226119 summit window and duplicate handling.** → `--keep-dup auto` with a 20 bp summit window, uniformly for all four conditions: empirical FDR 1.5 / 2.4 / 1.4 / 8.3 %, all under the 10 % flag. The first attempt (`--keep-dup all`, 50 bp) is kept in `TRACKS.md` with the 51.3 % FDR that rejected it. Closed 2026-12-16.
- [ ] A coverage (signal) track for GSE226119 is not built: it needs a binned continuous track type in the viewer. Worth it, or do the peaks suffice?
- [ ] GSE226119 has no input/control sample, so enrichment is against MACS3's local background only. Accept, or ask the submitters whether a control exists?
- [ ] GSE226119 is unpublished and its terms of use could not be read from this workspace (NCBI captcha). Confirm them on the GEO page before redistributing anything derived from it.
- [ ] Seo 2012 S2 has 8 rows whose RTS is not in S1 in that phase (kept as unlinked rows), and S7's sites differ from S8–S10 for 57 of 147. Ask the authors, or leave as documented?
- [ ] Exact CC BY version of the Kim 2012 supporting information: to be read from the article page.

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
| 2026-12-02 | Datasets: one assembly + one annotation, id `<accession>/<annotation_id>`. Data layout: shared `data/<accession>/<replicon>.seq` and `metadata.json`, one `data/<accession>/<annotation_id>/genome.json` per annotation; `data/catalog.json` lists every dataset and the site default. `raw/<accession>/build.json` lists the annotations; new genomes need data only. |
| 2026-12-02 | GCF_000240185.1 has two annotations: `refseq` (`genomic.gbff`, default) and `pgap-2025` (`genomic.reannotated.gbff`). The build stops unless all GBFFs of an assembly have identical sequences (verified: 7/7 identical). |
| 2026-12-02 | Cross-reference PGAP → RefSeq stored as derived qualifiers `refseq_locus_tag`, `refseq_protein_id`, `refseq_match` (identical coordinates, or same strand and stop codon for CDS): 5,440 of 5,694 matched (4,857 + 583). RefSeq protein ids in the GBFF are `YP_*`, so those are stored (not `WP_*`). |
| 2026-12-02 | Genome/annotation selector above the info box; switching annotation of the same assembly keeps replicon and window. View state in the URL hash (`dataset`, `replicon`, `start`, `end`, `feature`), written with `replaceState`. |
| 2026-12-02 | Search (`search.js` logic, `search-box.js` UI) replaces the separate "go to" box: coordinates first, then ranked feature matches; index built once per dataset in the browser. Enter jumps on one exact gene (features sharing a `locus_tag` count once). |
| 2026-12-02 | The map became a component (`genome-map.js`) rebuilt per dataset/replicon; click-to-select with an outline that also works over merged blocks. Minimap postponed (not part of this step). |
| 2026-12-02 | Closed: the site keeps opening on HS11286 · NCBI RefSeq; PGAP pseudogenes keep `refseq_protein_id`, with `refseq_match` shown next to it in the details panel. |
| 2026-12-02 | Second assembly: *K. pneumoniae* ATCC 10031, GCF_051400875.1 (draft, 60 scaffolds), one dataset `GCF_051400875.1/refseq` (NCBI RefSeq, PGAP 6.10, 2025-07-19). Added with data only (`raw/GCF_051400875.1/build.json`); existing HS11286 data stayed byte-identical. |
| 2026-12-02 | Unplaced scaffolds take type `scaffold` and the sequence report's `sequenceName`; display names drop the long common prefix (browser only). `assembly_gap` drawn in the axis lane (red). |
| 2026-12-02 | `validate_data.py` follows NCBI rules for partial CDS (5'-complete start codon → M; incomplete last codon padded with N when unambiguous), reading the partial ends from the GBFF; needed for 5 partial CDS in ATCC 10031. |
| 2026-12-02 | Minimap (`minimap.js`) inside the map component; hover tooltip (`tooltip.js`) replaces native titles; details panel (`details.js`) with NCBI links (links only); sequences built in the browser from the shared `.seq` files (`sequence.js`), FASTA files `<locus_tag>.fna` / `.faa`. Click on empty map space or Esc clears the selection. |
| 2026-12-02 | Sequence view (`sequence-view.js`) drawn in the map's SVG under the gene lanes, so it shares pan/zoom and click/hover handling; modes by px per base: letters ≥ 8, bars 2–8, hidden < 2. Feature rows packed once per replicon (no jumping); base palette A/C/G/T/N validated all-pairs. |
| 2026-12-02 | Minimum window lowered from 100 to 40 bp so letters are readable at 1024 px. Replicon FASTA download (`>accession name length bp`, 60 per line) under the map. |
| 2026-12-09 | Third assembly: *K. pneumoniae* MGH 78578, GCF_000016305.1 (complete: chromosome + pKPN3–7), one dataset `GCF_000016305.1/refseq` (NCBI RefSeq 2025-03-23, PGAP 6.9). Added with data only; the other datasets stayed byte-identical and the site default is unchanged. `strain_label` in `build.json` because the NCBI strain field is *ATCC 700721; MGH 78578*. |
| 2026-12-09 | Track data model: raw study files untouched under `raw/<acc>/tracks/`, described by `tracks.json`; built to `data/<acc>/tracks/<track_id>.json`, listed in `metadata.json` and the catalog. Reported columns are kept verbatim (`reported`); everything KpMap computes is under `derived`. Tracks belong to the assembly; gene links are stored per annotation and made by coordinates only. |
| 2026-12-09 | Kim 2012 Table S1, sheet *K. pneumoniae TSS*: 3,143 TSSs, all 51-nt sequences equal to the genome (1-based positions, strands as given). One feature per row; several TSSs per gene are kept. The 8 sRNA rows whose 5′UTR is an absolute value are flagged, not changed. |
| 2026-12-09 | TSS drawing: bent arrow at +1 (height ∝ log score), faint −50..−1 bar, ticks at wide zoom; +1 base and region marked in the sequence view; `tracks=` in the URL; search covers reported text columns and positions. |
| 2026-12-14 | Track source files: one subfolder per source under `raw/<acc>/tracks/`, original names, never edited; the Kim 2012 table moved to `tracks/kim2012/` (track data byte-identical except `source_file`). |
| 2026-12-14 | Interval track type: intervals 1-based inclusive with strand (1, −1, 0), optional score, phases and related features; every source row kept as `{source, row, values}`; derived links to current genes by coordinates, per annotation. Study readers (`reader` in `tracks.json`) build related tracks together; Seo 2012 is `scripts/track_seo2012.py`. |
| 2026-12-14 | Seo et al. 2012: RTSs (S1, with S2 attached), sRNAs (S3), pORFs (S4), antisense transcripts (S5) and RNAP/RpoD/RpoS binding sites (S8–S10) built as 7 tracks, off by default; S6 and S7 documented only. One RTS feature per interval with the phases it was seen in (4,792 from 3,660 rows); one binding-site feature per distinct interval; one antisense feature per antisense RTS. The S4 id typo is corrected through `id_corrections`. No Seo TSS track: S2 TSSs only compared with Kim 2012. |
| 2026-12-14 | Phases drawn as solid (both), light (exponential only), outline (stationary only); interval tracks also get strips in the sequence view; tracks panel grouped by source; non-enabled tracks load after the map. Track palette extended to 8 colours. |
| 2026-12-16 | Large track sources are not committed: only `checksums.md5` plus a `scripts/fetch_<source>.sh` that downloads from the public URL, verifies the md5s and extracts; `.gitignore` covers the archive and the extracted files. First case: GEO GSE226119 (196 MB). |
| 2026-12-16 | GSE226119 inventoried: the processed files are per-position, per-strand read coverage (0-based GFF), not peaks. No tracks built yet; a MACS3-based peak-calling method requiring both replicates to agree is proposed in TRACKS.md and awaits approval. |
| 2026-12-16 | GSE226119 peaks are **KpMap's own calls** from the GEO signal: reads reconstructed from the per-position coverage (read length measured per library: 31 nt exponential, 41 nt stationary; no negative counts), MACS3 3.1.0 with `--nomodel --extsize <R> --keep-dup all -q 0.05 --call-summits` and no control, then both replicates must call a summit within 50 bp with fold ≥ 4 and q ≤ 0.01. Kept: RpoD 1,352 exponential / 1,215 stationary, RpoS 1,440 / 1,527. The called peaks are committed as `kpmap_peaks.json`; the GEO files are not. |
| 2026-12-16 | Replicate agreement is shown per condition in the tracks panel, tooltip and details panel (coverage r: 0.813, 0.678, 0.456, 0.176); RpoS stationary (r = 0.176) is flagged **low confidence** (rule: r < 0.3). Thresholds were not loosened for any condition; the sensitivity at fold ≥ 3/4/5 and q ≤ 0.01/0.05 is recorded in TRACKS.md and shown in the details panel. |
| 2026-12-16 | Summits sit a median −7 to +2 bp from the nearest Kim 2012 TSS in all four conditions, so there is no systematic coordinate offset; the build stops if any median exceeds 100 bp. Against Seo 2012 ChIP-chip, 513–585 of ~900 sites per condition contain a ChIP-exo summit and 738–1,100 summits are new. |
| 2026-12-16 | The two ChIP-exo tracks are on by default for MGH 78578; the Seo 2012 RNAP/RpoD/RpoS ChIP-chip tracks are off by default. |
| 2026-12-16 | Permutation control of the replicate-agreement filter (`scripts/chipexo_permutation.py`, 200 shuffles per condition, one replicate's peaks moved uniformly within its replicon keeping count, width and summit offset): empirical FDR at the published 50 bp window is 2.9 % (RpoD exponential), 3.1 % (RpoS exponential), 7.6 % (RpoD stationary) and **51.3 % (RpoS stationary)**. The fast pairing was checked to reproduce `chipexo_merge.pair()` exactly on the real data. The empirical FDR is shown per condition in the tracks panel, tooltip and details panel, and now also triggers the low-confidence flag at 10 % or more. |
| 2026-12-16 | GSE226119 peaks rebuilt with `--keep-dup auto` and a **20 bp** summit window, the same for all four conditions. Kept: RpoD 1,536 exponential / 1,154 stationary, RpoS 1,405 / 611 (was 1,352 / 1,215 / 1,440 / 1,527 at 50 bp with `--keep-dup all`). Empirical FDR 1.5 / 2.4 / 1.4 / 8.3 %. The rejected first attempt stays documented in `TRACKS.md`. |
| 2026-12-16 | Independent check (`scripts/chipexo_enrichment.py`, 200 shuffles of the kept peaks as baseline): summits within 100 bp of a Kim 2012 TSS 56.4 / 53.5 / 48.1 / 42.2 % against ~9 % shuffled (4.7–6.3×), and inside a Seo 2012 site of the same factor and phase 36.8 / 39.6 / 32.9 / 46.2 % against 3.3–4.6 % (9.7–11.9×). RpoS stationary is the weakest but clearly enriched, so its track is published, with the low-replicate-agreement flag kept (r = 0.176, unchanged by the method). |
| 2026-12-16 | The two UI flags are named for what they mean: *low replicate agreement* (coverage r < 0.3) and *high chance pairing* (empirical FDR ≥ 10 %), both stated as reproducibility measures rather than evidence about the sites. |
| 2026-12-16 | Licensing closed: code MIT (`LICENSE`), data and documentation produced here CC BY 4.0 (`LICENSE-DATA`), third-party material under its own terms; `CITATION.cff` for the tool. Per-source provenance table in the README (what it is, who produced it, accession or DOI, terms as stated, how to cite), with matching licence lines in `TRACKS.md` and `ANNOTATION.md`, and an attribution footer in the site itself. Anything added later must record its source, terms and citation before it is built. |
| 2026-12-16 | Licence wording follows what each source actually states: Kim 2012 is quoted without a CC version, because the article names none; Seo 2012 is CC BY 2.0, which requires modifications to be indicated (the conversions are listed in TRACKS.md); GSE226119 stays "terms unverified" and its files are fetched from GEO rather than redistributed. |
