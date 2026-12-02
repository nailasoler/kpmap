#!/usr/bin/env python3
"""Convert a GenBank flat file (GBFF) into KpMap data files.

Usage:
    python scripts/gbff_to_json.py raw/<accession>/<annotation>.gbff --annotation-id <id> [--id <accession>]
        [--reference raw/<accession>/genomic.gbff] [--annotation-info <json>] [--out data] [--pretty]

Normally called through scripts/build_genome.py, which reads raw/<accession>/build.json,
checks that all annotations share identical sequences and adds cross-references.

Writes:
    data/<accession>/<id>/genome.json   one annotation: replicons and features
    data/<accession>/<replicon_id>.seq  plain uppercase sequence (shared by all annotations)

If --id is omitted, the name of the GBFF's parent folder is used
(raw/<accession>/genomic.gbff -> <accession>).

--reference: for derived annotations (e.g. a PGAP reannotation) whose records
lost replicon details. Replicon name, type, topology, description, organism
and strain are taken from the reference GBFF (the untouched NCBI original);
features come from the input. The build stops if any sequence differs.

--annotation-info: JSON object with annotation provenance (label, tool,
version, date, based_on, ...) stored as genome.json "annotation", next to
counts computed from the build.

Conventions (see notes/PROJECT.md, section 6):
- coordinates are 1-based inclusive; strand is 1 or -1;
- `parts` lists every interval in biological order;
- `source` features are skipped; a `gene` feature is merged into the CDS/RNA
  feature with the same locus_tag (CDS/RNA wins on conflicting qualifiers);
- qualifiers are kept as lists exactly as in the file, except `translation`,
  which is stored once, at the top level.
"""

import argparse
import json
import sys
from pathlib import Path

from Bio import SeqIO
from Bio.SeqFeature import AfterPosition, BeforePosition

# Feature types a `gene` feature may be merged into.
GENE_PARTNER_TYPES = {"CDS", "tRNA", "rRNA", "tmRNA", "ncRNA", "misc_RNA"}

# Qualifiers copied to the top level of each feature (first value).
TOP_LEVEL = ("locus_tag", "gene", "product")


def first(qualifiers, key):
    values = qualifiers.get(key)
    return values[0] if values else None


def replicon_info(record):
    # Note: derived GBFFs may lack /plasmid and say "chromosome" for every
    # record; pass --reference so these come from the original instead.
    """Return (name, type, source qualifiers) for a GenBank record."""
    source = next((f for f in record.features if f.type == "source"), None)
    quals = source.qualifiers if source is not None else {}
    plasmid = first(quals, "plasmid")
    if plasmid or "plasmid" in record.description.lower():
        return plasmid or record.id, "plasmid", quals
    return "chromosome", "chromosome", quals


def is_fuzzy(location):
    for part in location.parts:
        if isinstance(part.start, (BeforePosition, AfterPosition)) or isinstance(
            part.end, (BeforePosition, AfterPosition)
        ):
            return True
    return False


def location_fields(location, replicon_length, circular):
    """Convert a Biopython location to KpMap start/end/strand/parts (1-based)."""
    parts = [[int(p.start) + 1, int(p.end)] for p in location.parts]
    strand = location.strand if location.strand in (1, -1) else 1
    starts = [p[0] for p in parts]
    ends = [p[1] for p in parts]
    fields = {"start": min(starts), "end": max(ends), "strand": strand, "parts": parts}

    # Origin-spanning feature on a circular replicon: parts touch both ends
    # of the sequence. start/end then summarize the bounding span only;
    # `parts` stays exact and must be used for drawing and sequences.
    if circular and len(parts) > 1 and min(starts) == 1 and max(ends) == replicon_length:
        fields["wraps_origin"] = True
    return fields


def compute_translation(feature, record):
    """Translate a CDS with table 11 (or its /transl_table). Returns (protein, note)."""
    table = int(first(feature.qualifiers, "transl_table") or 11)
    nt = feature.extract(record.seq)
    try:
        return str(nt.translate(table=table, cds=True)), None
    except Exception:  # noqa: BLE001 - Biopython raises TranslationError and others
        return str(nt.translate(table=table, to_stop=True)), "computed"


def build_feature(feature, record, replicon_id, circular):
    quals = {k: list(v) for k, v in feature.qualifiers.items()}
    translation = quals.pop("translation", None)

    entry = {"id": None, "replicon": replicon_id, "type": feature.type}
    entry.update(location_fields(feature.location, len(record.seq), circular))
    for key in TOP_LEVEL:
        entry[key] = first(quals, key)
    entry["pseudo"] = "pseudo" in quals or "pseudogene" in quals
    if is_fuzzy(feature.location):
        entry["partial"] = True
    entry["qualifiers"] = quals

    if feature.type == "CDS":
        if translation:
            entry["translation"] = translation[0]
        elif not entry["pseudo"]:
            protein, note = compute_translation(feature, record)
            entry["translation"] = protein
            entry["translation_note"] = note or "computed"
        else:
            entry["translation"] = None
    return entry


GENE_LIKE = GENE_PARTNER_TYPES | {"gene"}
RNA_TYPES = GENE_PARTNER_TYPES - {"CDS"}


def summarize(features):
    """Counts shown in the info box (computed from the build, not the NCBI report)."""
    by_type = {}
    for f in features:
        by_type[f["type"]] = by_type.get(f["type"], 0) + 1
    genes = [f for f in features if f["type"] in GENE_LIKE]
    return {
        "features_total": len(features),
        "features_by_type": dict(sorted(by_type.items())),
        "genes_total": len(genes),
        "genes_protein_coding": sum(1 for f in genes if f["type"] == "CDS" and not f["pseudo"]),
        "genes_rna": sum(1 for f in genes if f["type"] in RNA_TYPES and not f["pseudo"]),
        "pseudogenes": sum(1 for f in genes if f["pseudo"]),
        "features_with_gene_symbol": sum(1 for f in features if f.get("gene")),
        "genes_with_gene_symbol": sum(1 for f in genes if f.get("gene")),
    }


def merge_gene(target, gene):
    """Union of qualifiers; values already on the CDS/RNA win."""
    for key, values in gene["qualifiers"].items():
        target["qualifiers"].setdefault(key, values)
    for key in TOP_LEVEL:
        if target.get(key) is None and gene.get(key) is not None:
            target[key] = gene[key]
    target["pseudo"] = target["pseudo"] or gene["pseudo"]


def load_reference(path):
    """Replicon details from the reference GBFF, keyed by record id (sequences kept for checking)."""
    reference = {}
    for record in SeqIO.parse(str(path), "genbank"):
        name, rtype, src = replicon_info(record)
        reference[record.id] = {
            "name": name,
            "type": rtype,
            "topology": record.annotations.get("topology", "linear"),
            "description": record.description,
            "organism": first(src, "organism"),
            "strain": first(src, "strain"),
            "seq": str(record.seq).upper(),
        }
    return reference


def relpath(path):
    try:
        return path.resolve().relative_to(Path.cwd()).as_posix()
    except ValueError:
        return path.as_posix()


def report_replicon(row, record, src):
    """Name and type for a record the NCBI sequence report does not place on a molecule.

    Draft assemblies list every scaffold as role "unplaced-scaffold" (and
    chrName "chromosome", which is only the assigned location). Such records
    are named by the report's sequenceName (the submitter's name, also in the
    GBFF as /submitter_seqid) and get type "scaffold".
    """
    name = row.get("sequenceName") or first(src, "submitter_seqid") or record.id
    return name, "scaffold"


def convert(gbff, accession, annotation_id=None, reference_path=None, annotation_info=None, sequences=None,
            replicon_report=None):
    """Parse a GBFF into a genome dict (nothing is written).

    `sequences`, if given, maps record id -> uppercase sequence that every
    record must equal (the shared sequences of the assembly).
    `replicon_report` maps record id -> NCBI sequence_report.jsonl row; it is
    used only for records whose role is not "assembled-molecule" (see
    report_replicon); assembled molecules keep the GBFF/reference names.
    Returns (genome, stats, record_sequences).
    """
    reference = load_reference(reference_path) if reference_path else None

    replicons, features, record_sequences = [], [], {}
    organism = strain = None
    stats = {"merged_genes": 0, "unpaired_genes": 0}

    for record in SeqIO.parse(str(gbff), "genbank"):
        seq = str(record.seq).upper()
        record_sequences[record.id] = seq
        if sequences is not None and sequences.get(record.id) != seq:
            raise SystemExit(f"{gbff}: {record.id} differs from the assembly's shared sequence; refusing to mix them")
        name, rtype, src = replicon_info(record)
        topology = record.annotations.get("topology", "linear")
        description = record.description
        if reference is not None:
            ref = reference.get(record.id)
            if ref is None:
                raise SystemExit(f"{record.id}: not found in reference {reference_path}")
            if ref["seq"] != seq:
                raise SystemExit(f"{record.id}: sequence differs from reference {reference_path}; refusing to mix them")
            name, rtype, topology, description = ref["name"], ref["type"], ref["topology"], ref["description"]
            organism = organism or ref["organism"]
            strain = strain or ref["strain"]
        organism = organism or first(src, "organism")
        strain = strain or first(src, "strain")
        row = (replicon_report or {}).get(record.id)
        if row and row.get("role") != "assembled-molecule":
            name, rtype = report_replicon(row, record, src)
        circular = topology == "circular"

        replicons.append(
            {
                "id": record.id,
                "name": name,
                "type": rtype,
                "length": len(record.seq),
                "topology": topology,
                "seq_file": f"{record.id}.seq",  # relative to data/<accession>/ (shared by all annotations)
                "description": description,
            }
        )

        record_features, genes = [], []
        for feature in record.features:
            if feature.type == "source":
                continue
            entry = build_feature(feature, record, record.id, circular)
            (genes if feature.type == "gene" else record_features).append(entry)

        partners = {}
        for entry in record_features:
            if entry["type"] in GENE_PARTNER_TYPES and entry["locus_tag"]:
                partners.setdefault(entry["locus_tag"], []).append(entry)
        for gene in genes:
            matches = partners.get(gene["locus_tag"]) if gene["locus_tag"] else None
            if matches:
                for target in matches:
                    merge_gene(target, gene)
                stats["merged_genes"] += 1
            else:
                record_features.append(gene)
                stats["unpaired_genes"] += 1

        record_features.sort(key=lambda f: (f["start"], f["end"]))
        features.extend(record_features)

    if sequences is not None and set(sequences) != set(record_sequences):
        raise SystemExit(f"{gbff}: replicon ids {sorted(record_sequences)} differ from the assembly's {sorted(sequences)}")

    # Stable, unique ids: locus_tag, else <replicon>_<type>_<start>.
    seen = {}
    for entry in features:
        base = entry["locus_tag"] or f"{entry['replicon']}_{entry['type']}_{entry['start']}"
        count = seen.get(base, 0)
        seen[base] = count + 1
        entry["id"] = base if count == 0 else f"{base}_{count + 1}"

    annotation = dict(annotation_info or {})
    if annotation_id:
        annotation["id"] = annotation_id
    annotation["source_file"] = relpath(gbff)
    if reference_path:
        annotation["reference_file"] = relpath(reference_path)
    annotation["counts"] = summarize(features)

    genome = {
        "id": f"{accession}/{annotation_id}" if annotation_id else accession,
        "assembly": accession,
        "annotation_id": annotation_id,
        "organism": organism,
        "strain": strain,
        "source_file": relpath(gbff),
        "annotation": annotation,
        "replicons": replicons,
        "features": features,
    }
    return genome, stats, record_sequences


def write_sequences(sequences, assembly_dir):
    """One plain uppercase .seq file per replicon in data/<accession>/."""
    assembly_dir.mkdir(parents=True, exist_ok=True)
    for rid, seq in sequences.items():
        (assembly_dir / f"{rid}.seq").write_text(seq, encoding="ascii")


def write_genome(genome, genome_dir, pretty=False):
    genome_dir.mkdir(parents=True, exist_ok=True)
    dump_args = {"indent": 1} if pretty else {"separators": (",", ":")}
    with open(genome_dir / "genome.json", "w", encoding="utf-8") as fh:
        json.dump(genome, fh, ensure_ascii=False, **dump_args)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("gbff", type=Path, help="input GenBank file")
    parser.add_argument("--id", dest="accession", help="assembly accession (default: parent folder name)")
    parser.add_argument("--annotation-id", required=True, help="annotation id, e.g. refseq (output: data/<accession>/<id>/)")
    parser.add_argument("--out", type=Path, default=Path("data"), help="output root (default: data)")
    parser.add_argument("--pretty", action="store_true", help="indent JSON for debugging")
    parser.add_argument("--reference", type=Path, help="original GBFF providing replicon details (sequences must match)")
    parser.add_argument("--annotation-info", type=json.loads, default=None, help="JSON object with annotation provenance")
    args = parser.parse_args(argv)

    accession = args.accession or args.gbff.resolve().parent.name
    genome, stats, sequences = convert(args.gbff, accession, args.annotation_id, args.reference, args.annotation_info)
    write_sequences(sequences, args.out / accession)
    write_genome(genome, args.out / accession / args.annotation_id, args.pretty)
    report(genome, stats, args.out / accession / args.annotation_id)
    return 0


def report(genome, stats, out_dir):
    counts = {}
    for f in genome["features"]:
        counts[f["type"]] = counts.get(f["type"], 0) + 1
    print(f"Dataset {genome['id']}: {genome['organism']} (strain {genome['strain']})")
    for r in genome["replicons"]:
        print(f"  {r['id']:<14} {r['name']:<11} {r['type']:<10} {r['length']:>9,} bp  {r['topology']}")
    print("Features: " + ", ".join(f"{k}={v}" for k, v in sorted(counts.items())))
    print(f"gene features merged into CDS/RNA: {stats['merged_genes']}; kept unpaired: {stats['unpaired_genes']}")
    c = genome["annotation"]["counts"]
    print(
        f"Genes: {c['genes_total']} ({c['genes_protein_coding']} protein-coding, {c['genes_rna']} RNA, "
        f"{c['pseudogenes']} pseudogenes); features with /gene: {c['features_with_gene_symbol']}"
    )
    print(f"Output: {out_dir}/")


if __name__ == "__main__":
    sys.exit(main())
