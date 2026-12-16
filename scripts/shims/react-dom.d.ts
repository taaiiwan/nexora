/** Sandbox-only shim for react-dom (see react.d.ts). */
import type { ReactNode } from 'react';

export function createPortal(children: ReactNode, container: Element | DocumentFragment, key?: string | null): ReactNode;
export function flushSync<R>(fn: () => R): R;
