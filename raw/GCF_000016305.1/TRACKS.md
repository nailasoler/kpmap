# Tracks of GCF_000016305.1 (*K. pneumoniae* MGH 78578)

Provenance of every extra track built from `tracks.json` by `scripts/build_tracks.py`
(checked by `scripts/validate_tracks.py`).

**Convention:** one subfolder per source under `tracks/` (`tracks/kim2012/`, `tracks/seo2012/`),
original file names kept, files never edited. Corrections (e.g. a typo in an id) are
declared in `tracks.json` and recorded in the built data, never applied to the files.

## kim2012_tss — TSS (Kim 2012)

| | |
|---|---|
| Study | Kim D, Hong JS, Qiu Y, Nagarajan H, Seo JH, Cho BK, Tsai SF, Palsson BØ (2012). Comparative analysis of regulatory elements between *Escherichia coli* and *Klebsiella pneumoniae* by genome-wide transcription start site profiling. *PLoS Genetics* 8(8): e1002867. doi:[10.1371/journal.pgen.1002867](https://doi.org/10.1371/journal.pgen.1002867) |
| Method | TSS profiling: modified 5′RACE followed by deep sequencing of primary transcripts; mid-exponential growth (as described in the paper) |
| Source file | `tracks/kim2012/pgen.1002867.s007.xlsx` (Table S1, supporting information file S7 of the article), downloaded by Naila Soler from the article page, 780 KB. Moved from `tracks/` on 2026-12-14 (file unchanged); the rebuilt track differs from the previous build only in `source_file`. |
| Sheet used | `K. pneumoniae TSS` only (header on row 6, 3,143 data rows). The `E. coli TSS` sheet is not used (other organism). |
| Reference | The table's `Chromosome` column uses unversioned RefSeq ids (`NC_009648` … `NC_009653`); they are mapped to the versioned ids of this assembly (`NC_009648.1` … `NC_009653.1`) in `tracks.json` and confirmed by sequence (below). |
| Reuse | PLOS publishes its articles and supporting information under a Creative Commons Attribution (CC BY) licence; cite the article. Check the licence statement on the article page for the exact version. |

### Conversion

- One feature per table row, id `kim2012_tss-00001` … in table order; no row is dropped or merged. Several TSSs of one gene stay separate features (526 genes have more than one; up to 11).
- **Reported values** are copied unchanged into `reported` (every column, the original header text as key). `position` (= `TSS position`, 1-based), `strand` (`+` → 1, `−` → −1), `score` (= `TSS reads`, average reads over replicates) and `name` (= `Gene name`, when present) are copies for drawing and search.
- **Derived values** (computed by KpMap, under `derived`):
  - `region`: −50 to −1 relative to the TSS on its strand (the upstream part of the table's 51-nt sequence);
  - `sequence_check`: the table's 51-nt sequence compared with the genome (−50 … +1, read on the TSS strand);
  - `plus1_base`: the genome base at +1 on the TSS strand;
  - `reported_utr_rule`: the reported 5′UTR compared with *gene start − TSS* (+) / *TSS − gene end* (−) using the **reported** gene coordinates;
  - `leaderless_reported`: reported 5′UTR = 0;
  - `links.<annotation>`: the TSS linked to the **current** annotation **by coordinates only** (never by gene name or `KPN_` tag): `primary` (same strand, gene 5′ end 0–300 bp downstream, nearest), `internal` (inside a same-strand gene), `antisense` (inside or within 100 bp of an opposite-strand gene), `orphan` (none); `utr_length` to the linked gene and `leaderless`; `reported_gene_vs_annotation` (the reported gene's start/end vs current genes on the same strand: identical, same stop, same start, none) and `reported_gene_match` (that current gene).

### Checks (`scripts/validate_tracks.py`, run by the build) — 2026-12-09

| Check | Result |
|---|---|
| Rows | 3,143 built = 3,143 in the sheet = 3,143 expected |
| Reported values identical to the raw cells | 0 rows differ |
| Bounds and strands | 0 out of bounds, 0 bad strands |
| 51-nt sequence vs genome | **3,143 of 3,143 match** (so positions are 1-based and strands are right) |
| Duplicate positions | 0 |
| +1 base | A 1,509 · G 987 · C 402 · T 245 (A+G 79%, the usual purine preference) |
| Reported 5′UTR vs reported gene | 3,135 follow the rule; 8 (sRNA rows, TSS inside the reported region) are given as absolute values |
| Rows without `Gene ID` | 41 (sRNAs and unnamed transcripts) |
| Replicons | chromosome 2,977 · pKPN3 73 · pKPN4 30 · pKPN5 52 · pKPN6 4 · pKPN7 7 |
| Strands | + 1,482 · − 1,661 |
| Classes vs NCBI RefSeq 2025 | primary 2,337 · internal 613 · antisense 146 · orphan 47 |
| Reported gene vs RefSeq 2025 | identical 2,499 · same stop, different start 553 · same start, different stop 27 · none 64 |
| Leaderless | 35 reported (UTR 0, old gene starts); 12 against the current genes |
| Derived 5′UTR = reported 5′UTR | 1,852 of 2,337 primary TSSs (most differences come from the 553 re-called start codons) |

## seo2012 — Seo et al. 2012

| | |
|---|---|
| Study | Seo JH, Hong JS, Kim D, Cho BK, Huang TW, Tsai SF, Palsson BO, Charusanti P (2012). Multiple-omic data analysis of *Klebsiella pneumoniae* MGH 78578 reveals its transcriptional architecture and regulatory features. *BMC Genomics* 13: 679. doi:[10.1186/1471-2164-13-679](https://doi.org/10.1186/1471-2164-13-679) |
| Methods | Tiling-array transcriptome joined into RNAP-guided transcript segments (RTSs); ChIP-chip of RNAP, RpoD (σ70) and RpoS (σS); TSS profiling (modified 5′RACE + deep sequencing) |
| Conditions | Glucose M9 minimal medium, 37 °C; mid-exponential (OD600 0.6) and stationary (OD600 1.3) phase (as described in the paper). Tables give exponential and stationary values separately; KpMap keeps the phase of every value. |
| Reference used by the paper | GenBank CP000647.1–CP000652.1. The tables name replicons by unversioned RefSeq ids (`NC_009648` … `NC_009653`, inside the RTS ids). Mapped in `tracks.json` to NC_009648.1 … NC_009653.1; NCBI's sequence report pairs each with CP000647.1 … CP000652.1 and every RefSeq record states "The reference sequence is identical to CP00064x.1" (checked by the validator). |
| Licence (as stated in the article) | "© 2012 Seo et al.; licensee BioMed Central Ltd. This is an Open Access article distributed under the terms of the Creative Commons Attribution License (http://creativecommons.org/licenses/by/2.0), which permits unrestricted use, distribution, and reproduction in any medium, provided the original work is properly cited." (article PDF) |
| Files | `tracks/seo2012/1471-2164-13-679-S1.xlsx` … `-S10.xlsx`, as downloaded by Naila Soler; one sheet each |

### Files and how they were processed

Headers: the build joins the header rows of each sheet, using Excel's merged cells (e.g. `exponential phase: start`); line breaks inside a header cell become spaces; a column with data but no header is called `(column G)`. Every source row is stored verbatim under `reported` as `{source, row (Excel row number), values}`.

| File | Sheet · header rows · data rows | Content | Coordinates and strand | KpMap |
|---|---|---|---|---|
| S1 | `combinedRTSwithGene` · 2 · 3,660 | RTS name, genes included (`KPN_*`, `;`-separated), exponential start/stop, stationary start/stop (`-` = not seen), an unlabelled note column G (exp↔stat overlap, "5′ upstream region of …", "covers x% of KPN_…") | 1-based; strand and replicon in the name `RTS_NC_009648_5311_5720_+`; 6 names carry a `_1`/`_2` suffix (one exponential RTS paired with two stationary ones) | track **seo2012_rts** |
| S2 | `RTS_multiple_TSS_sigma_binding` · 1 · 193 | RTS id with phase (`…_exp`, `…_stat`), TSS positions (`;`), genes, RpoD / RpoS binding (O / −), COG function | positions 1-based on the genome | attributes of the S1 RTSs (not a track) |
| S3 | `unannotated_list` · 1 · 15 | RTS id, Rfam ID, Start/End relative to the RTS, genomic position `a~b`, Rfam bit score, E-value | relative positions counted from the RTS 5′ end | track **seo2012_srna** |
| S4 | `pORF_exponential_blast` · 2 · 119 | RTS name, pORF position `a~b` (a > b = − strand), peptide length, best BLAST hit (Gi, name, E-value, length, coverage) | 1-based; strand from the order of a and b | track **seo2012_porf** |
| S5 | `antisense_analysis_gene_coverag` · 2 · 185 | antisense RTS, sense RTS, gene, class of overlap, % of the sense RTS and of the gene covered, gene function | from the RTS ids | track **seo2012_antisense** |
| S6 | `virulence_expression_fromcalls` · 1 · 156 genes (+ 5 group rows) | log2 signal in exponential and stationary phase and fold change (= 2^(stationary − exponential), checked on all 156) for 5 sigma factors and genes for capsule, siderophores, LPS and fimbriae | none (gene level, `KPN_*`) | documented only |
| S7 | `RNAP_sigmaD_sigmaS_for_RTS_havi` · 2 · 92 RTSs (+ 4 group rows) | RTSs containing virulence genes, their exponential/stationary coordinates and one RNAP, σD and σS site each | RTS coordinates equal S1 (92/92) | documented only |
| S8 | `rts_rnap` · 1 · 3,660 | RTS id (same order as S1) and RNAP site `a-b` in exponential / stationary phase | 1-based; the site takes the strand of its RTS | track **seo2012_rnap** |
| S9 | `rts_sigd` · 1 · 3,660 | idem for RpoD (σ70) | idem | track **seo2012_rpod** |
| S10 | `rts_sigs` · 1 · 3,660 | idem for RpoS (σS) | idem | track **seo2012_rpos** |

Rules:

- **RTS** (S1): one feature per RTS interval (replicon, strand, start, stop) with the phases it was seen in: identical intervals in both phases become one feature (`…_exp_stat`, as the paper names them). 3,660 rows → 4,792 RTSs: 1,851 exponential only, 2,139 stationary only, 802 both. Feature names follow the paper (`RTS_NC_009648_5311_5720_+_exp`). S2 rows are attached to the RTS with the same interval and phase (`derived.tss_s2`).
- **Binding sites** (S8–S10): one feature per distinct site interval, with the phases that list it and links to the RTS of that row and phase (and back from the RTS).
- **sRNAs** (S3): the Rfam hit (`Genomic position`) is the interval, strand and phase from the RTS id; linked to that RTS when it is an S1 RTS in that phase. Name = Rfam ID, score = bit score.
- **pORFs** (S4): interval from `a~b`; `derived.peptide` is the translation of the interval (table 11); `derived.fits_genome` checks start codon, a single stop at the end and length = 3 × (peptide + 1); linked to its RTS; compared with current CDSs on the same strand.
- **Antisense** (S5): one feature per antisense RTS id (155) holding all its S5 rows (185 pairs); linked to the sense RTSs and to the same RTS in the RTS track.
- **Links to genes** (all tracks, per annotation): current genes overlapping the interval on the same and on the opposite strand, by coordinates only. `KPN_*` tags are only used for validation.
- **Correction:** S4 row 29 reads `NRTS_C_009648_1702012_1702991_+_stat`, read as `RTS_NC_009648_1702012_1702991_+_stat` (`id_corrections` in `tracks.json`; the reported value keeps the original text).

### Counts per track

| Track | Features | From | Phases (exp only · stat only · both) | Replicons (chr · pKPN3 · pKPN4 · pKPN5 · pKPN6 · pKPN7) | Strand (+ · −) |
|---|---|---|---|---|---|
| seo2012_rts — RTS | 4,792 | 3,660 S1 rows (+ 185 of 193 S2 rows attached) | 1,851 · 2,139 · 802 | 4,377 · 170 · 94 · 124 · 10 · 17 | 2,411 · 2,381 |
| seo2012_srna — putative sRNAs | 15 | 15 S3 rows | 1 · 9 · 5 | 15 · 0 · 0 · 0 · 0 · 0 | 9 · 6 |
| seo2012_porf — putative ORFs | 119 | 119 S4 rows | 65 · 54 · 0 | 79 · 10 · 5 · 17 · 5 · 3 | 57 · 62 |
| seo2012_antisense — antisense transcripts | 155 | 185 S5 rows (pairs) | 67 · 88 · 0 | 130 · 4 · 5 · 13 · 1 · 2 | 88 · 67 |
| seo2012_rnap — RNAP binding | 1,780 | 3,010 cells in 1,920 S8 rows | 307 · 284 · 1,189 | 1,591 · 71 · 46 · 59 · 6 · 7 | 888 · 892 |
| seo2012_rpod — RpoD (σ70) binding | 1,085 | 1,826 cells in 1,207 S9 rows | 177 · 192 · 716 | 944 · 52 · 43 · 38 · 4 · 4 | 550 · 535 |
| seo2012_rpos — RpoS (σS) binding | 1,110 | 1,873 cells in 1,236 S10 rows | 131 · 245 · 734 | 971 · 47 · 33 · 47 · 6 · 6 | 563 · 547 |

### Checks (`scripts/validate_tracks.py`) — 2026-12-14

| Check | Result |
|---|---|
| Replicon names | 6/6 mapped; RefSeq ↔ GenBank pairs and "identical to" statements confirmed |
| Reported values vs raw cells | 0 rows differ, in every track; every row with data used (S1 3,660/3,660, S2 193/193, S3 15/15, S4 119/119, S5 185/185, S8 1,920, S9 1,207, S10 1,236 rows with a site) |
| Bounds, start ≤ end, strands, unique ids | all pass |
| Coordinates re-read from the reported text | all features agree |
| pORFs vs genome | 116 of 119 fit exactly (ATG 69, GTG 30, TTG 19); shift scan −3..+3 gives 0, 0, 0, **116**, 0, 0, 0: no systematic offset. The 3 others: one starts with TGG, two have lengths not equal to 3 × (peptide + 1) |
| sRNA relative positions | 15 of 15 give the genomic position |
| S1 genes (`KPN_*` → `old_locus_tag` in NCBI RefSeq 2025) | 7,798 overlap their RTS, 10 lie 3–24 bp outside it, 141 tags (92 distinct) are not in the current annotation; no offset |
| Binding sites vs their RTS | the site contains the RTS 5′ end for 2,983 of 2,984 RNAP, 1,813 of 1,813 RpoD and 1,860 of 1,861 RpoS links |
| Related links | all resolve (e.g. 6,924 links from RTSs) |

### TSS comparison (S2 vs Kim 2012), no Seo TSS track

S2 lists TSS positions only for the 193 RTSs that have more than one. 391 distinct positions (strand of their RTS): **93 identical** to a Kim 2012 TSS, **8 within 5 bp**, **290 without a Kim TSS within 5 bp**. By phase (mentions): exponential 73 of 107 identical; stationary 26 of 298 identical and 8 within 5 bp: Kim 2012 profiled exponential phase only, so most stationary TSSs are new. In the same regions (200 bp upstream of each S2 RTS to its end, same strand) Kim has 240 TSSs, 143 of them without an S2 TSS within 5 bp (S2 lists only RTSs with several TSSs, so this is not a full comparison).

### Known issues

- 8 S2 rows name an RTS that S1 does not have in that phase (`RTS_NC_009648_489487_489917_+_stat`, `…748453_748782_-_stat`, `…1203897_1204237_-_stat`, `…1888886_1889166_+_stat`, `…2835772_2836352_+_stat`, `…4891280_4891484_-_stat`, `RTS_NC_009650_18255_18794_+_stat`, `RTS_NC_009651_55669_56399_+_stat`); 5 of them match an exponential S1 interval exactly. They are kept under `unlinked_rows` of the RTS track and used in the TSS comparison.
- S3: 3 sRNA RTSs, S4: 19 pORF RTSs and S5: 1 antisense and 1 sense RTS are not S1 RTSs in that phase (most span two adjacent S1 RTSs, so probably RTSs before S1's split); the features keep the RTS id as reported, sRNAs and pORFs with a note.
- S3 row 7 names the Rfam family `raL` (probably `SraL`, as in row 16); kept as reported.
- S4's sheet is named `pORF_exponential_blast` but 54 of its rows come from stationary-phase RTSs.
- The abstract reports 2,677 RNAP, 1,227 RpoD and 1,066 RpoS binding sites and 185 antisense transcripts; the tables give 1,780 / 1,085 / 1,110 distinct site intervals (both phases together) and 185 antisense/sense pairs from 155 antisense RTSs. KpMap shows the tables.
- S7's binding sites differ from S8–S10 for 57 of the 147 sites it lists (different peak positions for the same RTS); S7 is not built.
- S6: `KPN_02498` is not an `old_locus_tag` in the current annotation.

### Not built: S6 and S7 (gene-level tables)

Proposal for later (not implemented): show them in the **details panel of a gene**, found by `old_locus_tag`:

- **S6**: a row *Expression (Seo 2012)* with log2 signal in exponential and stationary phase, the fold change and the gene group (sigma factor, capsule, siderophore, LPS, fimbriae), with the study link.
- **S7**: for genes in a listed RTS, a row *Virulence RTS (Seo 2012)* with the RTS (link to the RTS feature) and its RNAP/σD/σS sites as reported in S7, noting when they differ from S8–S10.
- Data: a small `data/<accession>/gene_tables/seo2012.json` keyed by current gene id (one per annotation), built and validated like the tracks.

