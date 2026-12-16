# Nexora

**Intelligence, organized.** Nexora is a web platform for creating, chatting with, managing and
(optionally) publishing your own AI assistants, called **Nexorans**. Nexora is the platform; a
Nexoran is one assistant.

This repository is an early, honest build. Read "What is real today" before relying on anything.

## What is real today

| Area | State | Evidence |
|---|---|---|
| Landing page, Flow Mark brand, design system | Built | Browser tests, screenshots at desktop, tablet and 320px phone |
| Sign up, sign in, sign out, delete account | Built, **demo mode** (accounts live in this browser only) | `scripts/e2e/auth.e2e.cjs`, `app.e2e.cjs` |
| Create a Nexoran by six guided steps, or by describing it | Built. The first draft is made from **templates, not an AI model** | `create.e2e.cjs`, `tests/suggest.test.ts` |
| Shared review screen, edit, delete | Built | `create.e2e.cjs` |
| Chat with history, rename and delete conversations | Built, **demo mode**. Replies are template text labelled "Demo reply" | `chat.e2e.cjs` |
| Publish to Explore, search, categories, save, report | Built, **demo mode** (only this browser's data plus eight clearly labelled samples) | `explore.e2e.cjs` |
| Database schema with row level security | **Written and tested** against a throwaway PostgreSQL 16, **not connected to the app** | `npm run test:db` (see `docs/DATABASE.md`) |
| Server that calls a model (Anthropic or OpenAI-compatible) | **Written and tested** with fake providers and a fake database, **never run against a real provider or a real Supabase project**, **not connected to the app** | `tests/server*.test.ts` (see `docs/SERVER.md`) |
| Real model replies in the app | **Not available yet.** Needs the two items above joined to the browser app | |
| Local models, desktop apps, agents, payments, several providers at once, training | **Out of scope** for this stage | |

The app never fabricates an AI reply. In demo mode a reply is a template and says so. If no provider is
configured, chat says so instead of pretending.

## Run it

Needs Node 22+. No package installs are needed in this repository's sandbox (`node_modules` is provided).

```
node scripts/build.cjs          # build into dist/
node scripts/serve.cjs          # serve dist/ locally; visit the printed address
```

To look at it from a phone or another laptop on your own Wi-Fi, see `docs/LOCAL_NETWORK.md`
(`node scripts/serve.cjs --lan --port 3000`). By default the server only listens on your own computer.

Useful addresses (the query string goes before the `#`):

- `?provider=none#/app`: simulate "no provider configured".
- `?delay=1500#/app`: slow the demo replies so loading states are visible.
- In a demo chat, a message starting with `/simulate-error` makes the demo provider fail, to show the error and retry states.

## Test it

```
node --experimental-strip-types --test "tests/**/*.test.ts"   # unit and server tests
node scripts/test-db.cjs                                        # database tests (needs PostgreSQL 16 binaries)
node scripts/e2e.cjs                                            # real-browser tests (Playwright + Chromium)
node scripts/lint.cjs                                           # house-rule lint
npx tsc -p tsconfig.sandbox.json --noEmit                       # typecheck the app
npx tsc -p tsconfig.lib.json --noEmit                           # typecheck src/lib and tests
```

`docs/STATUS.md` records the last full run.

## How it is built

- React 19 and TypeScript, bundled by `scripts/build.cjs` (esbuild). Hand-written CSS with design tokens in
  `src/styles/tokens.css`. A hash router, so it can be hosted as static files.
- Everything the pages know goes through one `Backend` interface (`src/lib/backend.ts`). Today the only
  implementation is the browser demo (`src/lib/demo/`). The Supabase schema in `supabase/` and the chat
  server in `server/` mirror the same rules so a hosted backend can replace it without changing the pages.
- Palette: `#121212`, `#0A0A0A`, `#191919`, `#222222`, `#292929`, champagne `#B09A78`, bright call-to-action
  `#E0C39A`, soft blue `#8FA9FF`, text `#F0F0F0` and `#8A8A8A`.
- The Flow Mark (`src/components/FlowMark.tsx`, `FlowSculpture.tsx`) is an original sculpture of interwoven
  bands, with a simplified symbol for the navigation bar and favicon.

Folders: `src/` the app, `server/` the chat API, `supabase/` migrations and SQL tests, `tests/` unit tests,
`scripts/` build, lint and test runners, `docs/` architecture, database, server and status notes.

## Security notes

- Secrets are read by `server/config.ts` only. The browser build never contains a key; `scripts/build.cjs`
  scans the output for key-shaped strings and fails if it finds one. `.env` files are git-ignored;
  `.env.example` lists names only.
- Demo mode has **no real security**: data sits in `localStorage`. It is labelled in the app.
- In the database design, every table has row level security, a person sees only their own rows, other
  people see a Nexoran only through the `public_listings` view (which has no instructions, rules or owner
  id), and chat messages can only be written by the server.
- The privacy and terms pages are **drafts that no lawyer has reviewed**, and say so.

## Environment variables

See `.env.example`. Demo mode needs none. The server needs the three Supabase settings; a model provider is
optional (without one, chat answers "not configured").
