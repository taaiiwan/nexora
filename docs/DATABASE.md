# Database (Supabase / PostgreSQL)

Status: **written and tested on a throwaway PostgreSQL 16; not yet applied to a real Supabase project and
not yet connected to the browser app.** The app today runs on the browser demo (`src/lib/demo/`).
The migration mirrors that demo's rules so the two can be swapped without changing the pages.

File: `supabase/migrations/20261130090000_nexora_core.sql`.

## Tables

| Table | Holds | Notes |
|---|---|---|
| `profiles` | one row per account, display name | created by a trigger on `auth.users`; name 2–40 characters, falls back to the start of the email |
| `assistants` | Nexorans | owner, public fields, private `instructions`, visibility, category, creator name, publish time. Check constraints repeat every limit in `src/lib/validation.ts`. At most 50 per person |
| `conversations` | one chat with one Nexoran | `assistant_id` has **no foreign key on purpose**: someone who saved a community Nexoran keeps reading their history after it is unpublished or deleted |
| `messages` | chat messages | `role` user or assistant; `demo` true only for template replies; user messages up to 4,000 characters |
| `saves` | who saved which community Nexoran | no foreign key, for the same reason |
| `reports` | reports about a listing | no policy: nobody reads them through the API |
| `usage_events` | message and report counts | feeds the usage figures and the rate limits |

## Who can do what

- **Row level security is on for every table.** A signed-in person can read and change only their own rows.
  `anon` has no access to any table; the only thing it can read is the `public_listings` view.
- **Column level grants.** A browser can insert and update the fields a person edits. It cannot write
  `visibility`, `category`, `creator_name`, `published_at` or `is_sample`. Publishing is a function.
- **Messages are read-only to browsers.** There is no insert, update or delete policy for `messages`. Only
  the server (service role) writes them, so a browser cannot forge a reply from a Nexoran.
- **The community view.** `public_listings` (a `security_barrier` view) exposes a fixed list of safe
  columns: name, description, role, purpose, category, expertise, personality, capabilities, creator name,
  sample flag, publish time and save count. Instructions, knowledge, rules, style notes and the owner's id
  are not columns of it.
- **SECURITY DEFINER functions** all pin `search_path`, check the caller explicitly, and are granted to
  exactly the roles that need them.

### Functions a signed-in browser may call

`publish_assistant`, `unpublish_assistant`, `save_listing`, `unsave_listing`, `report_listing`,
`my_usage`, `can_chat_with`.

### Functions only the server may call (service role)

`server_store_user_message`, `server_chat_context`, `server_record_reply`, `nx_conversation_for`,
`nx_writable_assistant`. They do the ownership, availability, validation and rate-limit checks in one
tested place. The rate limit is 20 stored messages and replies per person per minute (ten exchanges),
checked under an advisory lock so two simultaneous sends cannot both slip under it.

## Error codes

The functions raise these SQLSTATEs. `server/database.ts` maps them to the API error codes in
`src/lib/backend.ts`; any other database error is hidden behind a generic message.

| SQLSTATE | Meaning | API code |
|---|---|---|
| NX001 | limit reached (50 Nexorans) | `limit` |
| NX002 | rate limited (hint = seconds to wait) | `rate_limited` |
| NX003 | saved Nexoran no longer shared: read only | `unavailable` |
| NX004 | not found (also used for "belongs to someone else") | `not_found` |
| NX005 | invalid input | `invalid` |
| NX006 | forbidden (for example saving your own Nexoran) | `forbidden` |
| NX007 | not signed in | `unauthenticated` |

## Testing

```
node scripts/test-db.cjs
```

The runner creates a private PostgreSQL 16 cluster in a temp folder (unix socket only), applies the
migration, runs `supabase/tests/*.sql`, prints one line per check, and deletes the cluster. It needs the
PostgreSQL 16 server binaries (`PG_BIN`, default `/usr/lib/postgresql/16/bin`) and exits with an error,
rather than passing, if they are missing.

`supabase/tests/000_supabase_stub.sql` is test support only. It stands in for what a real Supabase project
already has (the `auth` schema, the `anon`/`authenticated`/`service_role` roles and their default
privileges). It is never deployed.

What the tests cover: accounts and profiles; RLS enabled on every table; no `anon` access outside the view;
`SECURITY DEFINER` functions pin their search path; the view never exposes private columns; a browser cannot
write protected columns, messages or someone else's rows; publish, unpublish, save, unsave and report
rules; conversation ownership; the chat server functions (message storage, context, replies, rate limit,
read-only saved chats); cascading deletes; account deletion; usage figures.

## Applying it to a real project (not done yet)

1. Create a Supabase project and note its URL, anon key and service-role key. Keep the service-role key on
   the server only.
2. Apply the migration (`supabase db push`, or paste the file into the SQL editor).
3. Set the server's environment (see `docs/SERVER.md`).
4. Connect the browser app: this needs a `Backend` implementation that talks to Supabase (sign-in, the
   functions above, and `server/` for chat). **That implementation does not exist yet.**

## Known gaps

- Not run on a real Supabase project, so Supabase-specific behaviour (auth emails, JWT claim handling
  beyond `auth.uid()`) is untested here.
- The eight samples shown on Explore exist only in the browser demo. The schema supports them
  (`is_sample`, set by a migration or seed with the service role) but none are seeded.
- Reports are stored but there is no moderation tool to read them.
- Deleting an account removes the profile and everything linked to it by the cascades tested above.
  Removing the `auth.users` row itself is done by the server with the service role (planned, not built).
