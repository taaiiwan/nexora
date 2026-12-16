/**
 * Replaced with the literal `true` or `false` when the bundle is made (scripts/build-lib.cjs).
 *
 *  false  production: the real Supabase backend. The demo backend, its sample data and every
 *         demo notice are removed from the bundle.
 *  true   demo: the browser-only demo, used by the test suite and for local exploration. It can
 *         only be built by asking for it explicitly (`node scripts/build.cjs --demo`).
 *
 * There is no runtime switch and no fallback: a production build without Supabase settings fails
 * at build time instead of quietly becoming a demo. Only bundled UI code may use this name.
 */
declare const __NEXORA_DEMO__: boolean;
