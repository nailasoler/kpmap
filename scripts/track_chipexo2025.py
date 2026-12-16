#!/usr/bin/env python3
"""Reader for the GSE226119 ChIP-exo peaks (RpoD and RpoS), called by KpMap.

Called by build_tracks.py for tracks with "reader": "chipexo2025". Input is the
peak file written by scripts/chipexo_merge.py and committed as
raw/<accession>/tracks/chipexo2025/kpmap_peaks.json: GEO distributes per-position
coverage, not peaks, so these peaks are KpMap's own calls (MACS3 on reads
reconstructed from that coverage, both replicates required to agree). That is
recorded on every feature, in the track's study block and in the UI.

One feature per peak of one condition (factor x growth phase):
  replicon, start-end = the union of the two replicates' peaks, 1-based inclusive;
  strand 0 (a sigma factor footprint has no strand);
  summit = the mean of the two replicates' summits;
  score  = the lower of the two replicates' fold enrichment;
  phases = [the condition's phase];
  derived.replicates = per replicate: sample, summit, interval, fold, q;
  derived.links.<annotation> = genes the peak overlaps and the nearest gene
  whose 5' end lies downstream of the summit on each strand (by coordinates).
"""

import json
from collections import Counter

DOWNSTREAM_WINDOW = 500  # bp from the summit to a gene's 5' end
GENE_LIKE = {"CDS", "tRNA", "rRNA", "tmRNA", "ncRNA", "misc_RNA", "gene"}
PHASES = {"exp": "exponential", "stat": "stationary"}


class Stop(SystemExit):
    pass


def stop(msg):
    raise Stop(f"STOP: chipexo2025: {msg}")


def gene_ref(f):
    return {"id": f["id"], "locus_tag": f.get("locus_tag"), "gene": f.get("gene"),
            "product": f.get("product"), "start": f["start"], "end": f["end"], "strand": f["strand"]}


def build_study(study, tracks, raw_dir, sequences, annotations, track_out):
    peaks_path = raw_dir / study["peaks_file"]
    if not peaks_path.exists():
        stop(f"{peaks_path} is missing (run scripts/fetch_chipexo2025.sh, then chipexo_signal/peaks/merge)")
    data = json.loads(peaks_path.read_text(encoding="utf-8"))
    lengths = {rid: len(s) for rid, s in sequences.items()}
    genes = {}
    for aid, genome in annotations.items():
        by_rep = {}
        for f in genome["features"]:
            if f["type"] in GENE_LIKE:
                by_rep.setdefault(f["replicon"], []).append(f)
        for fs in by_rep.values():
            fs.sort(key=lambda f: f["start"])
        genes[aid] = by_rep

    out = {}
    for track in tracks:
        factor = track["factor"]
        features, stats = [], Counter()
        conditions = {}
        for phase in track.get("phases_order", ["exp", "stat"]):
            key = f"{factor}_{phase}"
            if key not in data["peaks"]:
                stop(f"{peaks_path.name} has no peaks for {key}")
            cond = data["conditions"][key]
            conditions[phase] = cond
            for p in data["peaks"][key]:
                rid = p["replicon"]
                if rid not in lengths:
                    stop(f"{key}: unknown replicon {rid!r}")
                if not (1 <= p["start"] <= p["summit"] <= p["end"] <= lengths[rid]):
                    stop(f"{key}: {rid}:{p['start']}-{p['end']} summit {p['summit']} outside 1..{lengths[rid]} "
                         "or summit outside the peak")
                feat = {
                    "id": f"{track['id']}-{len(features) + 1:05d}",
                    "replicon": rid, "start": p["start"], "end": p["end"], "strand": 0,
                    "name": f"{factor} {p['summit']}", "score": p["fold"], "phases": [phase],
                    "related": [],
                    "derived": {
                        "summit": p["summit"],
                        "summit_distance_between_replicates": p["summit_distance"],
                        "replicates": p["replicates"],
                        "replicate_correlation": cond.get("coverage_correlation_between_replicates"),
                        "confidence": "low" if (cond.get("coverage_correlation_between_replicates") or 1) < 0.3 else "normal",
                        "called_by": "KpMap from the GEO signal files",
                    },
                    "reported": [],  # GEO distributes signal; there is no reported peak row
                }
                links = {}
                for aid, by_rep in genes.items():
                    overlapping, downstream = [], {}
                    for g in by_rep.get(rid, []):
                        if g["start"] <= feat["end"] and g["end"] >= feat["start"]:
                            overlapping.append(g["id"])
                        five = g["start"] if g["strand"] == 1 else g["end"]
                        d = (five - p["summit"]) * g["strand"]
                        if 0 <= d <= DOWNSTREAM_WINDOW:
                            k = "+" if g["strand"] == 1 else "-"
                            if k not in downstream or d < downstream[k][1]:
                                downstream[k] = (g, d)
                    link = {"overlapping": overlapping}
                    for k, (g, d) in downstream.items():
                        link[f"downstream_{'plus' if k == '+' else 'minus'}"] = {**gene_ref(g), "distance": d}
                    links[aid] = link
                    stats[f"[{aid}] peak with a gene 5' end within {DOWNSTREAM_WINDOW} bp downstream"
                          if downstream else f"[{aid}] peak with no gene 5' end within {DOWNSTREAM_WINDOW} bp"] += 1
                feat["derived"]["links"] = links
                features.append(feat)
                stats[f"replicon {rid}"] += 1
                stats[f"phase {PHASES[phase]}"] += 1
            stats[f"{PHASES[phase]}: peaks kept"] = cond["kept"]
            stats[f"{PHASES[phase]}: peaks per replicate"] = " / ".join(str(n) for n in cond["peaks_per_replicate"])
            stats[f"{PHASES[phase]}: replicate correlation"] = cond.get("coverage_correlation_between_replicates")
        built = track_out(track, features, {}, stats, [])
        built["study"] = dict(built["study"])
        built["study"].update({
            "peaks": "called by KpMap from the GEO signal files",
            "peak_caller": data.get("macs3_version"),
            "peak_command": data.get("macs3_command"),
            "peak_method": data.get("method"),
            "thresholds": data.get("thresholds"),
        })
        built["conditions"] = dict(conditions)  # keyed by the phase key ("exp", "stat")
        built["derived_rules"] = dict(built["derived_rules"]) | {
            "peaks": "KpMap's own calls: MACS3 on reads reconstructed from the per-position coverage GEO distributes, "
                     "kept only when both replicates agree (see the study block for versions and parameters)",
            "score": "the lower of the two replicates' MACS3 fold enrichment",
            "links": f"genes the peak overlaps, and the nearest gene whose 5' end is 0-{DOWNSTREAM_WINDOW} bp "
                     "downstream of the summit on each strand, by coordinates only",
            "confidence": "low when the two replicates' coverage correlation is below 0.3",
        }
        out[track["id"]] = (built, [])
    return out
