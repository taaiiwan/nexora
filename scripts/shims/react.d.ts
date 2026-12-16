/**
 * Sandbox-only type shim for React 19.
 *
 * The build sandbox has no network and no @types/react, so `tsconfig.sandbox.json`
 * maps the "react" module to this file. It covers what Nexora uses, not all of
 * React. On a machine with network access, `npm install` brings the real
 * @types/react and `npm run typecheck` (tsconfig.json, no mapping) uses those.
 *
 * If you need a React API that is missing here, add it to this file (keep the
 * signature identical to @types/react) rather than casting to `any`.
 */

// ---------------------------------------------------------------- basics
export type Key = string | number | bigint;
export type ReactNode =
  | ReactElement
  | string
  | number
  | bigint
  | boolean
  | null
  | undefined
  | Iterable<ReactNode>;
export interface ReactElement<P = any, T = any> {
  type: T;
  props: P;
  key: Key | null;
}
export type FC<P = {}> = (props: P) => ReactNode;
export type FunctionComponent<P = {}> = FC<P>;
export type PropsWithChildren<P = unknown> = P & { children?: ReactNode };
export type ComponentProps<T> = T extends (props: infer P) => any
  ? P
  : T extends keyof JSX.IntrinsicElements
    ? JSX.IntrinsicElements[T]
    : never;
export type ElementType = string | ((props: any) => ReactNode) | (new (props: any) => Component<any, any>);
export type ErrorInfo = { componentStack?: string | null; digest?: string | null };

export class Component<P = {}, S = {}> {
  constructor(props: P);
  readonly props: Readonly<P>;
  state: Readonly<S>;
  setState<K extends keyof S>(
    state: ((prev: Readonly<S>, props: Readonly<P>) => Pick<S, K> | S | null) | (Pick<S, K> | S | null),
    callback?: () => void,
  ): void;
  forceUpdate(callback?: () => void): void;
  render(): ReactNode;
  componentDidMount?(): void;
  componentDidUpdate?(prevProps: Readonly<P>, prevState: Readonly<S>): void;
  componentWillUnmount?(): void;
  componentDidCatch?(error: Error, errorInfo: ErrorInfo): void;
}

// ---------------------------------------------------------------- refs
export interface RefObject<T> {
  current: T;
}
export type RefCallback<T> = (instance: T | null) => void | (() => void);
export type Ref<T> = RefCallback<T> | RefObject<T | null> | null;
export type ForwardedRef<T> = ((instance: T | null) => void) | { current: T | null } | null;
export function forwardRef<T, P = {}>(
  render: (props: P, ref: ForwardedRef<T>) => ReactNode,
): (props: P & { ref?: Ref<T> }) => ReactNode;

// ---------------------------------------------------------------- hooks
export type Dispatch<A> = (value: A) => void;
export type SetStateAction<S> = S | ((prev: S) => S);
export type DependencyList = readonly unknown[];
export type EffectCallback = () => void | (() => void);
export interface Context<T> {
  Provider: (props: { value: T; children?: ReactNode }) => ReactNode;
  Consumer: (props: { children: (value: T) => ReactNode }) => ReactNode;
  displayName?: string;
}
export function createContext<T>(defaultValue: T): Context<T>;
export function useContext<T>(context: Context<T>): T;
export function useState<S>(initialState: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
export function useState<S = undefined>(): [S | undefined, Dispatch<SetStateAction<S | undefined>>];
export function useReducer<S, A>(reducer: (state: S, action: A) => S, initialState: S): [S, Dispatch<A>];
export function useReducer<S, I, A>(reducer: (state: S, action: A) => S, initialArg: I, init: (arg: I) => S): [S, Dispatch<A>];
export function useRef<T>(initialValue: T): RefObject<T>;
export function useRef<T>(initialValue: T | null): RefObject<T | null>;
export function useRef<T = undefined>(): RefObject<T | undefined>;
export function useEffect(effect: EffectCallback, deps?: DependencyList): void;
export function useLayoutEffect(effect: EffectCallback, deps?: DependencyList): void;
export function useInsertionEffect(effect: EffectCallback, deps?: DependencyList): void;
export function useMemo<T>(factory: () => T, deps: DependencyList): T;
export function useCallback<T extends (...args: any[]) => any>(callback: T, deps: DependencyList): T;
export function useId(): string;
export function useSyncExternalStore<T>(
  subscribe: (onStoreChange: () => void) => () => void,
  getSnapshot: () => T,
  getServerSnapshot?: () => T,
): T;
export function useDeferredValue<T>(value: T, initialValue?: T): T;
export function useTransition(): [boolean, (callback: () => void) => void];
export function useImperativeHandle<T>(ref: Ref<T> | undefined, init: () => T, deps?: DependencyList): void;
export function useDebugValue<T>(value: T, format?: (value: T) => any): void;
export function startTransition(callback: () => void): void;

// ---------------------------------------------------------------- elements
export function createElement(type: any, props?: any, ...children: ReactNode[]): ReactElement;
export function cloneElement<P>(element: ReactElement<P>, props?: Partial<P> & { key?: Key }, ...children: ReactNode[]): ReactElement<P>;
export function isValidElement<P = any>(object: unknown): object is ReactElement<P>;
export function memo<T extends (props: any) => ReactNode>(component: T): T;
export function lazy<T extends (props: any) => ReactNode>(load: () => Promise<{ default: T }>): T;
export const Fragment: (props: { children?: ReactNode; key?: Key }) => ReactNode;
export const StrictMode: (props: { children?: ReactNode }) => ReactNode;
export const Suspense: (props: { children?: ReactNode; fallback?: ReactNode }) => ReactNode;
export const Children: {
  map<T, C>(children: C | readonly C[], fn: (child: C, index: number) => T): T[];
  forEach<C>(children: C | readonly C[], fn: (child: C, index: number) => void): void;
  count(children: any): number;
  toArray(children: ReactNode | ReactNode[]): ReactNode[];
  only<C>(children: C): C;
};

// ---------------------------------------------------------------- events
export interface SyntheticEvent<T = Element, E = Event> {
  nativeEvent: E;
  currentTarget: T;
  target: EventTarget;
  bubbles: boolean;
  cancelable: boolean;
  defaultPrevented: boolean;
  eventPhase: number;
  isTrusted: boolean;
  timeStamp: number;
  type: string;
  preventDefault(): void;
  isDefaultPrevented(): boolean;
  stopPropagation(): void;
  isPropagationStopped(): boolean;
  persist(): void;
}
export interface ChangeEvent<T = Element> extends SyntheticEvent<T> {
  target: EventTarget & T;
}
export interface FormEvent<T = Element> extends SyntheticEvent<T> {}
export interface UIEvent<T = Element, E = Event> extends SyntheticEvent<T, E> {
  detail: number;
}
export interface MouseEvent<T = Element> extends UIEvent<T> {
  altKey: boolean;
  button: number;
  buttons: number;
  clientX: number;
  clientY: number;
  ctrlKey: boolean;
  metaKey: boolean;
  pageX: number;
  pageY: number;
  screenX: number;
  screenY: number;
  shiftKey: boolean;
  relatedTarget: EventTarget | null;
}
export interface PointerEvent<T = Element> extends MouseEvent<T> {
  pointerId: number;
  pointerType: 'mouse' | 'pen' | 'touch' | (string & {});
  isPrimary: boolean;
  width: number;
  height: number;
  pressure: number;
}
export interface KeyboardEvent<T = Element> extends UIEvent<T> {
  altKey: boolean;
  code: string;
  ctrlKey: boolean;
  key: string;
  metaKey: boolean;
  repeat: boolean;
  shiftKey: boolean;
}
export interface FocusEvent<T = Element> extends SyntheticEvent<T> {
  relatedTarget: EventTarget | null;
  target: EventTarget & T;
}
export interface TouchEvent<T = Element> extends UIEvent<T> {
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  touches: ArrayLike<{ clientX: number; clientY: number }>;
}
export interface WheelEvent<T = Element> extends MouseEvent<T> {
  deltaX: number;
  deltaY: number;
  deltaZ: number;
}
export interface ClipboardEvent<T = Element> extends SyntheticEvent<T> {
  clipboardData: DataTransfer;
}
export interface DragEvent<T = Element> extends MouseEvent<T> {
  dataTransfer: DataTransfer;
}
export type EventHandler<E extends SyntheticEvent<any, any>> = { bivarianceHack(event: E): void }['bivarianceHack'];
export type ReactEventHandler<T = Element> = EventHandler<SyntheticEvent<T>>;
export type ChangeEventHandler<T = Element> = EventHandler<ChangeEvent<T>>;
export type FormEventHandler<T = Element> = EventHandler<FormEvent<T>>;
export type MouseEventHandler<T = Element> = EventHandler<MouseEvent<T>>;
export type PointerEventHandler<T = Element> = EventHandler<PointerEvent<T>>;
export type KeyboardEventHandler<T = Element> = EventHandler<KeyboardEvent<T>>;
export type FocusEventHandler<T = Element> = EventHandler<FocusEvent<T>>;
export type TouchEventHandler<T = Element> = EventHandler<TouchEvent<T>>;
export type WheelEventHandler<T = Element> = EventHandler<WheelEvent<T>>;
export type ClipboardEventHandler<T = Element> = EventHandler<ClipboardEvent<T>>;
export type DragEventHandler<T = Element> = EventHandler<DragEvent<T>>;
export type UIEventHandler<T = Element> = EventHandler<UIEvent<T>>;

// ---------------------------------------------------------------- attributes
/** Permissive on purpose: custom properties ("--gap") are common. */
export interface CSSProperties {
  [property: string]: string | number | undefined | null;
}

export interface DOMAttributes<T> {
  children?: ReactNode;
  dangerouslySetInnerHTML?: { __html: string };
  onClick?: MouseEventHandler<T>;
  onDoubleClick?: MouseEventHandler<T>;
  onContextMenu?: MouseEventHandler<T>;
  onMouseDown?: MouseEventHandler<T>;
  onMouseUp?: MouseEventHandler<T>;
  onMouseEnter?: MouseEventHandler<T>;
  onMouseLeave?: MouseEventHandler<T>;
  onMouseMove?: MouseEventHandler<T>;
  onPointerDown?: PointerEventHandler<T>;
  onPointerUp?: PointerEventHandler<T>;
  onPointerMove?: PointerEventHandler<T>;
  onPointerEnter?: PointerEventHandler<T>;
  onPointerLeave?: PointerEventHandler<T>;
  onPointerCancel?: PointerEventHandler<T>;
  onKeyDown?: KeyboardEventHandler<T>;
  onKeyUp?: KeyboardEventHandler<T>;
  onFocus?: FocusEventHandler<T>;
  onBlur?: FocusEventHandler<T>;
  onChange?: FormEventHandler<T>;
  onInput?: FormEventHandler<T>;
  onSubmit?: FormEventHandler<T>;
  onReset?: FormEventHandler<T>;
  onInvalid?: ReactEventHandler<T>;
  onScroll?: UIEventHandler<T>;
  onWheel?: WheelEventHandler<T>;
  onTouchStart?: TouchEventHandler<T>;
  onTouchMove?: TouchEventHandler<T>;
  onTouchEnd?: TouchEventHandler<T>;
  onCopy?: ClipboardEventHandler<T>;
  onPaste?: ClipboardEventHandler<T>;
  onDragStart?: DragEventHandler<T>;
  onDrop?: DragEventHandler<T>;
  onLoad?: ReactEventHandler<T>;
  onError?: ReactEventHandler<T>;
  onToggle?: ReactEventHandler<T>;
  onClose?: ReactEventHandler<T>;
  onCancel?: ReactEventHandler<T>;
  onAnimationEnd?: ReactEventHandler<T>;
  onTransitionEnd?: ReactEventHandler<T>;
}

export interface HTMLAttributes<T> extends DOMAttributes<T> {
  ref?: Ref<T>;
  key?: Key | null;
  className?: string;
  id?: string;
  style?: CSSProperties;
  title?: string;
  role?: string;
  tabIndex?: number;
  hidden?: boolean;
  lang?: string;
  dir?: 'ltr' | 'rtl' | 'auto';
  draggable?: boolean;
  spellCheck?: boolean | 'true' | 'false';
  translate?: 'yes' | 'no';
  inert?: boolean;
  slot?: string;
  autoFocus?: boolean;
  contentEditable?: boolean | 'true' | 'false' | 'inherit' | 'plaintext-only';
  inputMode?: 'none' | 'text' | 'tel' | 'url' | 'email' | 'numeric' | 'decimal' | 'search';
  enterKeyHint?: 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send';
  popover?: '' | 'auto' | 'manual';
  suppressHydrationWarning?: boolean;
}

export interface AnchorHTMLAttributes<T> extends HTMLAttributes<T> {
  href?: string;
  target?: '_self' | '_blank' | '_parent' | '_top' | (string & {});
  rel?: string;
  download?: string | boolean;
  hrefLang?: string;
  type?: string;
  referrerPolicy?: string;
}
export interface ButtonHTMLAttributes<T> extends HTMLAttributes<T> {
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  form?: string;
  name?: string;
  value?: string | number;
  formNoValidate?: boolean;
  popoverTarget?: string;
}
export interface InputHTMLAttributes<T> extends HTMLAttributes<T> {
  onChange?: ChangeEventHandler<T>;
  type?: string;
  value?: string | number | readonly string[];
  defaultValue?: string | number | readonly string[];
  checked?: boolean;
  defaultChecked?: boolean;
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  readOnly?: boolean;
  min?: string | number;
  max?: string | number;
  step?: string | number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  multiple?: boolean;
  accept?: string;
  autoComplete?: string;
  list?: string;
  form?: string;
  size?: number;
  capture?: boolean | 'user' | 'environment';
}
export interface TextareaHTMLAttributes<T> extends HTMLAttributes<T> {
  onChange?: ChangeEventHandler<T>;
  value?: string | number | readonly string[];
  defaultValue?: string | number | readonly string[];
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  readOnly?: boolean;
  rows?: number;
  cols?: number;
  minLength?: number;
  maxLength?: number;
  autoComplete?: string;
  wrap?: 'soft' | 'hard' | 'off';
  form?: string;
}
export interface SelectHTMLAttributes<T> extends HTMLAttributes<T> {
  onChange?: ChangeEventHandler<T>;
  value?: string | number | readonly string[];
  defaultValue?: string | number | readonly string[];
  name?: string;
  disabled?: boolean;
  required?: boolean;
  multiple?: boolean;
  size?: number;
  autoComplete?: string;
  form?: string;
}
export interface OptionHTMLAttributes<T> extends HTMLAttributes<T> {
  value?: string | number | readonly string[];
  disabled?: boolean;
  selected?: boolean;
  label?: string;
}
export interface OptgroupHTMLAttributes<T> extends HTMLAttributes<T> {
  disabled?: boolean;
  label?: string;
}
export interface FormHTMLAttributes<T> extends HTMLAttributes<T> {
  action?: string;
  method?: string;
  noValidate?: boolean;
  autoComplete?: string;
  encType?: string;
  target?: string;
}
export interface LabelHTMLAttributes<T> extends HTMLAttributes<T> {
  htmlFor?: string;
  form?: string;
}
export interface FieldsetHTMLAttributes<T> extends HTMLAttributes<T> {
  disabled?: boolean;
  form?: string;
  name?: string;
}
export interface ImgHTMLAttributes<T> extends HTMLAttributes<T> {
  src?: string;
  alt?: string;
  srcSet?: string;
  sizes?: string;
  width?: number | string;
  height?: number | string;
  loading?: 'eager' | 'lazy';
  decoding?: 'async' | 'auto' | 'sync';
  fetchPriority?: 'high' | 'low' | 'auto';
  crossOrigin?: 'anonymous' | 'use-credentials' | '';
  referrerPolicy?: string;
}
export interface SourceHTMLAttributes<T> extends HTMLAttributes<T> {
  src?: string;
  srcSet?: string;
  sizes?: string;
  type?: string;
  media?: string;
  width?: number | string;
  height?: number | string;
}
export interface CanvasHTMLAttributes<T> extends HTMLAttributes<T> {
  width?: number | string;
  height?: number | string;
}
export interface DialogHTMLAttributes<T> extends HTMLAttributes<T> {
  open?: boolean;
}
export interface DetailsHTMLAttributes<T> extends HTMLAttributes<T> {
  open?: boolean;
  name?: string;
}
export interface ProgressHTMLAttributes<T> extends HTMLAttributes<T> {
  value?: number | string;
  max?: number | string;
}
export interface MeterHTMLAttributes<T> extends HTMLAttributes<T> {
  value?: number | string;
  min?: number | string;
  max?: number | string;
  low?: number | string;
  high?: number | string;
  optimum?: number | string;
}
export interface TimeHTMLAttributes<T> extends HTMLAttributes<T> {
  dateTime?: string;
}
export interface OlHTMLAttributes<T> extends HTMLAttributes<T> {
  reversed?: boolean;
  start?: number;
  type?: '1' | 'a' | 'A' | 'i' | 'I';
}
export interface TdHTMLAttributes<T> extends HTMLAttributes<T> {
  colSpan?: number;
  rowSpan?: number;
  headers?: string;
  scope?: 'row' | 'col' | 'rowgroup' | 'colgroup';
  abbr?: string;
}
export interface MediaHTMLAttributes<T> extends HTMLAttributes<T> {
  src?: string;
  controls?: boolean;
  autoPlay?: boolean;
  loop?: boolean;
  muted?: boolean;
  preload?: 'none' | 'metadata' | 'auto' | '';
  poster?: string;
  playsInline?: boolean;
  width?: number | string;
  height?: number | string;
}
export interface IframeHTMLAttributes<T> extends HTMLAttributes<T> {
  src?: string;
  title?: string;
  width?: number | string;
  height?: number | string;
  loading?: 'eager' | 'lazy';
  sandbox?: string;
  allow?: string;
}

/** SVG attributes in camelCase, as React expects them. Not exhaustive. */
export interface SVGAttributes<T> extends HTMLAttributes<T> {
  xmlns?: string;
  viewBox?: string;
  width?: number | string;
  height?: number | string;
  fill?: string;
  fillOpacity?: number | string;
  fillRule?: 'nonzero' | 'evenodd' | 'inherit';
  clipRule?: 'nonzero' | 'evenodd' | 'inherit';
  stroke?: string;
  strokeWidth?: number | string;
  strokeOpacity?: number | string;
  strokeLinecap?: 'butt' | 'round' | 'square' | 'inherit';
  strokeLinejoin?: 'miter' | 'round' | 'bevel' | 'inherit';
  strokeDasharray?: string | number;
  strokeDashoffset?: string | number;
  strokeMiterlimit?: number | string;
  opacity?: number | string;
  d?: string;
  cx?: number | string;
  cy?: number | string;
  r?: number | string;
  rx?: number | string;
  ry?: number | string;
  x?: number | string;
  y?: number | string;
  x1?: number | string;
  x2?: number | string;
  y1?: number | string;
  y2?: number | string;
  dx?: number | string;
  dy?: number | string;
  points?: string;
  transform?: string;
  clipPath?: string;
  mask?: string;
  maskUnits?: string;
  maskContentUnits?: string;
  clipPathUnits?: string;
  gradientUnits?: string;
  gradientTransform?: string;
  offset?: number | string;
  stopColor?: string;
  stopOpacity?: number | string;
  href?: string;
  filter?: string;
  stdDeviation?: number | string;
  preserveAspectRatio?: string;
  focusable?: boolean | 'true' | 'false' | 'auto';
  pathLength?: number | string;
  vectorEffect?: string;
  shapeRendering?: string;
  textAnchor?: 'start' | 'middle' | 'end' | 'inherit';
  dominantBaseline?: string;
  fontSize?: number | string;
  fontFamily?: string;
  fontWeight?: number | string;
  letterSpacing?: number | string;
  textLength?: number | string;
  lengthAdjust?: string;
  version?: string;
}

// ---------------------------------------------------------------- JSX
export namespace JSX {
  interface Element extends ReactElement<any, any> {}
  interface ElementClass {
    render(): ReactNode;
  }
  interface ElementAttributesProperty {
    props: {};
  }
  interface ElementChildrenAttribute {
    children: {};
  }
  interface IntrinsicAttributes {
    key?: Key | null;
  }
  type ElementType = string | ((props: any) => ReactNode) | (new (props: any) => Component<any, any>);
  type LibraryManagedAttributes<C, P> = P;

  interface IntrinsicElements {
    // Text and sections
    a: AnchorHTMLAttributes<HTMLAnchorElement>;
    abbr: HTMLAttributes<HTMLElement>;
    address: HTMLAttributes<HTMLElement>;
    article: HTMLAttributes<HTMLElement>;
    aside: HTMLAttributes<HTMLElement>;
    b: HTMLAttributes<HTMLElement>;
    blockquote: HTMLAttributes<HTMLQuoteElement>;
    br: HTMLAttributes<HTMLBRElement>;
    cite: HTMLAttributes<HTMLElement>;
    code: HTMLAttributes<HTMLElement>;
    dd: HTMLAttributes<HTMLElement>;
    del: HTMLAttributes<HTMLModElement>;
    dfn: HTMLAttributes<HTMLElement>;
    div: HTMLAttributes<HTMLDivElement>;
    dl: HTMLAttributes<HTMLDListElement>;
    dt: HTMLAttributes<HTMLElement>;
    em: HTMLAttributes<HTMLElement>;
    figcaption: HTMLAttributes<HTMLElement>;
    figure: HTMLAttributes<HTMLElement>;
    footer: HTMLAttributes<HTMLElement>;
    h1: HTMLAttributes<HTMLHeadingElement>;
    h2: HTMLAttributes<HTMLHeadingElement>;
    h3: HTMLAttributes<HTMLHeadingElement>;
    h4: HTMLAttributes<HTMLHeadingElement>;
    h5: HTMLAttributes<HTMLHeadingElement>;
    h6: HTMLAttributes<HTMLHeadingElement>;
    header: HTMLAttributes<HTMLElement>;
    hgroup: HTMLAttributes<HTMLElement>;
    hr: HTMLAttributes<HTMLHRElement>;
    i: HTMLAttributes<HTMLElement>;
    ins: HTMLAttributes<HTMLModElement>;
    kbd: HTMLAttributes<HTMLElement>;
    li: HTMLAttributes<HTMLLIElement>;
    main: HTMLAttributes<HTMLElement>;
    mark: HTMLAttributes<HTMLElement>;
    menu: HTMLAttributes<HTMLMenuElement>;
    nav: HTMLAttributes<HTMLElement>;
    noscript: HTMLAttributes<HTMLElement>;
    ol: OlHTMLAttributes<HTMLOListElement>;
    p: HTMLAttributes<HTMLParagraphElement>;
    pre: HTMLAttributes<HTMLPreElement>;
    q: HTMLAttributes<HTMLQuoteElement>;
    s: HTMLAttributes<HTMLElement>;
    samp: HTMLAttributes<HTMLElement>;
    section: HTMLAttributes<HTMLElement>;
    small: HTMLAttributes<HTMLElement>;
    span: HTMLAttributes<HTMLSpanElement>;
    strong: HTMLAttributes<HTMLElement>;
    sub: HTMLAttributes<HTMLElement>;
    summary: HTMLAttributes<HTMLElement>;
    sup: HTMLAttributes<HTMLElement>;
    time: TimeHTMLAttributes<HTMLTimeElement>;
    u: HTMLAttributes<HTMLElement>;
    ul: HTMLAttributes<HTMLUListElement>;
    var: HTMLAttributes<HTMLElement>;
    wbr: HTMLAttributes<HTMLElement>;
    // Forms and interaction
    button: ButtonHTMLAttributes<HTMLButtonElement>;
    datalist: HTMLAttributes<HTMLDataListElement>;
    details: DetailsHTMLAttributes<HTMLDetailsElement>;
    dialog: DialogHTMLAttributes<HTMLDialogElement>;
    fieldset: FieldsetHTMLAttributes<HTMLFieldSetElement>;
    form: FormHTMLAttributes<HTMLFormElement>;
    input: InputHTMLAttributes<HTMLInputElement>;
    label: LabelHTMLAttributes<HTMLLabelElement>;
    legend: HTMLAttributes<HTMLLegendElement>;
    meter: MeterHTMLAttributes<HTMLMeterElement>;
    optgroup: OptgroupHTMLAttributes<HTMLOptGroupElement>;
    option: OptionHTMLAttributes<HTMLOptionElement>;
    output: HTMLAttributes<HTMLOutputElement>;
    progress: ProgressHTMLAttributes<HTMLProgressElement>;
    select: SelectHTMLAttributes<HTMLSelectElement>;
    textarea: TextareaHTMLAttributes<HTMLTextAreaElement>;
    // Media
    audio: MediaHTMLAttributes<HTMLAudioElement>;
    canvas: CanvasHTMLAttributes<HTMLCanvasElement>;
    iframe: IframeHTMLAttributes<HTMLIFrameElement>;
    img: ImgHTMLAttributes<HTMLImageElement>;
    picture: HTMLAttributes<HTMLPictureElement>;
    source: SourceHTMLAttributes<HTMLSourceElement>;
    video: MediaHTMLAttributes<HTMLVideoElement>;
    // Tables
    caption: HTMLAttributes<HTMLTableCaptionElement>;
    col: HTMLAttributes<HTMLTableColElement>;
    colgroup: HTMLAttributes<HTMLTableColElement>;
    table: HTMLAttributes<HTMLTableElement>;
    tbody: HTMLAttributes<HTMLTableSectionElement>;
    td: TdHTMLAttributes<HTMLTableCellElement>;
    tfoot: HTMLAttributes<HTMLTableSectionElement>;
    th: TdHTMLAttributes<HTMLTableCellElement>;
    thead: HTMLAttributes<HTMLTableSectionElement>;
    tr: HTMLAttributes<HTMLTableRowElement>;
    // SVG
    svg: SVGAttributes<SVGSVGElement>;
    g: SVGAttributes<SVGGElement>;
    defs: SVGAttributes<SVGDefsElement>;
    symbol: SVGAttributes<SVGSymbolElement>;
    use: SVGAttributes<SVGUseElement>;
    path: SVGAttributes<SVGPathElement>;
    rect: SVGAttributes<SVGRectElement>;
    circle: SVGAttributes<SVGCircleElement>;
    ellipse: SVGAttributes<SVGEllipseElement>;
    line: SVGAttributes<SVGLineElement>;
    polyline: SVGAttributes<SVGPolylineElement>;
    polygon: SVGAttributes<SVGPolygonElement>;
    mask: SVGAttributes<SVGMaskElement>;
    clipPath: SVGAttributes<SVGClipPathElement>;
    linearGradient: SVGAttributes<SVGLinearGradientElement>;
    radialGradient: SVGAttributes<SVGRadialGradientElement>;
    stop: SVGAttributes<SVGStopElement>;
    filter: SVGAttributes<SVGFilterElement>;
    feGaussianBlur: SVGAttributes<SVGFEGaussianBlurElement>;
    text: SVGAttributes<SVGTextElement>;
    tspan: SVGAttributes<SVGTSpanElement>;
    title: SVGAttributes<SVGTitleElement>;
    desc: SVGAttributes<SVGDescElement>;
  }
}
