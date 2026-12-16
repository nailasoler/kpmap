# Tracks of GCF_000016305.1 (*K. pneumoniae* MGH 78578)

Provenance of every extra track built from `tracks.json` by `scripts/build_tracks.py`
(checked by `scripts/validate_tracks.py`).

**Licence:** this file and the built tracks under `data/GCF_000016305.1/tracks/` are KpMap's own work,
[CC BY 4.0](../../LICENSE-DATA); the source files described below keep their own terms, one licence
line per source. The same statements are in the README's *Licence and data provenance* section.
Reusing a track from KpMap means citing its source as well.

**Convention:** one subfolder per source under `tracks/` (`tracks/kim2012/`, `tracks/seo2012/`,
`tracks/chipexo2025/`), original file names kept, files never edited. Sources too large for git
are fetched by a script and checked against a committed `checksums.md5` (see chipexo2025). Corrections (e.g. a typo in an id) are
declared in `tracks.json` and recorded in the built data, never applied to the files.

## kim2012_tss — TSS (Kim 2012)

| | |
|---|---|
| Study | Kim D, Hong JS, Qiu Y, Nagarajan H, Seo JH, Cho BK, Tsai SF, Palsson BØ (2012). Comparative analysis of regulatory elements between *Escherichia coli* and *Klebsiella pneumoniae* by genome-wide transcription start site profiling. *PLoS Genetics* 8(8): e1002867. doi:[10.1371/journal.pgen.1002867](https://doi.org/10.1371/journal.pgen.1002867) |
| Method | TSS profiling: modified 5′RACE followed by deep sequencing of primary transcripts; mid-exponential growth (as described in the paper) |
| Source file | `tracks/kim2012/pgen.1002867.s007.xlsx` (Table S1, supporting information file S7 of the article), downloaded by Naila Soler from the article page, 780 KB. Moved from `tracks/` on 2026-12-14 (file unchanged); the rebuilt track differs from the previous build only in `source_file`. |
| Sheet used | `K. pneumoniae TSS` only (header on row 6, 3,143 data rows). The `E. coli TSS` sheet is not used (other organism). |
| Reference | The table's `Chromosome` column uses unversioned RefSeq ids (`NC_009648` … `NC_009653`); they are mapped to the versioned ids of this assembly (`NC_009648.1` … `NC_009653.1`) in `tracks.json` and confirmed by sequence (below). |
| **Licence** | The article states: "© Kim et al. This is an open-access article distributed under the terms of the Creative Commons Attribution License, which permits unrestricted use, distribution, and reproduction in any medium, provided the original author and source are credited." It gives **no version number and no licence URL**, so none is assumed here. |
| Redistributed here | Yes: `tracks/kim2012/pgen.1002867.s007.xlsx`, unmodified. The track built from it (`kim2012_tss`) is a modified derivative; the conversions are listed below. |
| How to cite | Kim D, Hong JS, Qiu Y, Nagarajan H, Seo JH, Cho BK, Tsai SF, Palsson BØ (2012). *PLoS Genetics* 8(8): e1002867. |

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
| **Licence** | **CC BY 2.0**, as stated in the article: "© 2012 Seo et al.; licensee BioMed Central Ltd. This is an Open Access article distributed under the terms of the Creative Commons Attribution License (http://creativecommons.org/licenses/by/2.0), which permits unrestricted use, distribution, and reproduction in any medium, provided the original work is properly cited." (article PDF). CC BY 2.0 requires attribution **and that modifications be indicated**: the conversions applied to each file are listed under *Files and how they were processed*, and the built tracks are modified derivatives. |
| Redistributed here | Yes: all ten additional files, `tracks/seo2012/1471-2164-13-679-S1.xlsx` … `-S10.xlsx`, **unmodified**. |
| How to cite | Seo JH, Hong JS, Kim D, Cho BK, Huang TW, Tsai SF, Palsson BO, Charusanti P (2012). *BMC Genomics* 13: 679. |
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

## chipexo2025 — RpoD and RpoS ChIP-exo (GEO GSE226119)

**Status: built** (2026-12-16, approved by Naila). The files hold per-position signal, not peaks, so
the peaks in KpMap are **called by KpMap from the GEO signal files**, never the submitters' own peak
calls. Every place the peaks appear (tracks panel, tooltip, details panel) says so and names the
unpublished source.

| | |
|---|---|
| Source | NCBI GEO series [GSE226119](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE226119), "RpoD and RpoS ChIP-exo in *Klebsiella pneumoniae*" |
| Contributors | Kim D, Scott-Nevros ZK; contact Donghyuk Kim, UNIST (Ulsan National Institute of Science and Technology) |
| Publication | **Unpublished** at the time of writing: GEO lists no citation for the series. Cite the GEO accession and the contributors, and check GEO for a publication before citing a paper. |
| Redistributed here | **No.** The tar and the GFF files are in `.gitignore`; `scripts/fetch_chipexo2025.sh` downloads them from GEO and checks them against the committed `checksums.md5`. The peaks in `kpmap_peaks.json` and in the `chipexo2025_*` tracks were **called by KpMap** from that signal and are released under [CC BY 4.0](../../LICENSE-DATA). |
| How to cite | Kim D, Scott-Nevros ZK. RpoD and RpoS ChIP-exo in *Klebsiella pneumoniae*. NCBI GEO, GSE226119 (public since 2025-02-24), unpublished. Cite KpMap for the peak calls. |
| Terms of use as stated by GEO | **Not verified.** The GEO series page and NCBI's disclaimer page could not be read from this workspace (NCBI returned a captcha), and the downloaded tar carries no licence file. GEO series pages do not normally carry a licence statement of their own; the usual expectation is that the accession and the submitters are cited. Before redistributing these files or the peaks derived from them, read the terms on the GSE226119 page and on https://www.ncbi.nlm.nih.gov/geo/info/disclaimer.html and record them here. The source files are not redistributed by KpMap: they are kept out of git and fetched from GEO by `scripts/fetch_chipexo2025.sh`. |
| Platform / method | NextSeq 550; ChIP-exo (chromatin immunoprecipitation with exonuclease digestion) of RpoD (σ70) and RpoS (σS) |
| Growth | M9 + 0.2 % glucose; mid-exponential and early stationary phase |
| Samples | 8, two replicates per condition: RpoD exponential GSM7065103 / GSM7065104; RpoS exponential GSM7065105 / GSM7065106; RpoD stationary GSM7065107 / GSM7065108; RpoS stationary GSM7065110 / GSM7065111 (GSM7065109 is not in this series' supplementary files) |
| Files | `GSE226119_RAW.tar` (196 MB) → 8 × `GSM*_mgh78578_chipexo_<factor>_<phase>_genome_<rep>.gff.gz`, in `tracks/chipexo2025/` |
| In git | `checksums.md5` and `scripts/fetch_chipexo2025.sh` only. The tar and the GFF files are in `.gitignore`; `bash scripts/fetch_chipexo2025.sh` downloads the tar from the GEO FTP URL, checks every md5 and extracts it. |

### Inventory of the processed files

All eight files have the same shape: gzipped, 9-column tab-separated GFF, no header or comment lines,
**one line per genome position, per strand, with non-zero coverage**.

| Column | Content |
|---|---|
| 1 seqname | `NC_009648.1` … `NC_009653.1` — the RefSeq ids of this assembly, with version |
| 2 source | empty |
| 3 feature | the source BAM and strand, e.g. `b'mgh78578_chipexo_rpod_exp_1.bam'_(+)` (a Python `bytes` repr left in by the converter) |
| 4, 5 start, end | the same number: one position |
| 6 score | coverage at that position: a positive integer written as `n.00` |
| 7 strand | `+` or `-`, matching column 3 |
| 8, 9 frame, attribute | `.` |

| GSM | Sample | Size | Rows | Chromosome positions covered | Coverage sum |
|---|---|---|---|---|---|
| GSM7065103 | RpoD exponential 1 | 41.6 MB | 10,215,951 | 89.2 % + / 89.1 % − | 1.57 × 10⁸ |
| GSM7065104 | RpoD exponential 2 | 41.1 MB | 10,164,634 | 88.7 / 88.5 % | 1.92 × 10⁸ |
| GSM7065105 | RpoS exponential 1 | 43.7 MB | 11,115,549 | 97.5 / 97.4 % | 2.08 × 10⁸ |
| GSM7065106 | RpoS exponential 2 | 42.7 MB | 10,956,985 | 96.0 / 96.0 % | 1.91 × 10⁸ |
| GSM7065107 | RpoD stationary 1 | 7.3 MB | 2,266,307 | 18.8 / 18.7 % | 2.38 × 10⁸ |
| GSM7065108 | RpoD stationary 2 | 12.9 MB | 3,864,396 | 32.4 / 32.2 % | 2.25 × 10⁸ |
| GSM7065110 | RpoS stationary 1 | 3.8 MB | 1,226,638 | 9.9 / 9.8 % | 1.76 × 10⁸ |
| GSM7065111 | RpoS stationary 2 | 3.1 MB | 1,002,763 | 8.1 / 8.0 % | 1.53 × 10⁸ |

Coordinates: positions run from 0 to (replicon length − 1) in every file (e.g. 0 … 5,315,119 on
NC_009648.1), so the files are **0-based**; KpMap adds 1 when building. Both strands are present as
separate lines, and the exonuclease footprint is visible as a step profile with a sharp edge at the
protein border on each strand (the two strand edges flank the binding site).

### Signal, not peaks

The values are per-position **read coverage**, not peak calls: every file covers between 8 % and 97 %
of the chromosome, coverage changes by ±1 between neighbouring positions, and the step pattern of
41–50 nt plateaus matches read pile-ups (reads are ~40–50 nt). Totals are comparable across files
(1.5–2.4 × 10⁸), so the file size differs because of **library complexity**, not sequencing depth:
reconstructed read 5′ ends per distinct position are 2.4–3.0 in the exponential samples against
19–110 in the stationary ones (RpoD stationary 1 ≈ 44, RpoD stationary 2 ≈ 19 — the two replicates
differ by more than twofold). The stationary libraries are therefore far more duplicated and their
signal is concentrated in fewer positions (81–92 % of chromosome positions have zero coverage).

### Known issues found during the inventory

- **Mislabelled plasmid blocks.** In seven of the eight files the plasmid blocks (pKPN3–pKPN7) carry
  `..._chipexo_rpos_...bam` in column 3 even in the RpoD files (e.g. GSM7065103 has
  `mgh78578_chipexo_rpod_exp_1.bam` for the chromosome but `mgh78578_pKPN3_chipexo_rpos_exp_1.bam`
  for pKPN3). The values differ between the RpoD and RpoS files for the same plasmid, so the data
  themselves look right and only the label is wrong. KpMap will take the factor from the GSM, not
  from column 3.
- **Duplicated block.** GSM7065108 (RpoD stationary 2) contains pKPN7 **twice**, once labelled
  `pKPN7_chipexo_rpod_stat_2.bam` and once `pKPN7_chipexo_rpos_stat_2.bam`, with identical values
  (3,366 + 3,381 lines each). Coverage of pKPN7 in that file therefore reads 194 %. The duplicate
  will be dropped (keep the first block per replicon and strand).
- GSM7065109 is not among the files: the series' RpoS stationary replicates are GSM7065110 and
  GSM7065111.
- Replicate agreement (Pearson of log1p coverage, chromosome): RpoD exponential 0.81, RpoS
  exponential 0.68, RpoD stationary 0.46, RpoS stationary 0.18. The stationary replicates agree much
  less, which is what the low complexity predicts, and is the reason for requiring both replicates to
  support a peak.

### Peak calling, as run

Scripted end to end; from the repository root, after `bash scripts/fetch_chipexo2025.sh`:

```bash
python scripts/chipexo_signal.py raw/GCF_000016305.1/tracks/chipexo2025 --out build/chipexo2025
python scripts/chipexo_correlation.py raw/GCF_000016305.1/tracks/chipexo2025 --out build/chipexo2025/correlation.json
bash   scripts/chipexo_peaks.sh build/chipexo2025                      # MACS3 3.1.0
python scripts/chipexo_merge.py build/chipexo2025 --out raw/GCF_000016305.1/tracks/chipexo2025/kpmap_peaks.json \
       --correlations build/chipexo2025/correlation.json --samples build/chipexo2025/samples.json
python scripts/build_genome.py GCF_000016305.1
```

`kpmap_peaks.json` (2.1 MB, KpMap's own output, not a GEO file) **is committed**, so the site builds
without the 196 MB download; `build/` is scratch and is not.

1. **Reads reconstructed from coverage — a reconstruction, not the submitters' reads.** GEO publishes
   coverage, so `chipexo_signal.py` inverts the pile-up: with read length *R*,
   `starts[i] = coverage[i] − coverage[i−1] + starts[i−R]` (mirrored on the − strand), computed as one
   cumulative sum per residue class of *i* mod *R*. *R* is measured per library as the modal length of
   its **isolated reads** (maximal non-zero runs of constant coverage): **31 nt** in the four
   exponential libraries (1,425–11,981 isolated reads each) and **41 nt** in the four stationary ones
   (14,593–30,584). The reconstruction produced **no negative counts** in any file, i.e. every
   coverage profile is explained exactly by reads of that one length. Reads recovered: 5.08 M, 6.20 M
   (RpoD exponential 1, 2), 6.72 M, 6.15 M (RpoS exponential), 5.80 M, 5.48 M (RpoD stationary),
   4.29 M, 3.74 M (RpoS stationary). This is still a reconstruction: reads that pile up identically
   cannot be told apart, and the method assumes one read length per library. It is stated in the
   study block, in the details panel of every peak, and here.
2. **MACS3 3.1.0** (`pip install macs3==3.1.0`), one run per sample, on those pseudo-reads:
   `macs3 callpeak -t <GSM>.bed.gz -f BED --nomodel --extsize <R> --keep-dup auto -g 5694894 -q 0.05
   --call-summits`. No control exists in the series, so MACS3 uses its **local λ background**
   (1 kb / 10 kb windows around each candidate, from the same library): that is what normalises the
   uneven library complexity between conditions and the plasmid copy number, and it is why the
   stationary libraries, whose reads sit on ~40× fewer positions, are not called ~40× more often.
   `--keep-dup auto` (MACS3's binomial cap) rather than `--keep-dup all`: see *The first attempt and
   why the method changed* below.
3. **Both replicates must agree** (`chipexo_merge.py`): a peak is kept only when both replicates call a
   summit within **20 bp** and both reach **fold ≥ 4** and **q ≤ 0.01**. The summit is the mean of the
   two, the interval their union, the score the **lower** of the two folds. Summits are paired greedily,
   nearest first, each used once. Peaks called in one replicate only are counted, never kept.
   The same window and the same duplicate setting are used for **all four conditions**, so the counts
   stay comparable between them.

### Counts per condition

Published settings: `--keep-dup auto`, 20 bp summit window, fold ≥ 4 and q ≤ 0.01 in both replicates.

| Condition | Peaks per replicate | Paired within 20 bp | **Kept** | Replicate *r* (coverage) | Fold correlation | Median summit distance | **Empirical FDR** |
|---|---|---|---|---|---|---|---|
| RpoD exponential | 4,133 / 4,366 | 3,048 | **1,536** | 0.813 | 0.980 | 1 bp | 1.5 % |
| RpoD stationary | 4,114 / 4,362 | 1,757 | **1,154** | 0.456 | 0.927 | 5 bp | 2.4 % |
| RpoS exponential | 5,597 / 5,552 | 3,661 | **1,405** | 0.678 | 0.967 | 2 bp | 1.4 % |
| RpoS stationary | 11,253 / 10,755 | 1,641 | **611** | **0.176** | 0.784 | 8 bp | 8.3 % |

Per replicon (RpoD / RpoS, both phases): chromosome 2,454 / 1,843 · pKPN3 110 / 62 · pKPN4 62 / 41 ·
pKPN5 55 / 57 · pKPN6 4 / 5 · pKPN7 5 / 8. Track totals: RpoD 2,690, RpoS 2,016.

### Replicate agreement and the low-confidence flag

The replicate correlation is the Pearson correlation of log1p(coverage) between the two replicates
over both strands of the chromosome (`chipexo_correlation.py`): RpoD exponential **0.813**, RpoS
exponential **0.678**, RpoD stationary **0.456**, RpoS stationary **0.176**. On the plasmids the same
ordering holds (RpoS stationary 0.24–0.50). It is a property of the data and does not change with the
peak-calling settings.

Two independent flags are shown in the UI, both about **reproducibility, not about whether a site is
real**:

- **low replicate agreement** — coverage *r* below 0.3. Only **RpoS stationary** (0.176) triggers it,
  and it still does after the method change, since the correlation is unaffected by it.
- **high chance pairing** — empirical FDR of 10 % or more (see the permutation control). No condition
  triggers it at the published settings; RpoS stationary came closest at 8.3 %.

Every condition shows its own *r* and its own empirical FDR in the tracks panel, the tooltip and the
details panel, so none of them is read as equivalent to another. The details panel states in full that
the permutation control measures chance co-occurrence between replicates and is not a test of the
binding site itself.

### Sensitivity to the thresholds

Peaks kept at other fold cut-offs (20 bp window, `--keep-dup auto`; published values in bold):

| Condition | fold ≥ 3 | **fold ≥ 4** | fold ≥ 5 |
|---|---|---|---|
| RpoD exponential | 1,962 | **1,536** | 1,247 |
| RpoD stationary | 1,423 | **1,154** | 943 |
| RpoS exponential | 1,958 | **1,405** | 1,082 |
| RpoS stationary | 697 | **611** | 558 |

q ≤ 0.05 changes nothing except RpoS stationary at fold ≥ 3 (877 instead of 697): everywhere else
every peak passing the fold cut-off has a q far below 0.01, so fold is the binding constraint.

### The first attempt and why the method changed (2026-12-16)

The tracks were first built with **`--keep-dup all` and a 50 bp summit window** — `--keep-dup all`
because identical 5′ ends are real cut sites in ChIP-exo rather than PCR duplicates, 50 bp because the
footprint is ~25–30 bp per strand. That version was **rejected before it went public**, by a
permutation control: one replicate's peaks are moved to random positions on the same replicon (count,
width and summit offset kept, uniform placement, nothing excluded), the same pairing and the same
filters are re-run, **200 rounds** per condition (seed 1), and the empirical FDR of the pairing step is
mean chance-kept / observed kept. The fast pairing used for it reproduces `chipexo_merge.pair()`
exactly on the real data (identical pair and kept counts in all four conditions).

Empirical FDR of the **rejected** settings (`--keep-dup all`):

| Condition | Peaks per replicate | 10 bp | 20 bp | 50 bp (as built) |
|---|---|---|---|---|
| RpoD exponential | 3,213 / 3,268 | 0.6 % | 1.2 % | 2.9 % |
| RpoS exponential | 4,844 / 4,781 | 0.7 % | 1.4 % | 3.1 % |
| RpoD stationary | 9,446 / 5,804 | 2.8 % | 4.1 % | 7.6 % |
| RpoS stationary | 10,208 / 10,388 | 37.3 % | 39.5 % | **51.3 %** |

**About half of the 1,527 RpoS stationary peaks were chance agreement.** With ~10,300 peaks per
replicate, a ±50 bp window around one replicate's summits already covers ~19 % of the chromosome, and
the chance pairs that formed still cleared fold ≥ 4, because those libraries produced high folds almost
everywhere. A tighter window alone did not fix it (37 % even at 10 bp).

The cause is the duplicate handling. MACS3 reports a **redundant rate of 0.94 and 0.95** for the two
RpoS stationary samples and 0.85 / 0.72 for RpoD stationary, against 0.15–0.33 for the four exponential
samples: in RpoS stationary 1, 4.29 M reads sit on 247 k distinct positions, so keeping every duplicate
multiplies the apparent pile-up ~17× and inflates fold and q almost everywhere. ChIP-exo convention
assumes libraries that are not that redundant.

The method was therefore changed to **`--keep-dup auto`** (MACS3's binomial cap) with a **20 bp**
window, applied uniformly to all four conditions. 20 bp was chosen over 10 bp because it costs the
exponential conditions under 1 % of their peaks (their median summit distance is 1–2 bp) while 10 bp
would have cut RpoD stationary by a further ~23 %.

### Permutation control of the published settings

Same control, run on the published calls (`--keep-dup auto`, 200 rounds, seed 1,
`build/chipexo2025/permutation.json`):

| Condition | Window | Observed kept | Chance kept (mean, 95 %) | Chance pairs | **Empirical FDR** |
|---|---|---|---|---|---|
| RpoD exponential | 10 bp | 1,499 | 11.8 (5–18) | 69 | 0.8 % |
| | **20 bp** | **1,536** | **23.2 (13–35)** | 135 | **1.5 %** |
| | 50 bp | 1,548 | 54.4 (40–66) | 314 | 3.5 % |
| RpoS exponential | 10 bp | 1,374 | 9.9 (4–16) | 119 | 0.7 % |
| | **20 bp** | **1,405** | **19.7 (12–29)** | 228 | **1.4 %** |
| | 50 bp | 1,412 | 46.1 (33–58) | 532 | 3.3 % |
| RpoD stationary | 10 bp | 891 | 14.1 (7–21) | 67 | 1.6 % |
| | **20 bp** | **1,154** | **27.9 (19–38)** | 132 | **2.4 %** |
| | 50 bp | 1,294 | 66.2 (50–82) | 313 | 5.1 % |
| RpoS stationary | 10 bp | 381 | 26.6 (17–37) | 438 | 7.0 % |
| | **20 bp** | **611** | **50.6 (36–65)** | 841 | **8.3 %** |
| | 50 bp | 852 | 119.3 (99–141) | 1,954 | 14.0 % |

All four conditions are now under 10 %. RpoS stationary fell from 51.3 % to 8.3 % and from 1,527 peaks
to 611: the peaks it lost were the ones the control could not distinguish from chance.

### Independent check: are the surviving peaks where transcription starts?

The permutation control only asks whether two replicates agree by chance. Whether the survivors are
real binding sites is a separate question, tested against evidence from the other two studies
(`scripts/chipexo_enrichment.py`, 200 shuffles of the kept peaks as the baseline, same replicon, count,
width and summit offset kept):

| Condition | Peaks | Within 100 bp of a Kim 2012 TSS | Shuffled | **Enrichment** | Inside a Seo 2012 site of the same factor and phase | Shuffled | **Enrichment** |
|---|---|---|---|---|---|---|---|
| RpoD exponential | 1,536 | 56.4 % | 8.9 % | **6.3×** | 36.8 % | 3.3 % | **11.2×** |
| RpoD stationary | 1,154 | 53.5 % | 8.8 % | **6.1×** | 39.6 % | 3.3 % | **11.9×** |
| RpoS exponential | 1,405 | 48.1 % | 8.9 % | **5.4×** | 32.9 % | 3.4 % | **9.7×** |
| RpoS stationary | 611 | 42.2 % | 9.0 % | **4.7×** | 46.2 % | 4.6 % | **10.1×** |

**RpoS stationary passes.** Its TSS enrichment (4.7×) is the weakest of the four but the same order as
the others, and its overlap with the Seo 2012 RpoS sites is the **highest** of the four in share
(46.2 %) at a comparable enrichment (10.1×). So its 611 surviving peaks are supported by independent
data, and the track is published — with the low-replicate-agreement flag kept, because the two
replicates of that condition still agree poorly (*r* = 0.176) and individual peaks there deserve more
caution than in the other three conditions.

### Comparison with the published tracks

**Kim 2012 TSSs** (used as the coordinate check: a systematic off-by-one or an index error would shift
the whole distribution). Signed distance from the summit to the nearest TSS, in the TSS's direction of
transcription, positive = TSS downstream of the summit:

| Condition | Summits within 200 bp of a TSS | Median signed distance | Within 10 bp | Within 50 bp |
|---|---|---|---|---|
| RpoD exponential | 1,026 of 1,536 | **−4 bp** | 646 | 775 |
| RpoD stationary | 742 of 1,154 | **+1 bp** | 426 | 545 |
| RpoS exponential | 826 of 1,405 | **−8 bp** | 327 | 575 |
| RpoS stationary | 316 of 611 | **−5 bp** | 123 | 222 |

The medians sit within a few bp of zero in all four conditions, so there is **no systematic offset**:
the 0-based to 1-based conversion and the replicon mapping are right. (The build stops if any median
exceeds 100 bp.) That the summits sit essentially on the TSSs rather than ~35 bp upstream is expected
for ChIP-exo of a sigma factor in a holoenzyme footprint covering the promoter.

**Seo 2012 ChIP-chip of the same factor and phase** (a summit counts as a hit when it falls inside a
Seo site):

| Condition | Summits inside a Seo site | Unique to ChIP-exo | Seo sites with a summit | Unique to Seo |
|---|---|---|---|---|
| RpoD exponential | 565 of 1,536 | 971 | 622 of 893 | 271 |
| RpoD stationary | 457 of 1,154 | 697 | 538 of 908 | 370 |
| RpoS exponential | 462 of 1,405 | 943 | 525 of 865 | 340 |
| RpoS stationary | 282 of 611 | 329 | 368 of 979 | 611 |

Between a third and two thirds of the Seo ChIP-chip sites contain a ChIP-exo summit, and the ChIP-exo
tracks add 329–971 positions per condition that the 2012 array did not resolve. RpoS stationary, now
the smallest set, covers the fewest Seo sites (368 of 979) while having the highest share of its own
peaks inside one. The two methods differ in
resolution (ChIP-chip sites are 251 bp windows), so this is a comparison, not a validation of either.

### Tracks

`chipexo2025_rpod` ("RpoD ChIP-exo (GSE226119)", 2,690 features) and `chipexo2025_rpos`
("RpoS ChIP-exo (GSE226119)", 2,016), **on by default** for MGH 78578; the Seo 2012 RNAP/RpoD/RpoS
ChIP-chip tracks were switched **off** by default in the same change. One feature per peak of one
condition: the peak interval (union of the two replicates) with the **summit** marked by a tick, no
strand, score = fold enrichment, `phases` = the growth phase, `derived.replicates` = each replicate's
sample, summit, interval, fold and q, and per annotation the genes under the peak plus the nearest
gene whose 5′ end is 0–500 bp downstream of the summit on each strand (**by coordinates only**).
2,387 of 2,690 RpoD peaks and 1,680 of 2,016 RpoS peaks have such a downstream gene.

### Known issues (peaks)

- **RpoS stationary is the weakest condition.** Its replicates correlate at *r* = 0.176, it keeps the
  fewest peaks (611), its empirical FDR is the highest (8.3 %) and its TSS enrichment the lowest
  (4.7×). It is published because that enrichment is clearly real, and flagged everywhere as
  *low replicate agreement*. Individual peaks there deserve more caution than in the other three.
- The stationary libraries are 72–95 % redundant; the published calls cap duplicates
  (`--keep-dup auto`), which is not the ChIP-exo default. With `--keep-dup all` the RpoD stationary
  replicates yielded 9,446 and 5,804 peaks (against 4,114 / 4,362 now), most of them duplicate-driven.
- The read length is assumed constant within a library (31 nt exponential, 41 nt stationary). It is
  measured, not taken from GEO, and no file contradicted it (no negative counts anywhere).
- No input/control sample exists in the series, so enrichment is against MACS3's local background
  only. Peaks in high-coverage regions may therefore be under-called relative to a control-based run.
- A coverage (signal) track is **not** built. It would need a binned, per-strand summary (e.g. 10 bp
  bins of the two replicates' mean, ~1.1 M bins per sample) and a new continuous track type in the
  viewer; worth doing if the promoter-level shape of the footprint matters. Documented here as an
  option, not implemented.
