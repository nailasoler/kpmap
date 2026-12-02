#!/usr/bin/env python3
"""Validate a KpMap data build against its source GBFF.

Usage:
    python scripts/validate_data.py raw/<accession>/<annotation>.gbff data/<accession>/<annotation_id> [--seed 1]

The .seq files and metadata.json are read from data/<accession>/ (shared by
all annotations of the assembly); a flat layout with them next to
genome.json is still accepted.

Checks:
  1. feature counts per type, GBFF vs JSON (after the documented gene merge);
  2. replicon lengths: GBFF record vs genome.json vs .seq file;
  3. every feature's sequence rebuilt from the .seq file with `parts`
     (reverse-complemented on the - strand) equals Biopython's feature.extract();
     3 random + strand and 3 random - strand CDS are printed as examples;
  4. every CDS translated from the .seq-derived sequence (table 11 / transl_table,
     honouring /transl_except and NCBI rules for partial CDS) equals the GBFF /translation;
  5. every feature lies inside its replicon; ids are unique;
  6. if metadata.json exists: accession, replicon ids/lengths and total length
     agree with genome.json.

Exit code 0 only if every check passes.
"""

import argparse
import json
import random
import re
import sys
from collections import Counter
from pathlib import Path

from Bio import SeqIO
from Bio.Data import CodonTable
from Bio.Seq import Seq
from Bio.SeqFeature import AfterPosition, BeforePosition
from Bio.SeqUtils import seq1

COMPLEMENT = str.maketrans("ACGTRYKMBVDHNSWacgtrykmbvdhnsw", "TGCAYRMKVBHDNSWtgcayrmkvbhdnsw")
GENE_PARTNER_TYPES = {"CDS", "tRNA", "rRNA", "tmRNA", "ncRNA", "misc_RNA"}


def revcomp(seq):
    return seq.translate(COMPLEMENT)[::-1]


TRANSL_EXCEPT = re.compile(r"pos:(complement\()?(\d+)\.\.(\d+)\)?,aa:(\w+)")
SPECIAL_AA = {"Sec": "U", "Pyl": "O", "TERM": "*", "OTHER": "X"}


def partial_ends(location):
    """(5' partial, 3' partial) of a Biopython location, in biological orientation."""
    parts = location.parts

    def fuzzy(pos):
        return isinstance(pos, (BeforePosition, AfterPosition))

    if location.strand == -1:
        return fuzzy(parts[0].end), fuzzy(parts[-1].start)
    return fuzzy(parts[0].start), fuzzy(parts[-1].end)


def translate_cds(nt, parts, strand, table, transl_except=(), partial=False, codon_start=1, partial_5=True):
    """Translate like Biopython cds=True, honouring /transl_except (e.g. selenocysteine).

    Each exception codon is swapped for a neutral sense codon before
    translating, then its residue is set to the annotated amino acid.

    Partial CDS (fuzzy `<`/`>` ends) are translated from /codon_start without
    the complete-gene checks, following NCBI conventions:
    - if the 5' end is complete (partial_5=False), a valid start codon is read as M;
    - an incomplete last codon is padded with N and kept when it still codes
      a single amino acid (e.g. TC + N = Ser);
    - a trailing stop is dropped.
    """
    offset = codon_start - 1 if partial else 0
    positions = []  # genomic position of every base of nt, in biological order
    for start, end in parts:
        positions.extend(range(start, end + 1) if strand == 1 else range(end, start - 1, -1))
    fixes = {}
    for text in transl_except:
        m = TRANSL_EXCEPT.search(text)
        if not m:
            raise ValueError(f"unsupported transl_except {text!r}")
        first_base = int(m.group(3)) if strand == -1 else int(m.group(2))
        fixes[(positions.index(first_base) - offset) // 3] = SPECIAL_AA.get(m.group(4)) or seq1(m.group(4))

    body = nt[offset:]
    codons = [body[i : i + 3] for i in range(0, len(body), 3)]
    for i in fixes:
        codons[i] = "TGG"
    if partial:
        incomplete = bool(codons) and len(codons[-1]) < 3
        if incomplete:
            codons[-1] = codons[-1].ljust(3, "N")
        protein = list(str(Seq("".join(codons)).translate(table=table)))
        if incomplete and protein and protein[-1] == "X":
            protein.pop()
        if protein and protein[-1] == "*":
            protein.pop()
        start_codons = CodonTable.unambiguous_dna_by_id[table].start_codons
        if not partial_5 and codons and codons[0] in start_codons and 0 not in fixes:
            protein[0] = "M"
    else:
        protein = list(str(Seq("".join(codons)).translate(table=table, cds=True)))
    for i, aa in fixes.items():
        if i < len(protein):
            protein[i] = aa
    return "".join(protein)


def seq_from_parts(replicon_seq, parts, strand):
    """Mirror of the browser logic: concatenate 1-based inclusive parts, revcomp on - strand."""
    pieces = []
    for start, end in parts:
        piece = replicon_seq[start - 1 : end]
        pieces.append(revcomp(piece) if strand == -1 else piece)
    return "".join(pieces)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("gbff", type=Path)
    parser.add_argument("data_dir", type=Path)
    parser.add_argument("--seed", type=int, default=1)
    args = parser.parse_args(argv)

    genome = json.loads((args.data_dir / "genome.json").read_text(encoding="utf-8"))

    def shared(name):
        """File of the assembly: next to genome.json (flat layout) or in data/<accession>/."""
        local = args.data_dir / name
        return local if local.exists() else args.data_dir.parent / name

    records = {r.id: r for r in SeqIO.parse(str(args.gbff), "genbank")}
    failures = []

    def check(ok, message):
        print(f"  [{'PASS' if ok else 'FAIL'}] {message}")
        if not ok:
            failures.append(message)

    # 1. Feature counts --------------------------------------------------------
    print("1. Feature counts per type (GBFF -> JSON)")
    gbff_counts, merged = Counter(), 0
    for record in records.values():
        partner_tags = {
            f.qualifiers["locus_tag"][0]
            for f in record.features
            if f.type in GENE_PARTNER_TYPES and "locus_tag" in f.qualifiers
        }
        for f in record.features:
            if f.type == "source":
                continue
            gbff_counts[f.type] += 1
            if f.type == "gene" and f.qualifiers.get("locus_tag", [None])[0] in partner_tags:
                merged += 1
    json_counts = Counter(f["type"] for f in genome["features"])
    for ftype in sorted(set(gbff_counts) | set(json_counts)):
        expected = gbff_counts[ftype] - (merged if ftype == "gene" else 0)
        note = f" ({gbff_counts[ftype]} in GBFF, {merged} merged into CDS/RNA)" if ftype == "gene" else ""
        check(json_counts[ftype] == expected, f"{ftype:<13} GBFF {expected:>5}  JSON {json_counts[ftype]:>5}{note}")

    # 2. Replicon lengths -------------------------------------------------------
    print("2. Replicon lengths (GBFF / JSON / .seq)")
    seqs = {}
    check(len(genome["replicons"]) == len(records), f"{len(records)} records, {len(genome['replicons'])} replicons")
    for rep in genome["replicons"]:
        seq = shared(rep["seq_file"]).read_text(encoding="ascii")
        seqs[rep["id"]] = seq
        gb_len = len(records[rep["id"]].seq) if rep["id"] in records else None
        same_seq = rep["id"] in records and seq == str(records[rep["id"]].seq).upper()
        check(
            gb_len == rep["length"] == len(seq) and same_seq,
            f"{rep['id']:<12} {rep['name']:<11} {gb_len} / {rep['length']} / {len(seq)}"
            + ("" if same_seq else "  (sequence differs from GBFF)"),
        )
        other = Counter(c for c in seq if c not in "ACGT")
        if other:
            print(f"         note: non-ACGT bases in {rep['id']}: {dict(other)}")

    # 3. Sequences from parts ---------------------------------------------------
    print("3. Sequences rebuilt from .seq + parts vs Biopython feature.extract()")
    by_key = {}
    for record in records.values():
        for f in record.features:
            if f.type in ("source", "gene"):
                continue
            key = (record.id, f.type, int(f.location.start) + 1, int(f.location.end), f.location.strand)
            by_key.setdefault(key, f)
    bad_seq, compared = [], 0
    for feat in genome["features"]:
        key = (feat["replicon"], feat["type"], feat["start"], feat["end"], feat["strand"])
        gb_feat = by_key.get(key)
        if gb_feat is None:
            if feat["type"] != "gene":
                bad_seq.append(f"{feat['id']}: no GBFF feature with the same coordinates")
            continue
        ours = seq_from_parts(seqs[feat["replicon"]], feat["parts"], feat["strand"])
        theirs = str(gb_feat.extract(records[feat["replicon"]].seq)).upper()
        compared += 1
        if ours != theirs:
            bad_seq.append(feat["id"])
    check(not bad_seq, f"{compared} features compared, {len(bad_seq)} mismatches" + (f": {bad_seq[:10]}" if bad_seq else ""))

    rng = random.Random(args.seed)
    cds = [f for f in genome["features"] if f["type"] == "CDS"]
    for strand in (1, -1):
        for feat in rng.sample([f for f in cds if f["strand"] == strand], 3):
            nt = seq_from_parts(seqs[feat["replicon"]], feat["parts"], feat["strand"])
            sign = "+" if strand == 1 else "-"
            print(
                f"         example {sign} {feat['id']:<12} {feat['replicon']}:{feat['start']}-{feat['end']}"
                f"  {len(nt)} bp  {nt[:12]}...{nt[-9:]}  ({feat['product']})"
            )

    # 4. Translations -----------------------------------------------------------
    print("4. Translations from .seq vs GBFF /translation")
    bad_tr, computed_notes, compared, with_except = [], 0, 0, 0
    for feat in cds:
        if feat.get("translation_note") == "computed":
            computed_notes += 1
        if feat["pseudo"] or not feat.get("translation"):
            continue
        table = int(feat["qualifiers"].get("transl_table", ["11"])[0])
        nt = seq_from_parts(seqs[feat["replicon"]], feat["parts"], feat["strand"])
        exceptions = feat["qualifiers"].get("transl_except", [])
        with_except += bool(exceptions)
        try:
            gb_feat = by_key.get((feat["replicon"], feat["type"], feat["start"], feat["end"], feat["strand"]))
            protein = translate_cds(
                nt, feat["parts"], feat["strand"], table, exceptions,
                partial=feat.get("partial", False),
                codon_start=int(feat["qualifiers"].get("codon_start", ["1"])[0]),
                partial_5=partial_ends(gb_feat.location)[0] if gb_feat is not None else True,
            )
        except Exception as exc:  # noqa: BLE001
            protein = f"<error: {exc}>"
        compared += 1
        if protein != feat["translation"]:
            bad_tr.append(feat["id"])
    check(not bad_tr, f"{compared} CDS compared, {len(bad_tr)} mismatches" + (f": {bad_tr[:10]}" if bad_tr else ""))
    print(f"         CDS with computed translation (no /translation in GBFF): {computed_notes}")
    print(
        f"         CDS with /transl_except applied: {with_except}; multi-part CDS: {sum(len(f['parts']) > 1 for f in cds)}; "
        f"partial CDS (NCBI partial rules): {sum(bool(f.get('partial')) for f in cds)}"
    )

    # 5. Bounds and ids ---------------------------------------------------------
    print("5. Bounds and ids")
    lengths = {r["id"]: r["length"] for r in genome["replicons"]}
    out_of_bounds = [
        f["id"]
        for f in genome["features"]
        if not (1 <= f["start"] <= f["end"] <= lengths[f["replicon"]])
        or any(not (1 <= s <= e <= lengths[f["replicon"]]) for s, e in f["parts"])
    ]
    check(not out_of_bounds, f"features outside their replicon: {len(out_of_bounds)}" + (f" {out_of_bounds[:10]}" if out_of_bounds else ""))
    dup = [i for i, n in Counter(f["id"] for f in genome["features"]).items() if n > 1]
    check(not dup, f"duplicate feature ids: {len(dup)}" + (f" {dup[:10]}" if dup else ""))

    # 6. metadata.json (optional) ----------------------------------------------
    meta_path = shared("metadata.json")
    if meta_path.exists():
        print("6. metadata.json vs genome.json")
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        assembly = genome.get("assembly", genome["id"])
        check(meta.get("accession") == assembly, f"accession {meta.get('accession')} == genome assembly {assembly}")
        meta_reps = {r.get("id"): r.get("length") for r in meta.get("replicons", [])}
        check(meta_reps == lengths, f"replicon ids and lengths match ({len(meta_reps)} in metadata)")
        total = meta.get("stats", {}).get("total_length")
        check(total == sum(lengths.values()), f"total length {total} == sum of replicons {sum(lengths.values())}")
        if genome.get("annotation_id"):
            entry = next((a for a in meta.get("annotations", []) if a.get("id") == genome["annotation_id"]), None)
            check(entry is not None, f"metadata lists annotation {genome['annotation_id']}")
            if entry is not None:
                same = entry.get("counts") == genome.get("annotation", {}).get("counts")
                check(same, "metadata annotation counts match genome.json")

    print()
    if failures:
        print(f"VALIDATION FAILED: {len(failures)} check(s)")
        return 1
    print("VALIDATION PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
