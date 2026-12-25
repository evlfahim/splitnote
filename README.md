# SplitNote

Local-first note splitter for Obsidian-style vaults. It finds notes that have grown past one topic, proposes cuts, then rewrites every backlink, embed and block-reference across the vault and leaves a redirect stub behind — so splitting never orphans a link.

Everything runs locally. The default segmenter is pure heuristic (heading/frontmatter boundaries + sliding-window TF-IDF cosine valley detection); an optional Ollama pass can name segments and rewrite transitions, fully skippable.

## What it does

- **Topic drift detection** — ranked cut points with a confidence score per candidate, no model required.
- **Link repair, not orphaning** — note-level links point to the primary fragment; block/heading-level links point to whichever fragment contains that block; aliases and display text are preserved; links inside code fences and frontmatter are never rewritten.
- **Redirect stub** — the original file is replaced with a `splitnote-redirect` frontmatter stub listing both fragments, so old links, bookmarks and search hits still resolve.
- **Dry-run + JSON** — `--dry-run` prints a unified diff of every file it would touch; `--json` emits machine-readable output.
- **Transaction log + undo** — every split is recorded; `splitnote undo` restores the vault byte-identically (verified by test).
- **Audit report** — ranked candidates, dangling-link count, redirect stubs, fragment collisions, and a "notes still too big" list, in markdown or JSON.

## Quick start (CLI)

```sh
npm install
npm run build

# scan a vault for candidates
node packages/cli/dist/cli.js scan --vault fixtures/vault

# preview a split (dry run, unified diff)
node packages/cli/dist/cli.js split --vault fixtures/vault --note "Project Alpha" --dry-run

# apply the split
node packages/cli/dist/cli.js split --vault fixtures/vault --note "Project Alpha"

# audit the vault
node packages/cli/dist/cli.js report --vault fixtures/vault

# undo the last split
node packages/cli/dist/cli.js undo --vault fixtures/vault
```

Or install the CLI globally from `packages/cli` (`npm link`) and use `splitnote ...` directly.

### Commands

| Command | Description |
| --- | --- |
| `scan` | List split candidates (notes with >1 segment) |
| `propose` | Show the proposed split for one note (fragments + parent stub) |
| `split` | Apply a split (`--dry-run` for a diff, `--json` for machine output) |
| `undo` | Restore the vault to its pre-split state |
| `report` | Audit report (markdown or `--json`) |

Common flags: `--vault <dir>` (required), `--min-words <n>` (default 30), `--json`, `--dry-run` (split), `--model <name>` (Ollama model for LLM naming, optional).

## Configuration

Core options (`SplitNoteConfig` / `WriterOptions`):

- `minWords` — notes shorter than this are skipped (default 30 in the CLI; 200 in the plugin).
- `filenameTemplate` — fragment filename template. Tokens: `{note}`, `{topic}`, `{index}`. Default `{note} — {topic}`. Collisions are deduped with a numeric suffix (`Note — Topic 2`).
- `inherit` — frontmatter inheritance per field, each one of `both` | `parent` | `fragments` | `none`:
  - `tags` (default `both`)
  - `aliases` (default `parent`)
  - `custom` (default `parent`)

CLI flags expose `--min-words` and `--model`; the plugin exposes `minWords` and `filenameTemplate` in its settings tab.

## Link-repair rules

- Grammar handled: `[[Note]]`, `[[Note|alias]]`, `![[Note#heading]]`, `[[Note#^block-id]]`, nested paths.
- Note-level links (no heading/block ref) → the primary fragment (first segment).
- Heading/block-level links → the fragment whose block range contains that heading/block.
- Aliases and display text are preserved.
- Links inside fenced code blocks and frontmatter are never rewritten.
- Unresolved links are flagged in the report, not silently rewritten.

## Running the test suite

```sh
npm test            # full suite (vitest)
npm test -- tokenizer   # single module filter
npm run build       # build core + CLI
npm run build:plugin    # build the Obsidian plugin
```

Tests run fully offline (the Ollama adapter is mocked).

## Turning it into an Obsidian plugin

The repo is a two-package workspace: `packages/core` (pure TS, zero Obsidian/fs imports — talks to the vault only through a `VaultAdapter` interface) and two thin shells.

The plugin (`packages/obsidian`) adapts Obsidian's `Vault` + `MetadataCache` to the same `VaultAdapter` interface:

- `ObsidianVaultAdapter` implements `read`/`write`/`exists`/`list`/`rename`/`delete` over `vault.read`, `vault.modify`, `vault.create`, `vault.rename`, `vault.delete`.
- `SplitNoteCore` is constructed with that adapter; the plugin adds a settings tab (`minWords`, `filenameTemplate`), a **Split note** command, and a diff-preview modal that calls `core.propose()` then `core.split()`.

Build and install:

```sh
npm run build:plugin   # esbuild -> packages/obsidian/main.js
```

Copy `packages/obsidian/main.js`, `manifest.json` and `styles.css` (if any) into your vault's `.obsidian/plugins/splitnote/` folder, then enable **SplitNote** in Settings → Community plugins.

## Known limitations

- The segmenter is heuristic; it can miss subtle topic drift or over-split borderline notes. The optional Ollama pass improves naming but not the cut points.
- The LLM pass is best-effort: if Ollama is unreachable, SplitNote falls back to heuristic titles and continues.
- `undo` restores the vault byte-identically only for the last recorded transaction; it does not support multi-step undo chains.
- The plugin targets Obsidian's desktop API; mobile support is untested.
- Fragment naming is sanitized (illegal filesystem characters replaced), so titles may differ slightly from the original heading text.
