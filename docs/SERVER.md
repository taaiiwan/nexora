# Chat server (`server/`)

Status: **written and tested with fake providers and a fake database; never run against a real model
provider or a real Supabase project; not yet connected to the browser app.** Until all three are joined,
the app shows demo replies, labelled as such.

The server is the only place a model is ever called. The browser sends its session token and the text of
a message, nothing else. Who the person is, whether they may write to the conversation, the rate limit and
the Nexoran's private instructions are all decided on the server and in the database, never taken from the
request.

## API

| Request | What it does |
|---|---|
| `GET /api/health` | `{ ok: true, provider: { configured: false } }` or `{ configured: true, kind }`. No secrets |
| `POST /api/chat/send` `{ conversationId, message }` | Verifies the token, stores the message, builds the prompt from the stored Nexoran, asks the model, stores the reply. Returns `{ userMessageId, assistantMessageId, reply }` |
| `POST /api/chat/retry` `{ conversationId }` | Asks the model again for a last message that has no reply. Stores nothing new from the person |

Auth: `Authorization: Bearer <the person's Supabase access token>`. The token is checked with Supabase using
the anon key; the service-role key is never used to identify a person.

Errors are `{ error: { code, message, providerCode?, retryAfterSeconds?, userMessageId? } }` with codes
matching `src/lib/backend.ts`: `unauthenticated` 401, `invalid` 400, `forbidden` 403, `not_found` 404,
`unavailable` 409, `limit` 409, `rate_limited` 429 (with `Retry-After`), `provider` 502/503/504 (499 when the
browser stopped the reply), `unexpected` 500.
A provider failure keeps the person's message, so the browser can offer "Try again". With no provider
configured, nothing is stored and the answer is `503` with `providerCode: "not_configured"`.

### How provider answers are mapped
What the person sees never contains provider text. The provider's HTTP status goes to the server log only (`provider_error`, `upstreamStatus`).

| Provider answers | Person sees | `providerCode` |
|---|---|---|
| 429 | "busy, try again later" | `rate_limited` |
| 408, 504, or our own wait running out | "took too long" | `timeout` |
| 401, 402 (any provider) | "Replies are paused on our side" | `unavailable` |
| 403 from **OpenRouter** with `error.metadata.reasons` (list) or `flagged_input` (text) | "couldn't answer that message, try rewording" | `bad_response` |
| 403 from OpenRouter without those, or **any** 403 from Anthropic or another server | "Replies are paused on our side" | `unavailable` |
| 5xx | "can't be reached" | `unavailable` |
| anything else | "no usable answer" | `bad_response` |

OpenRouter is recognised by `AI_BASE_URL` (host `openrouter.ai` or a subdomain), Anthropic by `AI_PROVIDER=anthropic`; there is no extra setting.
At most 8 kB of an error body is read (`server/bounded-body.ts`), and only an OpenRouter 403 looks at it. Billing and quota problems on other
providers (for example OpenAI's 429 "quota exceeded") are still shown as "busy"; mapping those needs the error code and is not done yet.

## Configuration

All from environment variables (`.env.example` lists the names; never commit values).

| Variable | Needed | Meaning |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | yes | The server refuses to start without them. https only (http only for localhost) |
| `AI_PROVIDER` | no | `anthropic` or `openai-compatible`. Unset: chat answers "not configured" |
| `AI_API_KEY`, `AI_MODEL` | with `AI_PROVIDER` | A half-set configuration is reported (names only) and ignored |
| `AI_BASE_URL` | no | Default `https://api.anthropic.com` or `https://api.openai.com/v1`. https only, or http to localhost for a local model server |
| `AI_TIMEOUT_MS`, `AI_MAX_TOKENS` | no | Defaults 60000 and 1024 |
| `PORT` | no | Default 8787 |
| `ALLOWED_ORIGIN` | no | The one browser origin allowed to call cross-origin. Unset: same-origin only |

Secrets are read in `server/config.ts` only (a test enforces this). Problems name the variable, never its
value. Logs carry method, path, status, error code and timing; never message text, tokens or keys.

## Run

```
node --experimental-strip-types server/index.ts
```

It listens on `PORT`, limits request bodies to 16 KB, requires `application/json`, cancels the model call
if the browser disconnects, and shuts down cleanly on SIGINT and SIGTERM. `server/handler.ts` is a plain
function from request to response, so it can also sit behind a serverless adapter.

## Providers

`server/providers.ts` has two adapters, chosen once by configuration: Anthropic's Messages API and an
OpenAI-compatible Chat Completions endpoint (which also covers a local model server). There is no routing
or fallback between providers. Provider detail never reaches a person: failures become one of a few
fixed messages (busy, too slow, unusable answer, unreachable, stopped).

The system prompt is built from the stored Nexoran by `src/lib/prompt.ts`, the same code the tests cover.
Long histories are trimmed before the call.

## Tests

`tests/server.test.ts` and `tests/server-http.test.ts` (run with the unit tests) cover configuration
rules, the database error mapping, the exact request each adapter sends, the handler's checks (token,
validation, no provider, provider failure, rate limit, oversized answers, CORS) and the real HTTP server
end to end against a fake database. A test also checks that every database function the server calls
exists in the migration with matching argument names.

## Not done

- No run against a real provider or a real Supabase project. Expect small differences to show up then.
- No streaming: replies arrive whole.
- Account deletion on the server (removing the `auth.users` row) is not built.
- The browser app does not call this server yet; it needs a Supabase-backed `Backend` implementation.
