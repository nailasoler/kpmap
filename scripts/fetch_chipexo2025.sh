#!/usr/bin/env bash
# Download GEO GSE226119 (RpoD / RpoS ChIP-exo, K. pneumoniae MGH 78578; Kim D,
# Scott-Nevros ZK; unpublished), check it against the committed checksums and
# extract the per-sample GFF files into raw/GCF_000016305.1/tracks/chipexo2025/.
#
# The tar (196 MB) and the GFF files are not in git (see .gitignore);
# checksums.md5 is. Run from the repository root:
#     bash scripts/fetch_chipexo2025.sh
# Environment: KPMAP_GEO_URL overrides the download URL (e.g. a local mirror).
set -euo pipefail

DEST="raw/GCF_000016305.1/tracks/chipexo2025"
TAR="GSE226119_RAW.tar"
URL="${KPMAP_GEO_URL:-https://ftp.ncbi.nlm.nih.gov/geo/series/GSE226nnn/GSE226119/suppl/GSE226119_RAW.tar}"

cd "$(dirname "$0")/.."
[ -f "$DEST/checksums.md5" ] || { echo "STOP: $DEST/checksums.md5 is missing" >&2; exit 1; }
cd "$DEST"

if command -v md5sum >/dev/null; then MD5="md5sum"; else MD5="md5 -r"; fi  # macOS: md5 -r prints "hash file"
check() {  # check <file>: compare with the line for <file> in checksums.md5
  local want got
  want=$(awk -v f="$1" '$2 == f {print $1}' checksums.md5)
  [ -n "$want" ] || { echo "STOP: no checksum for $1" >&2; return 1; }
  got=$($MD5 "$1" | awk '{print $1}')
  [ "$want" = "$got" ] || { echo "STOP: $1: md5 $got, expected $want" >&2; return 1; }
  echo "  ok  $1"
}

if [ -f "$TAR" ] && check "$TAR" 2>/dev/null; then
  echo "$TAR already present and verified"
else
  echo "Downloading $URL"
  curl -fL --retry 3 -o "$TAR.part" "$URL"
  mv "$TAR.part" "$TAR"
  check "$TAR"
fi

echo "Extracting"
tar -xf "$TAR"
status=0
for f in $(awk '$2 ~ /\.gff\.gz$/ {print $2}' checksums.md5); do check "$f" || status=1; done
[ "$status" -eq 0 ] && echo "All files verified in $DEST" || { echo "Some files failed the check" >&2; exit 1; }
