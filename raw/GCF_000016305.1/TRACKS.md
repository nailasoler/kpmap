# Tracks of GCF_000016305.1 (*K. pneumoniae* MGH 78578)

Provenance of every extra track built from `tracks.json` by `scripts/build_tracks.py`.
Files under `tracks/` are kept exactly as downloaded and are never edited.

## kim2012_tss — TSS (Kim 2012)

| | |
|---|---|
| Study | Kim D, Hong JS, Qiu Y, Nagarajan H, Seo JH, Cho BK, Tsai SF, Palsson BØ (2012). Comparative analysis of regulatory elements between *Escherichia coli* and *Klebsiella pneumoniae* by genome-wide transcription start site profiling. *PLoS Genetics* 8(8): e1002867. doi:[10.1371/journal.pgen.1002867](https://doi.org/10.1371/journal.pgen.1002867) |
| Method | TSS profiling: modified 5′RACE followed by deep sequencing of primary transcripts; mid-exponential growth (as described in the paper) |
| Source file | `tracks/pgen.1002867.s007.xlsx` (Table S1, supporting information file S7 of the article), downloaded by Naila Soler from the article page, 780 KB |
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
