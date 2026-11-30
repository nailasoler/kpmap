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

🚧 Under development. Current version: **v0.1** (layout only: sidebar and an empty Genome view).

Live site: https://nailasoler.github.io/kpmap/

## Run locally

ES modules do not load from `file://`, so serve the folder:

```bash
python -m http.server 8000   # then open http://localhost:8000
```
