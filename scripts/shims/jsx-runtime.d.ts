/** Sandbox-only shim: the automatic JSX runtime types (see react.d.ts). */
import type { Key, ReactElement } from 'react';

export type { JSX } from 'react';
export function jsx(type: any, props: any, key?: Key): ReactElement;
export function jsxs(type: any, props: any, key?: Key): ReactElement;
export function jsxDEV(type: any, props: any, key?: Key, isStatic?: boolean, source?: unknown, self?: unknown): ReactElement;
export const Fragment: (props: { children?: import('react').ReactNode }) => import('react').ReactNode;
