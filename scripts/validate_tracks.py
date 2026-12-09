#!/usr/bin/env python3
"""Validate one built track against its raw table and the assembly's sequences.

Usage:
    python scripts/validate_tracks.py <accession> <track_id> [--raw raw] [--out data]

Checks (independent of build_tracks.py's code paths where possible):
  1. row count: built == raw table == expected_rows (if given);
  2. every reported value equals the raw cell (nothing lost or altered);
  3. replicon ids exist; coordinates inside the replicon; strand values valid;
  4. TSS tracks with a sequence column: the sequence re-extracted from
     data/<accession>/<replicon>.seq equals the table's sequence for every row;
  5. +1 base composition (reported; warning if A+G < 50%);
  6. reported 5' UTR vs the reported gene coordinates (counts per outcome);
  7. derived classes per annotation (counts) and ids unique.
Exit code 0 only if checks 1-4 and 7 pass.
"""

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_tracks import read_rows  # noqa: E402  (raw table reader only)

COMP = str.maketrans("ACGTRYKMBVDHNSW", "TGCAYRMKVBHDNSW")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("accession")
    parser.add_argument("track_id")
    parser.add_argument("--raw", type=Path, default=Path("raw"))
    parser.add_argument("--out", type=Path, default=Path("data"))
    args = parser.parse_args(argv)

    raw_dir = args.raw / args.accession
    cfg = json.loads((raw_dir / "tracks.json").read_text(encoding="utf-8"))
    track_cfg = next(t for t in cfg["tracks"] if t["id"] == args.track_id)
    built = json.loads((args.out / args.accession / "tracks" / f"{args.track_id}.json").read_text(encoding="utf-8"))
    meta = json.loads((args.out / args.accession / "metadata.json").read_text(encoding="utf-8"))
    lengths = {r["id"]: r["length"] for r in meta["replicons"]}
    failures = []

    def check(ok, msg):
        print(f"  [{'PASS' if ok else 'FAIL'}] {msg}")
        if not ok:
            failures.append(msg)

    feats = built["features"]
    header, rows = read_rows(raw_dir, track_cfg)
    expected = track_cfg.get("expected_rows")
    check(len(feats) == len(rows) and (expected is None or expected == len(rows)),
          f"rows: built {len(feats)}, raw {len(rows)}, expected {expected}")

    altered = 0
    for f, row in zip(feats, rows):
        row = list(row) + [None] * (len(header) - len(row))
        if any(f["reported"].get(h) != row[i] for i, h in enumerate(header) if h):
            altered += 1
    check(altered == 0, f"reported values identical to the raw cells ({altered} rows differ)")

    bad_bounds = [f["id"] for f in feats if f["replicon"] not in lengths or not (1 <= f["start"] <= f["end"] <= lengths[f["replicon"]])]
    bad_strand = [f["id"] for f in feats if f["strand"] not in (1, -1, 0)]
    check(not bad_bounds and not bad_strand, f"bounds and strands ({len(bad_bounds)} out of bounds, {len(bad_strand)} bad strands)")
    print(f"         per replicon: {dict(Counter(f['replicon'] for f in feats))}; strands: {dict(Counter(f['strand'] for f in feats))}")

    if built["type"] == "tss" and track_cfg.get("sequence_check") and "sequence" in track_cfg["columns"]:
        col = track_cfg["columns"]["sequence"]
        lo_off, hi_off = track_cfg["sequence_check"]["from"], track_cfg["sequence_check"]["to"]
        seqs = {rid: (args.out / args.accession / f"{rid}.seq").read_text(encoding="ascii") for rid in lengths}
        mism = []
        plus1 = Counter()
        for f in feats:
            s, p = seqs[f["replicon"]], f["position"]
            if f["strand"] == 1:
                got = s[p + lo_off - 1 : p + hi_off]
                plus1[s[p - 1]] += 1
            else:
                got = s[p - hi_off - 1 : p - lo_off].translate(COMP)[::-1]
                plus1[s[p - 1].translate(COMP)] += 1
            if got != str(f["reported"][col]).upper():
                mism.append(f["id"])
        check(not mism, f"sequence check: {len(feats) - len(mism)} of {len(feats)} rows match the genome ({mism[:5]})")
        ag = (plus1["A"] + plus1["G"]) / max(1, len(feats))
        print(f"  [{'INFO' if ag >= 0.5 else 'WARN'}] +1 base: {dict(plus1)} (A+G {ag:.0%})")

    rg = track_cfg.get("reported_gene")
    if built["type"] == "tss" and rg:
        utr = Counter(f["derived"].get("reported_utr_rule", "not available") for f in feats)
        print(f"  [INFO] reported 5' UTR vs reported gene: {dict(utr)}")

    for ann in built.get("annotations", []):
        classes = Counter(f["derived"]["links"][ann]["class"] for f in feats if "links" in f["derived"])
        vs = Counter(f["derived"]["links"][ann].get("reported_gene_vs_annotation") for f in feats if "links" in f["derived"])
        print(f"  [INFO] [{ann}] classes: {dict(classes)}; reported gene vs annotation: {dict(vs)}")
    ids = Counter(f["id"] for f in feats)
    check(all(v == 1 for v in ids.values()), "feature ids unique")

    print()
    print("TRACK VALIDATION PASSED" if not failures else f"TRACK VALIDATION FAILED: {len(failures)} check(s)")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
