#!/usr/bin/env python3
"""Build data/<accession>/metadata.json from the NCBI Datasets reports.

Usage:
    python scripts/ncbi_metadata.py raw/<accession> [--genome data/<accession>/<annotation>/genome.json ...]
        [--default-annotation <id>] [--out data]

Reads (as downloaded with NCBI Datasets):
    raw/<accession>/assembly_data_report.jsonl   one line: the assembly report
    raw/<accession>/sequence_report.jsonl        one line per sequence (replicon)

Only values present in the reports are written; missing values are omitted
(never guessed). The output is shown in the genome info box of the site.

--genome (repeatable) adds one entry per annotation to "annotations", copied
from each genome.json "annotation" block: provenance (label, tool, version,
date, ...), counts computed from the build and the cross-reference summary.
The NCBI report's own annotation figures stay under "annotation".
"""

import argparse
import json
import sys
from pathlib import Path


def read_jsonl(path):
    with open(path, encoding="utf-8") as fh:
        return [json.loads(line) for line in fh if line.strip()]


def get(obj, *keys):
    """Nested lookup that returns None when any key is missing."""
    for key in keys:
        if not isinstance(obj, dict) or key not in obj:
            return None
        obj = obj[key]
    return obj


def to_int(value):
    return int(value) if value not in (None, "") else None


def clean(obj):
    """Drop None values and empty dicts/lists recursively; strip strings."""
    if isinstance(obj, dict):
        out = {k: clean(v) for k, v in obj.items()}
        return {k: v for k, v in out.items() if v not in (None, {}, [], "")}
    if isinstance(obj, list):
        return [clean(v) for v in obj if v is not None]
    if isinstance(obj, str):
        return " ".join(obj.split())
    return obj


def annotation_entries(genome_paths):
    """One entry per annotation build (genome.json "annotation" + its path)."""
    entries = []
    for path in genome_paths or []:
        genome = json.loads(Path(path).read_text(encoding="utf-8"))
        entry = dict(genome.get("annotation") or {})
        entry["genome_file"] = Path(path).as_posix()
        entries.append(entry)
    return entries


def build(raw_dir, genome_paths=None, default_annotation=None):
    assembly_rows = read_jsonl(raw_dir / "assembly_data_report.jsonl")
    if len(assembly_rows) != 1:
        raise SystemExit(f"expected 1 assembly in {raw_dir}/assembly_data_report.jsonl, found {len(assembly_rows)}")
    a = assembly_rows[0]
    sequences = read_jsonl(raw_dir / "sequence_report.jsonl")

    accession = a.get("accession") or a.get("currentAccession")
    info, stats = a.get("assemblyInfo", {}), a.get("assemblyStats", {})
    annot, checkm = a.get("annotationInfo", {}), a.get("checkmInfo", {})
    best_ani = get(a, "averageNucleotideIdentity", "bestAniMatch")

    replicons = []
    for s in sorted(sequences, key=lambda s: (s.get("sortOrder", 1), s.get("chrName", ""))):
        placed = s.get("role", "assembled-molecule") == "assembled-molecule"
        replicons.append(
            {
                "id": s.get("refseqAccession"),  # matches replicon ids in genome.json
                # Unplaced scaffolds of draft assemblies all have chrName "chromosome"
                # (their assigned location): name them by sequenceName instead.
                "name": s.get("chrName") if placed else (s.get("sequenceName") or s.get("refseqAccession")),
                "type": ((s.get("assignedMoleculeLocationType") or "").lower() or None) if placed else "scaffold",
                "genbank_accession": s.get("genbankAccession"),
                "length": s.get("length"),
                "gc_percent": s.get("gcPercent"),
            }
        )

    metadata = {
        "accession": accession,
        "paired_accession": a.get("pairedAccession"),
        "source_database": a.get("sourceDatabase"),
        "organism": get(a, "organism", "organismName"),
        "strain": get(a, "organism", "infraspecificNames", "strain"),
        "tax_id": get(a, "organism", "taxId"),
        "assembly": {
            "name": info.get("assemblyName"),
            "level": info.get("assemblyLevel"),
            "status": info.get("assemblyStatus"),
            "refseq_category": info.get("refseqCategory"),
            "release_date": info.get("releaseDate"),
            "submitter": info.get("submitter"),
            "bioproject": info.get("bioprojectAccession"),
            "biosample": get(info, "biosample", "accession"),
        },
        "stats": {
            "total_length": to_int(stats.get("totalSequenceLength")),
            "gc_percent": stats.get("gcPercent"),
            "number_of_replicons": stats.get("totalNumberOfChromosomes"),
            "number_of_contigs": stats.get("numberOfContigs"),
            "contig_n50": stats.get("contigN50"),
        },
        "annotation": {
            "name": annot.get("name"),
            "provider": annot.get("provider"),
            "release_date": annot.get("releaseDate"),
            "genes_total": get(annot, "stats", "geneCounts", "total"),
            "genes_protein_coding": get(annot, "stats", "geneCounts", "proteinCoding"),
            "genes_non_coding": get(annot, "stats", "geneCounts", "nonCoding"),
            "pseudogenes": get(annot, "stats", "geneCounts", "pseudogene"),
        },
        "checkm": {
            "completeness": checkm.get("completeness"),
            "contamination": checkm.get("contamination"),
            "marker_set": checkm.get("checkmMarkerSet"),
            "version": checkm.get("checkmVersion"),
        },
        "ani_best_match": {
            "assembly": get(best_ani, "assembly"),
            "organism": get(best_ani, "organismName"),
            "category": get(best_ani, "category"),
            "ani": get(best_ani, "ani"),
        },
        "replicons": replicons,
        "default_annotation": default_annotation,
        "annotations": annotation_entries(genome_paths),
        "ncbi_url": f"https://www.ncbi.nlm.nih.gov/datasets/genome/{accession}/" if accession else None,
        "source_files": [
            (raw_dir / "assembly_data_report.jsonl").as_posix(),
            (raw_dir / "sequence_report.jsonl").as_posix(),
        ],
    }
    return clean(metadata)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("raw_dir", type=Path, help="raw/<accession> folder with the NCBI jsonl reports")
    parser.add_argument("--out", type=Path, default=Path("data"))
    parser.add_argument("--genome", type=Path, action="append", help="genome.json of one annotation build (repeatable)")
    parser.add_argument("--default-annotation", help="annotation id shown first for this assembly")
    args = parser.parse_args(argv)

    metadata = build(args.raw_dir, args.genome, args.default_annotation)
    out_dir = args.out / metadata["accession"]
    out_dir.mkdir(parents=True, exist_ok=True)
    with open(out_dir / "metadata.json", "w", encoding="utf-8") as fh:
        json.dump(metadata, fh, ensure_ascii=False, indent=2)  # small file: keep it readable
        fh.write("\n")
    print(f"Wrote {out_dir / 'metadata.json'}: {metadata.get('organism')}, {len(metadata.get('replicons', []))} replicons")
    return 0


if __name__ == "__main__":
    sys.exit(main())
