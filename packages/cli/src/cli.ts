import { Command } from 'commander';
import {
  CORE_VERSION, buildIndex, buildSplitPlan, segment, applySplit, undoLast,
  OllamaTransport, nameSegments, type VaultAdapter,
} from '@splitnote/core';
import { FsVault } from './vault.js';

function vaultFor(opts: { vault: string }): FsVault {
  return new FsVault(opts.vault);
}

function fmtDiff(files: { path: string; before: string | null; after: string }[]): string {
  const out: string[] = [];
  for (const f of files) {
    out.push(`--- ${f.path}`);
    out.push(`+++ ${f.path}`);
    const before = (f.before ?? '').split('\n');
    const after = f.after.split('\n');
    const max = Math.max(before.length, after.length);
    for (let i = 0; i < max; i++) {
      const b = i < before.length ? before[i] : undefined;
      const a = i < after.length ? after[i] : undefined;
      if (b === a) { if (a !== undefined) out.push(` ${a}`); }
      else {
        if (b !== undefined) out.push(`-${b}`);
        if (a !== undefined) out.push(`+${a}`);
      }
    }
    out.push('');
  }
  return out.join('\n');
}

function planFiles(vault: VaultAdapter, notePath: string, plan: ReturnType<typeof buildSplitPlan>) {
  const files: { path: string; before: string | null; after: string }[] = [];
  const parentFile = notePath.replace(/\.md$/i, '') + '.md';
  for (const frag of plan.fragments) {
    files.push({ path: frag.path + '.md', before: null, after: frag.content });
  }
  files.push({ path: parentFile, before: null, after: plan.parentContent });
  return files;
}

async function cmdScan(opts: { vault: string; minWords: number; json: boolean }) {
  const vault = vaultFor(opts);
  const index = await buildIndex(vault);
  const candidates = [];
  for (const note of index.notes.values()) {
    const content = await vault.read(note.filePath);
    const { cutPoints, segments } = segment(content, { minWords: opts.minWords });
    if (segments.length > 1) {
      candidates.push({ path: note.path, wordCount: note.wordCount, segments: segments.length, cuts: cutPoints.length, topConfidence: Math.max(...cutPoints.map(c => c.confidence), 0) });
    }
  }
  candidates.sort((a, b) => b.segments - a.segments || b.wordCount - a.wordCount);
  if (opts.json) { console.log(JSON.stringify({ candidates, unresolvedLinks: index.unresolved.length }, null, 2)); return; }
  if (candidates.length === 0) { console.log('No split candidates found.'); return; }
  console.log('Split candidates:');
  for (const c of candidates) console.log(`  ${c.path}  (${c.wordCount} words, ${c.segments} segments, ${c.cuts} cuts, top confidence ${c.topConfidence.toFixed(2)})`);
  console.log(`\nUnresolved links: ${index.unresolved.length}`);
}

async function cmdPropose(opts: { vault: string; note: string; minWords: number; json: boolean; model?: string }) {
  const vault = vaultFor(opts);
  const notePath = opts.note.replace(/\.md$/i, '');
  const filePath = notePath + '.md';
  if (!(await vault.exists(filePath))) throw new Error(`Note not found: ${filePath}`);
  const source = await vault.read(filePath);
  const existing = new Set((await vault.list()).filter(f => f.toLowerCase().endsWith('.md')).map(f => f.replace(/\.md$/i, '')));
  const plan = buildSplitPlan(source, notePath, { minWords: opts.minWords, existingPaths: existing });
  if (opts.model) {
    const transport = new OllamaTransport({ model: opts.model });
    try {
      const titles = await nameSegments(transport, plan.segments.map(s => ({ index: s.index, title: s.title, text: s.text })));
      // rebuild plan with LLM titles by re-running writer with overridden titles is complex;
      // instead annotate the plan output
      plan.fragments.forEach((f, i) => { f.title = titles[i] ?? f.title; });
    } catch (e) {
      console.error(`LLM naming failed (${(e as Error).message}); using heuristic titles.`);
    }
  }
  if (opts.json) {
    console.log(JSON.stringify({ notePath, fragments: plan.fragments.map(f => ({ path: f.path, title: f.title })), parentContent: plan.parentContent, segments: plan.segments.length }, null, 2));
    return;
  }
  console.log(`Proposed split for "${notePath}" (${plan.segments.length} segments):`);
  for (const f of plan.fragments) console.log(`  - ${f.path}`);
  console.log('\n--- parent stub ---');
  console.log(plan.parentContent);
}

async function cmdSplit(opts: { vault: string; note: string; minWords: number; dryRun: boolean; json: boolean; model?: string }) {
  const vault = vaultFor(opts);
  const notePath = opts.note.replace(/\.md$/i, '');
  const filePath = notePath + '.md';
  if (!(await vault.exists(filePath))) throw new Error(`Note not found: ${filePath}`);
  const source = await vault.read(filePath);
  const existing = new Set((await vault.list()).filter(f => f.toLowerCase().endsWith('.md')).map(f => f.replace(/\.md$/i, '')));
  const plan = buildSplitPlan(source, notePath, { minWords: opts.minWords, existingPaths: existing });
  if (plan.fragments.length <= 1) {
    if (opts.json) console.log(JSON.stringify({ notePath, split: false, reason: 'single-segment note' }, null, 2));
    else console.log('Note is single-topic; nothing to split.');
    return;
  }
  if (opts.dryRun) {
    const files = planFiles(vault, notePath, plan);
    // capture before-state for diff
    for (const f of files) {
      if (f.path === filePath) f.before = source;
      else if (!(await vault.exists(f.path))) f.before = null;
      else f.before = await vault.read(f.path);
    }
    if (opts.json) {
      console.log(JSON.stringify({ notePath, dryRun: true, files: files.map(f => ({ path: f.path, before: f.before, after: f.after })) }, null, 2));
      return;
    }
    console.log(fmtDiff(files));
    return;
  }
  const tx = await applySplit(vault, { notePath, plan });
  if (opts.json) console.log(JSON.stringify({ notePath, split: true, transactionId: tx.id, fragments: plan.fragments.map(f => f.path) }, null, 2));
  else {
    console.log(`Split "${notePath}" into ${plan.fragments.length} fragments:`);
    for (const f of plan.fragments) console.log(`  - ${f.path}`);
    console.log(`Transaction ${tx.id} recorded.`);
  }
}

async function cmdUndo(opts: { vault: string; json: boolean }) {
  const vault = vaultFor(opts);
  const tx = await undoLast(vault);
  if (opts.json) console.log(JSON.stringify({ undone: tx ? tx.id : null }, null, 2));
  else console.log(tx ? `Undid transaction ${tx.id} (${tx.files.length} files restored).` : 'No transactions to undo.');
}

async function cmdReport(opts: { vault: string; json: boolean; minWords: number }) {
  const vault = vaultFor(opts);
  const index = await buildIndex(vault);
  const candidates = [];
  for (const note of index.notes.values()) {
    const content = await vault.read(note.filePath);
    const { cutPoints, segments } = segment(content, { minWords: opts.minWords });
    if (segments.length > 1) {
      candidates.push({ path: note.path, wordCount: note.wordCount, segments: segments.length, cuts: cutPoints.length, topConfidence: Math.max(...cutPoints.map(c => c.confidence), 0) });
    }
  }
  candidates.sort((a, b) => b.segments - a.segments);
  const redirectStubs: string[] = [];
  const collisions: string[] = [];
  for (const note of index.notes.values()) {
    const content = await vault.read(note.filePath);
    if (/^---[\s\S]*?splitnote-redirect:\s*true[\s\S]*?---/m.test(content)) redirectStubs.push(note.path);
  }
  // fragment collisions: notes whose title contains ' — ' (fragment-like)
  for (const note of index.notes.values()) {
    if (note.title.includes(' — ')) collisions.push(note.path);
  }
  const oversized = [...index.notes.values()].filter(n => n.wordCount >= 200).map(n => ({ path: n.path, wordCount: n.wordCount })).sort((a, b) => b.wordCount - a.wordCount);
  const report = {
    candidates,
    danglingLinks: index.unresolved.map(u => ({ source: u.source, target: u.link.path })),
    redirectStubs,
    fragmentCollisions: collisions,
    oversizedNotes: oversized,
  };
  if (opts.json) { console.log(JSON.stringify(report, null, 2)); return; }
  console.log('SplitNote audit report');
  console.log(`\nCandidates (${candidates.length}):`);
  for (const c of candidates) console.log(`  ${c.path} — ${c.segments} segments, ${c.cuts} cuts (top confidence ${c.topConfidence.toFixed(2)})`);
  console.log(`\nDangling links: ${report.danglingLinks.length}`);
  for (const d of report.danglingLinks) console.log(`  ${d.source} -> ${d.target}`);
  console.log(`\nRedirect stubs: ${redirectStubs.length}`);
  for (const s of redirectStubs) console.log(`  ${s}`);
  console.log(`\nFragment collisions: ${collisions.length}`);
  for (const c of collisions) console.log(`  ${c}`);
  console.log(`\nNotes still too big (>=200 words): ${oversized.length}`);
  for (const o of oversized) console.log(`  ${o.path} (${o.wordCount} words)`);
}

const program = new Command();
program.name('splitnote').description('Local-first note splitter').version(CORE_VERSION);

program.command('scan').description('List split candidates')
  .requiredOption('--vault <dir>', 'vault directory')
  .option('--min-words <n>', 'minimum words for a note to be a candidate', '30')
  .option('--json', 'JSON output')
  .action((opts) => cmdScan({ vault: opts.vault, minWords: parseInt(opts.minWords, 10), json: !!opts.json }));

program.command('propose').description('Show proposed split for a note')
  .requiredOption('--vault <dir>', 'vault directory')
  .requiredOption('--note <path>', 'note path (relative, no ext)')
  .option('--min-words <n>', 'minimum words', '30')
  .option('--model <name>', 'Ollama model for LLM naming (optional)')
  .option('--json', 'JSON output')
  .action((opts) => cmdPropose({ vault: opts.vault, note: opts.note, minWords: parseInt(opts.minWords, 10), json: !!opts.json, model: opts.model }));

program.command('split').description('Split a note')
  .requiredOption('--vault <dir>', 'vault directory')
  .requiredOption('--note <path>', 'note path (relative, no ext)')
  .option('--min-words <n>', 'minimum words', '30')
  .option('--model <name>', 'Ollama model for LLM naming (optional)')
  .option('--dry-run', 'show diff without writing')
  .option('--json', 'JSON output')
  .action((opts) => cmdSplit({ vault: opts.vault, note: opts.note, minWords: parseInt(opts.minWords, 10), dryRun: !!opts.dryRun, json: !!opts.json, model: opts.model }));

program.command('undo').description('Undo the last split')
  .requiredOption('--vault <dir>', 'vault directory')
  .option('--json', 'JSON output')
  .action((opts) => cmdUndo({ vault: opts.vault, json: !!opts.json }));

program.command('report').description('Audit report')
  .requiredOption('--vault <dir>', 'vault directory')
  .option('--min-words <n>', 'minimum words', '30')
  .option('--json', 'JSON output')
  .action((opts) => cmdReport({ vault: opts.vault, minWords: parseInt(opts.minWords, 10), json: !!opts.json }));

program.parseAsync().catch((e) => { console.error(`Error: ${e.message}`); process.exit(1); });
