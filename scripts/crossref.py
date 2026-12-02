"""Cross-reference one annotation of an assembly to another (e.g. PGAP -> RefSeq).

A gene-like feature (CDS or RNA) of the target annotation is matched to the
source annotation when, on the same replicon and strand:
  1. its location (all parts) is identical   -> match "identical coordinates", else
  2. (CDS only) it ends at the same stop codon -> match "same strand and stop codon".
For every match the source locus tags and protein ids are added to the
target feature's qualifiers as KpMap-derived qualifiers:
    <prefix>_locus_tag, <prefix>_protein_id, <prefix>_match
(lists, like GBFF qualifiers, so they show in the tooltip and are searchable).
Nothing is guessed: unmatched features get no cross-reference.
"""

from collections import defaultdict

GENE_LIKE = {"CDS", "tRNA", "rRNA", "tmRNA", "ncRNA", "misc_RNA", "gene"}
MATCH_IDENTICAL = "identical coordinates"
MATCH_SAME_STOP = "same strand and stop codon"


def _exact_key(f):
    return (f["replicon"], f["strand"], f["type"], tuple(map(tuple, f["parts"])))


def _stop_key(f):
    # Stop codon end: last base of the last part in biological order.
    last = f["parts"][-1]
    return (f["replicon"], f["strand"], last[1] if f["strand"] == 1 else last[0])


def add_crossref(target, source, prefix):
    """Add <prefix>_* qualifiers to `target` features. Returns a summary dict."""
    exact, by_stop = {}, defaultdict(list)
    for f in source["features"]:
        if f["type"] not in GENE_LIKE:
            continue
        exact.setdefault(_exact_key(f), []).append(f)
        if f["type"] == "CDS":
            by_stop[_stop_key(f)].append(f)

    keys = {
        "locus_tag": f"{prefix}_locus_tag",
        "protein_id": f"{prefix}_protein_id",
        "match": f"{prefix}_match",
    }
    summary = {"source_annotation": source.get("annotation_id"), "qualifiers": list(keys.values()),
               "gene_like_features": 0, MATCH_IDENTICAL: 0, MATCH_SAME_STOP: 0, "unmatched": 0,
               "multiple_source_matches": 0}

    for f in target["features"]:
        if f["type"] not in GENE_LIKE:
            continue
        summary["gene_like_features"] += 1
        matches = exact.get(_exact_key(f))
        kind = MATCH_IDENTICAL
        if not matches and f["type"] == "CDS":
            matches = by_stop.get(_stop_key(f))
            kind = MATCH_SAME_STOP
        if not matches:
            summary["unmatched"] += 1
            continue
        summary[kind] += 1
        summary["multiple_source_matches"] += len(matches) > 1
        tags = [m["locus_tag"] for m in matches if m["locus_tag"]]
        proteins = [p for m in matches for p in m["qualifiers"].get("protein_id", [])]
        q = f["qualifiers"]
        if tags:
            q[keys["locus_tag"]] = tags
        if proteins:
            q[keys["protein_id"]] = proteins
        q[keys["match"]] = [kind]

    summary["matched"] = summary[MATCH_IDENTICAL] + summary[MATCH_SAME_STOP]
    return summary


def check_crossref(target, source, prefix):
    """Re-verify every cross-reference against the source. Returns a list of problems."""
    src = {f["locus_tag"]: f for f in source["features"] if f["locus_tag"]}
    problems = []
    for f in target["features"]:
        for tag in f["qualifiers"].get(f"{prefix}_locus_tag", []):
            s = src.get(tag)
            kind = f["qualifiers"].get(f"{prefix}_match", [""])[0]
            if s is None:
                problems.append(f"{f['id']}: {tag} not in source annotation")
            elif kind == MATCH_IDENTICAL and _exact_key(s) != _exact_key(f):
                problems.append(f"{f['id']}: {tag} coordinates differ")
            elif kind == MATCH_SAME_STOP and _stop_key(s) != _stop_key(f):
                problems.append(f"{f['id']}: {tag} stop codon differs")
    return problems
