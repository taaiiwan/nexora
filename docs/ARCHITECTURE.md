# Nexora: architecture and working agreements

Nexora ("Intelligence, organized.") is a web platform where people create,
chat with, manage and optionally publish their own AI assistants, called
**Nexorans**. Nexora is the platform; a Nexoran is one assistant. Formerly
"Quantanor": that name must not appear in anything customer-facing.

This file is the shared brief for everyone (and every agent) working in the repo.
Read it before writing code. Product spec: the Nexora master prompt (in the
conversation); the parts that bind engineering are summarised here.

## 1. Honesty rules (non-negotiable)

- **No fake AI.** Model calls happen only on a server with credentials in server
  environment variables. The browser build has two providers: `demo` (template
  replies, always labelled "Demo reply", `Message.demo = true`) and
  `unconfigured` (explains setup, never invents an answer).
- **Actual vs planned is always explicit.** Anything not built is labelled
  "Planned" in the UI and docs. No fake statistics, no invented testimonials.
- **The demo backend is not secure.** It stores data in the browser
  (localStorage) and exists so the product can be used and tested without
  credentials. Real security lives in `supabase/` (RLS) and `server/`.
- **Report with evidence.** A feature is done when a test or a real browser run
  shows it working, not when the screen exists.

## 2. Stack and constraints

- React 19 + TypeScript, bundled by esbuild (`scripts/build.cjs`), hand-written
  CSS on design tokens, hash router (`#/app/...`) so any static host works.
  No Next.js / Tailwind / Supabase client yet: the sandbox has **no network
  (npm install fails)**. Use only what is already in `node_modules`
  (a symlink to `/opt/npm-tools/node_modules`: react, react-dom, esbuild,
  playwright, typescript, @types/node). Do not try to install anything.
- TypeScript is "erasable syntax only": **no enums, no namespaces, no
  constructor parameter properties.** Import with explicit `.ts` / `.tsx`
  extensions. Use `import type` for types (`verbatimModuleSyntax`).
- `src/lib/**` and `src/brand/*.ts` are pure TypeScript with no DOM/React so
  `node --test` can run them directly (`node --experimental-strip-types`).
- There is no `@types/react`. `tsconfig.sandbox.json` maps react to hand-written
  shims in `scripts/shims/`; `npm run typecheck:sandbox` must pass. (On a
  machine with network, `npm install` then `npm run typecheck` uses real types.)
- Node 22. Chromium with WebGL (SwiftShader) is available through Playwright
  (`require('playwright')`), used for e2e tests and for rendering brand assets.
- Do not commit, push, or run git commands that change state. There is no repo yet.

## 3. Layout and ownership

```
public/            index.html template, favicon, brand/ images (generated)
scripts/           build, dev, serve, e2e, lint, test-db, brand tools
src/main.tsx       entry: builds provider + backend, mounts <App/>
src/app/           router, context (session, toasts), hooks, App (routes)
src/components/    ui kit (ui.tsx), Shell, icons, brand components
src/pages/         one file per route
src/lib/           pure logic: types, validation, backend contract, prompt,
                   drafter, demo backend, providers, format, storage
src/brand/         Flow Mark geometry, 2D mark, WebGL sculpture, palette
src/styles/        tokens.css (source of truth), base, components, shell, per-area css
server/            server-side chat handler and provider adapters (credentials live here only)
supabase/          SQL migrations and database tests
tests/             unit tests (node --test)
docs/              this file, BRAND.md, DATABASE.md, STATUS.md
```

Only edit files you own for your task. If you need a change in someone else's
file, say so in your report instead of making it.

## 4. Commands

| Command | Does |
|---|---|
| `npm run build` | Bundle to `dist/` (`--outdir=<dir>` or `NEXORA_OUT=<dir>` to build elsewhere, so parallel work does not collide) |
| `npm run dev` | Watch + serve with live reload |
| `npm run preview` | Serve `dist/` |
| `npm run typecheck:lib` | Type-check `src/lib` and `tests` (real, with node types) |
| `npm run typecheck:sandbox` | Type-check everything including TSX using the react shims |
| `npm test` | Unit tests |
| `npm run test:e2e` | Real-browser tests (`scripts/e2e/*.e2e.cjs`) |
| `npm run lint` | Project checks (`scripts/lint.cjs`): colour literals, old brand, unsafe patterns |
| `npm run test:db` | PostgreSQL tests of the Supabase schema (throwaway local cluster) |
| `npm run brand:render` | Render poster, OG image and favicons from the sculpture code |

## 5. Design system rules

- Dark only. Tokens in `src/styles/tokens.css`; palette mirror in
  `src/brand/palette.ts`. **No colour literals (hex, rgb(), hsl()) outside those
  two files and `src/brand/`.** Use semantic variables: `--bg --surface
  --surface-raised --line --ink --ink-2 --accent --accent-bright --blue ...`.
- Champagne (`--accent`) for brand details, selected headings, active states.
  Bright champagne (`--accent-bright`) for primary calls to action with
  `--ink-on-accent` text. Soft blue (`--blue`) sparingly. Muted borders instead
  of shadows or glows. No gradients beyond very subtle ones, no glassmorphism,
  small radii (`--r-sm/md/lg`), restrained motion, all of it disabled under
  `prefers-reduced-motion`.
- Type: DM Sans, self-hosted from `public/fonts/` (OFL; `@font-face` in base.css; no external font requests), system fallbacks. Headings
  light-to-regular weight, tight leading; the NEXORA wordmark is upper-case with
  wide tracking (`--track-caps`).
- Touch targets at least `--touch` (44px). Visible `:focus-visible` ring
  (`--focus`, 2px, offset). Body text 4.5:1, large text and control borders 3:1.
- Mobile first. Check 320, 390, 768, 1024, 1440 wide. No horizontal page scroll.

## 6. Contracts

### Domain and validation
`src/lib/types.ts` is the domain model (do not break it; extend carefully).
`src/lib/validation.ts` validates and normalises everything (forms and backend
use the same functions). `FieldErrors` maps field name to message.

### Backend (`src/lib/backend.ts`)
The only way the UI reaches data. Read its header comment: it is the
specification (ownership, privacy, error codes). Errors are `BackendError` with
a `code`, a person-readable `message`, and optional `fields` / `retryAfterSeconds`.

### Providers (`src/lib/provider.ts`)
`ChatProvider.complete()`; `ProviderError` codes. Browser: demo + unconfigured.
`src/main.tsx` picks the provider: `?provider=none` (query string, before the
`#`) selects unconfigured; `?delay=<ms>` sets the demo provider's delay.

### Data-layer exports (written by the data layer, used by pages)
- `src/lib/demo/index.ts`: `createDemoBackend(opts)`, `createDemoProvider(opts)`, `createUnconfiguredProvider()`
- `src/lib/prompt.ts`: `buildSystemPrompt(config)`: platform rules first, creator text fenced in `<assistant_configuration>` with tag neutralisation
- `src/lib/drafter.ts`: `GuidedAnswers`, `emptyGuidedAnswers()`, `draftFromGuided(a)`, `draftFromDescription(text)`, `composeInstructions(config)`, `suggestNames(a)`, `DRAFTER_NOTE`, `DESCRIBE_EXAMPLES`. Both creation routes yield an `AssistantConfig`. The drafter is template-based and must say so ("Drafted from templates, not by an AI model. Edit anything.")
- `src/lib/format.ts`: `timeAgo`, `formatDate`, `plural`, `truncate`
- `src/lib/storage.ts`: `safeStorage('local' | 'session')` returning a `KeyValueStorage` that falls back to memory when the browser blocks storage

### App (`src/app/`)
- Router: `useRoute()` -> `{ path, params, query }`, `navigate(to, { replace? })`, `<Link to>`; hash based. Routes: see section 7.
- Context: `useApp()` -> `{ backend, provider: { kind, label }, session, sessionReady, toast(kind, text), signOut() }`. Session follows `backend.onSessionChange`. Toast kinds: `success | error | info`. Identical toasts are de-duplicated; cleared on sign-out.
- `useAsync(fn, deps)` -> `{ data, error, loading, reload }` for loading/error states.
- Auth-required routes redirect to `#/signin?next=<encoded route>`; sign-in returns there.

### UI kit (`src/components/ui.tsx`, classes in `src/styles/components.css`)
`Button` (variants primary | secondary | ghost | danger; `loading`), `LinkButton`, `Link`,
`Field` (+ `TextInput`, `TextArea`, `Select`, `Checkbox`, `ChoiceChips`) with label,
hint and error wired through `aria-describedby` / `aria-invalid`, `Dialog`
(native `<dialog>`), `Card`, `Badge`, `Notice` (info | warn | success | error),
`PageHeader` (the `<h1>`, receives focus on route change), `LoadingState`,
`EmptyState`, `ErrorState` (with retry), `Spinner`, icons in `icons.tsx`.
Sigil/Wordmark/FlowMark/FlowSculpture come from the brand work.

## 7. Routes and copy

```
#/                         Landing
#/signin  #/signup         Auth (?next=)
#/explore  #/explore/:id   Community, listing detail
#/privacy  #/terms         Draft legal pages (labelled drafts)
#/app                      Dashboard            (auth)
#/app/nexorans             My Nexorans          (auth)
#/app/create               Create hub           (auth)
#/app/create/describe      Free-text creation   (auth)
#/app/create/guided        Guided creation      (auth)
#/app/create/review        Shared review + save (auth)
#/app/nexorans/:id         Chat (own or saved)  (auth)  ?c=<conversationId>
#/app/nexorans/:id/edit    Edit                 (auth, own only)
#/app/settings             Profile, usage, delete account (auth)
```

Copy rules: platform = **Nexora**; assistants = **Nexoran(s)** ("My Nexorans",
"Create a Nexoran"); the word "AI" is fine as plain explanation ("an AI
assistant you shape for one job"). Do not force "Nexoran" into every sentence.
Primary nav: Dashboard, My Nexorans, Explore, Settings. Use British-neutral
plain English, short sentences, no hype, no emoji. The tagline is
**Intelligence, organized.** (American "z": it is the brand's spelling.)

## 8. Accessibility patterns

Semantic landmarks (`header`, `nav`, `main`, `footer`), one `<h1>` per view that
receives focus on route change, skip link, labelled inputs, errors announced
(`role="alert"` for blocking errors, polite live region for toasts), native
`<dialog>` with focus return, keyboard operable everything, reduced-motion CSS.
Every list/page has loading, empty, error and success states.

## 9. Testing

- Unit: `tests/*.test.ts`, `node:test` + `node:assert/strict`, import source with `.ts`.
- E2E: `scripts/e2e/<area>.e2e.cjs` run by `scripts/e2e.cjs` through `scripts/e2e-lib.cjs`
  (builds once, serves on a free port, Chromium, collects console errors and
  page errors, screenshots to `test-results/`). A check passes only if the
  browser shows the behaviour. A spec exports `async run({ site, browser, lib, check })`;
  see `scripts/e2e/shell.e2e.cjs` for the shape. Helpers in `lib`: `open(browser, site, {viewport, query, hash, reducedMotion})`
  -> `{ page, problems, close }`, `expectClean(session)`, `expectNoHorizontalScroll(page)`, `shot(page, name)` (only with
  `E2E_SHOTS=1`), `signUp(page, site, {name, email})` (uses the sign-up labels "Your name", "Email", "Password" and the
  button "Create account"), `uniqueEmail()`. Run one area: `node scripts/e2e.cjs landing`. Specs must be independent:
  each opens its own context (fresh browser storage).
- Privacy tests plant secret strings (instructions, style notes, owner id) and
  assert they never appear in public data or in another user's view.

## 10. Working agreements

Preserve existing files and decisions; extend rather than rewrite. Make
reasonable engineering decisions and document them. Finish with a short report:
files created/changed, commands run with results, what failed, what remains.


## 11. Pages: files, exports, ownership

`src/app/App.tsx` imports exactly these named exports (props are the contract; the stubs in `src/pages/` already
have them). Replace the stub body, keep the export name and props.

| File | Export(s) | Props | Owner |
|---|---|---|---|
| `Landing.tsx` | `Landing` | none | landing |
| `Auth.tsx` | `SignIn`, `SignUp` | none | public-pages |
| `Explore.tsx` | `Explore` | none | public-pages |
| `ListingDetail.tsx` | `ListingDetail` | `{ id: string }` | public-pages |
| `Legal.tsx` | `Privacy`, `Terms` | none | public-pages |
| `NotFound.tsx` | `NotFound` | none | public-pages |
| `Dashboard.tsx` | `Dashboard` | none | app-pages |
| `MyNexorans.tsx` | `MyNexorans` | none | app-pages |
| `Settings.tsx` | `Settings` | none | app-pages |
| `Create.tsx` | `CreateHub` | none | create-chat |
| `Describe.tsx` | `Describe` | none | create-chat |
| `Guided.tsx` | `Guided` | none | create-chat |
| `Review.tsx` | `Review` | `{ mode: 'create' } or { mode: 'edit'; id: string }` | create-chat |
| `Chat.tsx` | `Chat` | `{ id: string; conversationId?: string }` | create-chat |

CSS ownership: `landing.css` landing; `pages-public.css` public-pages; `pages-app.css` app-pages;
`pages-create.css` and `pages-chat.css` create-chat; `brand.css` brand; `base.css`, `components.css`, `shell.css` app core
(lead). Scope your selectors with a page prefix (`.landing-`, `.auth-`, `.explore-`, `.listing-`, `.legal-`, `.dash-`,
`.mynx-`, `.settings-`, `.create-`, `.guided-`, `.review-`, `.chat-`) so nothing collides. Reuse the UI kit and its
classes; do not restyle `.btn`, `.card`, `.input` and friends in your page CSS.

Shared rules for pages:
- Use `Link`/`LinkButton` with route paths (`to="/app/create"`), never raw `href="#..."`. In-page anchors do not work
  with hash routing; scroll with `element.scrollIntoView()` from a button instead.
- Every screen: `PageHeader` (the one h1; it sets the tab title) and loading / empty / error / success states.
  A screen that is only a state still needs its h1: pass `page` to LoadingState / EmptyState / ErrorState.
- Public screens manage their own `.container` (full-bleed sections allowed). App screens are already padded and
  centred by the shell (`.app-page`, max 64rem).
- Data: only through `useApp().backend` (see src/lib/backend.ts). Show `BackendError.message` as written; use
  `isBackendError(e)` and `e.code` (`invalid` -> `e.fields` onto the form fields, `rate_limited` -> `retryAfterSeconds`).
  Forms validate with src/lib/validation.ts as the person types or on blur, and again on submit.
- Feedback: `useApp().toast('success' | 'error' | 'info', text)` for outcomes that leave the page unchanged;
  inline `Notice`/field errors for things the person must fix.
- Toasts sit at the bottom centre. A screen with a fixed bottom bar (chat composer, sticky save bar) should lift them
  with `--toast-offset` (e.g. `:root:has(.chat-composer) { --toast-offset: 5.5rem; }`).
- Terminology: "Nexoran" for one assistant in headings, buttons and navigation ("Create a Nexoran", "My Nexorans");
  "AI" in plain explanations. Never show internal words (assistant id, provider codes) to people.
- Draft storage (sessionStorage via `safeStorage('session')`, keys in `STORAGE_KEYS`): `describeDraft`
  = JSON `{ "text": string }`; `guidedDraft` = JSON `{ "step": 1..6, "answers": GuidedAnswers }`; `reviewDraft` =
  JSON `{ "source": "guided" | "describe", "config": AssistantConfig }`. Always parse defensively (try/catch, check
  the shape): stored data can be stale or hand-edited. Clear `reviewDraft`, `guidedDraft` and `describeDraft` after a
  successful save.
- Sigil: `<Sigil seed={id} size={40} />`, seed is the Nexoran id (or listing id) so a Nexoran keeps its glyph.
- Honest labelling: demo replies show a visible "Demo reply" label; unconfigured provider shows setup help
  (`PROVIDER_SETUP_HELP`); planned features are labelled "Planned"; no invented statistics, reviews or testimonials.
