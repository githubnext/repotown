// Keep terminators: changing only the last newline is still an edit.
const lines = text => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

function commonLines(base, next, remove = null) {
  const n = base.length, m = next.length;
  // Only merges need the decisions for reconstructing the diff. Delete on ties.
  const lengths = new Uint16Array(m + 1);
  for (let i = n - 1; i >= 0; i--) {
    let diagonal = 0;
    for (let j = m - 1; j >= 0; j--) {
      const below = lengths[j];
      if (base[i] === next[j]) lengths[j] = diagonal + 1;
      else if (below < lengths[j + 1]) lengths[j] = lengths[j + 1];
      else if (remove) remove[i * m + j] = 1;
      diagonal = below;
    }
  }
  return lengths[0];
}

export function changedLines(before, after) {
  if (before === after) return 0;
  const base = lines(before ?? ""), next = lines(after ?? "");
  while (base.length && base.at(-1) === next.at(-1)) { base.pop(); next.pop(); }
  let start = 0;
  while (start < base.length && base[start] === next[start]) start++;
  return base.length + next.length - 2 * (start + commonLines(base.slice(start), next.slice(start)));
}

function diff(base, next, side) {
  const n = base.length, m = next.length, remove = new Uint8Array(n * m);
  commonLines(base, next, remove);
  const edits = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (base[i] === next[j]) { i++; j++; continue; }
    const start = i, from = j;
    while (base[i] !== next[j]) {
      if (j === m || i < n && remove[i * m + j]) i++;
      else j++;
    }
    edits.push({ start, end: i, text: next.slice(from, j).join(""), side });
  }
  return edits;
}

/** A plan consists of exact unchanged/merged text and unresolved alternatives, never marker text. */
export function mergeText(base, main, head) {
  if (main === head || base === head) return [main];
  if (base === main) return [head];
  if (base == null || main == null || head == null) return [{ base, main, head }];
  const original = lines(base);
  const edits = [...diff(original, lines(main), "main"), ...diff(original, lines(head), "head")]
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const parts = [];
  let cursor = 0;
  for (let i = 0; i < edits.length;) {
    const first = edits[i++], group = [first];
    const start = first.start;
    let end = first.end;
    // Insertions touch neither boundary of a replacement, only its interior.
    while (i < edits.length && (edits[i].start < end || start === end && edits[i].end === start)) {
      const edit = edits[i++];
      end = Math.max(end, edit.end);
      group.push(edit);
    }
    parts.push(original.slice(cursor, start).join(""));
    if (group.length === 1) parts.push(first.text);
    else {
      const variant = side => {
        let at = start, text = "";
        for (const edit of group) if (edit.side === side) {
          text += original.slice(at, edit.start).join("") + edit.text;
          at = edit.end;
        }
        return text + original.slice(at, end).join("");
      };
      const left = variant("main"), right = variant("head");
      parts.push(left === right ? left : { base: original.slice(start, end).join(""), main: left, head: right });
    }
    cursor = end;
  }
  parts.push(original.slice(cursor).join(""));
  return parts;
}
