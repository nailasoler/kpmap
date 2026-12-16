#!/usr/bin/env python3
"""Keep the GSE226119 ChIP-exo peaks that both replicates of a condition support.

Input: the MACS3 narrowPeak files written by scripts/chipexo_peaks.sh (run at a
permissive q), two per condition (factor x growth phase).

A peak is kept when
  * both replicates call a summit within --max-summit-distance bp (default 20:
    50 bp was tried first and rejected - the permutation control showed too much
    chance pairing; see TRACKS.md),
  * both replicates reach --min-fold (default 4) and --max-q (default 0.01).
The summit is the mean of the two, the interval the union of the two peaks, and
the score the LOWER of the two fold enrichments ("what both replicates agree
on"). Summits of one replicate are paired greedily, nearest first, each summit
used once. Peaks seen in only one replicate are counted, never kept.

Also reports, per condition: the replicate correlation of the coverage (passed
in with --correlation), how many peaks each threshold combination would give
(sensitivity check) and the Pearson correlation of the paired folds.

Usage (from the repository root):
    python scripts/chipexo_merge.py build/chipexo2025 --out build/chipexo2025/peaks.json
"""

import argparse
import json
import re
from collections import Counter
from pathlib import Path

CONDITIONS = {  # (factor, phase) -> (replicate 1 GSM, replicate 2 GSM)
    ("RpoD", "exp"): ("GSM7065103", "GSM7065104"),
    ("RpoS", "exp"): ("GSM7065105", "GSM7065106"),
    ("RpoD", "stat"): ("GSM7065107", "GSM7065108"),
    ("RpoS", "stat"): ("GSM7065110", "GSM7065111"),
}
SENSITIVITY = [(3, 0.01), (4, 0.01), (5, 0.01), (3, 0.05), (4, 0.05), (5, 0.05)]


def read_peaks(path):
    """narrowPeak -> [{replicon, start, end, summit, fold, q, name}] (1-based inclusive)."""
    out = []
    for line in open(path):
        f = line.rstrip("\n").split("\t")
        if len(f) < 10:
            continue
        start, end, offset = int(f[1]), int(f[2]), int(f[9])
        out.append({
            "replicon": f[0],
            "start": start + 1, "end": end,          # BED 0-based half-open -> 1-based inclusive
            "summit": start + offset + 1,
            "name": f[3],
            "fold": float(f[6]),
            "minus_log10_q": float(f[8]),
            "q": 10 ** (-float(f[8])),
        })
    return out


def pair(a, b, max_distance):
    """Greedy nearest pairing of summits between two replicates, each used once."""
    pairs, used_a, used_b = [], set(), set()
    by_rep = {}
    for j, y in enumerate(b):
        by_rep.setdefault(y["replicon"], []).append(j)
    for rep, idx in by_rep.items():
        idx.sort(key=lambda j: b[j]["summit"])
    candidates = []
    for i, x in enumerate(a):
        for j in by_rep.get(x["replicon"], []):
            d = abs(b[j]["summit"] - x["summit"])
            if d <= max_distance:
                candidates.append((d, i, j))
    for d, i, j in sorted(candidates, key=lambda c: (c[0], c[1], c[2])):
        if i in used_a or j in used_b:
            continue
        used_a.add(i)
        used_b.add(j)
        pairs.append((i, j, d))
    return pairs, used_a, used_b


def pearson(xs, ys):
    n = len(xs)
    if n < 2:
        return None
    mx, my = sum(xs) / n, sum(ys) / n
    sx = sum((x - mx) ** 2 for x in xs) ** 0.5
    sy = sum((y - my) ** 2 for y in ys) ** 0.5
    if not sx or not sy:
        return None
    return round(sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / (sx * sy), 3)


def merge(factor, phase, gsms, args, macs_dir, correlations):
    peaks = [read_peaks(macs_dir / f"{g}_peaks.narrowPeak") for g in gsms]
    pairs, used_a, used_b = pair(peaks[0], peaks[1], args.max_summit_distance)

    sensitivity = {}
    for fold, q in SENSITIVITY:
        n = sum(1 for i, j, _ in pairs
                if min(peaks[0][i]["fold"], peaks[1][j]["fold"]) >= fold
                and max(peaks[0][i]["q"], peaks[1][j]["q"]) <= q)
        sensitivity[f"fold>={fold}, q<={q}"] = n

    kept, folds = [], ([], [])
    for i, j, d in pairs:
        p, r = peaks[0][i], peaks[1][j]
        if min(p["fold"], r["fold"]) < args.min_fold or max(p["q"], r["q"]) > args.max_q:
            continue
        folds[0].append(p["fold"])
        folds[1].append(r["fold"])
        kept.append({
            "replicon": p["replicon"],
            "start": min(p["start"], r["start"]),
            "end": max(p["end"], r["end"]),
            "summit": round((p["summit"] + r["summit"]) / 2),
            "fold": round(min(p["fold"], r["fold"]), 2),
            "summit_distance": d,
            "replicates": [
                {"sample": gsms[k], "replicate": k + 1, "summit": x["summit"], "start": x["start"], "end": x["end"],
                 "fold": round(x["fold"], 2), "q": float(f"{x['q']:.3g}"), "minus_log10_q": round(x["minus_log10_q"], 2)}
                for k, x in enumerate((p, r))
            ],
        })
    kept.sort(key=lambda p: (p["replicon"], p["summit"]))
    only = [len(peaks[0]) - len(used_a), len(peaks[1]) - len(used_b)]
    stats = {
        "factor": factor, "phase": phase, "samples": list(gsms),
        "peaks_per_replicate": [len(peaks[0]), len(peaks[1])],
        "paired_within_%d_bp" % args.max_summit_distance: len(pairs),
        "only_one_replicate": {gsms[0]: only[0], gsms[1]: only[1]},
        "kept": len(kept),
        "thresholds": {"min_fold_both": args.min_fold, "max_q_both": args.max_q,
                       "max_summit_distance": args.max_summit_distance},
        "sensitivity": sensitivity,
        "fold_correlation_between_replicates": pearson(*folds),
        "median_summit_distance": sorted(p["summit_distance"] for p in kept)[len(kept) // 2] if kept else None,
        "coverage_correlation_between_replicates": correlations.get(f"{factor}_{phase}"),
        "per_replicon": dict(Counter(p["replicon"] for p in kept)),
    }
    return kept, stats


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("build_dir", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--min-fold", type=float, default=4.0)
    ap.add_argument("--max-q", type=float, default=0.01)
    ap.add_argument("--max-summit-distance", type=int, default=20)
    ap.add_argument("--correlations", type=Path, help="JSON {factor_phase: correlation} from chipexo_correlation.py")
    ap.add_argument("--samples", type=Path, help="samples.json from chipexo_signal.py (read lengths, totals)")
    ap.add_argument("--permutation", type=Path,
                    help="permutation.json from chipexo_permutation.py: the chance pairing and empirical FDR "
                         "of the kept window are copied into every condition and shown in the UI")
    args = ap.parse_args(argv)
    correlations = json.loads(args.correlations.read_text(encoding="utf-8")) if args.correlations else {}
    macs_dir = args.build_dir / "macs3"
    version, command = "", ""
    for log in sorted(macs_dir.glob("*.log")):
        for line in log.read_text(encoding="utf-8", errors="replace").splitlines():
            if line.startswith("# Command line:"):
                command = line.split(":", 1)[1].strip()
            m = re.search(r"macs3\s*(?:version)?\s*[:=]?\s*(\d+\.\d+\.\d+)", line, re.I)
            if m:
                version = f"MACS3 {m[1]}"
        break
    if not version:
        try:
            import subprocess
            version = subprocess.run(["macs3", "--version"], capture_output=True, text=True).stdout.strip()
        except Exception:
            version = "MACS3 (version not recorded)"
    out = {"macs3_version": version, "macs3_command": command, "thresholds": {"min_fold_both": args.min_fold, "max_q_both": args.max_q,
                          "max_summit_distance": args.max_summit_distance},
           "conditions": {}, "peaks": {}}
    for (factor, phase), gsms in CONDITIONS.items():
        kept, stats = merge(factor, phase, gsms, args, macs_dir, correlations)
        key = f"{factor}_{phase}"
        out["conditions"][key] = stats
        out["peaks"][key] = kept
        print(f"   {key}: {stats['peaks_per_replicate']} peaks per replicate, "
              f"{stats['paired_within_%d_bp' % args.max_summit_distance]} paired, {len(kept)} kept "
              f"(fold >= {args.min_fold}, q <= {args.max_q}); sensitivity {stats['sensitivity']}")
    if args.samples:
        out["samples"] = json.loads(args.samples.read_text(encoding="utf-8"))
    if args.permutation:
        perm = json.loads(args.permutation.read_text(encoding="utf-8"))
        out["permutation"] = {k: v for k, v in perm.items() if k != "conditions"}
        for key, stats in out["conditions"].items():
            w = perm["conditions"].get(key, {}).get("windows", {}).get(str(args.max_summit_distance))
            if not w:
                continue
            if w["observed_kept"] != stats["kept"]:
                print(f"   WARNING {key}: the permutation was run on {w['observed_kept']} kept peaks, "
                      f"this merge kept {stats['kept']} - rerun chipexo_permutation.py")
            stats["permutation"] = dict(w) | {"rounds": perm["rounds"], "window": args.max_summit_distance}
    out["method"] = {
        "signal": "GEO GSE226119 per-position coverage (not peaks)",
        "reads": "reconstructed from that coverage by scripts/chipexo_signal.py - a KpMap reconstruction, not the submitters' read files",
        "peak_caller": "MACS3 (see macs3_version), no control: local lambda background per library",
        "replicates": f"a peak is kept only when both replicates call a summit within {args.max_summit_distance} bp "
                      f"and both reach fold >= {args.min_fold} and q <= {args.max_q}; "
                      "the summit is their mean, the interval their union, the score the lower of the two folds",
    }
    args.out.write_text(json.dumps(out, separators=(",", ":")) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
