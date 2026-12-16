/**
 * Icons: one consistent set (24 px grid, 1.6 px round strokes, currentColor).
 * Decorative by default (aria-hidden); pass `title` when an icon stands alone.
 */
import type { ReactNode } from 'react';

export interface IconProps {
  size?: number;
  className?: string;
  title?: string;
}

function make(name: string, body: ReactNode) {
  function Icon({ size = 20, className, title }: IconProps) {
    return (
      <svg
        className={`icon icon--${name}${className ? ' ' + className : ''}`}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        role={title ? 'img' : undefined}
        aria-label={title}
        aria-hidden={title ? undefined : true}
        focusable="false"
      >
        {title ? <title>{title}</title> : null}
        {body}
      </svg>
    );
  }
  Icon.displayName = `Icon(${name})`;
  return Icon;
}

export const IconHome = make('home', <path d="M3.5 11 12 3.5l8.5 7.5M5.5 9.5V20h4.5v-6h4v6h4.5V9.5" />);
export const IconLayers = make('layers', <path d="m12 3.5 9 5-9 5-9-5 9-5ZM3 13l9 5 9-5M3 17.5l9 5 9-5" />);
export const IconCompass = make(
  'compass',
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="m15.6 8.4-2.1 5.1-5.1 2.1 2.1-5.1 5.1-2.1Z" />
  </>,
);
export const IconSliders = make(
  'sliders',
  <>
    <path d="M4 7h8M18 7h2M4 17h2M12 17h8" />
    <circle cx="15" cy="7" r="2.2" />
    <circle cx="9" cy="17" r="2.2" />
  </>,
);
export const IconPlus = make('plus', <path d="M12 5v14M5 12h14" />);
export const IconChat = make('chat', <path d="M5 4.5h14a1 1 0 0 1 1 1V15a1 1 0 0 1-1 1h-7.5L6.5 20v-4H5a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1Z" />);
export const IconSend = make('send', <path d="M20.5 3.5 10 14M20.5 3.5l-6.5 17-3.5-6.5-6.5-3.5 16.5-7Z" />);
export const IconSearch = make(
  'search',
  <>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </>,
);
export const IconTrash = make('trash', <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />);
export const IconEdit = make('edit', <path d="M4 20h4L19.5 8.5l-4-4L4 16v4ZM13.5 6.5l4 4" />);
export const IconCheck = make('check', <path d="m5 12.5 4.5 4.5L19 7.5" />);
export const IconX = make('x', <path d="m6 6 12 12M18 6 6 18" />);
export const IconArrowRight = make('arrow-right', <path d="M5 12h14M13 6l6 6-6 6" />);
export const IconArrowLeft = make('arrow-left', <path d="M19 12H5M11 6l-6 6 6 6" />);
export const IconMenu = make('menu', <path d="M4 7h16M4 12h16M4 17h16" />);
export const IconLock = make(
  'lock',
  <>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </>,
);
export const IconGlobe = make(
  'globe',
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c3.2 3 3.2 15 0 18M12 3c-3.2 3-3.2 15 0 18" />
  </>,
);
export const IconRefresh = make('refresh', <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" />);
export const IconInfo = make(
  'info',
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8v.01" />
  </>,
);
export const IconAlert = make('alert', <path d="M12 4 21.5 20h-19L12 4ZM12 10v4.5M12 17.2v.01" />);
export const IconBookmark = make('bookmark', <path d="M7 4h10v16l-5-4-5 4V4Z" />);
export const IconFlag = make('flag', <path d="M6 21V4M6 5h11l-2 4 2 4H6" />);
export const IconLogout = make('logout', <path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" />);
export const IconUser = make(
  'user',
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4.5 20c1-3.8 4-5.5 7.5-5.5s6.5 1.7 7.5 5.5" />
  </>,
);
export const IconMore = make(
  'more',
  <>
    <circle cx="5.5" cy="12" r="1" />
    <circle cx="12" cy="12" r="1" />
    <circle cx="18.5" cy="12" r="1" />
  </>,
);
export const IconCopy = make(
  'copy',
  <>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
    <path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5" />
  </>,
);
export const IconChevronDown = make('chevron-down', <path d="m6 9 6 6 6-6" />);
