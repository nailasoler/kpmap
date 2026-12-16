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
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_tracks import read_rows, read_sheet  # noqa: E402  (raw table readers only)

COMP = str.maketrans("ACGTRYKMBVDHNSW", "TGCAYRMKVBHDNSW")


INTERVAL_DOC = """
Interval tracks (type "interval", e.g. Seo 2012) are checked independently of
the reader: replicon names against the NCBI sequence report and the GBFF
("identical to" GenBank accession); every reported row equals the raw cells
and every row of the track's tables is used; bounds, strands, unique ids and
the expected count; coordinates re-read from the reported text (RTS ids,
"a-b" sites, "a~b" positions); links to related features exist; for pORFs the
start/stop codons and length against the genome, with a shift scan for a
systematic offset; for RTSs the KPN_ tags of S1 against old_locus_tag in each
annotation, and the TSSs of S2 against the Kim 2012 TSS track (information).
"""

RTS_ID = re.compile(r"RTS_(NC_\d+)_(\d+)_(\d+)_([+-])_(exp_stat|exp|stat)")


def _seq_check_orf(seq, lo, hi, strand, pep_len):
    nt = seq[lo - 1:hi]
    if strand == -1:
        nt = nt.translate(COMP)[::-1]
    from Bio.Seq import Seq

    aa = str(Seq(nt[: len(nt) // 3 * 3]).translate(table=11))
    return nt[:3] in ("ATG", "GTG", "TTG") and aa.endswith("*") and "*" not in aa[:-1] and len(nt) == 3 * (pep_len + 1)


def validate_peaks(args, raw_dir, study, track_cfg, built, lengths, check):
    """Peak tracks that KpMap called itself (GSE226119): check them against the peak file,
    the replicon sequences, and the published TSS and binding-site tracks."""
    feats = built["features"]
    peaks = json.loads((raw_dir / study["peaks_file"]).read_text(encoding="utf-8"))
    factor = track_cfg["factor"]

    # 1. every feature is a peak of the peak file, unchanged, and inside its replicon.
    wanted = []
    for phase in track_cfg.get("phases_order", ["exp", "stat"]):
        wanted += [(phase, p) for p in peaks["peaks"][f"{factor}_{phase}"]]
    check(len(feats) == len(wanted), f"features: {len(feats)} = peaks for {factor} in the peak file ({len(wanted)})")
    bad = []
    for f, (phase, p) in zip(feats, wanted):
        d = f["derived"]
        if (f["replicon"], f["start"], f["end"], d.get("summit"), f["score"], f["phases"]) != (
                p["replicon"], p["start"], p["end"], p["summit"], p["fold"], [phase]):
            bad.append(f["id"])
        if d.get("replicates") != p["replicates"]:
            bad.append(f["id"])
    check(not bad, f"peaks copied unchanged from {study['peaks_file']} ({len(set(bad))} differ)")

    seqs = {rid: (args.out / args.accession / f"{rid}.seq").read_text(encoding="ascii") for rid in lengths}
    outside = [f["id"] for f in feats
               if f["replicon"] not in seqs or len(seqs[f["replicon"]]) != lengths[f["replicon"]]
               or not (1 <= f["start"] <= f["derived"]["summit"] <= f["end"] <= len(seqs[f["replicon"]]))]
    check(not outside, f"1-based coordinates inside the current sequences, summit inside its peak ({len(outside)} bad)")

    # 2. replicate support: both replicates, summits within the stated distance, folds above the threshold.
    th = peaks["thresholds"]
    bad = [f["id"] for f in feats
           if len(f["derived"]["replicates"]) != 2
           or f["derived"]["summit_distance_between_replicates"] > th["max_summit_distance"]
           or min(r["fold"] for r in f["derived"]["replicates"]) < th["min_fold_both"]
           or max(r["q"] for r in f["derived"]["replicates"]) > th["max_q_both"]]
    check(not bad, f"every peak has both replicates within {th['max_summit_distance']} bp, "
                   f"fold >= {th['min_fold_both']} and q <= {th['max_q_both']} ({len(bad)} bad)")
    for phase, cond in [(k.split("_")[1], v) for k, v in peaks["conditions"].items() if k.startswith(factor + "_")]:
        n = sum(1 for f in feats if f["phases"] == [phase])
        r = cond.get("coverage_correlation_between_replicates")
        flag = "LOW replicate agreement" if (r or 1) < 0.3 else ""
        print(f"  [INFO] {factor} {phase}: {n} peaks kept of {cond['peaks_per_replicate']} per replicate; "
              f"replicate coverage r = {r}; fold correlation {cond['fold_correlation_between_replicates']}; "
              f"median summit distance {cond['median_summit_distance']} bp; sensitivity {cond['sensitivity']} {flag}")

    # 3. summit vs the Kim 2012 TSSs: a systematic coordinate error would shift the whole distribution.
    tss_path = args.out / args.accession / "tracks" / "kim2012_tss.json"
    if tss_path.exists():
        tss = {}
        for t in json.loads(tss_path.read_text(encoding="utf-8"))["features"]:
            tss.setdefault(t["replicon"], []).append((t["position"], t["strand"]))
        for v in tss.values():
            v.sort()
        import bisect

        def nearest(rid, pos):
            v = tss.get(rid, [])
            i = bisect.bisect_left(v, (pos, -2))
            best = None
            for j in (i - 1, i):
                if 0 <= j < len(v):
                    # signed distance from the summit to the TSS, in the TSS's direction of transcription
                    d = (v[j][0] - pos) * v[j][1]
                    if best is None or abs(d) < abs(best):
                        best = d
            return best
        for phase in sorted({f["phases"][0] for f in feats}):
            ds = [d for d in (nearest(f["replicon"], f["derived"]["summit"]) for f in feats if f["phases"] == [phase])
                  if d is not None]
            near = [d for d in ds if abs(d) <= 200]
            near.sort()
            med = near[len(near) // 2] if near else None
            print(f"  [INFO] {factor} {phase} summit vs nearest Kim 2012 TSS: {len(near)} of {len(ds)} within 200 bp; "
                  f"median signed distance {med} bp (positive = TSS downstream of the summit); "
                  f"within 10 bp {sum(1 for d in ds if abs(d) <= 10)}, 50 bp {sum(1 for d in ds if abs(d) <= 50)}")
            check(med is None or abs(med) <= 100,
                  f"{factor} {phase}: no systematic offset against the Kim 2012 TSSs (median {med} bp, |median| <= 100)")

    # 4. overlap with the Seo 2012 ChIP-chip sites of the same factor and phase.
    seo = args.out / args.accession / "tracks" / f"seo2012_{factor.lower()}.json"
    if seo.exists():
        sites = {}
        for s in json.loads(seo.read_text(encoding="utf-8"))["features"]:
            for ph in s["phases"]:
                sites.setdefault((s["replicon"], ph), []).append((s["start"], s["end"]))
        for v in sites.values():
            v.sort()
        for phase in sorted({f["phases"][0] for f in feats}):
            here = [f for f in feats if f["phases"] == [phase]]
            hit = 0
            for f in here:
                v = sites.get((f["replicon"], phase), [])
                if any(a <= f["derived"]["summit"] <= b for a, b in v):
                    hit += 1
            total_sites = sum(len(v) for (r, ph), v in sites.items() if ph == phase)
            covered = sum(1 for (r, ph), v in sites.items() if ph == phase
                          for a, b in v if any(f["replicon"] == r and f["phases"] == [phase]
                                               and a <= f["derived"]["summit"] <= b for f in here))
            print(f"  [INFO] {factor} {phase} vs Seo 2012 ChIP-chip: {hit} of {len(here)} ChIP-exo summits inside a "
                  f"Seo site ({len(here) - hit} unique to ChIP-exo); {covered} of {total_sites} Seo sites contain a "
                  f"ChIP-exo summit ({total_sites - covered} unique to Seo)")


def validate_interval(args, raw_dir, cfg, track_cfg, built, lengths, check):
    study = next(s for s in cfg["studies"] if s["id"] == track_cfg["study"])
    feats = built["features"]
    fixes = study.get("id_corrections", {})
    kind = track_cfg["kind"]

    # 1. replicon names: the table's NC_ names -> this assembly's ids, paired with the paper's GenBank ids.
    rmap = study.get("replicon_map", {})
    report = {}
    if not rmap:  # peak tracks built from a KpMap-called peak file carry no table replicon names
        validate_peaks(args, raw_dir, study, track_cfg, built, lengths, check)
        return

    for line in (raw_dir / "sequence_report.jsonl").read_text(encoding="utf-8").splitlines():
        if line.strip():
            d = json.loads(line)
            report[d.get("refseqAccession")] = d.get("genbankAccession")
    gbff = (raw_dir / "genomic.gbff").read_text(encoding="utf-8", errors="replace")
    identical = dict(re.findall(r"VERSION\s+(\S+).*?reference sequence is identical to\s+(\S+)\.\s", gbff, re.S))
    bad = [k for k, v in rmap.items() if v["id"] not in lengths or report.get(v["id"]) != v["genbank"] or identical.get(v["id"]) != v["genbank"]]
    check(not bad, f"replicons: {len(rmap)} table names map to this assembly, each RefSeq record identical to the paper's GenBank id ({bad})")

    # 2. reported rows equal the raw cells; every row of the track's tables is used.
    tables = {}
    for key in track_cfg.get("tables", []):
        f = study["files"][key]
        header, rows = read_sheet(raw_dir / f["file"], f.get("sheet"), f.get("header_rows", 1))
        tables[key] = (header, dict(rows))
    used = Counter()
    differ = 0
    for f in feats:
        for r in f["reported"]:
            used[(r["source"], r["row"])] += 1
            if tables[r["source"]][1].get(r["row"]) != r["values"]:
                differ += 1
    for r in built.get("unlinked_rows", []):
        used[(r["source"], r["row"])] += 1
        if tables[r["source"]][1].get(r["row"]) != r["values"]:
            differ += 1
    check(differ == 0, f"reported values identical to the raw cells ({differ} rows differ)")
    # Binding tables list every RTS; only rows with a site in either phase hold data for the track.
    def has_data(values):
        return kind != "binding" or any(str(x or "").strip() not in ("", "-") for x in values[1:3])

    data_rows = {k: {n for n, v in rows.items() if has_data(v)} for k, (h, rows) in tables.items()}
    missing = {k: sorted(data_rows[k] - {n for (s, n) in used if s == k}) for k in tables}
    check(not any(missing.values()), "every table row with data is used: " + ", ".join(
        f"{k} {len(data_rows[k]) - len(missing[k])}/{len(data_rows[k])}" for k in tables))
    for header_key, src in built.get("sources", {}).items():
        if header_key in tables and tables[header_key][0] != src["header"]:
            check(False, f"{header_key} header differs from the raw table")

    # 3. bounds, strands, ids, count.
    bad_bounds = [f["id"] for f in feats if f["replicon"] not in lengths or not (1 <= f["start"] <= f["end"] <= lengths[f["replicon"]])]
    bad_strand = [f["id"] for f in feats if f["strand"] not in (1, -1, 0)]
    check(not bad_bounds and not bad_strand, f"bounds, start <= end and strands ({len(bad_bounds)} bad intervals, {len(bad_strand)} bad strands)")
    ids = Counter(f["id"] for f in feats)
    check(all(v == 1 for v in ids.values()), "feature ids unique")
    exp = track_cfg.get("expected_features")
    check(exp is None or exp == len(feats), f"features: {len(feats)} (expected {exp})")
    print(f"         per replicon: {dict(Counter(f['replicon'] for f in feats))}; strands: {dict(Counter(f['strand'] for f in feats))}; "
          f"phases: {dict(Counter('+'.join(f['phases']) for f in feats))}")

    # 4. coordinates re-read from the reported text.
    def parse(text):
        m = RTS_ID.fullmatch(fixes.get(str(text).strip(), str(text).strip()))
        return (rmap[m[1]]["id"], int(m[2]), int(m[3]), 1 if m[4] == "+" else -1) if m else None

    wrong = 0
    for f in feats:
        iv = (f["replicon"], f["start"], f["end"], f["strand"])
        ok = True
        for r in f["reported"]:
            v = r["values"]
            if kind == "rts" and r["source"] == "S1":
                strand = 1 if re.match(r"RTS_NC_\d+_\d+_\d+_\+", str(v[0])) else -1
                ok &= strand == f["strand"] and ((v[2], v[3]) == (f["start"], f["end"]) or (v[4], v[5]) == (f["start"], f["end"]))
            elif kind == "binding":
                ok &= f"{f['start']}-{f['end']}" in [str(x).strip() for x in v[1:3] if x]
            elif kind == "srna":
                a, b = sorted(int(x) for x in str(v[4]).split("~"))
                ok &= (a, b) == (f["start"], f["end"]) and parse(v[0])[3] == f["strand"]
            elif kind == "porf":
                a, b = (int(x) for x in str(v[1]).split("~"))
                ok &= (min(a, b), max(a, b), 1 if a < b else -1) == (f["start"], f["end"], f["strand"])
            elif kind == "antisense":
                ok &= parse(v[0]) == iv
        wrong += not ok
    check(wrong == 0, f"coordinates re-read from the reported text: {len(feats) - wrong} of {len(feats)} agree")

    # 5. related features exist (other tracks of the same study).
    others = {}
    for t in cfg["tracks"]:
        if t["study"] == track_cfg["study"]:
            path = args.out / args.accession / "tracks" / f"{t['id']}.json"
            if path.exists():
                others[t["id"]] = {f["id"] for f in json.loads(path.read_text(encoding="utf-8"))["features"]}
    dangling = [(f["id"], r["id"]) for f in feats for r in f.get("related", []) if r["track"] in others and r["id"] not in others[r["track"]]]
    check(not dangling, f"related links resolve ({sum(len(f.get('related', [])) for f in feats)} links, {len(dangling)} dangling)")

    seqs = {rid: (args.out / args.accession / f"{rid}.seq").read_text(encoding="ascii") for rid in lengths}
    if kind == "porf":
        shift = Counter()
        for f in feats:
            pep = int(f["reported"][0]["values"][2])
            for sh in range(-3, 4):
                lo, hi = f["start"] + sh, f["end"] + sh
                if 1 <= lo and hi <= lengths[f["replicon"]]:
                    shift[sh] += _seq_check_orf(seqs[f["replicon"]], lo, hi, f["strand"], pep)
        best = max(shift, key=lambda k: shift[k])
        check(best == 0 and shift[0] >= 0.9 * len(feats),
              f"pORFs vs genome: {shift[0]} of {len(feats)} fit exactly (start codon, one stop at the end, 3×(aa+1) nt); "
              f"by shift −3..+3: {[shift[k] for k in range(-3, 4)]} (no systematic offset if the peak is at 0)")
    if kind == "srna":
        rel = 0
        for f in feats:
            v = f["reported"][0]["values"]
            _, a, b, st = parse(v[0])
            calc = (a + int(v[2]) - 1, a + int(v[3]) - 1) if st == 1 else (b - int(v[3]) + 1, b - int(v[2]) + 1)
            rel += calc == (f["start"], f["end"])
        check(rel == len(feats), f"sRNA Start/End relative to the RTS give the genomic position ({rel} of {len(feats)})")

    if kind == "rts":
        build_cfg = json.loads((raw_dir / "build.json").read_text(encoding="utf-8"))
        for ann in [a["id"] for a in build_cfg["annotations"]]:
            genome = json.loads((args.out / args.accession / ann / "genome.json").read_text(encoding="utf-8"))
            old = {}
            for g in genome["features"]:
                for tag in g.get("qualifiers", {}).get("old_locus_tag", []):
                    old.setdefault(tag, g)
            c = Counter()
            gaps = Counter()
            seen = set()
            for f in feats:
                for r in f["reported"]:
                    if r["source"] != "S1" or (r["row"], f["id"]) in seen:
                        continue
                    seen.add((r["row"], f["id"]))
                    for tag in re.split(r"[;\s]+", str(r["values"][1] or "").strip()):
                        if not tag or tag == "-":
                            continue
                        g = old.get(tag)
                        if g is None:
                            c["tag not in annotation"] += 1
                        elif g["replicon"] != f["replicon"]:
                            c["other replicon"] += 1
                        elif g["start"] <= f["end"] and g["end"] >= f["start"]:
                            c["overlaps its RTS"] += 1
                        else:
                            c["outside its RTS"] += 1
                            gaps[min(abs(g["start"] - f["end"]), abs(f["start"] - g["end"]))] += 1
            found = c["overlaps its RTS"] + c["outside its RTS"] + c["other replicon"]
            check(found and c["overlaps its RTS"] / found >= 0.95,
                  f"[{ann}] S1 genes (KPN_ tag -> old_locus_tag) overlap their RTS: {dict(c)}; distances of the others (bp): {dict(sorted(gaps.items()))}")
        kim_path = args.out / args.accession / "tracks" / "kim2012_tss.json"
        tss = {(f["replicon"], f["strand"], p) for f in feats for p in f["derived"].get("tss_s2", [])}
        for r in built.get("unlinked_rows", []):  # S2 rows whose RTS is not in S1 still give TSS positions
            if r["source"] == "S2":
                rid, _, _, st = parse(r["values"][0])
                tss |= {(rid, st, int(x)) for x in str(r["values"][1]).replace(" ", "").split(";") if x}
        tss = sorted(tss)
        if kim_path.exists() and tss:
            kim = json.loads(kim_path.read_text(encoding="utf-8"))["features"]
            by = {}
            for k in kim:
                by.setdefault((k["replicon"], k["strand"]), []).append(k["position"])
            import bisect

            for v in by.values():
                v.sort()

            def nearest(rid, st, p):
                v = by.get((rid, st), [])
                i = bisect.bisect_left(v, p)
                return min((abs(p - v[j]) for j in (i - 1, i) if 0 <= j < len(v)), default=None)

            c = Counter()
            for rid, st, p in tss:
                d = nearest(rid, st, p)
                c["exact" if d == 0 else "within 5 bp" if d is not None and d <= 5 else "Seo 2012 only"] += 1
            # Kim TSSs in the same regions (from 200 bp upstream of each S2 RTS to its end) without a Seo TSS within 5 bp.
            seo_by = {}
            for rid, st, p in tss:
                seo_by.setdefault((rid, st), []).append(p)
            kim_in = set()
            for f in feats:
                if not f["derived"].get("tss_s2"):
                    continue
                lo, hi = (f["start"] - 200, f["end"]) if f["strand"] == 1 else (f["start"], f["end"] + 200)
                for p in by.get((f["replicon"], f["strand"]), []):
                    if lo <= p <= hi:
                        kim_in.add((f["replicon"], f["strand"], p))
            kim_only = sum(1 for rid, st, p in kim_in if min((abs(p - q) for q in seo_by.get((rid, st), [])), default=99) > 5)
            print(f"  [INFO] S2 TSSs vs Kim 2012 TSS track: {len(tss)} distinct S2 positions: {dict(c)}; "
                  f"Kim TSSs in the same RTS regions: {len(kim_in)}, of which {kim_only} have no S2 TSS within 5 bp")
    if built.get("unlinked_rows"):
        print(f"  [INFO] {len(built['unlinked_rows'])} rows kept but not attached: " +
              "; ".join(f"{r['source']} row {r['row']} {r['values'][0]}" for r in built["unlinked_rows"]))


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
    track_path = args.out / args.accession / "tracks" / f"{args.track_id}.json"
    if not track_path.exists():
        print(f"  [FAIL] {track_path} was not written (see the build problems above)")
        print("\nTRACK VALIDATION FAILED: 1 check(s)")
        return 1
    built = json.loads(track_path.read_text(encoding="utf-8"))
    meta = json.loads((args.out / args.accession / "metadata.json").read_text(encoding="utf-8"))
    lengths = {r["id"]: r["length"] for r in meta["replicons"]}
    failures = []

    def check(ok, msg):
        print(f"  [{'PASS' if ok else 'FAIL'}] {msg}")
        if not ok:
            failures.append(msg)

    if built["type"] == "interval":
        validate_interval(args, raw_dir, cfg, track_cfg, built, lengths, check)
        print()
        print("TRACK VALIDATION PASSED" if not failures else f"TRACK VALIDATION FAILED: {len(failures)} check(s)")
        return 1 if failures else 0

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
