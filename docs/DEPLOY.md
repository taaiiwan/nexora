# Deploying Nexora to Vercel

Status: prepared, **not yet deployed**. The packaging was checked locally (the function bundle answers
`/api/health`, rejects unauthenticated calls and returns 404 for unknown routes). It has not run on Vercel yet;
the first preview is the real test.

## How it is built
`vercel.json` runs `node scripts/build.cjs && node scripts/build-vercel.cjs`:
1. `build.cjs` makes the **production** site in `dist/`. It needs `NEXORA_SUPABASE_URL` and
   `NEXORA_SUPABASE_PUBLISHABLE_KEY` and **fails without them**. It never becomes a demo. After bundling it checks
   that no demo code, demo notice or key-like string is in the output.
2. `build-vercel.cjs` packages `dist/` plus the chat server into `.vercel/output` (Build Output API v3): the site as static
   files, and `/api/health`, `/api/chat/send`, `/api/chat/retry`, `/api/account/delete` as Node functions (60 s max).
   Basic security headers (nosniff, referrer policy, frame deny, permissions policy) are added; a Content-Security-Policy is not.

The demo build exists only on purpose: `npm run build:demo`. The test suite uses it.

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
