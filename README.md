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

## Credits

D3 v7 (ISC licence) is included in `assets/js/vendor/`.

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

