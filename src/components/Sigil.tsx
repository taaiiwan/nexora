/**
 * A small badge for one Nexoran: the Flow Mark in one of a handful of
 * on-palette tints, mirrored or not, chosen deterministically from the seed
 * (the Nexoran's id) so a Nexoran keeps the same badge everywhere.
 */
import { FlowMark } from './FlowMark.tsx';

/** Small, stable string hash (FNV-1a). */
export function seedHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function Sigil(props: { seed: string; size?: number; className?: string }) {
  const size = props.size ?? 40;
  const h = seedHash(props.seed);
  const tint = h % 4;
  const flip = (h >> 3) % 2 === 1;
  return (
    <span
      className={['sigil', `sigil--t${tint}`, flip && 'sigil--flip', props.className].filter(Boolean).join(' ')}
      aria-hidden="true"
      style={{ width: size, height: size }}
    >
      <FlowMark size={Math.round(size * 0.4)} />
    </span>
  );
}
