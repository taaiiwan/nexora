# Deploying Nexora to Vercel

Status: a **Preview** deployment of project `nexora-app` (team `nexora-9f12`) builds and serves the site and security headers.
It is **not fully operational**: `/api/health` answers 503 until `SUPABASE_SERVICE_ROLE_KEY` is set. Nothing is deployed to production.

## How it is built
`vercel.json` runs `node scripts/build.cjs && node scripts/build-vercel.cjs`:
1. `build.cjs` makes the **production** site in `dist/`. It needs `NEXORA_SUPABASE_URL` and
   `NEXORA_SUPABASE_PUBLISHABLE_KEY` and **fails without them**. It never becomes a demo. After bundling it checks
   that no demo code, demo notice or key-like string is in the output.
2. `build-vercel.cjs` packages `dist/` plus the chat server into `.vercel/output` (Build Output API v3): the site as static
   files, and `/api/health`, `/api/chat/send`, `/api/chat/retry`, `/api/account/delete` as Node functions (200 s max; see "Time limits").
   Basic security headers (nosniff, referrer policy, frame deny, permissions policy) are added; a Content-Security-Policy is not.

The demo build exists only on purpose: `npm run build:demo`. The test suite uses it.

## Time limits
A chat call is: check the person's sign-in + store the message + read the conversation + (model) + store the reply.
Each database-side call waits at most 15 s (`DB_CALL_TIMEOUT_MS`) and the model at most `AI_TIMEOUT_MS` (default 60 s, ceiling 120 s):
4 x 15 + 120 = 180 s worst case. The platform limit is **200 s** (`MAX_DURATION_SECONDS` in `scripts/build-vercel.cjs`), so the
app's own timeouts always fire first and the person gets a clear message. `tests/vercel-config.test.ts` fails if either side changes
without the other.

## Environment variables
| Name | Where | Secret? | Notes |
|---|---|---|---|
| `NEXORA_SUPABASE_URL` | build | no (public) | `https://<project-ref>.supabase.co` |
| `NEXORA_SUPABASE_PUBLISHABLE_KEY` | build | no (public by design) | `sb_publishable_...`; a secret or legacy JWT key is refused |
| `SUPABASE_URL` | run time | no | same address |
| `SUPABASE_ANON_KEY` | run time | no | the same publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | run time | **yes** | needed for chat and account deletion. Enter it in Vercel yourself. Mark Sensitive |
| `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL` | run time | **key is secret** | model provider (owned by Devin / OpenRouter work). Until set, chat says "not configured" |

## Supabase dashboard settings still to decide
- Auth → Providers → Email → **Confirm email** on or off (the app handles both).
- Auth → URL Configuration → **Site URL** and redirect URLs = the deployed address (needed for confirmation emails).
- Auth → rate limits / custom SMTP if email confirmation stays on (the default sender is heavily rate limited).
- Rename the project to Nexora (Project Settings → General).

## Preview configuration checklist (names only; never paste values into chat, tickets or commits)
In Vercel: project `nexora-app` → Settings → Environment Variables. Scope every variable below to **Preview only**.
Do not add anything to Production until a production launch is approved.

Already set (Preview, public values): `NEXORA_SUPABASE_URL`, `NEXORA_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`.

| # | Name | Type | Where the value comes from | Needed for |
|---|---|---|---|---|
| 1 | `SUPABASE_SERVICE_ROLE_KEY` | **Sensitive** | Supabase dashboard → Project Settings → API Keys: the `service_role` (legacy) key or a secret key (`sb_secret_...`); either works with how the server sends it | `/api/health` going from 503 to 200; chat; account deletion |
| 2 | `AI_PROVIDER` | Plain | the text `openai-compatible` | chat |
| 3 | `AI_BASE_URL` | Plain | the text `https://openrouter.ai/api/v1` | chat |
| 4 | `AI_API_KEY` | **Sensitive** | an OpenRouter API key made for this preview (OpenRouter → Keys), ideally with a small credit limit | chat |
| 5 | `AI_MODEL` | Plain | the model id chosen from the model comparison (not chosen yet) | chat |
| 6 | `AI_MAX_TOKENS` | Plain | whole number 16 to 8192 (default 1024). Raise it (e.g. 2048) if the chosen model reasons before answering | chat |
| 7 | `AI_TIMEOUT_MS` | Plain (optional) | whole number 1000 to 120000 (default 60000) | chat |
| 8 | `ALLOWED_ORIGIN` | leave unset | same-origin only is correct: the site and API share one address | none |

Mark 1 and 4 **Sensitive**: Vercel then never shows the value again. After adding variables, **redeploy** the preview (a running deployment keeps the values it started with).

Verify without exposing anything: `GET /api/health` returns `{"ok":true,"provider":{"configured":true,"kind":"openai-compatible"}}`.
If it still says 503 "not set up", a Supabase variable is missing. If `configured` is false, check `AI_PROVIDER`, `AI_API_KEY` and `AI_MODEL`
(the server log names the missing variable, never its value).

Supabase dashboard, before testing sign-up on the preview:
- Authentication → URL Configuration: Site URL and a redirect URL for the preview address.
- Authentication → Providers → Email: Confirm email on or off (the app handles both).

