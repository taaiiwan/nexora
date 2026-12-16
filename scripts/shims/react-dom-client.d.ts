/** Sandbox-only shim for react-dom/client (see react.d.ts). */
import type { ReactNode } from 'react';

export interface RootOptions {
  identifierPrefix?: string;
  onUncaughtError?: (error: unknown, errorInfo: { componentStack?: string }) => void;
  onCaughtError?: (error: unknown, errorInfo: { componentStack?: string }) => void;
  onRecoverableError?: (error: unknown, errorInfo: { componentStack?: string }) => void;
}
export interface Root {
  render(children: ReactNode): void;
  unmount(): void;
}
export function createRoot(container: Element | DocumentFragment, options?: RootOptions): Root;
export function hydrateRoot(container: Element | Document, initialChildren: ReactNode, options?: RootOptions): Root;
