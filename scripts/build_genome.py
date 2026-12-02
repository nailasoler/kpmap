#!/usr/bin/env python3
"""Build and validate one genome's data from raw/<accession>/.

Usage (from the repository root):
    python scripts/build_genome.py GCF_000240185.1

Reads the optional raw/<accession>/build.json to decide which annotation to use:

    {
      "annotation_file": "genomic.reannotated.gbff",   # default: genomic.gbff
      "reference_file": "genomic.gbff",                # replicon details + sequence check
      "annotation": { "label": "...", "tool": "...", "version": "...", ... }
    }

Then runs, in order:
    1. gbff_to_json.py   -> data/<accession>/genome.json + <replicon>.seq
    2. ncbi_metadata.py  -> data/<accession>/metadata.json (NCBI reports + build section)
    3. validate_data.py  against the annotation file actually used

Exit code is validate_data.py's (0 = all checks passed).
"""

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import gbff_to_json  # noqa: E402
import ncbi_metadata  # noqa: E402
import validate_data  # noqa: E402


def load_config(raw_dir):
    path = raw_dir / "build.json"
    config = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    config.setdefault("annotation_file", "genomic.gbff")
    return config, path if path.exists() else None


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("accession")
    parser.add_argument("--raw", type=Path, default=Path("raw"))
    parser.add_argument("--out", type=Path, default=Path("data"))
    args = parser.parse_args(argv)

    raw_dir = args.raw / args.accession
    config, config_path = load_config(raw_dir)
    gbff = raw_dir / config["annotation_file"]
    reference = raw_dir / config["reference_file"] if config.get("reference_file") else None

    print(f"== Build {args.accession}")
    print(f"   annotation: {gbff}" + (f"  (from {config_path})" if config_path else "  (default)"))
    if reference:
        print(f"   reference:  {reference}")

    genome, stats = gbff_to_json.convert(gbff, args.accession, args.out, False, reference, config.get("annotation"))
    gbff_to_json.report(genome, stats, args.out / args.accession)

    print(f"\n== Metadata")
    ncbi_metadata.main([str(raw_dir), "--out", str(args.out), "--genome", str(args.out / args.accession / "genome.json")])

    print(f"\n== Validate")
    return validate_data.main([str(gbff), str(args.out / args.accession)])


if __name__ == "__main__":
    sys.exit(main())
