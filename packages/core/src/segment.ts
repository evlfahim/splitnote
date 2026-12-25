import { tokenize, type Block } from './tokenizer';

export interface CutPoint {
  blockIndex: number; // index into content blocks where the cut occurs (block starts new segment)
  offset: number;     // absolute offset in source
  confidence: number; // 0..1
  reason: 'heading' | 'valley';
}

export interface Segment {
  index: number;
  title: string;
  blockStart: number;
  blockEnd: number;
  start: number;
  end: number;
  text: string;
  wordCount: number;
}

export interface SegmentOptions {
  minWords?: number;      // notes shorter than this yield no cuts
  threshold?: number;     // minimum confidence to keep a cut point
  windowSize?: number;    // sliding window size (blocks) for valley detection
}

const STOPWORDS = new Set([
  'the','a','an','and','or','but','of','to','in','on','for','with','is','are','was','were',
  'be','been','it','its','this','that','these','those','we','our','they','their','i','you',
  'he','she','his','her','as','at','by','from','into','about','not','no','so','if','then',
  'than','too','very','just','also','can','will','would','could','should','may','might','do','does','did','have','has','had','all','any','each','which','who','what','when','where','why','how','there','here','them','their','its','s','t','re','ve','d','ll','m','o','y','n','u','i',
]);

function tokenizeWords(text: string): string[] {
  const words = text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/);
  return words.filter(w => w.length > 1 && !STOPWORDS.has(w));
}

function tfVector(words: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const w of words) m.set(w, (m.get(w) ?? 0) + 1);
  const len = words.length || 1;
  for (const [k, v] of m) m.set(k, v / len);
  return m;
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0, na = 0, nb = 0;
  for (const [k, v] of a) {
    na += v * v;
    const w = b.get(k);
    if (w !== undefined) dot += v * w;
  }
  for (const v of b.values()) nb += v * v;
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

function contentBlocks(blocks: Block[]): Block[] {
  return blocks.filter(b => b.type === 'heading' || b.type === 'paragraph' || b.type === 'list');
}

function wordCount(blocks: Block[]): number {
  return tokenizeWords(blocks.map(b => b.text).join(' ')).length;
}

export function segment(source: string, opts: SegmentOptions = {}): { cutPoints: CutPoint[]; segments: Segment[] } {
  const minWords = opts.minWords ?? 30;
  const threshold = opts.threshold ?? 0.3;
  const windowSize = opts.windowSize ?? 2;

  const { blocks } = tokenize(source);
  const content = contentBlocks(blocks);
  if (content.length === 0) return { cutPoints: [], segments: [] };
  if (wordCount(content) < minWords) return { cutPoints: [], segments: [makeSegment(content, 0, content.length, 0)] };

  // TF-IDF over content blocks
  const docs = content.map(b => tokenizeWords(b.text));
  const df = new Map<string, number>();
  for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) ?? 0) + 1);
  const N = docs.length;
  const idf = new Map<string, number>();
  for (const [w, d] of df) idf.set(w, Math.log((N + 1) / (d + 1)) + 1);
  const vectors = docs.map(d => {
    const tf = tfVector(d);
    const v = new Map<string, number>();
    for (const [w, t] of tf) v.set(w, t * (idf.get(w) ?? 1));
    return v;
  });

  const cuts = new Map<number, CutPoint>(); // keyed by blockIndex

  // Helper: nearest non-heading block before/after index i
  const prevContent = (i: number) => { for (let j = i - 1; j >= 0; j--) if (content[j].type !== 'heading') return j; return -1; };
  const nextContent = (i: number) => { for (let j = i; j < content.length; j++) if (content[j].type !== 'heading') return j; return -1; };

  for (let i = 1; i < content.length; i++) {
    const b = content[i];
    if (b.type === 'heading') {
      const pi = prevContent(i), ni = nextContent(i);
      if (pi < 0 || ni < 0) continue;
      const sim = cosine(vectors[pi], vectors[ni]);
      if (sim < 0.3) {
        const level = b.headingLevel ?? 2;
        const confidence = level <= 2 ? 0.85 : 0.7;
        cuts.set(i, { blockIndex: i, offset: b.start, confidence, reason: 'heading' });
      }
      continue;
    }
    // valley detection between adjacent content blocks
    const sim = cosine(vectors[i - 1], vectors[i]);
    let simSum = 0, simCount = 0;
    for (let j = Math.max(0, i - windowSize); j < i; j++) {
      if (j + 1 < content.length) { simSum += cosine(vectors[j], vectors[j + 1]); simCount++; }
    }
    const windowed = simCount > 0 ? simSum / simCount : sim;
    const confidence = Math.max(0, 1 - sim) * 0.7 + Math.max(0, 1 - windowed) * 0.3;
    if (confidence >= threshold) {
      cuts.set(i, { blockIndex: i, offset: b.start, confidence, reason: 'valley' });
    }
  }

  // Filter cuts: each resulting segment must have at least minSegmentWords words
  const minSegmentWords = 5;
  const rawCuts = [...cuts.values()].sort((a, b) => a.blockIndex - b.blockIndex);
  const kept: CutPoint[] = [];
  for (const c of rawCuts) {
    const leftStart = kept.length > 0 ? kept[kept.length - 1].blockIndex : 0;
    const leftWords = wordCount(content.slice(leftStart, c.blockIndex));
    const rightWords = wordCount(content.slice(c.blockIndex, content.length));
    // right segment may be split by later cuts; approximate with remaining
    if (leftWords >= minSegmentWords) kept.push(c);
  }
  // Also ensure final segment passes
  const finalStart = kept.length > 0 ? kept[kept.length - 1].blockIndex : 0;
  if (wordCount(content.slice(finalStart, content.length)) < minSegmentWords) {
    // drop last cut if it leaves a tiny tail
    while (kept.length > 0 && wordCount(content.slice(kept[kept.length - 1].blockIndex, content.length)) < minSegmentWords) {
      kept.pop();
    }
  }
  const cutPoints = kept;

  // Build segments
  const segments: Segment[] = [];
  let segStart = 0;
  let segIndex = 0;
  const cutSet = new Set(cutPoints.map(c => c.blockIndex));
  for (let i = 0; i < content.length; i++) {
    if (cutSet.has(i) && i > 0) {
      segments.push(makeSegment(content, segStart, i, segIndex++));
      segStart = i;
    }
  }
  segments.push(makeSegment(content, segStart, content.length, segIndex));

  return { cutPoints, segments };
}

function makeSegment(content: Block[], start: number, end: number, index: number): Segment {
  const blocks = content.slice(start, end);
  const text = blocks.map(b => b.text).join('\n\n');
  const heading = blocks.find(b => b.type === 'heading');
  const title = heading ? heading.text.replace(/^#+\s*/, '').trim() : (blocks[0]?.text.split('\n')[0].slice(0, 60) ?? `Segment ${index + 1}`);
  return {
    index,
    title,
    blockStart: start,
    blockEnd: end,
    start: blocks[0]?.start ?? 0,
    end: blocks[blocks.length - 1]?.end ?? 0,
    text,
    wordCount: wordCount(blocks),
  };
}
