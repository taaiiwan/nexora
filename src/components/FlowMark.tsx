/**
 * The simplified Nexora Flow Mark: two interlaced strands, drawn as inline SVG
 * from the same guide curve as the hero sculpture (src/brand/flow-glyph.ts).
 * Colours come from CSS (brand.css), so there are no colour literals here.
 *
 * `size` is the height in pixels. Without `title` the mark is decorative
 * (hidden from assistive technology); with it, it is an image with that label.
 */
import { arcPath, buildGlyph, glyphCaps } from '../brand/flow-glyph.ts';
import type { Glyph } from '../brand/flow-glyph.ts';

let cache: { glyph: Glyph; paths: string[]; caps: ReturnType<typeof glyphCaps> } | null = null;

function parts() {
  if (!cache) {
    const glyph = buildGlyph();
    cache = { glyph, paths: glyph.arcs.map(arcPath), caps: glyphCaps(glyph) };
  }
  return cache;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

export function FlowMark(props: { size?: number; className?: string; title?: string; variant?: 'duo' | 'mono' }) {
  const { glyph, paths, caps } = parts();
  const size = props.size ?? 28;
  const tone = props.variant === 'mono' ? 'flow-mark--mono' : 'flow-mark--duo';
  const cls = ['flow-mark', tone, props.className].filter(Boolean).join(' ');
  const band = (b: number) => (b === 0 ? 'flow-mark__a' : 'flow-mark__b');
  return (
    <svg
      className={cls}
      viewBox={`0 0 ${glyph.width} ${r1(glyph.height)}`}
      width={(size * glyph.width) / glyph.height}
      height={size}
      role={props.title ? 'img' : undefined}
      aria-label={props.title}
      aria-hidden={props.title ? undefined : true}
      focusable="false"
    >
      <g fill="none" strokeWidth={r1(glyph.stroke)} strokeLinejoin="round">
        {glyph.arcs.map((a, i) => (
          <path key={i} className={band(a.band)} d={paths[i]} />
        ))}
      </g>
      {caps.map((c, i) => (
        <circle key={i} className={`${band(c.band)} flow-mark__cap`} cx={r1(c.at[0])} cy={r1(c.at[1])} r={r1(glyph.stroke / 2)} />
      ))}
    </svg>
  );
}
