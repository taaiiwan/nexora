/** The brand lockup: the simplified Flow Mark beside the NEXORA wordmark. One link, one accessible name. */
import { FlowMark } from './FlowMark.tsx';

const MARK_PX = { sm: 20, md: 24, lg: 34 } as const;

export function Wordmark(props: { href?: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const size = props.size ?? 'md';
  return (
    <a className={['wordmark', `wordmark--${size}`, props.className].filter(Boolean).join(' ')} href={props.href ?? '#/'} aria-label="Nexora home">
      <FlowMark size={MARK_PX[size]} />
      <span className="wordmark__text" aria-hidden="true">
        NEXORA
      </span>
    </a>
  );
}
