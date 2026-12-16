#!/usr/bin/env python3
"""Independent check on the kept ChIP-exo peaks: do they land where transcription starts?

The permutation control in chipexo_permutation.py asks whether two replicates
agree by chance. It says nothing about whether the surviving peaks are real
binding sites. This script asks that separately, against evidence from other
studies: for the peaks of each condition it measures

  * the share whose summit lies within --tss-window bp of a Kim 2012 TSS,
  * the share whose summit lies inside a Seo 2012 ChIP-chip site of the same
    factor and growth phase,

and compares each with a baseline of the same peaks moved to random positions
on the same replicon (count, width and summit offset kept), repeated --rounds
times. The ratio observed / shuffled is the enrichment; a condition whose peaks
are not enriched is not supported by independent data, however well its
replicates agree.

Usage (from the repository root, after the tracks are built):
    python scripts/chipexo_enrichment.py data/GCF_000016305.1 --out build/chipexo2025/enrichment.json
"""

import argparse
import json
from pathlib import Path

import numpy as np

TRACKS = {"RpoD": "chipexo2025_rpod", "RpoS": "chipexo2025_rpos"}
SEO = {"RpoD": "seo2012_rpod", "RpoS": "seo2012_rpos"}


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def tss_positions(data_dir):
    out = {}
    for f in load(data_dir / "tracks" / "kim2012_tss.json")["features"]:
        out.setdefault(f["replicon"], []).append(f["position"])
    return {k: np.sort(np.array(v)) for k, v in out.items()}


def seo_masks(data_dir, factor, lengths):
    """{(replicon, phase): boolean mask of the positions covered by a Seo 2012 site}."""
    spans = {}
    for f in load(data_dir / "tracks" / f"{SEO[factor]}.json")["features"]:
        for phase in f["phases"]:
            spans.setdefault((f["replicon"], phase), []).append((f["start"], f["end"]))
    masks = {}
    for (rep, phase), v in spans.items():
        m = np.zeros(lengths[rep] + 2, bool)
        for a, b in v:
            m[a:b + 1] = True
        masks[(rep, phase)] = m
    return masks


def near_tss(summits, tss, window):
    """Summits within `window` bp of any TSS position (tss sorted)."""
    if not len(summits) or tss is None or not len(tss):
        return np.zeros(len(summits), bool)
    i = np.searchsorted(tss, summits)
    left = np.where(i > 0, np.abs(summits - tss[np.clip(i - 1, 0, len(tss) - 1)]), window + 1)
    right = np.where(i < len(tss), np.abs(tss[np.clip(i, 0, len(tss) - 1)] - summits), window + 1)
    return np.minimum(left, right) <= window


def inside_site(summits, mask):
    """Summits inside a Seo 2012 site (membership in the covered-position mask)."""
    if not len(summits) or mask is None:
        return np.zeros(len(summits), bool)
    return mask[np.clip(summits, 0, len(mask) - 1)]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("data_dir", type=Path, help="data/<accession>")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--tss-window", type=int, default=100)
    ap.add_argument("--rounds", type=int, default=200)
    ap.add_argument("--seed", type=int, default=1)
    args = ap.parse_args(argv)
    meta = load(args.data_dir / "metadata.json")
    lengths = {r["id"]: r["length"] for r in meta["replicons"]}
    tss = tss_positions(args.data_dir)
    rng = np.random.default_rng(args.seed)

    out = {"tss_window": args.tss_window, "rounds": args.rounds, "seed": args.seed, "conditions": {}}
    for factor, track_id in TRACKS.items():
        track = load(args.data_dir / "tracks" / f"{track_id}.json")
        sites = seo_masks(args.data_dir, factor, lengths)
        for phase in sorted({f["phases"][0] for f in track["features"]}):
            feats = [f for f in track["features"] if f["phases"] == [phase]]
            by_rep = {}
            for f in feats:
                by_rep.setdefault(f["replicon"], []).append(
                    (f["derived"]["summit"], f["start"], f["end"] - f["start"] + 1))
            obs_tss = obs_seo = 0
            for rep, v in by_rep.items():
                s = np.array([x[0] for x in v])
                obs_tss += int(near_tss(s, tss.get(rep), args.tss_window).sum())
                obs_seo += int(inside_site(s, sites.get((rep, phase))).sum())
            n = len(feats)
            sh_tss = np.zeros(args.rounds)
            sh_seo = np.zeros(args.rounds)
            for r in range(args.rounds):
                t = e = 0
                for rep, v in by_rep.items():
                    offset = np.array([x[0] - x[1] for x in v])
                    width = np.array([x[2] for x in v])
                    start = rng.integers(1, np.maximum(lengths[rep] - width + 1, 2), size=len(v))
                    s = np.sort(start + offset)
                    t += int(near_tss(s, tss.get(rep), args.tss_window).sum())
                    e += int(inside_site(s, sites.get((rep, phase))).sum())
                sh_tss[r], sh_seo[r] = t, e
            key = f"{factor}_{phase}"
            res = {"peaks": n}
            for name, obs, sh in (("tss", obs_tss, sh_tss), ("seo", obs_seo, sh_seo)):
                res[name] = {
                    "observed": obs, "observed_share": round(obs / n, 4),
                    "shuffled_mean": round(float(sh.mean()), 1),
                    "shuffled_share": round(float(sh.mean()) / n, 4),
                    "shuffled_95": [int(np.percentile(sh, 2.5)), int(np.percentile(sh, 97.5))],
                    "enrichment": round(obs / max(float(sh.mean()), 1e-9), 2),
                }
            out["conditions"][key] = res
            print(f"   {key}: {n} peaks; within {args.tss_window} bp of a Kim 2012 TSS "
                  f"{100 * res['tss']['observed_share']:.1f}% vs {100 * res['tss']['shuffled_share']:.1f}% shuffled "
                  f"({res['tss']['enrichment']}x); inside a Seo 2012 {factor} site "
                  f"{100 * res['seo']['observed_share']:.1f}% vs {100 * res['seo']['shuffled_share']:.1f}% "
                  f"({res['seo']['enrichment']}x)")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
