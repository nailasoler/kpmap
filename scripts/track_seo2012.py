#!/usr/bin/env python3
"""Reader for Seo et al. 2012 (BMC Genomics 13:679), MGH 78578 supplementary tables.

Called by build_tracks.py for tracks with "reader": "seo2012" in
raw/<accession>/tracks.json; builds all of the study's interval tracks in one
pass so features can point at each other (a binding site at its RTS, an RTS at
its binding sites, sRNAs, pORFs and antisense transcripts).

Tables (files listed under the study's "files" in tracks.json):
  S1  RTSs, exponential and stationary start/stop per row  -> kind "rts"
  S2  RTSs with more than one TSS                          -> attributes of S1 RTSs
  S3  putative sRNAs (Rfam hits inside an RTS)             -> kind "srna"
  S4  putative ORFs (position a~b; a > b means − strand)   -> kind "porf"
  S5  antisense RTS / sense RTS pairs                      -> kind "antisense"
  S8, S9, S10  RNAP, RpoD, RpoS binding sites "a-b" per S1 row and phase -> kind "binding"
  (S6, S7: gene-level tables, documented in TRACKS.md, not built.)

RTS ids in the tables encode the replicon, coordinates, strand and phase:
RTS_NC_009648_5311_5720_+_exp ("exp", "stat", or "exp_stat" when identical in
both phases). One KpMap RTS feature = one interval (replicon, strand, start,
end) with the phases it was seen in. Every source row is kept verbatim under
"reported"; everything computed is under "derived". The build stops if a
coordinate is outside its replicon, start > end, or positions do not fit the
genome (pORF start/stop codons, genes of S1 inside their RTS).
"""

import bisect
import re
from collections import Counter, defaultdict

from Bio.Seq import Seq

from build_tracks import read_sheet

PHASES = {"exp": "exponential", "stat": "stationary"}
RTS_ID = re.compile(r"RTS_(NC_\d+)_(\d+)_(\d+)_([+-])_(exp_stat|exp|stat)")
S1_NAME = re.compile(r"RTS_(NC_\d+)_(\d+)_(\d+)_([+-])(?:_(\d+))?")
RANGE = re.compile(r"\s*(\d+)\s*-\s*(\d+)\s*")
TILDE = re.compile(r"\s*(\d+)\s*~\s*(\d+)\s*")
START_CODONS = {"ATG", "GTG", "TTG"}
MIN_PORF_EXACT = 0.9  # share of pORFs that must fit start codon + stop codon + length
MIN_GENES_INSIDE = 0.95  # share of S1 "Genes included" (via old_locus_tag) overlapping their RTS
COMP = str.maketrans("ACGTRYKMBVDHNSW", "TGCAYRMKVBHDNSW")


def revcomp(s):
    return s.translate(COMP)[::-1]


def empty(v):
    return v is None or (isinstance(v, str) and v.strip() in ("", "-"))


class Stop(SystemExit):
    pass


def stop(msg):
    raise Stop(f"STOP: seo2012: {msg}")


def gene_index(genome):
    """Gene-like features per replicon, sorted by start, plus the longest length."""
    by_rep = defaultdict(list)
    for f in genome["features"]:
        if f["type"] in ("CDS", "tRNA", "rRNA", "tmRNA", "ncRNA", "misc_RNA", "gene"):
            by_rep[f["replicon"]].append(f)
    longest = max((f["end"] - f["start"] + 1 for fs in by_rep.values() for f in fs), default=1)
    for fs in by_rep.values():
        fs.sort(key=lambda f: f["start"])
    starts = {rid: [f["start"] for f in fs] for rid, fs in by_rep.items()}
    return by_rep, starts, longest


def overlapping(index, rid, lo, hi):
    """Genes of one replicon overlapping lo..hi (any strand)."""
    by_rep, starts, longest = index
    fs = by_rep.get(rid, [])
    i = bisect.bisect_left(starts.get(rid, []), lo - longest)
    out = []
    for f in fs[i:]:
        if f["start"] > hi:
            break
        if f["end"] >= lo:
            out.append(f)
    return out


def build_study(study, tracks, raw_dir, sequences, annotations, track_out):
    """Build every seo2012 track. Returns {track_id: (built_dict, problems)}."""
    files = study["files"]
    rmap = {k: v["id"] for k, v in study["replicon_map"].items()}
    fixes = study.get("id_corrections", {})
    lengths = {rid: len(s) for rid, s in sequences.items()}

    headers = {}

    def table(key):
        f = files[key]
        header, rows = read_sheet(raw_dir / f["file"], f.get("sheet"), f.get("header_rows", 1))
        headers[key] = header
        if f.get("header") and f["header"] != header:
            stop(f"{key}: header {header} differs from tracks.json {f['header']}")
        return header, rows

    def rid_of(src):
        if src not in rmap:
            stop(f"replicon {src!r} is not mapped in tracks.json replicon_map")
        return rmap[src]

    def check_bounds(where, rid, a, b):
        if not (1 <= a <= b <= lengths[rid]):
            stop(f"{where}: {rid}:{a}-{b} is outside the replicon (1-{lengths[rid]}) or start > end")

    def parse_id(text, where):
        t = fixes.get(text, text)
        m = RTS_ID.fullmatch(str(t).strip())
        if not m:
            stop(f"{where}: cannot read RTS id {text!r}")
        rep, a, b, st, ph = m.groups()
        rid = rid_of(rep)
        a, b = int(a), int(b)
        check_bounds(where, rid, a, b)
        return rid, a, b, 1 if st == "+" else -1, ["exp", "stat"] if ph == "exp_stat" else [ph], t != text

    by_kind = {t["kind"]: t for t in tracks}
    stats = {t["id"]: Counter() for t in tracks}
    problems = {t["id"]: [] for t in tracks}
    feats = {t["id"]: [] for t in tracks}
    unlinked = {t["id"]: [] for t in tracks}

    def rep_row(key, n, header, values):
        return {"source": key, "row": n, "values": values}  # values in the order of the table's header

    # ---- S1: RTS -----------------------------------------------------------
    rts_track = by_kind["rts"]
    h1, s1 = table("S1")
    rts = {}  # (rid, strand, a, b) -> feature
    s1_row_rts = []  # per S1 row: {"exp": key, "stat": key}
    for n, v in s1:
        m = S1_NAME.fullmatch(str(v[0]).strip())
        if not m:
            stop(f"S1 row {n}: cannot read RTS name {v[0]!r}")
        rep, na, nb, st, _ = m.groups()
        rid, strand = rid_of(rep), 1 if st == "+" else -1
        ivs = {}
        for ph, (i, j) in (("exp", (2, 3)), ("stat", (4, 5))):
            if empty(v[i]) and empty(v[j]):
                continue
            a, b = int(v[i]), int(v[j])
            check_bounds(f"S1 row {n} {ph}", rid, a, b)
            ivs[ph] = (rid, strand, a, b)
        if not ivs:
            stop(f"S1 row {n}: no interval in either phase")
        if (int(na), int(nb)) not in [(k[2], k[3]) for k in ivs.values()]:
            stats[rts_track["id"]]["S1 name coordinates match neither phase"] += 1
        row_ref = {}
        for ph, key in ivs.items():
            f = rts.get(key)
            if f is None:
                f = rts[key] = {"replicon": key[0], "start": key[2], "end": key[3], "strand": key[1],
                                "phases": set(), "reported": [], "related": [], "derived": {}}
            f["phases"].add(ph)
            if not f["reported"] or f["reported"][-1]["row"] != n:
                f["reported"].append(rep_row("S1", n, h1, v))
            row_ref[ph] = key
        s1_row_rts.append(row_ref)
    rts_list = list(rts.values())
    for i, f in enumerate(rts_list, 1):
        f["id"] = f"{rts_track['id']}-{i:05d}"
        ph = "exp_stat" if f["phases"] == {"exp", "stat"} else next(iter(f["phases"]))
        src = next(k for k, r in rmap.items() if r == f["replicon"])
        f["name"] = f"RTS_{src}_{f['start']}_{f['end']}_{'+' if f['strand'] == 1 else '-'}_{ph}"
    by_name = {f["name"]: f for f in rts_list}

    def find_rts(rid, a, b, strand, phases):
        f = rts.get((rid, strand, a, b))
        return f if f is not None and set(phases) <= f["phases"] else None

    # ---- S2: extra attributes on S1 RTSs ----------------------------------
    h2, s2 = table("S2")
    for n, v in s2:
        rid, a, b, strand, phases, _ = parse_id(v[0], f"S2 row {n}")
        tss = [int(x) for x in str(v[1]).replace(" ", "").split(";") if x]
        for p in tss:
            check_bounds(f"S2 row {n} TSS", rid, p, p)
        f = find_rts(rid, a, b, strand, phases)
        if f is None:
            unlinked[rts_track["id"]].append({"source": "S2", "row": n, "values": v,
                                              "reason": "no S1 RTS with this interval in this phase"})
            stats[rts_track["id"]]["S2 rows without a matching S1 RTS"] += 1
            continue
        f["reported"].append(rep_row("S2", n, h2, v))
        f["derived"].setdefault("tss_s2", []).extend(tss)
        stats[rts_track["id"]]["S2 rows attached"] += 1

    # ---- S8-S10: binding sites -------------------------------------------
    for t in tracks:
        if t["kind"] != "binding":
            continue
        key = t["table"]
        hb, sb = table(key)
        if len(sb) != len(s1):
            stop(f"{key}: {len(sb)} rows, S1 has {len(s1)}")
        sites = {}
        for (n, v), (n1, v1), ref in zip(sb, s1, s1_row_rts):
            if str(v[0]).strip() != str(v1[0]).strip():
                stop(f"{key} row {n}: RTS {v[0]!r} differs from S1 row {n1} {v1[0]!r}")
            for ph, i in (("exp", 1), ("stat", 2)):
                if empty(v[i]):
                    continue
                stats[t["id"]]["cells"] += 1
                m = RANGE.fullmatch(str(v[i]))
                if not m:
                    stop(f"{key} row {n}: cannot read {v[i]!r}")
                if ph not in ref:
                    stop(f"{key} row {n}: a {ph} site but the S1 RTS has no {ph} interval")
                rid, strand = ref[ph][0], ref[ph][1]
                a, b = int(m[1]), int(m[2])
                check_bounds(f"{key} row {n} {ph}", rid, a, b)
                sk = (rid, strand, a, b)
                s = sites.get(sk)
                if s is None:
                    s = sites[sk] = {"replicon": rid, "start": a, "end": b, "strand": strand, "phases": set(),
                                     "reported": [], "related": [], "derived": {}, "_rts": []}
                s["phases"].add(ph)
                if not s["reported"] or s["reported"][-1]["row"] != n:
                    s["reported"].append(rep_row(key, n, hb, v))
                r = rts[ref[ph]]
                if (r["name"], ph) not in [(x[0]["name"], x[1]) for x in s["_rts"]]:
                    s["_rts"].append((r, ph))
        for i, s in enumerate(sites.values(), 1):
            s["id"] = f"{t['id']}-{i:05d}"
            s["name"] = f"{t['factor']} {s['start']}-{s['end']}"
            for r, ph in s.pop("_rts"):
                s["related"].append({"id": r["id"], "track": rts_track["id"], "relation": f"associated RTS ({PHASES[ph]})"})
                r["related"].append({"id": s["id"], "track": t["id"], "relation": f"{t['factor']} binding site ({PHASES[ph]})"})
                five = r["start"] if r["strand"] == 1 else r["end"]
                rel = (s["start"] - five, s["end"] - five) if r["strand"] == 1 else (five - s["end"], five - s["start"])
                stats[t["id"]]["site contains the RTS 5' end" if rel[0] <= 0 <= rel[1] else "site away from the RTS 5' end"] += 1
            feats[t["id"]].append(s)
        stats[t["id"]]["sites (unique intervals)"] = len(sites)
        for ph in PHASES:
            stats[t["id"]][f"sites in {PHASES[ph]} phase"] = sum(1 for s in sites.values() if ph in s["phases"])

    # ---- S3: sRNAs ------------------------------------------------------
    t = by_kind["srna"]
    h3, s3 = table("S3")
    for n, v in s3:
        rid, a, b, strand, phases, fixed = parse_id(v[0], f"S3 row {n}")
        m = TILDE.fullmatch(str(v[4]))
        if not m:
            stop(f"S3 row {n}: cannot read genomic position {v[4]!r}")
        lo, hi = sorted((int(m[1]), int(m[2])))
        check_bounds(f"S3 row {n}", rid, lo, hi)
        calc = (a + int(v[2]) - 1, a + int(v[3]) - 1) if strand == 1 else (b - int(v[3]) + 1, b - int(v[2]) + 1)
        f = {"id": f"{t['id']}-{len(feats[t['id']]) + 1:05d}", "replicon": rid, "start": lo, "end": hi, "strand": strand,
             "name": str(v[1]), "score": float(v[5]), "phases": set(phases),
             "reported": [rep_row("S3", n, h3, v)], "related": [],
             "derived": {"relative_position_check": "match" if calc == (lo, hi) else f"differs (Start/End give {calc[0]}-{calc[1]})",
                         "inside_rts": a <= lo and hi <= b}}
        stats[t["id"]]["Start/End relative to RTS = genomic position" if calc == (lo, hi) else "relative position differs"] += 1
        r = find_rts(rid, a, b, strand, phases)
        if r:
            f["related"].append({"id": r["id"], "track": rts_track["id"], "relation": "RTS containing the sRNA"})
            r["related"].append({"id": f["id"], "track": t["id"], "relation": f"putative sRNA {f['name']}"})
            stats[t["id"]]["RTS found in S1"] += 1
        else:
            f["derived"]["rts_note"] = f"{v[0]} is not an S1 RTS in that phase"
            stats[t["id"]]["RTS not in S1 (in that phase)"] += 1
        feats[t["id"]].append(f)

    # ---- S4: pORFs ------------------------------------------------------
    t = by_kind["porf"]
    h4, s4 = table("S4")
    porf_fit = Counter()
    shift_fit = Counter()
    for n, v in s4:
        rid, a, b, strand, phases, fixed = parse_id(v[0], f"S4 row {n}")
        m = TILDE.fullmatch(str(v[1]))
        if not m:
            stop(f"S4 row {n}: cannot read pORF position {v[1]!r}")
        p, q = int(m[1]), int(m[2])
        ostrand = 1 if p < q else -1
        lo, hi = min(p, q), max(p, q)
        check_bounds(f"S4 row {n}", rid, lo, hi)
        pep_len = int(v[2])

        def orf_fit(shift):
            l2, h2_ = lo + shift, hi + shift
            if l2 < 1 or h2_ > lengths[rid]:
                return False
            nt = sequences[rid][l2 - 1:h2_]
            nt = nt if ostrand == 1 else revcomp(nt)
            aa = str(Seq(nt[: len(nt) // 3 * 3]).translate(table=11))
            return nt[:3] in START_CODONS and aa.endswith("*") and "*" not in aa[:-1] and len(nt) == 3 * (pep_len + 1)

        for sh in range(-3, 4):
            shift_fit[sh] += orf_fit(sh)
        nt = sequences[rid][lo - 1:hi]
        nt = nt if ostrand == 1 else revcomp(nt)
        aa = str(Seq(nt[: len(nt) // 3 * 3]).translate(table=11))
        fits = orf_fit(0)
        porf_fit[fits] += 1
        d = {"start_codon": nt[:3], "stop_codon": nt[-3:] if aa.endswith("*") else None,
             "length_check": "3 × (peptide + 1)" if len(nt) == 3 * (pep_len + 1) else f"{len(nt)} nt for {pep_len} aa",
             "fits_genome": fits, "peptide": aa[:-1] if aa.endswith("*") else aa,
             "strand_vs_rts": "same" if ostrand == strand else "opposite", "inside_rts": a <= lo and hi <= b}
        if fixed:
            d["id_correction"] = f"RTS id {v[0]!r} read as {fixes[v[0]]!r} (typo in the table)"
        f = {"id": f"{t['id']}-{len(feats[t['id']]) + 1:05d}", "replicon": rid, "start": lo, "end": hi, "strand": ostrand,
             "name": f"pORF {v[1]}", "phases": set(phases), "reported": [rep_row("S4", n, h4, v)], "related": [], "derived": d}
        r = find_rts(rid, a, b, strand, phases)
        if r:
            f["related"].append({"id": r["id"], "track": rts_track["id"], "relation": "RTS containing the pORF"})
            r["related"].append({"id": f["id"], "track": t["id"], "relation": f"putative ORF {v[1]}"})
            stats[t["id"]]["RTS found in S1"] += 1
        else:
            d["rts_note"] = f"{fixes.get(v[0], v[0])} is not an S1 RTS in that phase"
            stats[t["id"]]["RTS not in S1 (in that phase)"] += 1
        stats[t["id"]]["fits genome (start codon, single stop at the end, 3×(aa+1) nt)" if fits else "does not fit exactly"] += 1
        stats[t["id"]][f"start {nt[:3]}"] += 1
        feats[t["id"]].append(f)
    total = sum(porf_fit.values())
    best = max(shift_fit, key=lambda k: shift_fit[k])
    print(f"     seo2012 pORF fit by shift (−3..+3): {dict(sorted(shift_fit.items()))}")
    if total and (porf_fit[True] / total < MIN_PORF_EXACT or best != 0):
        stop(f"pORF positions do not fit the genome: {porf_fit[True]}/{total} exact, best shift {best} ({dict(shift_fit)})")

    # ---- S5: antisense transcripts --------------------------------------
    t = by_kind["antisense"]
    h5, s5 = table("S5")
    anti = {}
    for n, v in s5:
        rid, a, b, strand, phases, _ = parse_id(v[0], f"S5 row {n}")
        srid, sa, sb_, sstrand, sphases, _ = parse_id(v[1], f"S5 row {n} sense")
        key = (rid, strand, a, b, tuple(phases))
        f = anti.get(key)
        if f is None:
            f = anti[key] = {"replicon": rid, "start": a, "end": b, "strand": strand, "name": str(v[0]).strip(),
                             "phases": set(phases), "reported": [], "related": [], "derived": {"pairs": 0}}
        f["reported"].append(rep_row("S5", n, h5, v))
        f["derived"]["pairs"] += 1
        stats[t["id"]]["pairs (rows)"] += 1
        stats[t["id"]]["opposite strands" if strand != sstrand else "same strand (unexpected)"] += 1
        own = find_rts(rid, a, b, strand, phases)
        sense = find_rts(srid, sa, sb_, sstrand, sphases)
        if sense and sense["id"] not in [x["id"] for x in f["related"]]:
            f["related"].append({"id": sense["id"], "track": rts_track["id"], "relation": "sense RTS"})
        if not sense:
            stats[t["id"]]["sense RTS not in S1 (in that phase)"] += 1
        if own and own["id"] not in [x["id"] for x in f["related"]]:
            f["related"].insert(0, {"id": own["id"], "track": rts_track["id"], "relation": "the same RTS in the RTS track"})
            own["related"].append({"id": None, "track": t["id"], "relation": "antisense transcript", "_f": f})
    for i, f in enumerate(anti.values(), 1):
        f["id"] = f"{t['id']}-{i:05d}"
        feats[t["id"]].append(f)
    for r in rts_list:
        for x in r["related"]:
            if "_f" in x:
                x["id"] = x.pop("_f")["id"]
    stats[t["id"]]["antisense RTSs (features)"] = len(anti)

    # ---- S1 gene tags vs current coordinates (old_locus_tag), stop if they do not fit
    for aid, genome in annotations.items():
        old = {}
        for g in genome["features"]:
            for tag in g.get("qualifiers", {}).get("old_locus_tag", []):
                old.setdefault(tag, g)
        c = Counter()
        for f in rts_list:
            for rr in f["reported"]:
                if rr["source"] != "S1" or empty(rr["values"][1]):
                    continue
                for tag in re.split(r"[;\s]+", str(rr["values"][1]).strip()):
                    if not tag:
                        continue
                    g = old.get(tag)
                    if g is None:
                        c["tag not in the annotation"] += 1
                    elif g["replicon"] != f["replicon"]:
                        c["other replicon"] += 1
                    elif g["start"] <= f["end"] and g["end"] >= f["start"]:
                        c["inside or overlapping its RTS"] += 1
                    else:
                        c["outside its RTS"] += 1
        found = c["inside or overlapping its RTS"] + c["outside its RTS"] + c["other replicon"]
        print(f"     seo2012 [{aid}] S1 genes (old_locus_tag) vs RTS: {dict(c)}")
        stats[rts_track["id"]].update({f"[{aid}] S1 gene tags: {k}": v for k, v in c.items()})
        if found and c["inside or overlapping its RTS"] / found < MIN_GENES_INSIDE:
            stop(f"[{aid}] S1 genes do not fit their RTSs: {dict(c)}")

    # ---- derived links to current genes (by coordinates only), per annotation
    idx = {aid: gene_index(g) for aid, g in annotations.items()}
    feats[rts_track["id"]] = rts_list
    out = {}
    for tr in tracks:
        tid = tr["id"]
        fl = feats[tid]
        for f in fl:
            links = {}
            for aid, gi in idx.items():
                ov = overlapping(gi, f["replicon"], f["start"], f["end"])
                same = [g["id"] for g in ov if g["strand"] == f["strand"]]
                opp = [g["id"] for g in ov if g["strand"] == -f["strand"]]
                link = {"same_strand": same, "opposite_strand": opp}
                if tr["kind"] == "porf":
                    cds = [g for g in ov if g["type"] == "CDS" and g["strand"] == f["strand"]]
                    exact = next((g for g in cds if g["start"] == f["start"] and g["end"] == f["end"]), None)
                    stop_ = next((g for g in cds if (g["end"] == f["end"] if f["strand"] == 1 else g["start"] == f["start"])), None)
                    link["current_cds"] = ("identical coordinates", exact["id"]) if exact else ("same stop codon", stop_["id"]) if stop_ else ("none", None)
                    stats[tid][f"[{aid}] pORF vs current CDS: {link['current_cds'][0]}"] += 1
                links[aid] = link
            f["derived"]["links"] = links
            f["phases"] = [p for p in ("exp", "stat") if p in f["phases"]]
            stats[tid][f"replicon {f['replicon']}"] += 1
            stats[tid][f"strand {'+' if f['strand'] == 1 else '-' if f['strand'] == -1 else '.'}"] += 1
            stats[tid]["phase " + "+".join(f["phases"])] += 1
        exp_n = tr.get("expected_features")
        if exp_n is not None and exp_n != len(fl):
            problems[tid].append(f"{len(fl)} features, expected {exp_n}")
        ids = Counter(f["id"] for f in fl)
        if any(v > 1 for v in ids.values()):
            problems[tid].append("duplicate feature ids")
        sources = sorted({r["source"] for f in fl for r in f["reported"]} | {u["source"] for u in unlinked[tid]})
        out[tid] = (track_out(tr, fl, {k: {"file": f"raw/{raw_dir.name}/{files[k]['file']}", "sheet": files[k].get("sheet"),
                                           "label": files[k].get("label"), "header": headers[k]}
                                       for k in sources},
                              stats[tid], unlinked[tid]), problems[tid])
    return out

