#!/usr/bin/env bash
# Call ChIP-exo peaks for GEO GSE226119 with MACS3, one run per sample.
#
# Input: the pseudo-read BED files written by scripts/chipexo_signal.py (reads
# reconstructed by KpMap from the coverage GEO distributes - not the submitters'
# read files). No control sample exists in the series, so MACS3 uses its local
# lambda background, estimated per library, which is also what normalises the
# very uneven library complexity between conditions.
#
# Usage (from the repository root, with macs3 on PATH):
#     bash scripts/chipexo_peaks.sh [build/chipexo2025]
# Diagnostic run keeping every duplicate read (the first, rejected setting):
#     KEEPDUP=all OUT=build/chipexo2025/macs3-keepdup-all bash scripts/chipexo_peaks.sh
# Then scripts/chipexo_merge.py keeps only peaks both replicates support.
set -euo pipefail

DIR="${1:-build/chipexo2025}"
# "auto" (MACS3's binomial duplicate cap) is the method: these libraries are
# 72-95 % redundant in stationary phase, and keeping every duplicate inflated the
# fold and q of almost anything (TRACKS.md, "Permutation control"). "all", the
# usual ChIP-exo choice, is kept as a diagnostic.
KEEPDUP="${KEEPDUP:-auto}"
OUT="${OUT:-$DIR/macs3}"
GENOME=5694894          # MGH 78578: chromosome + 5 plasmids
QVALUE="${QVALUE:-0.05}"  # permissive here; the published cut-off (q <= 0.01,
                          # fold >= 4) is applied by chipexo_merge.py, which also
                          # runs the sensitivity check at other thresholds.

command -v macs3 >/dev/null || { echo "STOP: macs3 not found (pip install macs3==3.1.0)" >&2; exit 1; }
mkdir -p "$OUT"
macs3 --version

for bed in "$DIR"/GSM*.bed.gz; do
  gsm=$(basename "$bed" .bed.gz)
  ext=$(python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['read_length'])" "$DIR/$gsm.json")
  echo "== $gsm (extsize $ext)"
  macs3 callpeak -t "$bed" -f BED --nomodel --extsize "$ext" --keep-dup "$KEEPDUP" \
    -g "$GENOME" -q "$QVALUE" --call-summits --outdir "$OUT" -n "$gsm" 2> "$OUT/$gsm.log"
  echo "   $(wc -l < "$OUT/${gsm}_peaks.narrowPeak") peaks at q <= $QVALUE (--keep-dup $KEEPDUP)"
done
