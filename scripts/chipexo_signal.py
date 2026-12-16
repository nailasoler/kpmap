#!/usr/bin/env python3
"""Reconstruct read 5' ends from the GSE226119 ChIP-exo coverage files.

GEO GSE226119 distributes, per sample, a GFF with one line per genome position
and strand holding the *read coverage* at that position (not peaks, not reads).
MACS3 needs reads, so this script reconstructs, for every position, how many
reads started there:

    starts[i] = coverage[i] - coverage[i-1] + starts[i-R]      (+ strand)

with R the read length (reads of length R starting at i cover i..i+R-1); the
- strand is processed in reverse. R is estimated per file from the modal length
of the constant plateaus in the coverage. This is a RECONSTRUCTION of the
submitters' reads from the coverage they published, not their read files: it
cannot recover reads whose pile-up is ambiguous, and it is the reason the peaks
built from it are labelled "called by KpMap from the GEO signal files".

Usage (from the repository root):
    python scripts/chipexo_signal.py raw/GCF_000016305.1/tracks/chipexo2025 \
        --out build/chipexo2025 [--sample GSM7065103]

Writes, per sample, <out>/<GSM>.bed (BED6 pseudo-reads, 0-based half-open as
BED requires, one line per read, strand kept) and <out>/<GSM>.json with the
read length, totals and the checks below. Known quirks of the series, handled
here and recorded in raw/GCF_000016305.1/TRACKS.md:
  - the plasmid blocks of the RpoD files are labelled "rpos" in column 3
    (the factor comes from the GSM, never from that column);
  - GSM7065108 contains pKPN7 twice with identical values: the second block of
    a (replicon, strand) pair is dropped;
  - coordinates in the files are 0-based.
"""

import argparse
import gzip
import json
import re
from collections import Counter
from pathlib import Path

import numpy as np

SAMPLES = {  # GSM -> (factor, phase, replicate)
    "GSM7065103": ("RpoD", "exp", 1), "GSM7065104": ("RpoD", "exp", 2),
    "GSM7065105": ("RpoS", "exp", 1), "GSM7065106": ("RpoS", "exp", 2),
    "GSM7065107": ("RpoD", "stat", 1), "GSM7065108": ("RpoD", "stat", 2),
    "GSM7065110": ("RpoS", "stat", 1), "GSM7065111": ("RpoS", "stat", 2),
}
MAX_READ_LEN = 200
CONDITIONS_FROM_SAMPLES = {  # condition -> (replicate 1, replicate 2)
    "RpoD_exp": ("GSM7065103", "GSM7065104"), "RpoS_exp": ("GSM7065105", "GSM7065106"),
    "RpoD_stat": ("GSM7065107", "GSM7065108"), "RpoS_stat": ("GSM7065110", "GSM7065111"),
}


def read_coverage(path, lengths):
    """Dense 0-based coverage arrays {(replicon, strand): array} from one GFF.

    Returns also the column-3 labels per block and how many duplicated blocks
    were dropped. The file is streamed into pre-allocated arrays, so memory
    stays at one array per replicon and strand.
    """
    cov, labels, dropped, seen_block, current, skip = {}, {}, Counter(), set(), None, False
    for line in gzip.open(path, "rt"):
        f = line.rstrip("\n").split("\t")
        if len(f) < 7:
            raise SystemExit(f"STOP: {path}: {len(f)} columns in {line!r}")
        rep, label, start, end, strand = f[0], f[2], int(f[3]), int(f[4]), f[6]
        if start != end:
            raise SystemExit(f"STOP: {path}: start {start} != end {end} (not a single position)")
        if rep not in lengths:
            raise SystemExit(f"STOP: {path}: unknown reference sequence {rep!r}")
        if not (0 <= start < lengths[rep]):
            raise SystemExit(f"STOP: {path}: position {start} outside 0..{lengths[rep] - 1} of {rep}")
        key = (rep, strand)
        if (rep, strand, label) != current:
            current = (rep, strand, label)
            if key in seen_block:  # GSM7065108: pKPN7 repeated under another label
                dropped[key] += 1
                skip = True
            else:
                seen_block.add(key)
                skip = False
                cov[key] = np.zeros(lengths[rep] + MAX_READ_LEN, dtype=np.int64)
            labels.setdefault(key, []).append(label)
        if skip:
            continue
        cov[key][start] = int(float(f[5]))
    return cov, {k: sorted(set(v)) for k, v in labels.items()}, dict(dropped)


def read_length(a):
    """Read length of a library: the modal length of its isolated reads.

    An "island" is a maximal run of non-zero coverage. Islands whose coverage is
    constant throughout are single reads (or several reads stacked at exactly the
    same position), so the modal island length is the read length. High-complexity
    libraries have few such islands but still enough (thousands) to be decisive.
    """
    nz = a > 0
    edges = np.diff(np.r_[0, nz.view(np.int8), 0])
    starts, ends = np.flatnonzero(edges == 1), np.flatnonzero(edges == -1)
    lens = Counter()
    for lo, hi in zip(starts, ends):
        if hi - lo <= MAX_READ_LEN and a[lo] == a[hi - 1] and a[lo:hi].max() == a[lo]:
            lens[int(hi - lo)] += 1
    if not lens:
        return None, 0
    best = max(lens, key=lambda k: (lens[k], -k))
    return best, lens[best]


def deconvolve(a, read_len, strand):
    """Read starts per position from coverage (see the module docstring).

    starts[i] = d[i] + starts[i-R] with d = diff(coverage) is a cumulative sum
    within each residue class of i modulo R, so it is done with one cumsum per
    class instead of a Python loop.
    """
    x = a if strand == "+" else a[::-1]
    d = np.diff(np.r_[0, x])
    pad = (-len(d)) % read_len
    m = np.r_[d, np.zeros(pad, dtype=d.dtype)].reshape(-1, read_len)
    starts = np.cumsum(m, axis=0).ravel()[: len(d)]
    return starts if strand == "+" else starts[::-1]


def build(sample, path, lengths, out_dir):
    arrays, labels, dropped = read_coverage(path, lengths)
    chromosome = max(lengths, key=lengths.get)  # the chromosome decides the read length
    votes = Counter()
    support = 0
    for (rep, _), a in arrays.items():
        if rep != chromosome:
            continue
        r, n = read_length(a)
        if r:
            votes[r] += n
            support += n
    if not votes:
        raise SystemExit(f"STOP: {sample}: no isolated read could be measured")
    R = max(votes, key=votes.get)
    if not 20 <= R <= 100:
        raise SystemExit(f"STOP: {sample}: estimated read length {R} is not plausible ({dict(votes)})")
    total_cov = int(sum(int(a.sum()) for a in arrays.values()))
    reads = negative = positions = 0
    out = out_dir / f"{sample}.bed.gz"
    with gzip.open(out, "wt") as fh:
        for (rep, strand), a in sorted(arrays.items()):
            s = deconvolve(a, R, strand)
            negative += int((s < 0).sum())
            s = np.clip(s, 0, None)[: lengths[rep]]
            pos = np.flatnonzero(s)
            n = s[pos]
            positions += len(pos)
            reads += int(n.sum())
            lo = pos if strand == "+" else np.maximum(0, pos - R + 1)
            hi = np.minimum(lo + R, lengths[rep])
            # one line per read: MACS3 is run with --keep-dup all
            lines = [f"{rep}\t{a}\t{b}\t.\t0\t{strand}\n" * int(c) for a, b, c in zip(lo, hi, n)]
            fh.writelines(lines)
    info = {
        "sample": sample,
        "factor": SAMPLES[sample][0], "phase": SAMPLES[sample][1], "replicate": SAMPLES[sample][2],
        "source_file": f"{path.parent.name}/{path.name}",
        "read_length": int(R),
        "read_length_support": int(votes[R]),
        "read_length_votes": {str(k): int(v) for k, v in sorted(votes.items(), key=lambda kv: -kv[1])[:5]},
        "coverage_sum": total_cov,
        "reads": int(reads),
        "start_positions": int(positions),
        "mean_reads_per_start_position": round(reads / max(positions, 1), 2),
        "negative_start_positions": int(negative),
        "note": "reads reconstructed from per-position coverage by KpMap (not the submitters' read files)",
        "column3_labels": {f"{k[0]} {k[1]}": v for k, v in sorted(labels.items())},
        "dropped_duplicate_blocks": {f"{k[0]} {k[1]}": v for k, v in sorted(dropped.items())},
        "bed": out.name,
    }
    print(f"   {sample} {info['factor']} {info['phase']} rep{info['replicate']}: read length {R} ({votes[R]:,} isolated reads), "
          f"{reads:,} reads at {positions:,} positions ({info['mean_reads_per_start_position']} per position), "
          f"coverage {total_cov:,}, negative starts {negative}, dropped blocks {dropped or 'none'}")
    (out_dir / f"{sample}.json").write_text(json.dumps(info, indent=2) + "\n", encoding="utf-8")
    return info


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source_dir", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--sample", action="append", help="only these GSMs (default: all)")
    ap.add_argument("--metadata", type=Path, default=Path("data/GCF_000016305.1/metadata.json"))
    args = ap.parse_args(argv)
    meta = json.loads(args.metadata.read_text(encoding="utf-8"))
    lengths = {r["id"]: r["length"] for r in meta["replicons"]}
    args.out.mkdir(parents=True, exist_ok=True)
    infos = []
    for path in sorted(args.source_dir.glob("GSM*.gff.gz")):
        sample = re.match(r"(GSM\d+)", path.name)[1]
        if sample not in SAMPLES:
            raise SystemExit(f"STOP: unknown sample {sample}")
        if args.sample and sample not in args.sample:
            continue
        infos.append(build(sample, path, lengths, args.out))
    (args.out / "samples.json").write_text(json.dumps(infos, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
