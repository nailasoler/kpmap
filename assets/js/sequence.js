// Sequences: extraction from the replicon by parts (reverse complement for
// the − strand, IUPAC ambiguity codes kept), FASTA formatting, copy and download.

const COMPLEMENT = {
  A: "T", C: "G", G: "C", T: "A", U: "A",
  R: "Y", Y: "R", S: "S", W: "W", K: "M", M: "K",
  B: "V", V: "B", D: "H", H: "D", N: "N",
};

/** Reverse complement; unknown characters become N. */
export function reverseComplement(seq) {
  let out = "";
  for (let i = seq.length - 1; i >= 0; i--) {
    const c = seq[i];
    const upper = c.toUpperCase();
    const comp = COMPLEMENT[upper] ?? "N";
    out += c === upper ? comp : comp.toLowerCase();
  }
  return out;
}

/**
 * Nucleotide sequence of a feature: its 1-based inclusive `parts` in
 * biological order, each reverse-complemented on the − strand (the same rule
 * as scripts/validate_data.py, which checks it against Biopython).
 */
export function featureSequence(repliconSeq, parts, strand) {
  return parts
    .map(([start, end]) => {
      const piece = repliconSeq.slice(start - 1, end);
      return strand === -1 ? reverseComplement(piece) : piece;
    })
    .join("");
}

/** Count of non-ACGT characters (ambiguous bases such as N). */
export function ambiguousCount(seq) {
  let n = 0;
  for (const c of seq) if (!"ACGTacgt".includes(c)) n++;
  return n;
}

/** ">locus_tag gene product [replicon:start-end(strand)]" (missing parts omitted). */
export function fastaHeader(feature, replicon) {
  const strand = feature.strand === 1 ? "+" : "-";
  const words = [feature.locus_tag || feature.id, feature.gene, feature.product].filter(Boolean).join(" ");
  return `>${words} [${replicon.id}:${feature.start}-${feature.end}(${strand})]`;
}

/** Wrap a sequence at `width` characters per line. */
export function wrap(seq, width = 60) {
  const lines = [];
  for (let i = 0; i < seq.length; i += width) lines.push(seq.slice(i, i + width));
  return lines.join("\n");
}

export function toFasta(header, seq, width = 60) {
  return `${header}\n${wrap(seq, width)}\n`;
}

/** File name from the locus_tag (or id): characters unsafe in file names replaced. */
export function fastaFileName(feature, extension) {
  const base = String(feature.locus_tag || feature.id).replace(/[^A-Za-z0-9._-]+/g, "_");
  return `${base}.${extension}`;
}

/** Copy text: Clipboard API when available (secure contexts), else a hidden textarea. */
export async function copyText(text) {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to the textarea fallback
    }
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

/** Download text as a file (Blob + object URL; nothing leaves the browser). */
export function downloadText(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/x-fasta" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
