export type BlockType = 'frontmatter' | 'heading' | 'paragraph' | 'list' | 'code' | 'blank' | 'thematic';

export interface Block {
  type: BlockType;
  start: number; // absolute offset of block start
  end: number;   // absolute offset of block end (exclusive)
  lineStart: number;
  lineEnd: number; // exclusive
  text: string;
  headingLevel?: number;
  blockId?: string;
}

export interface Frontmatter {
  raw: string;
  start: number;
  end: number;
  lineStart: number;
  lineEnd: number;
}

export interface TokenizeResult {
  frontmatter: Frontmatter | null;
  blocks: Block[];
}

const FENCE_RE = /^\s*(```+|~~~+)/;
const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const LIST_RE = /^\s*(?:[-*+]|\d+[.)])\s+/;
const THEMATIC_RE = /^\s*(?:[-*_]\s*){3,}$/;
const BLOCK_ID_RE = /\^([A-Za-z0-9][A-Za-z0-9-]*)\s*$/;

export function tokenize(source: string): TokenizeResult {
  const lines: string[] = [];
  let offset = 0;
  let pos = 0;
  while (pos < source.length) {
    const nl = source.indexOf('\n', pos);
    const end = nl === -1 ? source.length : nl;
    lines.push(source.slice(pos, end));
    offset = end + 1;
    pos = end + 1;
  }
  const lineStarts: number[] = [];
  {
    let o = 0;
    for (const l of lines) { lineStarts.push(o); o += l.length + 1; }
  }

  let frontmatter: Frontmatter | null = null;
  let cursor = 0;
  if (lines[0] !== undefined && lines[0].trim() === '---') {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === '---' || lines[i].trim() === '...') {
        frontmatter = {
          raw: lines.slice(1, i).join('\n'),
          start: lineStarts[0],
          end: lineStarts[i] + lines[i].length,
          lineStart: 0,
          lineEnd: i + 1,
        };
        cursor = i + 1;
        break;
      }
    }
  }

  const blocks: Block[] = [];
  let i = cursor;
  while (i < lines.length) {
    const line = lines[i];
    const ls = lineStarts[i];
    const lineEnd = ls + line.length;

    if (line.trim() === '') {
      blocks.push({ type: 'blank', start: ls, end: lineEnd, lineStart: i, lineEnd: i + 1, text: line });
      i++;
      continue;
    }

    const fence = line.match(FENCE_RE);
    if (fence) {
      const marker = fence[1][0];
      const len = fence[1].length;
      let j = i + 1;
      while (j < lines.length) {
        const m = lines[j].match(FENCE_RE);
        if (m && m[1][0] === marker && m[1].length >= len) break;
        j++;
      }
      const endLine = Math.min(j + 1, lines.length);
      blocks.push({
        type: 'code',
        start: ls,
        end: lineStarts[endLine - 1] + lines[endLine - 1].length,
        lineStart: i,
        lineEnd: endLine,
        text: lines.slice(i, endLine).join('\n'),
      });
      i = endLine;
      continue;
    }

    const heading = line.match(HEADING_RE);
    if (heading) {
      blocks.push({
        type: 'heading',
        start: ls,
        end: lineEnd,
        lineStart: i,
        lineEnd: i + 1,
        text: line,
        headingLevel: heading[1].length,
      });
      i++;
      continue;
    }

    if (THEMATIC_RE.test(line)) {
      blocks.push({ type: 'thematic', start: ls, end: lineEnd, lineStart: i, lineEnd: i + 1, text: line });
      i++;
      continue;
    }

    if (LIST_RE.test(line)) {
      let j = i;
      while (j < lines.length && (LIST_RE.test(lines[j]) || lines[j].trim() === '')) {
        // stop at blank followed by non-list
        if (lines[j].trim() === '') {
          const next = lines[j + 1];
          if (next === undefined || !LIST_RE.test(next)) break;
        }
        j++;
      }
      // trim trailing blanks
      let end = j;
      while (end > i && lines[end - 1].trim() === '') end--;
      const blockId = extractBlockId(lines.slice(i, end).join('\n'));
      blocks.push({
        type: 'list',
        start: ls,
        end: lineStarts[end - 1] + lines[end - 1].length,
        lineStart: i,
        lineEnd: end,
        text: lines.slice(i, end).join('\n'),
        blockId,
      });
      i = end;
      continue;
    }

    // paragraph: consecutive non-blank, non-special lines
    let j = i;
    while (j < lines.length) {
      const l = lines[j];
      if (l.trim() === '') break;
      if (FENCE_RE.test(l) || HEADING_RE.test(l) || THEMATIC_RE.test(l) || LIST_RE.test(l)) break;
      j++;
    }
    const blockId = extractBlockId(lines.slice(i, j).join('\n'));
    blocks.push({
      type: 'paragraph',
      start: ls,
      end: lineStarts[j - 1] + lines[j - 1].length,
      lineStart: i,
      lineEnd: j,
      text: lines.slice(i, j).join('\n'),
      blockId,
    });
    i = j;
  }

  return { frontmatter, blocks };
}

function extractBlockId(text: string): string | undefined {
  const m = text.match(BLOCK_ID_RE);
  return m ? m[1] : undefined;
}
