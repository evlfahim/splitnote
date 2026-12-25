import type { TokenizeResult } from './tokenizer';

export type LinkKind = 'link' | 'embed';

export interface Wikilink {
  kind: LinkKind;
  raw: string;
  path: string;          // note path (no extension), as written
  alias: string | null;  // display text after |
  heading: string | null;
  blockRef: string | null; // block id without ^
  start: number;         // absolute offset of match start
  end: number;           // absolute offset of match end (exclusive)
  blockIndex: number;    // index into blocks array, -1 if in frontmatter (skipped)
}

const LINK_RE = /(!?)\[\[([^\]\n]+)\]\]/g;

export function parseLinks(source: string, tokens: TokenizeResult): Wikilink[] {
  const links: Wikilink[] = [];
  for (let bi = 0; bi < tokens.blocks.length; bi++) {
    const block = tokens.blocks[bi];
    if (block.type === 'code' || block.type === 'blank' || block.type === 'thematic') continue;
    const text = source.slice(block.start, block.end);
    LINK_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = LINK_RE.exec(text)) !== null) {
      const kind: LinkKind = m[1] === '!' ? 'embed' : 'link';
      const inner = m[2];
      const pipe = inner.indexOf('|');
      const targetPart = pipe === -1 ? inner : inner.slice(0, pipe);
      const alias = pipe === -1 ? null : inner.slice(pipe + 1).trim() || null;
      const hash = targetPart.indexOf('#');
      let path = targetPart;
      let heading: string | null = null;
      let blockRef: string | null = null;
      if (hash !== -1) {
        path = targetPart.slice(0, hash).trim();
        const frag = targetPart.slice(hash + 1).trim();
        if (frag.startsWith('^')) {
          blockRef = frag.slice(1).trim() || null;
        } else {
          heading = frag || null;
        }
      }
      path = path.trim();
      if (!path) continue;
      links.push({
        kind,
        raw: m[0],
        path,
        alias,
        heading,
        blockRef,
        start: block.start + m.index,
        end: block.start + m.index + m[0].length,
        blockIndex: bi,
      });
    }
  }
  return links;
}
