import { readFile, writeFile, readdir, stat, unlink, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import type { VaultAdapter } from '@splitnote/core';

export class FsVault implements VaultAdapter {
  constructor(private root: string) {}
  private abs(p: string) { return join(this.root, p); }
  async read(p: string) { return readFile(this.abs(p), 'utf8'); }
  async write(p: string, content: string) {
    const a = this.abs(p);
    await mkdir(dirname(a), { recursive: true });
    await writeFile(a, content, 'utf8');
  }
  async exists(p: string) {
    try { await stat(this.abs(p)); return true; } catch { return false; }
  }
  async list(prefix = '') {
    const out: string[] = [];
    const walk = async (dir: string, rel: string) => {
      let entries;
      try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (e.name === '.splitnote' || e.name === 'node_modules' || e.name === '.git') continue;
        const r = rel ? rel + '/' + e.name : e.name;
        if (e.isDirectory()) await walk(join(dir, e.name), r);
        else if (e.isFile() && r.startsWith(prefix)) out.push(r);
      }
    };
    await walk(this.root, '');
    return out.sort();
  }
  async rename(from: string, to: string) {
    const { rename } = await import('node:fs/promises');
    const a = this.abs(from), b = this.abs(to);
    await mkdir(dirname(b), { recursive: true });
    await rename(a, b);
  }
  async delete(p: string) {
    await unlink(this.abs(p));
    // remove now-empty parent dir if it was created by us (best effort)
    const dir = dirname(this.abs(p));
    try {
      const { readdir } = await import('node:fs/promises');
      if ((await readdir(dir)).length === 0 && dir !== this.root) await (await import('node:fs/promises')).rmdir(dir);
    } catch { /* ignore */ }
  }
}
