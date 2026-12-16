#!/usr/bin/env python3
"""Build extra tracks (TSS, regions) for one assembly from raw/<accession>/tracks.json.

Usage (normally called by scripts/build_genome.py):
    python scripts/build_tracks.py GCF_000016305.1 [--raw raw] [--out data]

raw/<accession>/tracks.json describes each study and each track (see
notes/PROJECT.md, section 6, "Tracks"). Track types:
  - "tss":    one position + strand per row (columns: replicon, position, strand;
              optional score, name, sequence for a sequence check, region
              relative to the TSS, reported_gene columns);
  - "region": an interval per row (columns: replicon, start, end; optional
              strand, score, name);
  - "interval" with "reader": built by a study reader (scripts/track_<reader>.py)
              that may join several tables (e.g. seo2012: RTSs, binding sites,
              sRNAs, pORFs, antisense transcripts); every source row is kept
              under "reported" as {source, row, values}.
Input formats: "xlsx" (sheet, header_row) and "csv"/"tsv" (header_row).

Output: data/<accession>/tracks/<track_id>.json with every original column
kept as reported ("reported") and everything the build adds under "derived".
Raw files are never modified. The build stops if a replicon cannot be
mapped, a coordinate is outside its replicon, or (with a sequence check)
any row's sequence differs from the genome.
"""

import argparse
import csv
import json
import sys
from collections import Counter
from pathlib import Path

GENE_LIKE = {"CDS", "tRNA", "rRNA", "tmRNA", "ncRNA", "misc_RNA", "gene"}
PRIMARY_WINDOW = 300  # bp upstream of a gene start (Sharma et al. 2010 convention)
ANTISENSE_WINDOW = 100  # bp around a gene on the opposite strand
COMPLEMENT = str.maketrans("ACGTRYKMBVDHNSW", "TGCAYRMKVBHDNSW")


def revcomp(seq):
    return seq.translate(COMPLEMENT)[::-1]


def read_rows(raw_dir, track):
    """Header and data rows (lists of cell values) of a track's source table."""
    path = raw_dir / track["file"]
    header_row = int(track.get("header_row", 1))
    fmt = track.get("format") or path.suffix.lstrip(".").lower()
    if fmt == "xlsx":
        import openpyxl

        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
        rows = [list(r) for r in wb[track["sheet"]].iter_rows(values_only=True)]
    elif fmt in ("csv", "tsv"):
        with open(path, newline="", encoding="utf-8") as fh:
            rows = list(csv.reader(fh, delimiter="\t" if fmt == "tsv" else ","))
    else:
        raise SystemExit(f"STOP: {path}: unsupported format {fmt!r}")
    header = [str(c).strip() if c is not None else "" for c in rows[header_row - 1]]
    data = [r for r in rows[header_row:] if any(c not in (None, "") for c in r)]
    return header, data


def _clean(text):
    return " ".join(str(text).split())


def read_sheet(path, sheet=None, header_rows=1):
    """Header and data rows of one worksheet, with Excel row numbers.

    Header names join the header rows of each column (merged cells count for
    every column they span), e.g. "exponential phase: start"; whitespace and
    line breaks inside a cell become single spaces; a column without a name
    but with data is called "(column G)". Returns (header, [(row_number, values)]).
    Blank rows are skipped; row numbers are those shown in Excel.
    """
    import openpyxl
    from openpyxl.utils import get_column_letter

    wb = openpyxl.load_workbook(path, data_only=True)
    ws = wb[sheet] if sheet else wb.worksheets[0]
    merged = {}
    for rng in ws.merged_cells.ranges:
        top = ws.cell(rng.min_row, rng.min_col).value
        for r in range(rng.min_row, rng.max_row + 1):
            for c in range(rng.min_col, rng.max_col + 1):
                merged[(r, c)] = top
    rows = [list(r) for r in ws.iter_rows(values_only=True)]
    data = [(i + 1, r) for i, r in enumerate(rows) if i >= header_rows and any(v not in (None, "") for v in r)]
    ncol = max([len(r) for _, r in data] + [0])
    while ncol and all(len(r) < ncol or r[ncol - 1] in (None, "") for _, r in data) and not any(
        (merged.get((h, ncol)) or ws.cell(h, ncol).value) for h in range(1, header_rows + 1)
    ):
        ncol -= 1
    header = []
    for c in range(1, ncol + 1):
        parts = []
        for r in range(1, header_rows + 1):
            v = merged.get((r, c), ws.cell(r, c).value)
            if v not in (None, "") and (not parts or parts[-1] != _clean(v)):
                parts.append(_clean(v))
        header.append(": ".join(parts) or f"(column {get_column_letter(c)})")
    data = [(n, (list(r) + [None] * ncol)[:ncol]) for n, r in data]
    return header, data


def index_genes(genome):
    """Gene-like features per (replicon, strand), sorted by 5' end."""
    out = {}
    for f in genome["features"]:
        if f["type"] in GENE_LIKE:
            out.setdefault(f["replicon"], []).append(f)
    return out


def five_prime(f):
    return f["start"] if f["strand"] == 1 else f["end"]


def gene_ref(f):
    return {"id": f["id"], "locus_tag": f.get("locus_tag"), "gene": f.get("gene"), "product": f.get("product"),
            "start": f["start"], "end": f["end"], "strand": f["strand"], "type": f["type"]}


def classify_tss(rep_genes, pos, strand):
    """TSS classes relative to an annotation (Sharma et al. 2010 style).

    primary: same strand, a gene 5' end 0..PRIMARY_WINDOW bp downstream (nearest wins);
    internal: inside a gene on the same strand;
    antisense: inside, or within ANTISENSE_WINDOW bp of, a gene on the opposite strand;
    orphan: none of these.
    """
    primary, internal, antisense = None, [], []
    for f in rep_genes:
        if f["strand"] == strand:
            d = (five_prime(f) - pos) * strand  # distance from TSS to the gene start, downstream > 0
            if 0 <= d <= PRIMARY_WINDOW and (primary is None or d < primary[1]):
                primary = (f, d)
            if f["start"] <= pos <= f["end"] and five_prime(f) != pos:
                internal.append(f)
        elif f["start"] - ANTISENSE_WINDOW <= pos <= f["end"] + ANTISENSE_WINDOW:
            antisense.append(f)
    classes = [c for c, ok in (("primary", primary), ("internal", internal), ("antisense", antisense)) if ok] or ["orphan"]
    link = {"classes": classes, "class": classes[0]}
    if primary:
        link["gene"] = gene_ref(primary[0])
        link["utr_length"] = primary[1]
    elif internal:
        link["gene"] = gene_ref(internal[0])
    if internal:
        link["internal_to"] = [f["id"] for f in internal]
    if antisense:
        link["antisense_to"] = [f["id"] for f in antisense]
    return link


def build_track(track, study, raw_dir, sequences, replicon_ids, annotations):
    header, data = read_rows(raw_dir, track)
    cols = track["columns"]
    missing = [c for c in cols.values() if c not in header]
    if missing:
        raise SystemExit(f"STOP: {track['id']}: columns {missing} not in header {header}")
    at = {name: header.index(col) for name, col in cols.items()}
    strand_values = track.get("strand_values", {"+": 1, "-": -1, "1": 1, "-1": -1})
    rmap = track.get("replicon_map", {})
    base = 0 if track.get("coordinates") == "0-based" else 1
    check = track.get("sequence_check")
    region = track.get("region")
    rg = track.get("reported_gene")
    ttype = track["type"]
    if ttype not in ("tss", "region"):
        raise SystemExit(f"STOP: {track['id']}: unsupported track type {ttype!r}")

    genes_by_ann = {aid: index_genes(g) for aid, g in annotations.items()}
    features, problems = [], []
    stats = Counter()
    for n, row in enumerate(data, 1):
        row = list(row) + [None] * (len(header) - len(row))
        reported = {h: row[i] for i, h in enumerate(header) if h}
        src_rep = str(row[at["replicon"]]).strip()
        rid = rmap.get(src_rep) or (src_rep if src_rep in replicon_ids else None)
        if rid is None or rid not in replicon_ids:
            raise SystemExit(f"STOP: {track['id']} row {n}: replicon {src_rep!r} is not mapped to the assembly")
        length = len(sequences[rid])
        strand = strand_values.get(str(row[at["strand"]]).strip()) if "strand" in at else 0
        if "strand" in at and strand is None:
            raise SystemExit(f"STOP: {track['id']} row {n}: strand {row[at['strand']]!r} unknown")
        feat = {"id": f"{track['id']}-{n:05d}", "replicon": rid, "strand": strand}
        if ttype == "tss":
            pos = int(row[at["position"]]) + (1 - base)
            feat.update(position=pos, start=pos, end=pos)
        else:
            start = int(row[at["start"]]) + (1 - base)
            end = int(row[at["end"]])
            feat.update(start=min(start, end), end=max(start, end))
        if not (1 <= feat["start"] <= feat["end"] <= length):
            raise SystemExit(f"STOP: {track['id']} row {n}: {feat['start']}-{feat['end']} outside {rid} (1-{length})")
        if "score" in at and row[at["score"]] not in (None, ""):
            feat["score"] = float(row[at["score"]])
        if "name" in at and row[at["name"]] not in (None, ""):
            feat["name"] = str(row[at["name"]])
        derived = {}

        if ttype == "tss":
            seq = sequences[rid]
            pos = feat["position"]
            if region:
                lo, hi = sorted((pos + strand * region["from"], pos + strand * region["to"]))
                derived["region"] = [max(1, lo), min(length, hi)]
            plus1 = seq[pos - 1] if strand == 1 else revcomp(seq[pos - 1])
            derived["plus1_base"] = plus1
            stats[f"+1 {plus1}"] += 1
            if check and "sequence" in at:
                expected = str(row[at["sequence"]] or "").strip().upper()
                lo, hi = sorted((pos + strand * check["from"], pos + strand * check["to"]))
                genome_seq = seq[lo - 1 : hi] if strand == 1 else revcomp(seq[lo - 1 : hi])
                ok = genome_seq == expected
                derived["sequence_check"] = "match" if ok else "mismatch"
                stats["sequence match" if ok else "sequence mismatch"] += 1
                if not ok:
                    problems.append(f"row {n} {src_rep}:{pos}({'+' if strand == 1 else '-'}): table {expected} genome {genome_seq}")
            if rg:
                gs, ge, utr = (row[header.index(rg[k])] if rg.get(k) in header else None for k in ("start", "end", "utr"))
                if None not in (gs, ge, utr):
                    computed = (int(gs) - pos) if strand == 1 else (pos - int(ge))
                    rule = "start−TSS (+) / TSS−end (−)"
                    if computed == int(utr):
                        derived["reported_utr_rule"] = "matches " + rule
                        stats["reported UTR matches rule"] += 1
                    elif computed == -int(utr):
                        derived["reported_utr_rule"] = "absolute value: TSS inside the reported gene region"
                        stats["reported UTR is absolute value (TSS inside reported gene)"] += 1
                    else:
                        derived["reported_utr_rule"] = f"differs (rule gives {computed})"
                        stats["reported UTR differs from rule"] += 1
                    derived["leaderless_reported"] = int(utr) == 0
                    if int(utr) == 0:
                        stats["leaderless (reported UTR 0)"] += 1
            links = {}
            for aid, genes in genes_by_ann.items():
                link = classify_tss(genes.get(rid, []), pos, strand)
                if rg and rg.get("start") in header:
                    gs, ge = row[header.index(rg["start"])], row[header.index(rg["end"])]
                    same = [f for f in genes.get(rid, []) if f["strand"] == strand]
                    tests = [
                        ("identical coordinates", lambda f: f["start"] == gs and f["end"] == ge),
                        ("same stop, different start", lambda f: (f["end"] == ge) if strand == 1 else (f["start"] == gs)),
                        ("same start, different stop", lambda f: (f["start"] == gs) if strand == 1 else (f["end"] == ge)),
                    ]
                    link["reported_gene_vs_annotation"] = "no current gene with these coordinates"
                    for verdict, test in tests:
                        match = next((f for f in same if test(f)), None)
                        if match:
                            link["reported_gene_vs_annotation"] = verdict
                            # The current gene that shares those coordinates (by coordinates only).
                            link["reported_gene_match"] = gene_ref(match)
                            break
                    stats[f"[{aid}] reported gene: {link['reported_gene_vs_annotation']}"] += 1
                if link.get("utr_length") is not None:
                    link["leaderless"] = link["utr_length"] == 0
                links[aid] = link
                stats[f"[{aid}] class {link['class']}"] += 1
            derived["links"] = links
        feat["derived"] = derived
        feat["reported"] = reported
        features.append(feat)
        stats[f"replicon {rid}"] += 1
        stats[f"strand {'+' if strand == 1 else '-' if strand == -1 else '.'}"] += 1

    expected_rows = track.get("expected_rows")
    if expected_rows is not None and expected_rows != len(features):
        problems.append(f"{len(features)} rows, expected {expected_rows}")
    dup = Counter((f["replicon"], f["start"], f["end"], f["strand"]) for f in features)
    stats["exact duplicate positions"] = sum(v - 1 for v in dup.values() if v > 1)

    out = {
        "id": track["id"],
        "label": track["label"],
        "type": ttype,
        "study": study_block(study),
        "source_file": f"raw/{raw_dir.name}/{track['file']}",
        "sheet": track.get("sheet"),
        "header": header,
        "score_label": track.get("score_label"),
        "region": region,
        "columns": cols,
        "default_on": bool(track.get("default_on")),
        "annotations": sorted(annotations),
        "reported_gene": track.get("reported_gene"),
        "derived_rules": {
            "classes": f"primary: same strand, gene 5' end 0–{PRIMARY_WINDOW} bp downstream (nearest); internal: inside a same-strand gene; "
                       f"antisense: inside or within {ANTISENSE_WINDOW} bp of an opposite-strand gene; orphan: none. Linked by coordinates only.",
            "utr_length": "distance from the TSS to the linked gene's 5' end (0 = leaderless)",
            "reported_utr_rule": "reported 5' UTR vs gene start − TSS (+) / TSS − gene end (−), using the reported gene coordinates",
            "reported_gene_vs_annotation": "the reported gene's start/end compared with current genes on the same strand and replicon "
                                           "(identical, same stop, same start, or none); reported_gene_match is that current gene",
        },
        "counts": dict(sorted(stats.items())),
        "count": len(features),
        "features": features,
    }
    return out, problems


# Study keys that configure the build (file list, replicon names, display
# labels for the tracks panel); they are not copied into the track files.
STUDY_CONFIG_KEYS = {"display", "files", "replicon_map", "id_corrections"}


def study_block(study):
    return {k: v for k, v in study.items() if k not in STUDY_CONFIG_KEYS}


PHASE_LABELS = {"exp": "exponential phase", "stat": "stationary phase"}


def interval_track_out(track, study, annotations):
    """Returns a function (track, features, sources, stats, unlinked) -> track dict (interval type)."""

    def out(tr, features, sources, stats, unlinked):
        ordered = []
        for f in features:
            g = {k: f[k] for k in ("id", "replicon", "start", "end", "strand", "name") if k in f}
            if f.get("score") is not None:
                g["score"] = f["score"]
            g["phases"] = f["phases"]
            g["related"] = f["related"]
            g["derived"] = f["derived"]
            g["reported"] = f["reported"]
            ordered.append(g)
        return {
            "id": tr["id"],
            "label": tr["label"],
            "type": "interval",
            "kind": tr["kind"],
            "study": study_block(study),
            "sources": sources,
            "phases": PHASE_LABELS,
            "score_label": tr.get("score_label"),
            "stranded": True,
            "default_on": bool(tr.get("default_on")),
            "annotations": sorted(annotations),
            "derived_rules": tr.get("derived_rules", {}) | {
                "links": "current genes overlapping the interval on the same / the opposite strand, by coordinates only",
                "related": "features of the same study that the tables connect (e.g. a binding site and its RTS)",
            },
            "counts": dict(sorted(stats.items())),
            "unlinked_rows": unlinked,
            "count": len(ordered),
            "features": ordered,
        }

    return out


def summary(accession, built, study):
    disp = study.get("display", {})
    s = {
        "id": built["id"], "label": built["label"], "type": built["type"], "count": built["count"],
        "study": study["id"], "short": study.get("short"), "doi": study.get("doi"),
        "default_on": built["default_on"], "path": f"{accession}/tracks/{built['id']}.json",
    }
    if built.get("kind"):
        s["kind"] = built["kind"]
    if disp:
        s["study_label"] = disp.get("label")
        s["study_citation"] = disp.get("citation")
    return s


def build(accession, raw_dir, out_dir, sequences, annotations, write=True):
    """Build every track of an assembly. Returns (summaries, problems)."""
    cfg_path = raw_dir / "tracks.json"
    if not cfg_path.exists():
        return [], []
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    studies = {s["id"]: s for s in cfg.get("studies", [])}
    built_all = {}
    for track in cfg.get("tracks", []):
        if track["study"] not in studies:
            raise SystemExit(f"STOP: track {track['id']}: unknown study {track['study']!r}")
    # Study readers (several related interval tracks built together).
    readers = {}
    for track in cfg.get("tracks", []):
        if track.get("reader"):
            readers.setdefault((track["reader"], track["study"]), []).append(track)
    for (reader, sid), tracks in readers.items():
        if reader == "seo2012":
            import track_seo2012

            study = studies[sid]
            built_all.update(track_seo2012.build_study(study, tracks, raw_dir, sequences, annotations,
                                                       interval_track_out(None, study, annotations)))
        elif reader == "chipexo2025":
            import track_chipexo2025

            study = studies[sid]
            built_all.update(track_chipexo2025.build_study(study, tracks, raw_dir, sequences, annotations,
                                                           interval_track_out(None, study, annotations)))
        else:
            raise SystemExit(f"STOP: unknown track reader {reader!r}")
    summaries, all_problems = [], []
    for track in cfg.get("tracks", []):
        study = studies[track["study"]]
        if track.get("reader"):
            built, problems = built_all[track["id"]]
        else:
            built, problems = build_track(track, study, raw_dir, sequences, set(sequences), annotations)
        all_problems += [f"{track['id']}: {p}" for p in problems]
        print(f"   track {track['id']}: {built['count']} features; " + "; ".join(f"{k} {v}" for k, v in built["counts"].items()))
        for p in problems[:10]:
            print(f"     PROBLEM {p}")
        if write and not problems:
            path = out_dir / accession / "tracks" / f"{track['id']}.json"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(built, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        summaries.append(summary(accession, built, study))
    return summaries, all_problems


def main(argv=None):
    import gbff_to_json  # noqa: F401  (same folder)
    from Bio import SeqIO

    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("accession")
    parser.add_argument("--raw", type=Path, default=Path("raw"))
    parser.add_argument("--out", type=Path, default=Path("data"))
    args = parser.parse_args(argv)
    raw_dir = args.raw / args.accession
    build_cfg = json.loads((raw_dir / "build.json").read_text(encoding="utf-8"))
    gbff = raw_dir / build_cfg["annotations"][0]["file"]
    sequences = {r.id: str(r.seq).upper() for r in SeqIO.parse(str(gbff), "genbank")}
    annotations = {
        a["id"]: json.loads((args.out / args.accession / a["id"] / "genome.json").read_text(encoding="utf-8"))
        for a in build_cfg["annotations"]
    }
    _, problems = build(args.accession, raw_dir, args.out, sequences, annotations)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    sys.exit(main())
