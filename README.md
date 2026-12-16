# KpMap

**KpMap** is a simple, interactive genome browser for *Klebsiella pneumoniae*, designed to explore genome architecture and annotation directly in the browser.

**KpMap** é um genome browser simples e interativo para *Klebsiella pneumoniae*, para explorar a arquitetura e a anotação genômica direto no navegador.

## Planned features

- Genome view: navigate the genome, with genes drawn as blocks over genomic coordinates
- Hover tooltips with the full GenBank annotation (locus tag, product, strand, start/end, qualifiers)
- Nucleotide and amino acid sequences for any gene, ready to copy or download
- Optional tracks (e.g. promoters from GFF files) toggled with checkboxes
- Load your own GenBank (.gbff) file (future versions)

## Status

🚧 Under development. Current version: **v0.10**.

- Genomes: *K. pneumoniae* subsp. *pneumoniae* HS11286 ([GCF_000240185.1](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000240185.1/)) with two annotations (NCBI RefSeq and a PGAP reannotation), *K. pneumoniae* ATCC 10031 ([GCF_051400875.1](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_051400875.1/), draft) and *K. pneumoniae* MGH 78578 ([GCF_000016305.1](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000016305.1/)), each with its NCBI RefSeq annotation.
- Tracks: transcription start sites of MGH 78578 from Kim *et al.* 2012 ([doi:10.1371/journal.pgen.1002867](https://doi.org/10.1371/journal.pgen.1002867), Table S1, 3,143 TSSs), toggled with a checkbox, drawn under the genes and in the sequence view, searchable, with the reported values, the link to current genes and the −50..+1 sequence.
- MGH 78578 also has the transcriptome tracks of Seo *et al.* 2012 ([doi:10.1186/1471-2164-13-679](https://doi.org/10.1186/1471-2164-13-679)): RNA polymerase-guided transcript segments, putative sRNAs and ORFs, antisense transcripts, and RNAP, RpoD and RpoS binding sites, in exponential and stationary phase, each linked to its transcript segment.
- RpoD and RpoS ChIP-exo peaks for MGH 78578 from GEO [GSE226119](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE226119) (Kim D and Scott-Nevros ZK, unpublished), in exponential and stationary phase. GEO publishes signal, not peaks: these peaks are **called by KpMap** from that signal (MACS3, both replicates must agree) and every view says so, with the replicate agreement of each condition.
- Genome/annotation selector, replicon selector, minimap, linear map with ruler, gene blocks by strand, colours and legend, pan/zoom.
- Search (genes, identifiers, products, qualifiers, coordinates), a base-level sequence view with protein translation when zoomed in, hover tooltips, a details panel with every qualifier and NCBI links, and nucleotide/protein sequences to copy or download as FASTA (also whole replicons).
- Shareable links: the URL keeps the dataset, region, enabled tracks and selected gene or TSS.

Live site: https://nailasoler.github.io/kpmap/

## Licence and data provenance

KpMap is dual-licensed, and third-party material keeps its own terms:

| Part | Licence |
|---|---|
| **Code** — `scripts/`, `assets/` (except `assets/js/vendor/`), `index.html` | [MIT](LICENSE), © 2026 Naila Soler |
| **Data and documentation produced here** — `data/`, `raw/*/tracks/chipexo2025/kpmap_peaks.json`, `raw/*/build.json`, `raw/*/tracks.json`, `notes/`, `TRACKS.md`, `ANNOTATION.md`, this README | [CC BY 4.0](LICENSE-DATA), © 2026 Naila Soler |
| **Third-party material** — the NCBI files and supplementary tables under `raw/`, the GEO signal files (not redistributed), `assets/js/vendor/d3.min.js` (D3 v7.9.2, ISC) | their own terms, below |

Releasing this project's own work under CC BY 4.0 does not and cannot relicense
the sources it is derived from. **When you reuse data from KpMap, cite the
original source as well**, as listed here.

### Sources

| Source | What it is | Produced by | Accession / DOI | Terms, as far as we know them | How to cite |
|---|---|---|---|---|---|
| NCBI RefSeq genomes | Assemblies, annotations and the sequence/assembly reports of HS11286, ATCC 10031 and MGH 78578, as downloaded with NCBI Datasets (`raw/<accession>/genomic.gbff`, `*.jsonl`) | NCBI RefSeq and the original submitters | [GCF_000240185.1](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000240185.1/), [GCF_051400875.1](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_051400875.1/), [GCF_000016305.1](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000016305.1/) | US Government work, public domain: NCBI places no restriction on use or redistribution, and asks that the data be credited and the accession cited | Cite the assembly accession and NCBI RefSeq (O'Leary NA *et al.* 2016, *Nucleic Acids Res* 44:D733, doi:[10.1093/nar/gkv1189](https://doi.org/10.1093/nar/gkv1189)) |
| PGAP reannotation of HS11286 | `raw/GCF_000240185.1/genomic.reannotated.gbff` and the dataset `GCF_000240185.1/pgap-2025`, produced here from the RefSeq sequences with stand-alone NCBI PGAP 2025-05-06.build7983 | Naila Soler (Fredy Lab), with NCBI PGAP | — (provenance in `raw/GCF_000240185.1/ANNOTATION.md`) | [CC BY 4.0](LICENSE-DATA) — a derivative of NCBI public-domain data | Cite KpMap (see `CITATION.cff`) and NCBI PGAP (Tatusova T *et al.* 2016, *Nucleic Acids Res* 44:6614, doi:[10.1093/nar/gkw569](https://doi.org/10.1093/nar/gkw569)) |
| Kim *et al.* 2012 — TSS | Table S1 (supporting file S7), redistributed as `raw/GCF_000016305.1/tracks/kim2012/pgen.1002867.s007.xlsx`; sheet *K. pneumoniae TSS* reprocessed into the track `kim2012_tss` | Kim D, Hong JS, Qiu Y, Nagarajan H, Seo JH, Cho BK, Tsai SF, Palsson BØ | doi:[10.1371/journal.pgen.1002867](https://doi.org/10.1371/journal.pgen.1002867) | The article states: "© Kim et al. This is an open-access article distributed under the terms of the Creative Commons Attribution License, which permits unrestricted use, distribution, and reproduction in any medium, provided the original author and source are credited." **The article gives no version number and no licence URL**, so none is assumed here | Kim D *et al.* (2012) *PLoS Genetics* 8(8): e1002867 |
| Seo *et al.* 2012 — transcriptome and ChIP-chip | Additional files 1–10, **redistributed in full** as `raw/GCF_000016305.1/tracks/seo2012/1471-2164-13-679-S1.xlsx` … `-S10.xlsx`; files S1–S5 and S8–S10 reprocessed into the seven `seo2012_*` tracks (S6 and S7 documented only). **The files themselves are unmodified**; the tracks built from them are modified derivatives | Seo JH, Hong JS, Kim D, Cho BK, Huang TW, Tsai SF, Palsson BO, Charusanti P | doi:[10.1186/1471-2164-13-679](https://doi.org/10.1186/1471-2164-13-679) | **CC BY 2.0**, as stated in the article: "© 2012 Seo et al.; licensee BioMed Central Ltd. … distributed under the terms of the Creative Commons Attribution License (http://creativecommons.org/licenses/by/2.0)". It requires attribution and that **modifications be indicated** — `raw/GCF_000016305.1/TRACKS.md` records every conversion applied | Seo JH *et al.* (2012) *BMC Genomics* 13: 679 |
| GEO GSE226119 — RpoD/RpoS ChIP-exo | Per-position signal (8 GFF files). **Not redistributed**: `scripts/fetch_chipexo2025.sh` downloads them from GEO and checks them against the committed `checksums.md5`. The peaks shown in KpMap were **called by KpMap** from that signal | Kim D, Scott-Nevros ZK (contact: Donghyuk Kim, UNIST); **unpublished**, public on GEO since 2025-02-24 | [GSE226119](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE226119) | **Terms unverified**: the GEO pages could not be read from the build environment and the archive carries no licence file. Cite the accession and the contributors, and check the GEO page before redistributing | Kim D, Scott-Nevros ZK. RpoD and RpoS ChIP-exo in *Klebsiella pneumoniae*. NCBI GEO, GSE226119. The derived peaks (`kpmap_peaks.json` and the `chipexo2025_*` tracks) are KpMap's own work, [CC BY 4.0](LICENSE-DATA) |
| D3 | `assets/js/vendor/d3.min.js`, v7.9.2 | Mike Bostock and contributors | — | ISC licence, kept in `assets/js/vendor/d3.LICENSE.txt` | — |

### Citing KpMap

`CITATION.cff` at the repository root holds the machine-readable citation; GitHub
offers it under "Cite this repository". The tool and the data sources are cited
separately: citing KpMap does not replace citing the source of the data you used.

## Run locally

ES modules do not load from `file://`, so serve the folder:

```bash
python -m http.server 8000   # then open http://localhost:8000
```

## Build the genome data

Each assembly has a folder `raw/<accession>/` with the files exactly as downloaded from NCBI Datasets (`genomic.gbff`, `assembly_data_report.jsonl`, `sequence_report.jsonl`). Derived annotations (e.g. a PGAP reannotation) go next to them as `genomic.<variant>.gbff`, with their provenance in `ANNOTATION.md`. `build.json` lists the annotations shown on the site. From the repository root:

```bash
mamba env create -f environment.yml   # once
conda activate kpmap
python scripts/build_genome.py --all  # every assembly: convert, cross-reference, validate, data/catalog.json
```

Output: `data/catalog.json` (every dataset), and per assembly `data/<accession>/` with `metadata.json`, one `.seq` file per replicon, and one folder per annotation with its `genome.json`. Adding a genome needs no code change, only a new `raw/<accession>/` folder with its `build.json`. Extra tracks (e.g. TSSs or transcript segments from a study's supplementary tables) are described in `raw/<accession>/tracks.json`, kept as downloaded under `raw/<accession>/tracks/<source>/`, documented in `TRACKS.md`, and built to `data/<accession>/tracks/` by the same command. Sources too large for git (GEO GSE226119) are downloaded and checked by `scripts/fetch_chipexo2025.sh`; see `TRACKS.md` for the peak-calling steps. See `notes/PROJECT.md` (section 6) for the data model.

