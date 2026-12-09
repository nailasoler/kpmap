#!/usr/bin/env python3
"""Build, validate and catalogue KpMap datasets (one assembly + one annotation each).

Usage (from the repository root):
    python scripts/build_genome.py GCF_000240185.1     # one assembly, then the catalog
    python scripts/build_genome.py --all               # every raw/*/build.json, then the catalog
    python scripts/build_genome.py --catalog-only      # just rewrite data/catalog.json

raw/<accession>/build.json (see notes/PROJECT.md, section 6):

    {
      "site_default": true,                      # optional: this assembly opens first on the site
      "strain_label": "MGH 78578",               # optional: display name when the NCBI strain field lists several
      "tracks": "tracks.json",                   # optional: extra tracks (TSS, regions), see build_tracks.py
      "reference_file": "genomic.gbff",          # NCBI original: replicon names/topology, sequence check
      "default_annotation": "refseq",
      "annotations": [
        {"id": "refseq", "label": "NCBI RefSeq", "short_label": "NCBI RefSeq (2020)",
         "file": "genomic.gbff", "description": "...", "date": "2020-06-02"},
        {"id": "pgap-2025", "label": "PGAP reannotation", "short_label": "PGAP reannotation (2025)",
         "file": "genomic.reannotated.gbff", "description": "...", "date": "2026-12-01",
         "crossref": {"annotation": "refseq", "prefix": "refseq"}}
      ]
    }

Without build.json, raw/<accession>/genomic.gbff is built as a single annotation "ncbi".

Per assembly:
  1. every annotation GBFF (and the reference) must have the same replicons with
     identical sequences, otherwise the build stops before writing anything;
  2. data/<accession>/<replicon>.seq written once (shared);
  3. data/<accession>/<annotation_id>/genome.json per annotation;
  4. cross-references (e.g. PGAP -> RefSeq locus tags/protein ids), re-checked;
  5. data/<accession>/metadata.json (NCBI reports + one entry per annotation);
  6. validate_data.py for every dataset.
Then data/catalog.json lists every built dataset of every raw/*/build.json.
Exit code 0 only if every validation passed (the catalog is not rewritten otherwise).
"""

import argparse
import json
import sys
from pathlib import Path

from Bio import SeqIO

sys.path.insert(0, str(Path(__file__).resolve().parent))

import build_tracks  # noqa: E402
import crossref  # noqa: E402
import gbff_to_json  # noqa: E402
import ncbi_metadata  # noqa: E402
import validate_data  # noqa: E402
import validate_tracks  # noqa: E402


def load_config(raw_dir):
    path = raw_dir / "build.json"
    if not path.exists():
        return {"annotations": [{"id": "ncbi", "label": "NCBI", "short_label": "NCBI", "file": "genomic.gbff"}],
                "default_annotation": "ncbi"}
    config = json.loads(path.read_text(encoding="utf-8"))
    ids = [a["id"] for a in config.get("annotations", [])]
    if not ids:
        raise SystemExit(f"{path}: no annotations listed")
    if len(set(ids)) != len(ids):
        raise SystemExit(f"{path}: duplicate annotation ids {ids}")
    config.setdefault("default_annotation", ids[0])
    if config["default_annotation"] not in ids:
        raise SystemExit(f"{path}: default_annotation {config['default_annotation']!r} is not one of {ids}")
    return config


def read_sequences(path):
    return {r.id: str(r.seq).upper() for r in SeqIO.parse(str(path), "genbank")}


def first_difference(a, b):
    for i, (x, y) in enumerate(zip(a, b)):
        if x != y:
            return i + 1
    return min(len(a), len(b)) + 1


def check_shared_sequences(files):
    """All GBFFs must hold the same replicons with identical sequences. Returns the shared sequences."""
    print("   sequence check:")
    base_file, shared = None, None
    for path in files:
        seqs = read_sequences(path)
        if shared is None:
            base_file, shared = path, seqs
            print(f"     {path.name:<28} {len(seqs)} replicons, {sum(map(len, seqs.values())):,} bp (base)")
            continue
        if set(seqs) != set(shared):
            raise SystemExit(f"STOP: {path} has replicons {sorted(seqs)}, {base_file} has {sorted(shared)}")
        for rid in shared:
            if seqs[rid] != shared[rid]:
                raise SystemExit(
                    f"STOP: {rid} differs between {base_file.name} ({len(shared[rid]):,} bp) and "
                    f"{path.name} ({len(seqs[rid]):,} bp), first difference at position "
                    f"{first_difference(shared[rid], seqs[rid]):,}. Sequences are not shared."
                )
        print(f"     {path.name:<28} identical ({len(seqs)} replicons)")
    return shared


def read_sequence_report(raw_dir):
    """NCBI sequence_report.jsonl rows keyed by RefSeq and GenBank accession (empty if absent)."""
    path = raw_dir / "sequence_report.jsonl"
    rows = {}
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                row = json.loads(line)
                for key in ("refseqAccession", "genbankAccession"):
                    if row.get(key):
                        rows[row[key]] = row
    return rows


def check_annotation_labels(raw_dir, annotations):
    """Warn when build.json disagrees with the NCBI assembly report about the NCBI annotation."""
    path = raw_dir / "assembly_data_report.jsonl"
    if not path.exists():
        return
    info = json.loads(path.read_text(encoding="utf-8").splitlines()[0]).get("annotationInfo") or {}
    for ann in annotations:
        if ann["file"] != "genomic.gbff" or not info:
            continue
        problems = []
        if info.get("releaseDate") and ann.get("date") != info["releaseDate"]:
            problems.append(f"date {ann.get('date')!r} vs report {info['releaseDate']!r}")
        if info.get("provider") and info["provider"] not in (ann.get("label") or ""):
            problems.append(f"label {ann.get('label')!r} does not name provider {info['provider']!r}")
        status = "WARNING: " + "; ".join(problems) if problems else "matches the NCBI report"
        print(f"   annotation {ann['id']} ({info.get('provider')}, {info.get('releaseDate')}): {status}")


def build_assembly(accession, raw_root, out_root):
    raw_dir = raw_root / accession
    config = load_config(raw_dir)
    assembly_dir = out_root / accession
    reference = raw_dir / config["reference_file"] if config.get("reference_file") else None
    annotations = config["annotations"]

    print(f"== {accession}: {len(annotations)} annotation(s), default {config['default_annotation']}")
    files = [raw_dir / a["file"] for a in annotations]
    if reference and reference not in files:
        files.insert(0, reference)
    for path in files:
        if not path.exists():
            raise SystemExit(f"STOP: {path} not found")
    shared = check_shared_sequences(files)
    check_annotation_labels(raw_dir, annotations)
    seq_report = read_sequence_report(raw_dir)

    genomes = {}
    for ann in annotations:
        gbff = raw_dir / ann["file"]
        info = {k: v for k, v in ann.items() if k not in ("id", "file", "crossref")}
        ref = reference if reference and reference != gbff else None
        genome, stats, _ = gbff_to_json.convert(
            gbff, accession, ann["id"], ref, info, sequences=shared, replicon_report=seq_report
        )
        genomes[ann["id"]] = genome
        print()
        gbff_to_json.report(genome, stats, assembly_dir / ann["id"])

    for ann in annotations:
        xref = ann.get("crossref")
        if not xref:
            continue
        source = genomes.get(xref["annotation"])
        if source is None:
            raise SystemExit(f"STOP: {ann['id']} cross-references unknown annotation {xref['annotation']!r}")
        target = genomes[ann["id"]]
        summary = crossref.add_crossref(target, source, xref["prefix"])
        target["annotation"]["crossref"] = summary
        problems = crossref.check_crossref(target, source, xref["prefix"])
        print(
            f"\n   cross-reference {ann['id']} -> {xref['annotation']}: {summary['matched']} of "
            f"{summary['gene_like_features']} genes matched ({summary[crossref.MATCH_IDENTICAL]} identical coordinates, "
            f"{summary[crossref.MATCH_SAME_STOP]} same strand and stop codon); {summary['unmatched']} unmatched; "
            f"re-check problems: {len(problems)}"
        )
        if problems:
            raise SystemExit("STOP: cross-reference check failed: " + "; ".join(problems[:10]))

    gbff_to_json.write_sequences(shared, assembly_dir)
    for ann_id, genome in genomes.items():
        gbff_to_json.write_genome(genome, assembly_dir / ann_id)
    legacy = assembly_dir / "genome.json"
    if legacy.exists():
        legacy.unlink()
        print(f"   removed legacy flat-layout file {legacy}")

    track_summaries, track_problems = [], []
    if (raw_dir / "tracks.json").exists():
        print(f"\n== Tracks (raw/{accession}/tracks.json)")
        track_summaries, track_problems = build_tracks.build(accession, raw_dir, out_root, shared, genomes)

    print(f"\n== Metadata")
    args = [str(raw_dir), "--out", str(out_root), "--default-annotation", config["default_annotation"]]
    for ann in annotations:
        args += ["--genome", str(assembly_dir / ann["id"] / "genome.json")]
    ncbi_metadata.main(args)
    if track_summaries:
        # Added only when the assembly has tracks, so other metadata files stay byte-identical.
        meta_path = assembly_dir / "metadata.json"
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        meta["tracks"] = track_summaries
        with open(meta_path, "w", encoding="utf-8") as fh:
            json.dump(meta, fh, ensure_ascii=False, indent=2)
            fh.write("\n")

    results = {}
    for ann in annotations:
        print(f"\n== Validate {accession}/{ann['id']}")
        results[f"{accession}/{ann['id']}"] = validate_data.main([str(raw_dir / ann["file"]), str(assembly_dir / ann["id"])])
    if track_problems:
        results[f"{accession} tracks (build)"] = 1
    for t in track_summaries:
        print(f"\n== Validate track {accession}/{t['id']}")
        results[f"{accession} track {t['id']}"] = validate_tracks.main([accession, t["id"], "--raw", str(raw_root), "--out", str(out_root)])
    return results


def write_catalog(raw_root, out_root):
    """data/catalog.json from every raw/*/build.json whose data exist."""
    datasets, site_default, first_default = [], None, None
    for config_path in sorted(raw_root.glob("*/build.json")) + sorted(
        p.parent / "build.json" for p in raw_root.glob("*/genomic.gbff") if not (p.parent / "build.json").exists()
    ):
        accession = config_path.parent.name
        config = load_config(config_path.parent)
        meta_path = out_root / accession / "metadata.json"
        if not meta_path.exists():
            print(f"   catalog: skipping {accession} (not built yet)")
            continue
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        for ann in config["annotations"]:
            genome_path = out_root / accession / ann["id"] / "genome.json"
            if not genome_path.exists():
                print(f"   catalog: skipping {accession}/{ann['id']} (not built yet)")
                continue
            entry_meta = next((a for a in meta.get("annotations", []) if a.get("id") == ann["id"]), {})
            dataset_id = f"{accession}/{ann['id']}"
            is_default = ann["id"] == config["default_annotation"]
            entry = {
                    "id": dataset_id,
                    "accession": accession,
                    "organism": meta.get("organism"),
                    "strain": meta.get("strain"),
                    "annotation": {
                        k: ann.get(k)
                        for k in ("id", "label", "short_label", "description", "tool", "version", "date", "based_on")
                        if ann.get(k) is not None
                    },
                    "assembly_default": is_default,
                    "paths": {
                        "genome": f"{accession}/{ann['id']}/genome.json",
                        "metadata": f"{accession}/metadata.json",
                        "sequences": f"{accession}/",
                    },
                    "counts": {k: entry_meta.get("counts", {}).get(k) for k in ("genes_total", "features_total")},
            }
            # Optional keys, only when present (other catalog entries stay unchanged).
            if config.get("strain_label"):
                entry["strain_label"] = config["strain_label"]
            if meta.get("tracks"):
                entry["tracks"] = meta["tracks"]
            datasets.append(entry)
            if is_default:
                first_default = first_default or dataset_id
                if config.get("site_default") and site_default is None:
                    site_default = dataset_id

    if not datasets:
        raise SystemExit("STOP: no built datasets for the catalog")
    catalog = {
        "version": 1,
        "default": site_default or first_default or datasets[0]["id"],
        "datasets": datasets,
    }
    path = out_root / "catalog.json"
    path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"\n== Catalog: {path} with {len(datasets)} dataset(s), default {catalog['default']}")
    return catalog


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("accessions", nargs="*")
    parser.add_argument("--all", action="store_true", help="build every raw/<accession>/ with a build.json or genomic.gbff")
    parser.add_argument("--catalog-only", action="store_true")
    parser.add_argument("--raw", type=Path, default=Path("raw"))
    parser.add_argument("--out", type=Path, default=Path("data"))
    args = parser.parse_args(argv)

    if not args.catalog_only:
        accessions = args.accessions
        if args.all:
            accessions = sorted(
                p.name for p in args.raw.iterdir() if (p / "build.json").exists() or (p / "genomic.gbff").exists()
            )
        if not accessions:
            parser.error("give accessions, --all or --catalog-only")
        results = {}
        for accession in accessions:
            results.update(build_assembly(accession, args.raw, args.out))
        print("\n== Validation summary")
        for dataset, code in results.items():
            print(f"   {'PASS' if code == 0 else 'FAIL'}  {dataset}")
        if any(results.values()):
            print("Catalog not updated: fix the failing datasets first.")
            return 1

    write_catalog(args.raw, args.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
