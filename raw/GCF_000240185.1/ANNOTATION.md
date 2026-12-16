# Annotation provenance: GCF_000240185.1 (K. pneumoniae subsp. pneumoniae HS11286)

This folder holds two annotations of the same assembly. Neither file is ever edited.

**Licences.** `genomic.gbff` and the NCBI reports are NCBI RefSeq files: a US Government work in the
public domain, no restriction on use or redistribution, attribution expected (cite the assembly
accession GCF_000240185.1 and NCBI RefSeq). `genomic.reannotated.gbff`, the dataset built from it and
this file are KpMap's own work, [CC BY 4.0](../../LICENSE-DATA) — a derivative of that public-domain
data; cite KpMap (`CITATION.cff`) and NCBI PGAP. The README's *Licence and data provenance* section
carries the same statements for every source in the project.

| File | Source | KpMap dataset |
|---|---|---|
| `genomic.gbff` | NCBI RefSeq, downloaded with NCBI Datasets (annotation "Annotation submitted by NCBI RefSeq", 2020-06-02; locus tags `KPHS_*`) | `GCF_000240185.1/refseq` (default). Also the **reference** for replicon names, types, topology, organism and strain |
| `genomic.reannotated.gbff` | reannotation by Naila Soler (Fredy Lab) with NCBI PGAP | `GCF_000240185.1/pgap-2025` |

Both are listed in `build.json`. The build stops unless the two files hold identical sequences (checked 2026-12-02: all 7 replicons identical), and the datasets share `data/GCF_000240185.1/*.seq`.

## Reannotation

- **Tool:** NCBI Prokaryotic Genome Annotation Pipeline (PGAP), stand-alone
- **Version:** 2025-05-06.build7983
- **Annotation date:** 2026-12-01 22:46:49 (from the GBFF `##Genome-Annotation-Data##` block)
- **Method reported by PGAP:** best-placed reference protein set; GeneMarkS-2+
- **Input:** the 7 sequences of GCF_000240185.1 (chromosome NC_016845.1 and plasmids pKPHS1–6). The build checks that all 7 sequences in `genomic.reannotated.gbff` are identical to `genomic.gbff` and stops otherwise (checked 2026-12-02: identical).
- **Run details still to record** (not in the GBFF): PGAP command line and input YAML, organism/taxon given, locus-tag prefix option, PGAP reference data version, machine.

The reannotation is a new annotation of the same sequence, not an edit of the RefSeq annotation: PGAP predicts genes from scratch, so locus tags and many gene models differ.

### What PGAP left out of the records

The build fills these in from `genomic.gbff`, so the site is not affected:

- every record is written as `linear` (all 7 replicons are circular);
- `DEFINITION` says "chromosome, whole genome shotgun sequence" for every record, with no `/plasmid` names;
- `/organism` is just "Klebsiella pneumoniae" (taxon 573), with no strain (HS11286, taxon 1125630).

Three things cannot be filled in and stay as PGAP wrote them:

- **Temporary locus tags:** `pgaptmp_000001` and so on, PGAP's placeholder prefix, with no link to the RefSeq `KPHS_*` tags. Protein ids are local (`extdb:pgaptmp_*`).
- **Origin-spanning gene split in two:** because pKPHS2 was treated as linear, its replication initiation gene, which crosses the origin, comes out as two partial CDS: `complement(110473..>111195)` and `complement(<1..144)`. RefSeq has one complete CDS at 110473..111195 (KPHS_p201600).
- **Origin-spanning genes elsewhere:** any other gene crossing a replicon origin would be split the same way; this is the only case in HS11286.

## Changes compared with the NCBI RefSeq annotation

Numbers from `scripts/compare_builds.py` on the two builds (2026-12-02). Same sequence, so coordinates are directly comparable.

| | RefSeq (2020-06-02) | PGAP reannotation |
|---|---:|---:|
| Genes (CDS + RNA, incl. pseudo) | 5,867 | 5,694 |
| Protein-coding CDS | 5,779 | 5,384 |
| Pseudogenes (CDS without protein) | 0 | 185 (122 frameshifted, 51 incomplete, 12 internal stop) |
| tRNA | 62 | 88 |
| rRNA | 25 | 25 (9 × 5S, 8 × 16S, 8 × 23S) |
| tmRNA | 1 | 1 |
| ncRNA | 0 | 11 |
| regulatory (riboswitches) | 0 | 9 |
| misc_feature | 92 ("potential frameshift" notes) | 7 (Rfam leaders and a frameshift element) |
| Features with `/gene` (gene symbol) | 0 | 2,455 (2,440 CDS, 9 rRNA, 4 ncRNA, 1 tmRNA, 1 misc_feature) |
| Locus tags | `KPHS_*` | `pgaptmp_*` (none shared) |

Gene models (CDS and RNA), new vs RefSeq:

- 4,857 identical coordinates; for the 4,795 CDS among them, all translations are identical, except 2 genes now called pseudogenes;
- 583 CDS with the same stop codon but a different start;
- 107 overlapping a RefSeq gene in another way;
- 147 new genes: 110 CDS, 26 tRNA, 11 ncRNA;
- 230 RefSeq CDS with no overlapping gene in the reannotation, 223 of them "hypothetical protein" (median length 141 bp).

Notable cases:

- **Pseudogenes instead of frameshift notes:** 80 of the 92 RefSeq "potential frameshift" misc_features overlap one of the new pseudogenes.
- **Selenoproteins:** fdnG (×2) and fdhF are full-length, with selenocysteine via `/transl_except`. RefSeq stops fdnG at the Sec codon (KPHS_00410, 195 aa vs 1,016 aa).
- **Ribosomal slippage:** 11 CDS are two-part joins (prfB and others).
- **dnaX:** annotated as a frameshifted pseudogene plus an Rfam "DnaX frameshifting element" misc_feature sharing its locus tag (feature ids `pgaptmp_001470` and `pgaptmp_001470_2`). RefSeq has two CDS fragments (KPHS_11970, KPHS_11980).
- **Products:** 3,321 of the identical-coordinate genes have a different `/product` wording (PGAP naming conventions).

## Cross-reference to RefSeq (in the KpMap build)

The `pgap-2025` dataset carries three KpMap-derived qualifiers, added by `scripts/build_genome.py` (`crossref` in `build.json`). They are not in the GBFF:

- `refseq_locus_tag` and `refseq_protein_id`: the RefSeq gene's `KPHS_*` tag and protein id;
- `refseq_match`: `identical coordinates` (same location and type), or `same strand and stop codon` (CDS only).

Result on 2026-12-02, 5,440 of 5,694 PGAP genes linked:

- 4,857 with identical coordinates: 4,795 CDS (2 of them PGAP pseudogenes), 61 tRNA, 1 tmRNA. No rRNA matches, because the rRNA boundaries all differ.
- 583 CDS with the same stop codon, 129 of them PGAP pseudogenes.
- 254 genes without a RefSeq counterpart.
- 5,378 linked genes carry a RefSeq protein id. These are `YP_*` accessions, the only protein ids in the RefSeq GBFF; it has no `WP_*` ids. The `WP_*` ids in PGAP's `/inference` are homology evidence, not RefSeq gene links.
