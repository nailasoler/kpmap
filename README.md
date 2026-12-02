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

🚧 Under development. Current version: **v0.3**: linear genome map of the reference strain *K. pneumoniae* subsp. *pneumoniae* HS11286 ([GCF_000240185.1](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000240185.1/)), reannotated with NCBI PGAP, with a coordinate ruler, gene blocks by strand, feature-type colours and legend, drag-to-pan and wheel/button zoom.

Live site: https://nailasoler.github.io/kpmap/

## Credits

D3 v7 (ISC licence) is included in `assets/js/vendor/`.

## Run locally

ES modules do not load from `file://`, so serve the folder:

```bash
python -m http.server 8000   # then open http://localhost:8000
```

## Build the genome data

Raw files go in `raw/<accession>/` exactly as downloaded from NCBI Datasets (`genomic.gbff`, `assembly_data_report.jsonl`, `sequence_report.jsonl`). Derived annotations (e.g. a PGAP reannotation) go next to them as `genomic.<variant>.gbff`, with their provenance in `ANNOTATION.md` and the choice of annotation in `build.json`. From the repository root:

```bash
mamba env create -f environment.yml   # once
conda activate kpmap
python scripts/build_genome.py GCF_000240185.1   # convert, metadata, validate
```

Output goes to `data/<accession>/` (`genome.json`, `metadata.json` and one `.seq` file per replicon). See `notes/PROJECT.md` (section 6) for the data model.
