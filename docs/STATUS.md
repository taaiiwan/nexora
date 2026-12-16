# Nexora: build status and handoff

Read this first when resuming. The project lives in `/home/claude/nexora` (not `quantanor`; that older
folder is gone and nothing needs recovering). There is no Git repo. Source archives are saved to
`/mnt/user-data/outputs/` (`nexora-source-<label>.zip`, newest is `nexora-source-latest.zip`).

## Commands

| Command | What it does |
|---|---|
| `node scripts/build.cjs` | Production build into `dist/` (also scans for secrets) |
| `node scripts/lint.cjs` | Project lint (house rules, not ESLint) |
| `npx tsc -p tsconfig.sandbox.json --noEmit` | Type-check everything (sandbox shims stand in for @types/react) |
| `npx tsc -p tsconfig.lib.json --noEmit` | Type-check `src/lib`, `server` and `tests` |
| `node --experimental-strip-types --test "tests/**/*.test.ts"` | Unit and server tests |
| `node scripts/test-db.cjs` | Database tests on a throwaway PostgreSQL 16 |
| `node scripts/e2e.cjs` | Real-browser checks (Playwright + Chromium) |
| `node scripts/make-preview.cjs` | Build `preview/` for the hosted preview (publish with the Artifact tool) |

Package installs are blocked in this sandbox. `node_modules` is a symlink to `/opt/npm-tools/node_modules`.

## State

| Area | State |
|---|---|
| Design tokens, palette, Flow Mark, sculpture, favicons | Done |
| Landing page | Done; its "Available" and "Planned" labels were checked against the tests below |
| App core: router, context, UI kit, shell | Done |
| Domain model, validation, prompt builder, provider contract | Done |
| Drafter (guided and free text to a structured config) | Done (templates, not an AI model) |
| Demo backend and samples | Done (`tests/backend.test.ts`) |
| Pages: Auth, Legal, Dashboard, Create hub, Describe, Guided, Review, MyNexorans, Chat, Explore, ListingDetail, Settings, NotFound | Done; each has a browser spec in `scripts/e2e/` |
| `supabase/` schema, RLS and DB tests | Written and tested on local PostgreSQL 16; **not applied to a real project, not connected to the app** (`docs/DATABASE.md`) |
| `server/` model-call handler and two provider adapters | Written and tested with fakes; **never run against a real provider or Supabase, not connected to the app** (`docs/SERVER.md`) |
| README and docs | Written |
| Supabase-backed `Backend` for the browser | **Not built.** This is the next real step |

## Last full run (1 December 2026)

| Check | Result |
|---|---|
| `node scripts/build.cjs` | Built; no secrets found in the output |
| `node scripts/lint.cjs` | Passed (64 source files) |
| `tsc` (app and lib/server/tests configs) | No errors |
| Unit and server tests | 89 of 89 passed |
| Database tests (PostgreSQL 16) | 179 of 179 passed |
| Browser tests (Chromium) | 93 of 93 passed: auth 12, app 12, landing 13, create 21, chat 16, Explore 15, shell 4 |

Hosted preview republished from this build. The browser tests ran against the same build served locally;
the hosted page itself was not opened in a browser from here.

## What is mocked, what needs credentials

- Demo backend: everything lives in the browser (localStorage). No real security. Labelled in the UI.
- Demo replies: template text, flagged `demo: true`, labelled "Demo reply". Never presented as AI.
- Real model replies need a Supabase project, the server running, a provider (`AI_PROVIDER`, `AI_API_KEY`,
  `AI_MODEL`) and the Supabase-backed browser `Backend`. None of those are joined yet.

## Reference image

The Flow Mark reference image from the user's design discussion never reached this workspace. The sculpture
is an original design from the written brief. If the user attaches the image, compare and adjust
`src/brand/flow-design.ts`.

## Working rules learned the hard way

- Sessions can be cut off by the usage limit. Work alone, in small steps, and save an archive plus a short
  status message after every milestone. Do not spawn parallel helpers.
- Do not tell the user the project is gone without checking `/home/claude/nexora` first.
- Do not claim a feature is "Available" on the landing page until a browser test shows it working.
