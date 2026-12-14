# PromptDiff Studio

A private workspace for comparing prompts, drafts, and LLM outputs. Everything runs in your browser; experiments are stored in IndexedDB. No API keys, login, database server, analytics, or runtime third-party requests.

## Run locally

Requires Node.js 20.9+ and npm.

```sh
npm install
npm run dev
```

Open http://localhost:3000. Two editable sample experiments are seeded automatically in an empty database.

```sh
npm run typecheck
npm test
npm run build
npm start
# After building, run the browser suite:
npm run test:e2e
```

`npm start` serves the production `out/` directory. The browser suite uses Playwright Chromium; install it with `npx playwright install chromium` if unavailable. The app can also be hosted on any static HTTP server. Serve it over localhost or HTTPS for clipboard and UUID APIs; opening `index.html` directly is unsupported.

## Workspace

- Search experiment titles, tags, prompts, outputs, and notes. Filter by tag.
- Create a blank experiment or use Code Review, PRD Generator, JSON Extractor, or Summarization templates.
- Edit prompt or output pairs, compare characters/words/lines/estimated tokens, and inspect split or unified diffs. Editors scroll together; drag the grip below them or use its arrow keys to resize both.
- Score custom criteria from 1–5 with 1–5 weights. The weighted average recommends a winner; a manual override persists independently. Swapping variants also swaps titles, notes, scores, and any explicit winner.
- Preview, copy, or download a Markdown report. Export all experiments to JSON for backups and transfer.
- Import JSON with full schema validation. Imports are atomic; existing IDs become new copies. Reset Demo Data restores only the two sample IDs and preserves other experiments.

| Shortcut                             | Action                               |
| ------------------------------------ | ------------------------------------ |
| Ctrl/Cmd + K                         | Focus experiment search              |
| Ctrl/Cmd + Enter                     | Toggle diff preview and open Compare |
| Alt + S                              | Swap variants and evaluation scores  |
| Left/Right arrows on workspace tabs  | Switch tabs                          |
| Up/Down arrows on editor resize grip | Resize both editors                  |

## Architecture

- `src/app/`: Next.js App Router shell, metadata, styling, and a static 404 page. `output: 'export'` produces a zero-backend static build.
- `src/components/sidebar/`: archive navigation, search, and template picker.
- `src/components/workspace/`: comparison editors, metrics, aligned diffs, rubric, and report views.
- `src/lib/`: typed domain modules. `diff.ts`, `metrics.ts`, `scoring.ts`, `export.ts`, and `templates.ts` have no React dependencies and are unit-tested.
- `src/lib/db.ts`: Dexie schema and atomic first-run demo seeding. `dexie-react-hooks` observes the saved experiment collection for sidebar updates.
- `src/lib/persistence.ts` and `src/hooks/useExperiment.ts`: optimistic editing with serialized IndexedDB writes, visible save status, and retry. The shared write queue orders autosaves with reset and export operations.
- `tests/`: domain/storage tests with Vitest and fake IndexedDB, plus real-browser workflows against the production static build.

The experiment object is the archive contract: variants, tags, rubric criteria, an optional manual winner (`null` means automatic), and creation/update timestamps. No prompt or output is executed or sent to an LLM.

## Local-first storage and trade-offs

IndexedDB is scoped to the browser profile and origin (including port). Your experiments do not sync between devices or browsers. Clearing site data, private browsing restrictions, or browser eviction can remove local data; use **Export all** to keep backups. Storage failures display feedback and a retry action. Allow pending saves to finish before closing the page.

The static app needs its assets loaded from a local or hosted server. Once open, comparison and storage work without network access. It does not install a service worker or promise that a hosted page can be reopened offline. Fonts are bundled locally.

Tokens use `ceil(UTF-16 character count / 4)`, a rough estimate rather than a model tokenizer. Words are whitespace-delimited. Empty text has zero lines; a trailing newline starts a final empty line. Deltas always mean B minus A, and percentages from an empty baseline read “new.”

Diffs use jsdiff's Myers algorithm at line level, with word refinement for changed line pairs. Line endings normalize to LF. Ignore Whitespace ignores leading/trailing line whitespace (not internal spacing); the similarity metric collapses all whitespace when that option is enabled. Similarity uses the character-bigram Dice coefficient, not semantic similarity or model quality.

Diff computation has time/edit-distance bounds. Very large or dissimilar changes fall back to whole-line highlights; all text is preserved. Word refinement has an additional time and size budget. Diff output renders 300 aligned rows at a time, with “Show next” controls, and deferred React values keep typing responsive. Highly dissimilar line sets are paired by position in the fallback. This favors responsiveness over a minimal edit script for pathological inputs.

JSON import accepts a version-1 PromptDiff envelope or an array of experiment objects. It limits files to 20 MB, 1,000 experiments, 100 criteria per experiment, and 1,000,000 characters per text field. It rejects invalid nested fields, dates, duplicate IDs, and scores/weights outside 1–5 before writing anything. Reports escape metadata and use dynamically sized code fences; the Markdown preview does not render raw HTML.
