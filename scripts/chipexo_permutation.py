#!/usr/bin/env python3
"""Permutation control for the replicate-agreement filter (GSE226119 ChIP-exo).

Peaks are kept when both replicates call a summit within W bp. With thousands of
candidate peaks per replicate, some of that agreement happens by chance. This
script measures how much: it shuffles one replicate's peak positions (count and
widths kept, uniformly within the same replicon, summit offset kept), re-runs the
same pairing and the same downstream filters, and repeats.

Reported per condition and window: observed pairs and kept peaks, the mean and
95 % range of the shuffled ones, and the empirical FDR of the pairing step
(mean shuffled kept / observed kept).

Usage (from the repository root):
    python scripts/chipexo_permutation.py build/chipexo2025 --out build/chipexo2025/permutation.json \\
        [--windows 10 20 50] [--rounds 200] [--seed 1] [--macs-dir build/chipexo2025/macs3]
"""

import argparse
import json
from pathlib import Path

import numpy as np

from chipexo_merge import CONDITIONS, read_peaks


def by_replicon(peaks, lengths):
    """{replicon: (summits, starts, widths, fold, q)} as sorted numpy arrays."""
    out = {}
    for rep in {p["replicon"] for p in peaks}:
        ps = [p for p in peaks if p["replicon"] == rep]
        ps.sort(key=lambda p: p["summit"])
        out[rep] = (
            np.array([p["summit"] for p in ps]),
            np.array([p["start"] for p in ps]),
            np.array([p["end"] - p["start"] + 1 for p in ps]),
            np.array([p["fold"] for p in ps]),
            np.array([p["q"] for p in ps]),
        )
    return out


def greedy_pairs(sa, sb, window):
    """Greedy nearest-first pairing of two sorted summit arrays, each summit used once.

    Same rule as chipexo_merge.pair(), vectorised: candidates are the pairs within
    `window`, taken in order of distance (ties by index), each index used once.
    Returns the paired index arrays (ia, ib).
    """
    if not len(sa) or not len(sb):
        return np.empty(0, int), np.empty(0, int)
    lo = np.searchsorted(sb, sa - window, side="left")
    hi = np.searchsorted(sb, sa + window, side="right")
    counts = hi - lo
    if not counts.sum():
        return np.empty(0, int), np.empty(0, int)
    ia = np.repeat(np.arange(len(sa)), counts)
    ib = np.concatenate([np.arange(l, h) for l, h in zip(lo, hi) if h > l])
    d = np.abs(sb[ib] - sa[ia])
    order = np.lexsort((ib, ia, d))
    ia, ib = ia[order], ib[order]
    used_a = np.zeros(len(sa), bool)
    used_b = np.zeros(len(sb), bool)
    keep_a, keep_b = [], []
    for i, j in zip(ia, ib):
        if used_a[i] or used_b[j]:
            continue
        used_a[i] = used_b[j] = True
        keep_a.append(i)
        keep_b.append(j)
    return np.array(keep_a, int), np.array(keep_b, int)


def count(a, b, window, min_fold, max_q):
    """(pairs, kept) for two {replicon: arrays} sets at one window."""
    pairs = kept = 0
    for rep, (sa, _, _, fa, qa) in a.items():
        if rep not in b:
            continue
        sb, _, _, fb, qb = b[rep]
        ia, ib = greedy_pairs(sa, sb, window)
        pairs += len(ia)
        if len(ia):
            ok = (np.minimum(fa[ia], fb[ib]) >= min_fold) & (np.maximum(qa[ia], qb[ib]) <= max_q)
            kept += int(ok.sum())
    return pairs, kept


def shuffle(b, lengths, rng):
    """One replicate with its peaks moved to random positions on the same replicon."""
    out = {}
    for rep, (summits, starts, widths, fold, q) in b.items():
        offset = summits - starts                     # summit position inside the peak, kept
        new_start = rng.integers(1, np.maximum(lengths[rep] - widths + 1, 2), size=len(widths))
        s = np.sort(new_start + offset)
        order = np.argsort(new_start + offset)
        out[rep] = (s, new_start[order], widths[order], fold[order], q[order])
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("build_dir", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--macs-dir", type=Path)
    ap.add_argument("--metadata", type=Path, default=Path("data/GCF_000016305.1/metadata.json"))
    ap.add_argument("--windows", type=int, nargs="+", default=[10, 20, 50])
    ap.add_argument("--rounds", type=int, default=200)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--min-fold", type=float, default=4.0)
    ap.add_argument("--max-q", type=float, default=0.01)
    ap.add_argument("--label", default="--keep-dup all")
    args = ap.parse_args(argv)
    macs_dir = args.macs_dir or (args.build_dir / "macs3")
    meta = json.loads(args.metadata.read_text(encoding="utf-8"))
    lengths = {r["id"]: r["length"] for r in meta["replicons"]}
    rng = np.random.default_rng(args.seed)

    out = {"label": args.label, "macs_dir": str(macs_dir), "rounds": args.rounds, "seed": args.seed,
           "windows": args.windows, "min_fold": args.min_fold, "max_q": args.max_q, "conditions": {}}
    for (factor, phase), gsms in CONDITIONS.items():
        key = f"{factor}_{phase}"
        a = by_replicon(read_peaks(macs_dir / f"{gsms[0]}_peaks.narrowPeak"), lengths)
        b = by_replicon(read_peaks(macs_dir / f"{gsms[1]}_peaks.narrowPeak"), lengths)
        n = [sum(len(v[0]) for v in x.values()) for x in (a, b)]
        res = {"peaks_per_replicate": n, "windows": {}}
        for w in args.windows:
            obs_pairs, obs_kept = count(a, b, w, args.min_fold, args.max_q)
            pairs = np.empty(args.rounds, int)
            kept = np.empty(args.rounds, int)
            for r in range(args.rounds):
                pairs[r], kept[r] = count(a, shuffle(b, lengths, rng), w, args.min_fold, args.max_q)
            fdr = float(kept.mean()) / obs_kept if obs_kept else None
            res["windows"][str(w)] = {
                "observed_pairs": obs_pairs, "observed_kept": obs_kept,
                "chance_pairs_mean": round(float(pairs.mean()), 1),
                "chance_pairs_95": [int(np.percentile(pairs, 2.5)), int(np.percentile(pairs, 97.5))],
                "chance_kept_mean": round(float(kept.mean()), 1),
                "chance_kept_95": [int(np.percentile(kept, 2.5)), int(np.percentile(kept, 97.5))],
                "empirical_fdr": round(fdr, 4) if fdr is not None else None,
            }
            v = res["windows"][str(w)]
            print(f"   {key} window {w:>2} bp: {obs_kept} kept ({obs_pairs} pairs); by chance "
                  f"{v['chance_kept_mean']} kept [{v['chance_kept_95'][0]}-{v['chance_kept_95'][1]}] "
                  f"({v['chance_pairs_mean']} pairs); empirical FDR {100 * fdr:.1f}%")
        out["conditions"][key] = res
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
