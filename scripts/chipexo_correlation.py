#!/usr/bin/env python3
"""Replicate agreement of the GSE226119 ChIP-exo samples, per condition.

Pearson correlation of log1p(coverage) between the two replicates of each
condition, over both strands of the chromosome (the plasmids are reported
separately for information). It is a property of the data, not of the peaks, and
is shown in the KpMap UI so a condition with weak replicate agreement is not
read as equivalent to the others.

Usage (from the repository root):
    python scripts/chipexo_correlation.py raw/GCF_000016305.1/tracks/chipexo2025 \
        --out build/chipexo2025/correlation.json
"""

import argparse
import json
import re
from pathlib import Path

import numpy as np

from chipexo_signal import CONDITIONS_FROM_SAMPLES, read_coverage


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source_dir", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--metadata", type=Path, default=Path("data/GCF_000016305.1/metadata.json"))
    args = ap.parse_args(argv)
    meta = json.loads(args.metadata.read_text(encoding="utf-8"))
    lengths = {r["id"]: r["length"] for r in meta["replicons"]}
    chromosome = max(lengths, key=lengths.get)
    files = {re.match(r"(GSM\d+)", p.name)[1]: p for p in sorted(args.source_dir.glob("GSM*.gff.gz"))}
    out = {}
    for key, gsms in CONDITIONS_FROM_SAMPLES.items():
        vectors = []
        plasmids = {}
        for g in gsms:
            cov, _, _ = read_coverage(files[g], lengths)
            vectors.append(np.concatenate([cov[(chromosome, s)][: lengths[chromosome]] for s in "+-"]))
            for rep in lengths:
                if rep != chromosome:
                    plasmids.setdefault(rep, []).append(
                        np.concatenate([cov[(rep, s)][: lengths[rep]] for s in "+-"]))
        r = float(np.corrcoef(np.log1p(vectors[0]), np.log1p(vectors[1]))[0, 1])
        out[key] = round(r, 3)
        out[f"{key}_plasmids"] = {
            rep: round(float(np.corrcoef(np.log1p(v[0]), np.log1p(v[1]))[0, 1]), 3) for rep, v in plasmids.items()
        }
        print(f"   {key}: chromosome r = {out[key]}; plasmids {out[f'{key}_plasmids']}")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
