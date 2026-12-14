# PromptDiff Studio

A private workspace for comparing prompts, drafts, and LLM outputs. Everything runs in your browser; experiments are stored in IndexedDB. No API keys, login, database server, analytics, or runtime third-party requests.

## Run locally

Requires Node.js 24+ and npm. `.nvmrc` selects Node 24.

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

`npm start` serves the production `out/` directory for a quick local check. Browser tests use temporary HTTPS (OpenSSL required) so all engines exercise the production CSP unchanged. The browser suite runs Chromium, Firefox, and WebKit; install them with `npx playwright install --with-deps chromium firefox webkit` if unavailable. Deploy the generated `out/` directory over HTTPS; `wrangler.jsonc` configures Cloudflare Workers Static Assets. Serve it over localhost or HTTPS for clipboard and UUID APIs; opening `index.html` directly is unsupported.

## Workspace

- Search experiment titles, tags, prompts, outputs, and notes. Filter by tag.
- Create a blank experiment or use Code Review, PRD Generator, JSON Extractor, or Summarization templates.
- Edit prompt or output pairs, compare characters/words/lines/estimated tokens, and inspect split or unified diffs. Editors scroll together; drag the grip below them or use its arrow keys to resize both.
- Score custom criteria from 1–5 with 1–5 weights. The weighted average recommends a winner; a manual override persists independently. Swapping variants also swaps titles, notes, scores, and any explicit winner.
- Preview, copy, or download a Markdown report. Export all experiments to JSON for backups and transfer.
- Import JSON with full schema validation. Imports are atomic; existing IDs become new copies. Large backups are split into individually restorable parts; download and retain every part. Reset Demo Data restores only the two sample IDs and preserves other experiments.

| Shortcut                             | Action                               |
| ------------------------------------ | ------------------------------------ |
| Ctrl/Cmd + K                         | Focus experiment search              |
| Ctrl/Cmd + Enter                     | Toggle diff preview and open Compare |
| Alt + S                              | Swap variants and evaluation scores  |
| Left/Right arrows on workspace tabs  | Switch tabs                          |
| Up/Down arrows on editor resize grip | Resize both editors                  |

## Interaction and accessibility

The dark workspace uses bundled Geist for interface text and Geist Mono for editors and numeric comparisons. A translucent sticky toolbar keeps navigation available as the document scrolls. Press feedback is immediate; the active tab indicator and mobile navigation use critically damped springs from the locally bundled Motion library.

On mobile, open navigation with the sidebar button and drag its grip left to dismiss. The drawer follows the pointer, projects release momentum, and can reverse before settling. Escape and the close button provide keyboard alternatives. Navigation contains focus, prevents background interaction while open, and restores focus when dismissed. Native dialogs share a named, animated surface with focus restoration; closing surfaces release input immediately while their visual exit finishes. Editor resizing remains directly tied to the pointer and also supports arrow keys.

Reduced motion replaces surface movement with short opacity changes and makes the tab indicator immediate. Reduced transparency and increased contrast use solid chrome without blur; increased contrast also strengthens borders and muted text. These preferences are independent.

## Architecture

- `src/app/`: Next.js App Router shell, metadata, styling, and a static 404 page. `output: 'export'` produces a zero-backend static build.
- `src/components/sidebar/`: archive navigation, search, and template picker.
- `src/components/workspace/`: comparison editors, metrics, aligned diffs, rubric, and report views.
- `src/lib/`: typed domain modules. `diff.ts`, `metrics.ts`, `scoring.ts`, `export.ts`, and `templates.ts` have no React dependencies and are unit-tested.
- `src/lib/db.ts`: Dexie schema and atomic first-run demo seeding. `dexie-react-hooks` observes the saved experiment collection for sidebar updates.
- `src/lib/drafts.ts` and `src/hooks/useExperiment.ts`: editor-independent draft sessions, local recovery, visible save status, retry, and conflict resolution. Pending drafts survive navigation; sessionStorage recovery survives reloads in the same tab when space permits. The global write queue orders autosaves with reset and export operations.
- `src/lib/merge.ts` and `saveExperiment()` in `db.ts`: three-way merging inside one IndexedDB write transaction. Independent field edits merge; competing edits are preserved for an explicit resolution. Revision tokens are internal persistence metadata and are omitted from exported JSON.
- `tests/`: domain/storage tests with Vitest and fake IndexedDB, plus real-browser workflows against the production static build.

The experiment object is the archive contract: variants, tags, rubric criteria, an optional manual winner (`null` means automatic), and creation/update timestamps. No prompt or output is executed or sent to an LLM.

## Local-first storage and trade-offs

IndexedDB is scoped to the browser profile and origin (including port). Your experiments do not sync between devices or browsers. Clearing site data, private browsing restrictions, or browser eviction can remove local data; use **Export all** to keep backups. Storage failures display feedback and a retry action. Allow pending saves to finish before closing the page. Open **Storage and backups** from the top bar to request persistent storage, inspect estimated usage, and export a JSON backup. The browser may deny persistent storage; even a grant does not protect against manually clearing site data or losing the device.

The static app needs its assets loaded from a local or hosted server. Once open, comparison and storage work without network access. It does not install a service worker or promise that a hosted page can be reopened offline. Fonts are bundled locally.

Tokens use `ceil(UTF-16 character count / 4)`, a rough estimate rather than a model tokenizer. Words are whitespace-delimited. Empty text has zero lines; a trailing newline starts a final empty line. Deltas always mean B minus A, and percentages from an empty baseline read “new.”

Diffs use jsdiff's Myers algorithm at line level, with word refinement for changed line pairs. Line endings normalize to LF. Ignore Whitespace ignores leading/trailing line whitespace (not internal spacing); the similarity metric collapses all whitespace when that option is enabled. Similarity uses the character-bigram Dice coefficient, not semantic similarity or model quality.

Diff computation has time/edit-distance bounds. Very large or dissimilar changes fall back to whole-line highlights; all text is preserved. Word refinement has an additional time and size budget. Diff output renders 300 aligned rows at a time, with “Show next” controls, and deferred React values keep typing responsive. Highly dissimilar line sets are paired by position in the fallback. This favors responsiveness over a minimal edit script for pathological inputs.

JSON import accepts a version-1 PromptDiff envelope or an array of experiment objects. Each file is bounded to 64 MB and 1,000 experiments, with up to 100 criteria per experiment. New or increased editor text is limited to 1,000,000 UTF-16 characters per field; imported legacy text above that limit is retained and can be backed up without truncation. Export validates records and splits larger archives by byte size and experiment count, matching the importer contract. An individual legacy experiment above the archive size limit requires a Markdown export and shortening before JSON archiving; the app reports this explicitly instead of producing an unrestorable file. It rejects invalid nested fields, dates, duplicate IDs, and scores/weights outside 1–5 before writing anything. Reports escape metadata and use dynamically sized code fences; the Markdown preview does not render raw HTML.

## Draft recovery and multiple tabs

A failed save stays in an editor-independent session, so switching experiments cannot discard it. A visible recovery shelf opens pending drafts. Drafts are also journaled to `sessionStorage` when possible. This is tab-local recovery, not a permanent backup: closing the tab can remove it, and browser storage limits may prevent journaling. When recovery storage is unavailable, the app retains the draft in memory, warns visibly, and guards leaving the page while edits are pending. Export a draft JSON file or Markdown report before closing a tab with failed saves.

Compatible edits to different fields merge automatically across tabs. Concurrent changes to the same field, tags, rubric, or verdict show a conflict. Download the draft, save it as a separate experiment, or explicitly confirm replacing it with the latest saved version. The app never resolves a conflict by silently overwriting the stored record. Export All includes separate recovery copies of pending drafts in addition to saved experiments.

## Production release

Run `npm run check`, `npm run build`, and `npm run test:e2e` before release. CI also audits dependencies and produces a static release artifact. The production build generates CSP hashes and response-header configuration for the bundled production server, compatible static hosts, and Caddy. Keep the generated headers with their matching build.

Cloudflare Workers is ready for deployment with `npx wrangler login` followed by `npm run deploy`. `npm run build:cloudflare` runs checks, builds the static export, and validates the deployment package without publishing it. `npm run deploy:check` validates the Worker package without credentials. The manual GitHub deployment workflow deploys only its passing release artifact. A live hostname is assigned by the Cloudflare account at deployment.

See [deployment/README.md](deployment/README.md) for HTTPS hosting, a stable production origin, caching rules, CI, Docker/Caddy setup, and rollback limits. Source is maintained in [muhammadsaid16/promptdiff](https://github.com/muhammadsaid16/promptdiff). Pushes run release checks; public DNS, TLS, and deployment-account settings must be verified on the real host.
