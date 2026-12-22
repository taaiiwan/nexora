/**
 * One time budget for one request.
 *
 * A chat request makes several calls one after another (sign-in check, database, model, database).
 * Each has its own limit, so on their own the limits could add up to more than the platform allows.
 * The handler therefore carries one budget per request and gives each call
 * `min(its own limit, what is left)`, keeping a reserve for the call that records the reply.
 *
 * The numbers live here, in one place, so tests and docs can check them against the platform limit
 * (scripts/build-vercel.cjs) and against the browser's wait (src/lib/supabase/backend.ts).
 */

/** Longest wait for one database-side call. */
export const DB_CALL_TIMEOUT_MS = 15_000;

/** What the packaged functions are told they may run (`maxDuration` in scripts/build-vercel.cjs). */
export const PLATFORM_MAX_DURATION_SECONDS = 200;

/**
 * Time kept free of the budget for what happens outside our code before it starts and after it ends:
 * function start-up and sending the response. Cold-start time has NOT been measured; 20 s is a provisional value.
 */
export const PLATFORM_SLACK_MS = 20_000;

/** The most one request may spend inside our code. The browser waits longer than this (see DEFAULT_CHAT_TIMEOUT_MS). */
export const REQUEST_BUDGET_MS = PLATFORM_MAX_DURATION_SECONDS * 1000 - PLATFORM_SLACK_MS;

/** Database calls that follow the model call: recording the reply. The model wait always leaves room for them. */
export const POST_MODEL_DB_CALLS = 1;

/** A model call with less time than this is not started: it would only fail late and cost money. */
export const MIN_MODEL_WAIT_MS = 5_000;

export interface Budget {
  /** Milliseconds left, never below 0. */
  remaining(): number;
}

/** `startedAt` is when the request began (default: now), so time spent before the handler counts too. */
export function createBudget(totalMs: number, now: () => number = Date.now, startedAt: number = now()): Budget {
  return { remaining: () => Math.max(0, totalMs - (now() - startedAt)) };
}
