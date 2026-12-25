import type { VaultAdapter } from './index';
import type { SplitPlan } from './writer';
import { buildRedirectStub } from './redirect';
import { repairVault } from './repair';

export interface TransactionFile {
  path: string;
  before: string | null; // null = file did not exist before the split
  after: string;
}

export interface SplitTransaction {
  id: string;
  timestamp: string;
  notePath: string;
  files: TransactionFile[];
}

export interface ApplySplitOptions {
  notePath: string;
  plan: SplitPlan;
  primaryPath?: string;
  logPath?: string; // default '.splitnote/transactions.json'
  parentFrontmatter?: string[];
}

const DEFAULT_LOG = '.splitnote/transactions.json';

async function readLog(vault: VaultAdapter, logPath: string): Promise<SplitTransaction[]> {
  if (!(await vault.exists(logPath))) return [];
  try {
    const raw = await vault.read(logPath);
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeLog(vault: VaultAdapter, logPath: string, txs: SplitTransaction[]): Promise<void> {
  if (txs.length === 0) {
    if (vault.delete) await vault.delete(logPath);
    return;
  }
  await vault.write(logPath, JSON.stringify(txs, null, 2));
}

export async function applySplit(vault: VaultAdapter, opts: ApplySplitOptions): Promise<SplitTransaction> {
  const logPath = opts.logPath ?? DEFAULT_LOG;
  const notePath = opts.notePath.replace(/\.md$/i, '');
  const parentFile = notePath.endsWith('.md') ? notePath : notePath + '.md';
  const before = new Map<string, string | null>();
  const files: TransactionFile[] = [];

  // capture before-state of parent + every file that will be repaired
  const filesBefore = new Map<string, string>();
  for (const f of await vault.list()) {
    if (f.toLowerCase().endsWith('.md')) filesBefore.set(f, await vault.read(f));
  }

  // write fragments
  for (const frag of opts.plan.fragments) {
    const p = frag.path + '.md';
    before.set(p, await vault.exists(p) ? await vault.read(p) : null);
    await vault.write(p, frag.content);
  }

  // write redirect stub at the original path
  const stub = buildRedirectStub({
    notePath,
    fragments: opts.plan.fragments,
    parentFrontmatter: opts.parentFrontmatter,
  });
  before.set(parentFile, await vault.exists(parentFile) ? await vault.read(parentFile) : null);
  await vault.write(parentFile, stub);

  // repair links across the vault
  await repairVault(vault, { notePath, fragments: opts.plan.fragments, primaryPath: opts.primaryPath });

  // capture after-state and build transaction
  const touched = new Set<string>([...before.keys()]);
  for (const f of filesBefore.keys()) {
    const after = await vault.read(f);
    if (after !== filesBefore.get(f)) touched.add(f);
  }
  for (const p of touched) {
    files.push({ path: p, before: before.has(p) ? before.get(p)! : filesBefore.get(p) ?? null, after: await vault.read(p) });
  }

  const tx: SplitTransaction = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    notePath,
    files,
  };
  const log = await readLog(vault, logPath);
  log.push(tx);
  await writeLog(vault, logPath, log);
  return tx;
}

export async function undoLast(vault: VaultAdapter, logPath: string = DEFAULT_LOG): Promise<SplitTransaction | null> {
  const log = await readLog(vault, logPath);
  if (log.length === 0) return null;
  const tx = log.pop()!;
  for (const f of tx.files) {
    if (f.before === null) {
      if (vault.delete) await vault.delete(f.path);
      else throw new Error('VaultAdapter.delete is required to undo a split that created files');
    } else {
      await vault.write(f.path, f.before);
    }
  }
  await writeLog(vault, logPath, log);
  return tx;
}
