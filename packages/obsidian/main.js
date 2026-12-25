"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => SplitNotePlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");

// ../core/dist/index.js
var FENCE_RE = /^\s*(```+|~~~+)/;
var HEADING_RE = /^(#{1,6})\s+(.*)$/;
var LIST_RE = /^\s*(?:[-*+]|\d+[.)])\s+/;
var THEMATIC_RE = /^\s*(?:[-*_]\s*){3,}$/;
var BLOCK_ID_RE = /\^([A-Za-z0-9][A-Za-z0-9-]*)\s*$/;
function tokenize(source) {
  const lines = [];
  let offset = 0;
  let pos = 0;
  while (pos < source.length) {
    const nl = source.indexOf("\n", pos);
    const end = nl === -1 ? source.length : nl;
    lines.push(source.slice(pos, end));
    offset = end + 1;
    pos = end + 1;
  }
  const lineStarts = [];
  {
    let o = 0;
    for (const l of lines) {
      lineStarts.push(o);
      o += l.length + 1;
    }
  }
  let frontmatter = null;
  let cursor = 0;
  if (lines[0] !== void 0 && lines[0].trim() === "---") {
    for (let i2 = 1; i2 < lines.length; i2++) {
      if (lines[i2].trim() === "---" || lines[i2].trim() === "...") {
        frontmatter = {
          raw: lines.slice(1, i2).join("\n"),
          start: lineStarts[0],
          end: lineStarts[i2] + lines[i2].length,
          lineStart: 0,
          lineEnd: i2 + 1
        };
        cursor = i2 + 1;
        break;
      }
    }
  }
  const blocks = [];
  let i = cursor;
  while (i < lines.length) {
    const line = lines[i];
    const ls = lineStarts[i];
    const lineEnd = ls + line.length;
    if (line.trim() === "") {
      blocks.push({ type: "blank", start: ls, end: lineEnd, lineStart: i, lineEnd: i + 1, text: line });
      i++;
      continue;
    }
    const fence = line.match(FENCE_RE);
    if (fence) {
      const marker = fence[1][0];
      const len = fence[1].length;
      let j2 = i + 1;
      while (j2 < lines.length) {
        const m = lines[j2].match(FENCE_RE);
        if (m && m[1][0] === marker && m[1].length >= len) break;
        j2++;
      }
      const endLine = Math.min(j2 + 1, lines.length);
      blocks.push({
        type: "code",
        start: ls,
        end: lineStarts[endLine - 1] + lines[endLine - 1].length,
        lineStart: i,
        lineEnd: endLine,
        text: lines.slice(i, endLine).join("\n")
      });
      i = endLine;
      continue;
    }
    const heading = line.match(HEADING_RE);
    if (heading) {
      blocks.push({
        type: "heading",
        start: ls,
        end: lineEnd,
        lineStart: i,
        lineEnd: i + 1,
        text: line,
        headingLevel: heading[1].length
      });
      i++;
      continue;
    }
    if (THEMATIC_RE.test(line)) {
      blocks.push({ type: "thematic", start: ls, end: lineEnd, lineStart: i, lineEnd: i + 1, text: line });
      i++;
      continue;
    }
    if (LIST_RE.test(line)) {
      let j2 = i;
      while (j2 < lines.length && (LIST_RE.test(lines[j2]) || lines[j2].trim() === "")) {
        if (lines[j2].trim() === "") {
          const next = lines[j2 + 1];
          if (next === void 0 || !LIST_RE.test(next)) break;
        }
        j2++;
      }
      let end = j2;
      while (end > i && lines[end - 1].trim() === "") end--;
      const blockId2 = extractBlockId(lines.slice(i, end).join("\n"));
      blocks.push({
        type: "list",
        start: ls,
        end: lineStarts[end - 1] + lines[end - 1].length,
        lineStart: i,
        lineEnd: end,
        text: lines.slice(i, end).join("\n"),
        blockId: blockId2
      });
      i = end;
      continue;
    }
    let j = i;
    while (j < lines.length) {
      const l = lines[j];
      if (l.trim() === "") break;
      if (FENCE_RE.test(l) || HEADING_RE.test(l) || THEMATIC_RE.test(l) || LIST_RE.test(l)) break;
      j++;
    }
    const blockId = extractBlockId(lines.slice(i, j).join("\n"));
    blocks.push({
      type: "paragraph",
      start: ls,
      end: lineStarts[j - 1] + lines[j - 1].length,
      lineStart: i,
      lineEnd: j,
      text: lines.slice(i, j).join("\n"),
      blockId
    });
    i = j;
  }
  return { frontmatter, blocks };
}
function extractBlockId(text) {
  const m = text.match(BLOCK_ID_RE);
  return m ? m[1] : void 0;
}
var LINK_RE = /(!?)\[\[([^\]\n]+)\]\]/g;
function parseLinks(source, tokens) {
  const links = [];
  for (let bi = 0; bi < tokens.blocks.length; bi++) {
    const block = tokens.blocks[bi];
    if (block.type === "code" || block.type === "blank" || block.type === "thematic") continue;
    const text = source.slice(block.start, block.end);
    LINK_RE.lastIndex = 0;
    let m;
    while ((m = LINK_RE.exec(text)) !== null) {
      const kind = m[1] === "!" ? "embed" : "link";
      const inner = m[2];
      const pipe = inner.indexOf("|");
      const targetPart = pipe === -1 ? inner : inner.slice(0, pipe);
      const alias = pipe === -1 ? null : inner.slice(pipe + 1).trim() || null;
      const hash = targetPart.indexOf("#");
      let path = targetPart;
      let heading = null;
      let blockRef = null;
      if (hash !== -1) {
        path = targetPart.slice(0, hash).trim();
        const frag = targetPart.slice(hash + 1).trim();
        if (frag.startsWith("^")) {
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
        blockIndex: bi
      });
    }
  }
  return links;
}
function normalizePath(p) {
  return p.replace(/\\/g, "/").replace(/\.md$/i, "").replace(/^\.\//, "").replace(/\/+$/, "").trim();
}
function parseFrontmatterList(raw, key) {
  const lines = raw.split("\n");
  const out = [];
  let inList = false;
  for (const line of lines) {
    const m = line.match(new RegExp(`^${key}:\\s*(.*)$`));
    if (m) {
      const rest = m[1].trim();
      if (rest.startsWith("[") && rest.endsWith("]")) {
        const inner = rest.slice(1, -1);
        for (const item of inner.split(",")) {
          const v = item.trim().replace(/^["']|["']$/g, "");
          if (v) out.push(v);
        }
      } else if (rest) {
        out.push(rest.replace(/^["']|["']$/g, ""));
      } else {
        inList = true;
      }
      continue;
    }
    if (inList) {
      const item = line.match(/^\s*-\s*(.*)$/);
      if (item) {
        const v = item[1].trim().replace(/^["']|["']$/g, "");
        if (v) out.push(v);
        continue;
      }
      inList = false;
    }
  }
  return out;
}
function wordCount(text) {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
async function buildIndex(vault) {
  const files = (await vault.list()).filter((f) => f.toLowerCase().endsWith(".md"));
  const notes = /* @__PURE__ */ new Map();
  const contents = /* @__PURE__ */ new Map();
  for (const filePath of files) {
    const content = await vault.read(filePath);
    contents.set(filePath, content);
    const path = normalizePath(filePath);
    const fm = tokenize(content).frontmatter;
    const aliases = fm ? parseFrontmatterList(fm.raw, "aliases") : [];
    const tags = fm ? parseFrontmatterList(fm.raw, "tags") : [];
    const title = path.split("/").pop() ?? path;
    notes.set(path, { path, filePath, title, aliases, tags, wordCount: wordCount(content) });
  }
  const byAlias = /* @__PURE__ */ new Map();
  for (const note of notes.values()) {
    for (const a of note.aliases) byAlias.set(a.toLowerCase(), note.path);
  }
  const resolve = (rawPath) => {
    const target = normalizePath(rawPath);
    if (!target) return null;
    if (notes.has(target)) return target;
    const base = target.split("/").pop().toLowerCase();
    const matches = [];
    for (const p of notes.keys()) {
      if (p.split("/").pop().toLowerCase() === base) matches.push(p);
    }
    if (matches.length === 1) return matches[0];
    const aliasHit = byAlias.get(target.toLowerCase());
    if (aliasHit) return aliasHit;
    return null;
  };
  const links = [];
  const backlinks = /* @__PURE__ */ new Map();
  const unresolved = [];
  for (const [filePath, content] of contents) {
    const source = normalizePath(filePath);
    const tokens = tokenize(content);
    const parsed = parseLinks(content, tokens);
    for (const link of parsed) {
      const target = resolve(link.path);
      const rl = { source, link, target };
      links.push(rl);
      if (target) {
        const arr = backlinks.get(target) ?? [];
        arr.push(rl);
        backlinks.set(target, arr);
      } else {
        unresolved.push(rl);
      }
    }
  }
  return { notes, byAlias, backlinks, unresolved, links };
}
var STOPWORDS = /* @__PURE__ */ new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "but",
  "of",
  "to",
  "in",
  "on",
  "for",
  "with",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "it",
  "its",
  "this",
  "that",
  "these",
  "those",
  "we",
  "our",
  "they",
  "their",
  "i",
  "you",
  "he",
  "she",
  "his",
  "her",
  "as",
  "at",
  "by",
  "from",
  "into",
  "about",
  "not",
  "no",
  "so",
  "if",
  "then",
  "than",
  "too",
  "very",
  "just",
  "also",
  "can",
  "will",
  "would",
  "could",
  "should",
  "may",
  "might",
  "do",
  "does",
  "did",
  "have",
  "has",
  "had",
  "all",
  "any",
  "each",
  "which",
  "who",
  "what",
  "when",
  "where",
  "why",
  "how",
  "there",
  "here",
  "them",
  "their",
  "its",
  "s",
  "t",
  "re",
  "ve",
  "d",
  "ll",
  "m",
  "o",
  "y",
  "n",
  "u",
  "i"
]);
function tokenizeWords(text) {
  const words = text.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/);
  return words.filter((w) => w.length > 1 && !STOPWORDS.has(w));
}
function tfVector(words) {
  const m = /* @__PURE__ */ new Map();
  for (const w of words) m.set(w, (m.get(w) ?? 0) + 1);
  const len = words.length || 1;
  for (const [k, v] of m) m.set(k, v / len);
  return m;
}
function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (const [k, v] of a) {
    na += v * v;
    const w = b.get(k);
    if (w !== void 0) dot += v * w;
  }
  for (const v of b.values()) nb += v * v;
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
function contentBlocks(blocks) {
  return blocks.filter((b) => b.type === "heading" || b.type === "paragraph" || b.type === "list");
}
function wordCount2(blocks) {
  return tokenizeWords(blocks.map((b) => b.text).join(" ")).length;
}
function segment(source, opts = {}) {
  const minWords = opts.minWords ?? 30;
  const threshold = opts.threshold ?? 0.3;
  const windowSize = opts.windowSize ?? 2;
  const { blocks } = tokenize(source);
  const content = contentBlocks(blocks);
  if (content.length === 0) return { cutPoints: [], segments: [] };
  if (wordCount2(content) < minWords) return { cutPoints: [], segments: [makeSegment(content, 0, content.length, 0)] };
  const docs = content.map((b) => tokenizeWords(b.text));
  const df = /* @__PURE__ */ new Map();
  for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) ?? 0) + 1);
  const N = docs.length;
  const idf = /* @__PURE__ */ new Map();
  for (const [w, d] of df) idf.set(w, Math.log((N + 1) / (d + 1)) + 1);
  const vectors = docs.map((d) => {
    const tf = tfVector(d);
    const v = /* @__PURE__ */ new Map();
    for (const [w, t] of tf) v.set(w, t * (idf.get(w) ?? 1));
    return v;
  });
  const cuts = /* @__PURE__ */ new Map();
  const prevContent = (i) => {
    for (let j = i - 1; j >= 0; j--) if (content[j].type !== "heading") return j;
    return -1;
  };
  const nextContent = (i) => {
    for (let j = i; j < content.length; j++) if (content[j].type !== "heading") return j;
    return -1;
  };
  for (let i = 1; i < content.length; i++) {
    const b = content[i];
    if (b.type === "heading") {
      const pi = prevContent(i), ni = nextContent(i);
      if (pi < 0 || ni < 0) continue;
      const sim2 = cosine(vectors[pi], vectors[ni]);
      if (sim2 < 0.3) {
        const level = b.headingLevel ?? 2;
        const confidence2 = level <= 2 ? 0.85 : 0.7;
        cuts.set(i, { blockIndex: i, offset: b.start, confidence: confidence2, reason: "heading" });
      }
      continue;
    }
    const sim = cosine(vectors[i - 1], vectors[i]);
    let simSum = 0, simCount = 0;
    for (let j = Math.max(0, i - windowSize); j < i; j++) {
      if (j + 1 < content.length) {
        simSum += cosine(vectors[j], vectors[j + 1]);
        simCount++;
      }
    }
    const windowed = simCount > 0 ? simSum / simCount : sim;
    const confidence = Math.max(0, 1 - sim) * 0.7 + Math.max(0, 1 - windowed) * 0.3;
    if (confidence >= threshold) {
      cuts.set(i, { blockIndex: i, offset: b.start, confidence, reason: "valley" });
    }
  }
  const minSegmentWords = 5;
  const rawCuts = [...cuts.values()].sort((a, b) => a.blockIndex - b.blockIndex);
  const kept = [];
  for (const c of rawCuts) {
    const leftStart = kept.length > 0 ? kept[kept.length - 1].blockIndex : 0;
    const leftWords = wordCount2(content.slice(leftStart, c.blockIndex));
    const rightWords = wordCount2(content.slice(c.blockIndex, content.length));
    if (leftWords >= minSegmentWords) kept.push(c);
  }
  const finalStart = kept.length > 0 ? kept[kept.length - 1].blockIndex : 0;
  if (wordCount2(content.slice(finalStart, content.length)) < minSegmentWords) {
    while (kept.length > 0 && wordCount2(content.slice(kept[kept.length - 1].blockIndex, content.length)) < minSegmentWords) {
      kept.pop();
    }
  }
  const cutPoints = kept;
  const segments = [];
  let segStart = 0;
  let segIndex = 0;
  const cutSet = new Set(cutPoints.map((c) => c.blockIndex));
  for (let i = 0; i < content.length; i++) {
    if (cutSet.has(i) && i > 0) {
      segments.push(makeSegment(content, segStart, i, segIndex++));
      segStart = i;
    }
  }
  segments.push(makeSegment(content, segStart, content.length, segIndex));
  return { cutPoints, segments };
}
function makeSegment(content, start, end, index) {
  const blocks = content.slice(start, end);
  const text = blocks.map((b) => b.text).join("\n\n");
  const heading = blocks.find((b) => b.type === "heading");
  const title = heading ? heading.text.replace(/^#+\s*/, "").trim() : blocks[0]?.text.split("\n")[0].slice(0, 60) ?? `Segment ${index + 1}`;
  return {
    index,
    title,
    blockStart: start,
    blockEnd: end,
    start: blocks[0]?.start ?? 0,
    end: blocks[blocks.length - 1]?.end ?? 0,
    text,
    wordCount: wordCount2(blocks)
  };
}
var ILLEGAL = /[\\/:*?"<>|#^[\]]/g;
function sanitize(s) {
  return s.replace(ILLEGAL, " ").replace(/\s+/g, " ").trim();
}
function noteTitle(source) {
  const m = source.match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : "Note";
}
function parseFrontmatterParts(raw) {
  const lines = raw.split("\n");
  const parts = { tags: [], aliases: [], custom: [] };
  let current = null;
  for (const line of lines) {
    const m = line.match(/^([A-Za-z0-9_-]+):/);
    if (m) {
      const key = m[1].toLowerCase();
      if (key === "tags" || key === "tag") current = "tags";
      else if (key === "aliases" || key === "alias") current = "aliases";
      else current = "custom";
      parts[current].push(line);
      continue;
    }
    if (current) parts[current].push(line);
  }
  return parts;
}
function renderFrontmatter(parts) {
  if (parts.length === 0) return "";
  return "---\n" + parts.join("\n") + "\n---\n";
}
function segmentText(blocks) {
  return blocks.map((b) => b.text).join("\n\n").trim() + "\n";
}
function buildSplitPlan(source, notePath, opts = {}) {
  const template = opts.filenameTemplate ?? "{note} \u2014 {topic}";
  const inherit = { tags: "both", aliases: "parent", custom: "parent", ...opts.inherit };
  const { frontmatter, blocks } = tokenize(source);
  const { segments } = segment(source, { minWords: opts.minWords });
  const noteName = notePath.replace(/\.md$/i, "").split("/").pop() ?? "Note";
  const title = noteTitle(source);
  const parts = frontmatter ? parseFrontmatterParts(frontmatter.raw) : { tags: [], aliases: [], custom: [] };
  const fragFront = [];
  if (inherit.tags === "both" || inherit.tags === "fragments") fragFront.push(...parts.tags);
  if (inherit.aliases === "both" || inherit.aliases === "fragments") fragFront.push(...parts.aliases);
  if (inherit.custom === "both" || inherit.custom === "fragments") fragFront.push(...parts.custom);
  const parentFront = [];
  if (inherit.tags === "both" || inherit.tags === "parent") parentFront.push(...parts.tags);
  if (inherit.aliases === "both" || inherit.aliases === "parent") parentFront.push(...parts.aliases);
  if (inherit.custom === "both" || inherit.custom === "parent") parentFront.push(...parts.custom);
  const contentBlocks2 = blocks.filter((b) => b.type !== "blank" && b.type !== "thematic");
  const segContent = contentBlocks2.filter((b) => b.type === "heading" || b.type === "paragraph" || b.type === "list");
  const used = /* @__PURE__ */ new Set();
  const existing = opts.existingPaths ?? /* @__PURE__ */ new Set();
  const fragments = [];
  for (const seg of segments) {
    const segBlocks = segContent.slice(seg.blockStart, seg.blockEnd);
    const topic = sanitize(seg.title) || `Topic ${seg.index + 1}`;
    let path = template.replace("{note}", sanitize(title)).replace("{topic}", topic).replace("{index}", String(seg.index + 1));
    path = path.replace(/\s+/g, " ").trim();
    let candidate = path;
    let n = 2;
    while (used.has(candidate) || existing.has(candidate)) {
      candidate = `${path} ${n}`;
      n++;
    }
    used.add(candidate);
    const content = renderFrontmatter(fragFront) + "\n" + segmentText(segBlocks);
    fragments.push({ path: candidate, content, title: seg.title, index: seg.index });
  }
  const parentBody = fragments.map((f) => `- [[${f.path}]]`).join("\n");
  const parentContent = renderFrontmatter(parentFront) + (parentFront.length ? "\n" : "") + `This note was split into ${fragments.length} fragment${fragments.length === 1 ? "" : "s"}:

${parentBody}
`;
  return { fragments, parentContent, segments };
}
function normalizePath2(p) {
  return p.replace(/\\/g, "/").replace(/\.md$/i, "").replace(/^\.\//, "").replace(/\/+$/, "").trim();
}
function renderLink(kind, path, alias, heading, blockRef) {
  let target = path;
  if (blockRef) target += `#^${blockRef}`;
  else if (heading) target += `#${heading}`;
  const aliasPart = alias ? `|${alias}` : "";
  return `${kind === "embed" ? "!" : ""}[[${target}${aliasPart}]]`;
}
async function repairVault(vault, opts) {
  const notePath = normalizePath2(opts.notePath);
  const fragments = opts.fragments;
  if (fragments.length === 0) return { filesChanged: [], linksRewritten: 0 };
  const primaryPath = opts.primaryPath ?? fragments[0].path;
  const headingToFrag = /* @__PURE__ */ new Map();
  const blockToFrag = /* @__PURE__ */ new Map();
  for (const frag of fragments) {
    const { blocks } = tokenize(frag.content);
    for (const b of blocks) {
      if (b.type === "heading") {
        const text = b.text.replace(/^#+\s*/, "").trim();
        if (text && !headingToFrag.has(text)) headingToFrag.set(text, frag.path);
      }
      if (b.blockId && !blockToFrag.has(b.blockId)) blockToFrag.set(b.blockId, frag.path);
    }
  }
  const files = (await vault.list()).filter((f) => f.toLowerCase().endsWith(".md"));
  const filesChanged = [];
  let linksRewritten = 0;
  for (const filePath of files) {
    const content = await vault.read(filePath);
    const tokens = tokenize(content);
    const links = parseLinks(content, tokens);
    const edits = [];
    for (const link of links) {
      if (normalizePath2(link.path) !== notePath) continue;
      let newPath = primaryPath;
      let heading = link.heading;
      let blockRef = link.blockRef;
      if (link.blockRef) {
        const frag = blockToFrag.get(link.blockRef);
        if (frag) newPath = frag;
        else blockRef = null;
      } else if (link.heading) {
        const frag = headingToFrag.get(link.heading);
        if (frag) newPath = frag;
        else heading = null;
      }
      const replacement = renderLink(link.kind, newPath, link.alias, heading, blockRef);
      if (replacement !== link.raw) {
        edits.push({ start: link.start, end: link.end, replacement });
        linksRewritten++;
      }
    }
    if (edits.length === 0) continue;
    edits.sort((a, b) => b.start - a.start);
    let out = content;
    for (const e of edits) out = out.slice(0, e.start) + e.replacement + out.slice(e.end);
    await vault.write(filePath, out);
    filesChanged.push(filePath);
  }
  return { filesChanged, linksRewritten };
}
function buildRedirectStub(opts) {
  const lines = ["splitnote-redirect: true"];
  if (opts.parentFrontmatter) lines.push(...opts.parentFrontmatter);
  const body = opts.fragments.map((f) => `- [[${f.path}]]`).join("\n");
  const n = opts.fragments.length;
  return `---
${lines.join("\n")}
---

This note was split into ${n} fragment${n === 1 ? "" : "s"}:

${body}
`;
}
var DEFAULT_LOG = ".splitnote/transactions.json";
async function readLog(vault, logPath) {
  if (!await vault.exists(logPath)) return [];
  try {
    const raw = await vault.read(logPath);
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
async function writeLog(vault, logPath, txs) {
  if (txs.length === 0) {
    if (vault.delete) await vault.delete(logPath);
    return;
  }
  await vault.write(logPath, JSON.stringify(txs, null, 2));
}
async function applySplit(vault, opts) {
  const logPath = opts.logPath ?? DEFAULT_LOG;
  const notePath = opts.notePath.replace(/\.md$/i, "");
  const parentFile = notePath.endsWith(".md") ? notePath : notePath + ".md";
  const before = /* @__PURE__ */ new Map();
  const files = [];
  const filesBefore = /* @__PURE__ */ new Map();
  for (const f of await vault.list()) {
    if (f.toLowerCase().endsWith(".md")) filesBefore.set(f, await vault.read(f));
  }
  for (const frag of opts.plan.fragments) {
    const p = frag.path + ".md";
    before.set(p, await vault.exists(p) ? await vault.read(p) : null);
    await vault.write(p, frag.content);
  }
  const stub = buildRedirectStub({
    notePath,
    fragments: opts.plan.fragments,
    parentFrontmatter: opts.parentFrontmatter
  });
  before.set(parentFile, await vault.exists(parentFile) ? await vault.read(parentFile) : null);
  await vault.write(parentFile, stub);
  await repairVault(vault, { notePath, fragments: opts.plan.fragments, primaryPath: opts.primaryPath });
  const touched = /* @__PURE__ */ new Set([...before.keys()]);
  for (const f of filesBefore.keys()) {
    const after = await vault.read(f);
    if (after !== filesBefore.get(f)) touched.add(f);
  }
  for (const p of touched) {
    files.push({ path: p, before: before.has(p) ? before.get(p) : filesBefore.get(p) ?? null, after: await vault.read(p) });
  }
  const tx = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    notePath,
    files
  };
  const log = await readLog(vault, logPath);
  log.push(tx);
  await writeLog(vault, logPath, log);
  return tx;
}
async function undoLast(vault, logPath = DEFAULT_LOG) {
  const log = await readLog(vault, logPath);
  if (log.length === 0) return null;
  const tx = log.pop();
  for (const f of tx.files) {
    if (f.before === null) {
      if (vault.delete) await vault.delete(f.path);
      else throw new Error("VaultAdapter.delete is required to undo a split that created files");
    } else {
      await vault.write(f.path, f.before);
    }
  }
  await writeLog(vault, logPath, log);
  return tx;
}
var REDIRECT_RE = /^---[\s\S]*?splitnote-redirect:\s*true[\s\S]*?---/m;
async function buildReport(vault, opts = {}) {
  const minWords = opts.minWords ?? 30;
  const oversizedWords = opts.oversizedWords ?? 200;
  const index = await buildIndex(vault);
  const candidates = [];
  for (const note of index.notes.values()) {
    const content = await vault.read(note.filePath);
    const { cutPoints, segments } = segment(content, { minWords });
    if (segments.length > 1) {
      const topConfidence = cutPoints.length ? Math.max(...cutPoints.map((c) => c.confidence)) : 0;
      candidates.push({
        path: note.path,
        wordCount: note.wordCount,
        segments: segments.length,
        cuts: cutPoints.length,
        topConfidence,
        score: topConfidence * segments.length
      });
    }
  }
  candidates.sort((a, b) => b.score - a.score || b.segments - a.segments);
  const danglingLinks = index.unresolved.map((u) => ({ source: u.source, target: u.link.path }));
  const redirectStubs = [];
  for (const note of index.notes.values()) {
    const content = await vault.read(note.filePath);
    if (REDIRECT_RE.test(content)) redirectStubs.push(note.path);
  }
  const byBasename = /* @__PURE__ */ new Map();
  for (const note of index.notes.values()) {
    const base = note.title.toLowerCase();
    const arr = byBasename.get(base) ?? [];
    arr.push(note.path);
    byBasename.set(base, arr);
  }
  const fragmentCollisions = [];
  for (const [basename, paths] of byBasename) {
    if (paths.length > 1) fragmentCollisions.push({ basename, paths: paths.sort() });
  }
  fragmentCollisions.sort((a, b) => a.basename.localeCompare(b.basename));
  const oversizedNotes = [...index.notes.values()].filter((n) => n.wordCount >= oversizedWords).map((n) => ({ path: n.path, wordCount: n.wordCount })).sort((a, b) => b.wordCount - a.wordCount);
  return { totalNotes: index.notes.size, candidates, danglingLinks, redirectStubs, fragmentCollisions, oversizedNotes };
}
var CancelledError = class extends Error {
  constructor() {
    super("SplitNote operation cancelled");
    this.name = "CancelledError";
  }
};
var SplitNoteCore = class {
  vault;
  onEvent;
  controller;
  externalSignal;
  constructor(opts) {
    this.vault = opts.vault;
    this.onEvent = opts.onEvent;
    this.controller = new AbortController();
    this.externalSignal = opts.signal;
    if (opts.signal) {
      if (opts.signal.aborted) this.controller.abort();
      else opts.signal.addEventListener("abort", () => this.controller.abort(), { once: true });
    }
  }
  cancel() {
    this.controller.abort();
  }
  check() {
    if (this.controller.signal.aborted) throw new CancelledError();
  }
  emit(stage, message, percent) {
    this.onEvent?.({ type: "progress", stage, message, percent });
  }
  async listMarkdown() {
    return (await this.vault.list()).filter((f) => f.toLowerCase().endsWith(".md"));
  }
  async existingPaths() {
    return new Set((await this.listMarkdown()).map((f) => f.replace(/\.md$/i, "")));
  }
  async scan(opts = {}) {
    this.check();
    this.emit("scan", "Indexing vault\u2026", 0);
    const index = await buildIndex(this.vault);
    this.check();
    this.emit("scan", "Segmenting notes\u2026", 0.4);
    const candidates = [];
    const notes = [...index.notes.values()];
    for (let i = 0; i < notes.length; i++) {
      this.check();
      const note = notes[i];
      const content = await this.vault.read(note.filePath);
      const { cutPoints, segments } = segment(content, { minWords: opts.minWords });
      if (segments.length > 1) {
        candidates.push({
          path: note.path,
          wordCount: note.wordCount,
          segments: segments.length,
          cuts: cutPoints.length,
          topConfidence: Math.max(0, ...cutPoints.map((c) => c.confidence))
        });
      }
      this.emit("scan", `Scanned ${note.path}`, 0.4 + 0.6 * ((i + 1) / Math.max(1, notes.length)));
    }
    candidates.sort((a, b) => b.segments - a.segments || b.wordCount - a.wordCount);
    this.emit("scan", "Scan complete", 1);
    return { candidates, unresolvedLinks: index.unresolved.length };
  }
  async propose(notePath, opts = {}) {
    this.check();
    const norm = notePath.replace(/\.md$/i, "");
    const filePath = norm + ".md";
    if (!await this.vault.exists(filePath)) throw new Error(`Note not found: ${filePath}`);
    this.emit("propose", "Reading note\u2026", 0.1);
    const source = await this.vault.read(filePath);
    this.check();
    this.emit("propose", "Segmenting\u2026", 0.4);
    const existing = await this.existingPaths();
    const plan = buildSplitPlan(source, norm, { minWords: opts.minWords, existingPaths: existing });
    this.check();
    this.emit("propose", "Rendering parent stub\u2026", 0.8);
    const parentStub = buildRedirectStub({ notePath: norm, fragments: plan.fragments });
    this.emit("propose", "Proposed", 1);
    return { notePath: norm, plan, parentStub, singleSegment: plan.fragments.length <= 1 };
  }
  async split(notePath, opts = {}) {
    this.check();
    const norm = notePath.replace(/\.md$/i, "");
    const filePath = norm + ".md";
    if (!await this.vault.exists(filePath)) throw new Error(`Note not found: ${filePath}`);
    this.emit("split", "Reading note\u2026", 0.05);
    const source = await this.vault.read(filePath);
    this.check();
    this.emit("split", "Segmenting\u2026", 0.2);
    const existing = opts.existingPaths ?? await this.existingPaths();
    const plan = buildSplitPlan(source, norm, { minWords: opts.minWords, existingPaths: existing });
    this.check();
    if (plan.fragments.length <= 1) {
      this.emit("split", "Single-topic note", 1);
      return { notePath: norm, split: false, dryRun: !!opts.dryRun, fragments: [], reason: "single-segment note" };
    }
    if (opts.dryRun) {
      this.emit("split", "Building diff\u2026", 0.6);
      const files = [];
      for (const frag of plan.fragments) {
        const p = frag.path + ".md";
        files.push({ path: p, before: await this.vault.exists(p) ? await this.vault.read(p) : null, after: frag.content });
      }
      const stub = buildRedirectStub({ notePath: norm, fragments: plan.fragments });
      files.push({ path: filePath, before: source, after: stub });
      this.emit("split", "Dry run complete", 1);
      return { notePath: norm, split: false, dryRun: true, fragments: plan.fragments.map((f) => f.path), files };
    }
    this.emit("split", "Writing fragments\u2026", 0.5);
    const tx = await applySplit(this.vault, { notePath: norm, plan });
    this.check();
    this.emit("split", "Split complete", 1);
    return { notePath: norm, split: true, dryRun: false, transactionId: tx.id, fragments: plan.fragments.map((f) => f.path) };
  }
  async undo() {
    this.check();
    this.emit("undo", "Restoring last transaction\u2026", 0.5);
    const tx = await undoLast(this.vault);
    this.emit("undo", tx ? "Undone" : "Nothing to undo", 1);
    return tx;
  }
  async report(opts = {}) {
    this.check();
    this.emit("report", "Building audit report\u2026", 0.3);
    const report = await buildReport(this.vault, opts);
    this.check();
    this.emit("report", "Report complete", 1);
    return report;
  }
};

// src/main.ts
var DEFAULT_SETTINGS = { minWords: 200, filenameTemplate: "{note} \u2014 {topic}" };
var ObsidianVaultAdapter = class {
  constructor(vault) {
    this.vault = vault;
  }
  async read(path) {
    return await this.vault.read(this.file(path));
  }
  async write(path, content) {
    const f = this.vault.getAbstractFileByPath(path);
    if (f instanceof import_obsidian.TFile) await this.vault.modify(f, content);
    else await this.vault.create(path, content);
  }
  async exists(path) {
    return this.vault.getAbstractFileByPath(path) !== null;
  }
  async list(prefix = "") {
    return this.vault.getMarkdownFiles().map((f) => f.path).filter((p) => p.startsWith(prefix)).sort();
  }
  async rename(from, to) {
    const f = this.file(from);
    await this.vault.rename(f, to);
  }
  async delete(path) {
    const f = this.vault.getAbstractFileByPath(path);
    if (f) await this.vault.delete(f);
  }
  file(path) {
    const f = this.vault.getAbstractFileByPath(path);
    if (!(f instanceof import_obsidian.TFile)) throw new Error(`Not found: ${path}`);
    return f;
  }
};
function renderDiff(files) {
  const lines = [];
  for (const f of files) {
    lines.push(`--- ${f.path}`);
    if (f.before === null) lines.push("+++ (new file)");
    else lines.push("+++ after");
    const before = (f.before ?? "").split("\n");
    const after = f.after.split("\n");
    const max = Math.max(before.length, after.length);
    for (let i = 0; i < max; i++) {
      const b = before[i], a = after[i];
      if (b === a) {
        if (a !== void 0) lines.push("  " + a);
        continue;
      }
      if (b !== void 0 && b !== a) lines.push("- " + b);
      if (a !== void 0 && a !== b) lines.push("+ " + a);
    }
  }
  return lines.join("\n");
}
var DiffPreviewModal = class extends import_obsidian.Modal {
  result;
  core;
  onApplied;
  constructor(app, core, result, onApplied) {
    super(app);
    this.core = core;
    this.result = result;
    this.onApplied = onApplied;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: `Split: ${this.result.notePath}` });
    if (this.result.singleSegment) {
      contentEl.createEl("p", { text: "This note looks single-topic \u2014 nothing to split." });
      return;
    }
    contentEl.createEl("p", { text: `${this.result.plan.fragments.length} fragments: ${this.result.plan.fragments.map((f) => f.path).join(", ")}` });
    const pre = contentEl.createEl("pre");
    pre.style.maxHeight = "50vh";
    pre.style.overflow = "auto";
    pre.style.fontSize = "11px";
    pre.textContent = renderDiff([
      ...this.result.plan.fragments.map((f) => ({ path: f.path + ".md", before: null, after: f.content })),
      { path: this.result.notePath + ".md", before: null, after: this.result.parentStub }
    ]);
    const btnRow = contentEl.createDiv({ cls: "splitnote-btn-row" });
    btnRow.style.display = "flex";
    btnRow.style.gap = "8px";
    btnRow.style.marginTop = "12px";
    const apply = btnRow.createEl("button", { text: "Apply split" });
    apply.addEventListener("click", () => {
      void this.apply();
    });
    const cancel = btnRow.createEl("button", { text: "Cancel" });
    cancel.addEventListener("click", () => this.close());
  }
  async apply() {
    try {
      await this.core.split(this.result.notePath);
      new import_obsidian.Notice(`SplitNote: split "${this.result.notePath}"`);
      this.onApplied();
      this.close();
    } catch (err) {
      new import_obsidian.Notice(`SplitNote failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};
var SplitNoteSettingTab = class extends import_obsidian.PluginSettingTab {
  plugin;
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    new import_obsidian.Setting(containerEl).setName("Minimum words per note").setDesc("Notes below this word count are skipped.").addText((t) => t.setValue(String(this.plugin.settings.minWords)).onChange(async (v) => {
      const n = parseInt(v, 10);
      if (!isNaN(n) && n >= 0) {
        this.plugin.settings.minWords = n;
        await this.plugin.saveSettings();
      }
    }));
    new import_obsidian.Setting(containerEl).setName("Filename template").setDesc('Template for fragment filenames, e.g. "{note} \u2014 {topic}".').addText((t) => t.setValue(this.plugin.settings.filenameTemplate).onChange(async (v) => {
      this.plugin.settings.filenameTemplate = v;
      await this.plugin.saveSettings();
    }));
  }
};
var SplitNotePlugin = class extends import_obsidian.Plugin {
  settings = { ...DEFAULT_SETTINGS };
  async onload() {
    await this.loadSettings();
    this.addSettingTab(new SplitNoteSettingTab(this.app, this));
    this.addCommand({
      id: "split-note",
      name: "Split note",
      callback: () => {
        void this.splitActiveNote();
      }
    });
  }
  async onunload() {
  }
  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }
  async saveSettings() {
    await this.saveData(this.settings);
  }
  makeCore() {
    return new SplitNoteCore({ vault: new ObsidianVaultAdapter(this.app.vault) });
  }
  async splitActiveNote() {
    const file = this.app.workspace.getActiveFile();
    if (!file) {
      new import_obsidian.Notice("SplitNote: no active note");
      return;
    }
    const core = this.makeCore();
    try {
      const result = await core.propose(file.path.replace(/\.md$/i, ""), { minWords: this.settings.minWords });
      new DiffPreviewModal(this.app, core, result, () => {
      }).open();
    } catch (err) {
      new import_obsidian.Notice(`SplitNote: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
};
