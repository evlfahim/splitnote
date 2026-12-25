# SplitNote

**SplitNote finds notes that have drifted past one topic, proposes clean cuts, then rewrites every backlink, embed and block-reference across your vault — and leaves a redirect stub behind — so splitting never orphans a link.**

Local-first, zero-dependency core, no account, no cloud. Works as a CLI today and as an Obsidian plugin.

## Why it's better

| Tool | What it does | What it misses |
| --- | --- | --- |
| Obsidian rename/merge + manual cut-paste | Moves content by hand | Leaves dangling links and unresolved references |
| obsidian-umbra | Mines daily notes into concept notes | Only adds new links — never repairs existing backlinks/embeds or leaves redirects |
| Folio | Write/Split pane | No semantic segmentation, no link repair, no undo |
| Cloud-API summarisers | Summarise notes via an API | Needs an account and leaks personal notes |
| One-shot "split this note" scripts | Splits a note | No dry-run diff, no transaction log, no audit or revert |

SplitNote's edge: **link repair, not orphaning**. Every backlink, embed and block-reference in the vault is rewritten to the fragment that actually contains the target, and the original file becomes a redirect stub so old links, bookmarks and search hits still resolve.

## Features

- **Topic drift detection** — heading/frontmatter boundaries + sliding-window TF-IDF cosine valley detection; ranked cut points with a confidence score per candidate. No model required.
- **Optional local LLM pass** — Ollama over `fetch` (any model) names segments and rewrites awkward transitions; fully skippable, mocked in tests.
- **Full wikilink grammar** — `[[Note]]`, `[[Note|alias]]`, `![[Note#heading]]`, `[[Note#^block-id]]`, nested paths; links inside code fences and frontmatter are never rewritten.
- **Link repair** — note-level links → primary fragment; heading/block-level links → the fragment containing that block; aliases preserved.
- **Redirect stub** — original file replaced with `splitnote-redirect` frontmatter listing both fragments.
- **Dry-run + JSON** — `--dry-run` prints a unified diff of every file it would touch; `--json` for machine consumers.
- **Transaction log + undo** — every split is recorded; `splitnote undo` restores the vault byte-identically (verified by test).
- **Audit report** — ranked candidates, dangling-link count, redirect stubs, fragment collisions, oversized-note list (markdown or JSON).
- **Injectable VaultAdapter** — pure core with zero Obsidian/fs imports; node:fs for the CLI, Obsidian's `Vault` for the plugin.
- **Idempotent, collision-safe naming** — `Note — Topic`, `Note — Topic 2`, configurable filename template.
- **Frontmatter inheritance** — tags, aliases and custom properties copied to fragments or kept on the parent, per config.

## Install and run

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

Common flags: `--vault <dir>` (required), `--min-words <n>` (default 30), `--json`, `--dry-run` (split), `--model <name>` (Ollama model, optional).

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

## Tests

```sh
npm test                  # full suite (vitest)
npm test -- tokenizer     # single module filter
npm run build             # build core + CLI
npm run build:plugin      # build the Obsidian plugin
```

Tests run fully offline (the Ollama adapter is mocked).

## Obsidian plugin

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
