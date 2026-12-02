#!/usr/bin/env python3
"""Compare two KpMap builds of the same genome (e.g. before/after a reannotation).

Usage:
    python scripts/compare_builds.py <old>/genome.json <new>/genome.json [--examples 5]

Reports:
  - feature counts per type (and pseudogenes);
  - locus_tag overlap and prefixes; features with /gene;
  - coordinates of gene-like features (CDS and RNAs): identical, same stop codon
    but different start (CDS), other same-strand overlap, only in one build;
  - translations of CDS with identical coordinates: equal / different / now pseudo.
Both builds must share replicon ids and sequences (checked by length).
"""

import argparse
import json
import sys
from collections import Counter, defaultdict

GENE_LIKE = {"CDS", "tRNA", "rRNA", "tmRNA", "ncRNA", "misc_RNA", "gene"}


def load(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def stop_key(f):
    """Replicon, strand and stop-codon end of a CDS."""
    return (f["replicon"], f["strand"], f["end"] if f["strand"] == 1 else f["start"])


def exact_key(f):
    return (f["replicon"], f["strand"], f["type"], tuple(map(tuple, f["parts"])))


def overlaps(a, b):
    return a["replicon"] == b["replicon"] and a["strand"] == b["strand"] and a["start"] <= b["end"] and b["start"] <= a["end"]


def prefix(tag):
    return tag.rsplit("_", 1)[0] + "_*" if tag and "_" in tag else (tag or "(none)")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("old")
    parser.add_argument("new")
    parser.add_argument("--examples", type=int, default=5)
    args = parser.parse_args(argv)
    old, new = load(args.old), load(args.new)
    n_ex = args.examples

    old_reps = {r["id"]: r["length"] for r in old["replicons"]}
    new_reps = {r["id"]: r["length"] for r in new["replicons"]}
    if old_reps != new_reps:
        print("Replicons differ; coordinates are not comparable.", old_reps, new_reps)
        return 1

    of, nf = old["features"], new["features"]

    print("1. Feature counts per type (old -> new)")
    oc, nc = Counter(f["type"] for f in of), Counter(f["type"] for f in nf)
    for t in sorted(set(oc) | set(nc)):
        print(f"   {t:<13} {oc[t]:>5} -> {nc[t]:>5}  ({nc[t] - oc[t]:+d})")
    op, np_ = sum(f["pseudo"] for f in of), sum(f["pseudo"] for f in nf)
    print(f"   {'pseudo':<13} {op:>5} -> {np_:>5}  ({np_ - op:+d})   total {len(of)} -> {len(nf)}")

    print("2. Names")
    otags = {f["locus_tag"] for f in of if f["locus_tag"]}
    ntags = {f["locus_tag"] for f in nf if f["locus_tag"]}
    print(f"   locus_tags: {len(otags)} -> {len(ntags)}; shared: {len(otags & ntags)}")
    print(f"   prefixes old: {dict(Counter(prefix(t) for t in otags))}; new: {dict(Counter(prefix(t) for t in ntags))}")
    print(f"   features without locus_tag: {sum(not f['locus_tag'] for f in of)} -> {sum(not f['locus_tag'] for f in nf)}")
    print(f"   features with /gene: {sum(bool(f['gene']) for f in of)} -> {sum(bool(f['gene']) for f in nf)}")

    print("3. Coordinates of gene-like features (CDS + RNAs)")
    og = [f for f in of if f["type"] in GENE_LIKE]
    ng = [f for f in nf if f["type"] in GENE_LIKE]
    old_exact = {exact_key(f): f for f in og}
    old_stop = defaultdict(list)
    for f in og:
        if f["type"] == "CDS":
            old_stop[stop_key(f)].append(f)

    by_rep = defaultdict(list)
    for f in og:
        by_rep[(f["replicon"], f["strand"])].append(f)

    status = {}  # new feature id -> (category, old feature or None)
    matched_old = set()
    for f in ng:
        if exact_key(f) in old_exact:
            o = old_exact[exact_key(f)]
            status[f["id"]] = ("identical", o)
        elif f["type"] == "CDS" and old_stop.get(stop_key(f)):
            o = old_stop[stop_key(f)][0]
            status[f["id"]] = ("same stop, start changed", o)
        else:
            o = next((x for x in by_rep[(f["replicon"], f["strand"])] if overlaps(f, x)), None)
            status[f["id"]] = ("other overlap" if o else "new only", o)
        if status[f["id"]][1] is not None:
            matched_old.add(status[f["id"]][1]["id"])

    cats = Counter(cat for cat, _ in status.values())
    for cat in ("identical", "same stop, start changed", "other overlap", "new only"):
        print(f"   {cat:<26} {cats[cat]:>5}")
    new_by_rep = defaultdict(list)
    for f in ng:
        new_by_rep[(f["replicon"], f["strand"])].append(f)
    old_only = [f for f in og if not any(overlaps(f, x) for x in new_by_rep[(f["replicon"], f["strand"])])]
    print(f"   {'old only (no overlap)':<26} {len(old_only):>5}  by type: {dict(Counter(f['type'] for f in old_only))}")
    print(f"   old features not paired with a new one (incl. overlapped/merged): {sum(f['id'] not in matched_old for f in og)}")
    new_only = [f for f in ng if status[f["id"]][0] == "new only"]
    print(f"   new only by type: {dict(Counter(f['type'] for f in new_only))}")
    for f in new_only[:n_ex]:
        print(f"     + {f['id']} {f['type']} {f['replicon']}:{f['start']}-{f['end']}({'+' if f['strand'] == 1 else '-'}) {f['gene'] or ''} {f['product'] or ''}")
    for f in old_only[:n_ex]:
        print(f"     - {f['id']} {f['type']} {f['replicon']}:{f['start']}-{f['end']}({'+' if f['strand'] == 1 else '-'}) {f['product'] or ''}")

    print("4. Translations of CDS with identical coordinates")
    tr = Counter()
    diffs = []
    for f in ng:
        cat, o = status[f["id"]]
        if cat != "identical" or f["type"] != "CDS":
            continue
        if f["pseudo"] and not o["pseudo"]:
            tr["now pseudo (no translation)"] += 1
        elif o["pseudo"] and not f["pseudo"]:
            tr["no longer pseudo"] += 1
        elif f.get("translation") == o.get("translation"):
            tr["identical"] += 1
        else:
            tr["different"] += 1
            diffs.append((o, f))
    for k, v in tr.most_common():
        print(f"   {k:<28} {v:>5}")
    for o, f in diffs[:n_ex]:
        print(f"     {o['id']} -> {f['id']}: {len(o.get('translation') or '')} aa -> {len(f.get('translation') or '')} aa")

    changed_product = sum(
        1 for f in ng if status[f["id"]][0] == "identical" and (f["product"] or "") != (status[f["id"]][1]["product"] or "")
    )
    print(f"   identical coordinates with a different /product: {changed_product}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
