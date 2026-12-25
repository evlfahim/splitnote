import { tokenize, type Block } from './tokenizer';
import { segment, type Segment } from './segment';

export type InheritMode = 'both' | 'parent' | 'fragments' | 'none';

export interface WriterOptions {
  filenameTemplate?: string; // tokens: {note} {topic} {index}
  minWords?: number;
  inherit?: {
    tags?: InheritMode;
    aliases?: InheritMode;
    custom?: InheritMode;
  };
  existingPaths?: Set<string>; // vault paths (no ext) already present, for collision dedupe
}

export interface FragmentPlan {
  path: string;      // vault-relative path without extension
  content: string;
  title: string;
  index: number;
}

export interface SplitPlan {
  fragments: FragmentPlan[];
  parentContent: string;
  segments: Segment[];
}

const ILLEGAL = /[\\/:*?"<>|#^[\]]/g;

function sanitize(s: string): string {
  return s.replace(ILLEGAL, ' ').replace(/\s+/g, ' ').trim();
}

function noteTitle(source: string): string {
  const m = source.match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : 'Note';
}

interface FrontmatterParts {
  tags: string[];      // raw lines for tags key (including list items)
  aliases: string[];
  custom: string[];    // raw lines for other keys
}

function parseFrontmatterParts(raw: string): FrontmatterParts {
  const lines = raw.split('\n');
  const parts: FrontmatterParts = { tags: [], aliases: [], custom: [] };
  let current: 'tags' | 'aliases' | 'custom' | null = null;
  for (const line of lines) {
    const m = line.match(/^([A-Za-z0-9_-]+):/);
    if (m) {
      const key = m[1].toLowerCase();
      if (key === 'tags' || key === 'tag') current = 'tags';
      else if (key === 'aliases' || key === 'alias') current = 'aliases';
      else current = 'custom';
      parts[current].push(line);
      continue;
    }
    if (current) parts[current].push(line);
  }
  return parts;
}

function renderFrontmatter(parts: string[]): string {
  if (parts.length === 0) return '';
  return '---\n' + parts.join('\n') + '\n---\n';
}

function segmentText(blocks: Block[]): string {
  return blocks.map(b => b.text).join('\n\n').trim() + '\n';
}

export function buildSplitPlan(source: string, notePath: string, opts: WriterOptions = {}): SplitPlan {
  const template = opts.filenameTemplate ?? '{note} — {topic}';
  const inherit = { tags: 'both' as InheritMode, aliases: 'parent' as InheritMode, custom: 'parent' as InheritMode, ...opts.inherit };
  const { frontmatter, blocks } = tokenize(source);
  const { segments } = segment(source, { minWords: opts.minWords });

  const noteName = notePath.replace(/\.md$/i, '').split('/').pop() ?? 'Note';
  const title = noteTitle(source);

  // frontmatter parts
  const parts = frontmatter ? parseFrontmatterParts(frontmatter.raw) : { tags: [], aliases: [], custom: [] };

  // fragment frontmatter
  const fragFront: string[] = [];
  if (inherit.tags === 'both' || inherit.tags === 'fragments') fragFront.push(...parts.tags);
  if (inherit.aliases === 'both' || inherit.aliases === 'fragments') fragFront.push(...parts.aliases);
  if (inherit.custom === 'both' || inherit.custom === 'fragments') fragFront.push(...parts.custom);

  // parent frontmatter
  const parentFront: string[] = [];
  if (inherit.tags === 'both' || inherit.tags === 'parent') parentFront.push(...parts.tags);
  if (inherit.aliases === 'both' || inherit.aliases === 'parent') parentFront.push(...parts.aliases);
  if (inherit.custom === 'both' || inherit.custom === 'parent') parentFront.push(...parts.custom);

  // content blocks (non-frontmatter)
  const contentBlocks = blocks.filter(b => b.type !== 'blank' && b.type !== 'thematic');
  // segment indices refer to content blocks (heading/paragraph/list) — map via segment blockStart/blockEnd
  // segments store blockStart/blockEnd as indices into the content-block list used by segment();
  // recompute the same list here.
  const segContent = contentBlocks.filter(b => b.type === 'heading' || b.type === 'paragraph' || b.type === 'list');

  const used = new Set<string>();
  const existing = opts.existingPaths ?? new Set<string>();
  const fragments: FragmentPlan[] = [];

  for (const seg of segments) {
    const segBlocks = segContent.slice(seg.blockStart, seg.blockEnd);
    const topic = sanitize(seg.title) || `Topic ${seg.index + 1}`;
    let path = template
      .replace('{note}', sanitize(title))
      .replace('{topic}', topic)
      .replace('{index}', String(seg.index + 1));
    path = path.replace(/\s+/g, ' ').trim();
    // dedupe
    let candidate = path;
    let n = 2;
    while (used.has(candidate) || existing.has(candidate)) {
      candidate = `${path} ${n}`;
      n++;
    }
    used.add(candidate);
    const content = renderFrontmatter(fragFront) + '\n' + segmentText(segBlocks);
    fragments.push({ path: candidate, content, title: seg.title, index: seg.index });
  }

  const parentBody = fragments.map(f => `- [[${f.path}]]`).join('\n');
  const parentContent = renderFrontmatter(parentFront) +
    (parentFront.length ? '\n' : '') +
    `This note was split into ${fragments.length} fragment${fragments.length === 1 ? '' : 's'}:\n\n${parentBody}\n`;

  return { fragments, parentContent, segments };
}
