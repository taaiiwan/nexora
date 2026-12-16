/**
 * The browser-only demo implementation of the Backend contract and the two
 * browser chat providers. Pages never import from here: only src/main.tsx does.
 */
export { createDemoBackend } from './backend.ts';
export type { DemoBackendOptions } from './backend.ts';
export { createDemoProvider, createUnconfiguredProvider } from './providers.ts';
export type { DemoProviderOptions } from './providers.ts';
