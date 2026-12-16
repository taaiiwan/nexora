/**
 * Nexora Flow Mark: the simplified symbol.
 *
 * The hero sculpture is two ribbons wound around an open, figure-eight-like
 * guide curve (`flow-design.ts`). The symbol is that same pair of centre lines,
 * seen from one chosen angle and drawn as two bold strokes. Where one ribbon
 * passes in front of the other (decided by true depth, not by taste) the ribbon
 * behind is interrupted with a clean gap, which is what makes it read as woven.
 * The two free ends stay open and unfinished, as in the sculpture.
 *
 * Pure TypeScript, no DOM: unit-testable and usable from build scripts.
 */
import { FLOW, lemniscate } from './flow-design.ts';

/**
 * The symbol's two strands. Strand A is the sculpture's own guide curve
 * (`lemniscate` with `FLOW.shape`, an open figure-eight with a bigger right
 * lobe). Strand B is the same curve scaled about its centre, rotated and
 * shifted, over its own range, so the two interlace. `depthA`/`depthB` are
 * [frequency, phase] of a cosine along each strand: where they differ the
 * strand with the larger value passes in front.
 */
export interface GlyphSpec {
  a: { u0: number; u1: number };
  b: { u0: number; u1: number; scale: number; rotate: number; dx: number; dy: number };
  depthA: [number, number];
  depthB: [number, number];
}

export interface GlyphOptions {
  spec?: GlyphSpec;
  /** Samples per strand (more is smoother and slower). */
  samples?: number;
  /** Stroke width as a fraction of the glyph's width. */
  stroke?: number;
  /** Clear gap either side of a crossing, as a multiple of the stroke width. */
  gap?: number;
}

/** The symbol that ships. Found with `scripts/brand/glyph-search.mjs`; see docs/BRAND.md. */
export const GLYPH_SPEC: GlyphSpec = {
  a: { u0: -0.24, u1: 1.5385 },
  b: { u0: -0.2967, u1: 0.5434, scale: 0.9924, rotate: 2.6618, dx: -0.0793, dy: 0.0657 },
  depthA: [1, 2.2536],
  depthB: [2, 0.3325],
};

export type P2 = [number, number];

export interface GlyphCrossing {
  over: number;
  under: number;
  overS: number;
  underS: number;
  /** Acute angle between the two strands, in radians. */
  angle: number;
  at: P2;
}

export interface GlyphArc {
  band: number;
  points: P2[];
  startFree: boolean;
  endFree: boolean;
}

export interface GlyphStats {
  crossings: number;
  /** Smallest crossing angle, degrees. */
  minAngle: number;
  /** Shortest surviving arc, in stroke widths. */
  minArc: number;
  /** Share of consecutive crossings on a strand that alternate over/under. */
  alternation: number;
  /** Width / height of the drawn symbol. */
  aspect: number;
  /** Sample pairs that come closer than 1.4 strokes without crossing. */
  crowded: number;
}

export interface Glyph {
  /** The symbol is drawn in a 100-unit-wide box. */
  width: number;
  height: number;
  stroke: number;
  arcs: GlyphArc[];
  crossings: GlyphCrossing[];
  stats: GlyphStats;
}

interface Strand {
  pts: P2[];
  depth: number[];
  /** Cumulative arc length at each sample. */
  cum: number[];
  length: number;
}

function strandFrom(pts: P2[], depth: number[]): Strand {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return { pts, depth, cum, length: cum[cum.length - 1] };
}

function intersect(a: P2, b: P2, c: P2, d: P2): { t: number; u: number } | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-14) return null;
  const qx = c[0] - a[0];
  const qy = c[1] - a[1];
  const t = (qx * sy - qy * sx) / den;
  const u = (qx * ry - qy * rx) / den;
  if (t < 0 || t >= 1 || u < 0 || u >= 1) return null;
  return { t, u };
}

/** Point on a strand at arc length s. */
function at(st: Strand, s: number): P2 {
  const c = st.cum;
  let lo = 0;
  let hi = c.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (c[m] <= s) lo = m;
    else hi = m;
  }
  const f = c[hi] === c[lo] ? 0 : (s - c[lo]) / (c[hi] - c[lo]);
  return [st.pts[lo][0] + (st.pts[hi][0] - st.pts[lo][0]) * f, st.pts[lo][1] + (st.pts[hi][1] - st.pts[lo][1]) * f];
}

/** Sub-path of a strand between two arc lengths, as a polyline. */
function slice(st: Strand, s0: number, s1: number): P2[] {
  const out: P2[] = [at(st, s0)];
  for (let i = 0; i < st.cum.length; i++) if (st.cum[i] > s0 && st.cum[i] < s1) out.push(st.pts[i]);
  out.push(at(st, s1));
  return out;
}

export function buildGlyph(opts: GlyphOptions = {}): Glyph {
  const spec = opts.spec ?? GLYPH_SPEC;
  const n = opts.samples ?? 260;
  const PI = Math.PI;
  const mk = (u0: number, u1: number, map: (p: P2) => P2, d: [number, number]): Strand => {
    const pts: P2[] = [];
    const depth: number[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const g = lemniscate((u0 + (u1 - u0) * t) * PI, FLOW.shape);
      pts.push(map([g[0], -g[1]]));
      depth.push(Math.cos(2 * PI * d[0] * t + d[1]));
    }
    return strandFrom(pts, depth);
  };
  const cr = Math.cos(spec.b.rotate);
  const sr = Math.sin(spec.b.rotate);
  const strands: Strand[] = [
    mk(spec.a.u0, spec.a.u1, (p) => p, spec.depthA),
    mk(
      spec.b.u0,
      spec.b.u1,
      (p) => [(cr * p[0] - sr * p[1]) * spec.b.scale + spec.b.dx, (sr * p[0] + cr * p[1]) * spec.b.scale + spec.b.dy],
      spec.depthB,
    ),
  ];

  // Scale so the whole figure is 100 units wide, with room for the stroke.
  let minX = Infinity;
  let maxX = -Infinity;
  for (const st of strands) for (const p of st.pts) {
    minX = Math.min(minX, p[0]);
    maxX = Math.max(maxX, p[0]);
  }
  const strokeFrac = opts.stroke ?? 0.088;
  const w0 = strokeFrac * 100;
  const k = (100 - w0) / (maxX - minX);
  const scaled: Strand[] = strands.map((st) => {
    const pts = st.pts.map((p): P2 => [(p[0] - minX) * k + w0 / 2, p[1] * k]);
    return { pts, depth: st.depth, cum: st.cum.map((c) => c * k), length: st.length * k };
  });
  const w = w0;
  const g = (opts.gap ?? 0.46) * w;

  // Crossings, between strands and within one strand.
  const crossings: GlyphCrossing[] = [];
  for (let a = 0; a < scaled.length; a++) {
    for (let b = a; b < scaled.length; b++) {
      const A = scaled[a];
      const B = scaled[b];
      for (let i = 0; i < A.pts.length - 1; i++) {
        for (let j = a === b ? i + 2 : 0; j < B.pts.length - 1; j++) {
          const hit = intersect(A.pts[i], A.pts[i + 1], B.pts[j], B.pts[j + 1]);
          if (!hit) continue;
          const sA = A.cum[i] + hit.t * (A.cum[i + 1] - A.cum[i]);
          const sB = B.cum[j] + hit.u * (B.cum[j + 1] - B.cum[j]);
          const dA = A.depth[i] + hit.t * (A.depth[i + 1] - A.depth[i]);
          const dB = B.depth[j] + hit.u * (B.depth[j + 1] - B.depth[j]);
          const rx = A.pts[i + 1][0] - A.pts[i][0];
          const ry = A.pts[i + 1][1] - A.pts[i][1];
          const sx = B.pts[j + 1][0] - B.pts[j][0];
          const sy = B.pts[j + 1][1] - B.pts[j][1];
          const cos = Math.abs(rx * sx + ry * sy) / (Math.hypot(rx, ry) * Math.hypot(sx, sy));
          const angle = Math.acos(Math.min(1, cos));
          const aOver = dA >= dB;
          crossings.push({
            over: aOver ? a : b,
            under: aOver ? b : a,
            overS: aOver ? sA : sB,
            underS: aOver ? sB : sA,
            angle,
            at: [A.pts[i][0] + hit.t * rx, A.pts[i][1] + hit.t * ry],
          });
        }
      }
    }
  }

  // Cut the strand that passes behind, so the strand in front stays whole.
  const cuts: [number, number][][] = scaled.map(() => []);
  for (const c of crossings) {
    const sin = Math.max(0.2, Math.sin(c.angle));
    const h = Math.min(3.2 * w, ((w / 2) * (1 + Math.cos(c.angle)) + g) / sin);
    cuts[c.under].push([c.underS - h, c.underS + h]);
  }
  const arcs: GlyphArc[] = [];
  let minArc = Infinity;
  scaled.forEach((st, band) => {
    const merged: [number, number][] = [];
    for (const c of cuts[band].sort((p, q) => p[0] - q[0])) {
      const last = merged[merged.length - 1];
      if (last && c[0] <= last[1]) last[1] = Math.max(last[1], c[1]);
      else merged.push([c[0], c[1]]);
    }
    let from = 0;
    const keep = (s0: number, s1: number) => {
      if (s1 - s0 < 0.01) return;
      arcs.push({ band, points: slice(st, s0, s1), startFree: s0 <= 0.0001, endFree: s1 >= st.length - 0.0001 });
      minArc = Math.min(minArc, (s1 - s0) / w);
    };
    for (const [c0, c1] of merged) {
      keep(from, Math.max(from, Math.min(c0, st.length)));
      from = Math.max(from, Math.min(c1, st.length));
    }
    keep(from, st.length);
  });

  // Height, and a vertical shift so the figure sits inside its box.
  let minY = Infinity;
  let maxY = -Infinity;
  for (const st of scaled) for (const p of st.pts) {
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
  }
  const dy = w / 2 - minY;
  for (const a of arcs) for (const p of a.points) p[1] += dy;
  for (const c of crossings) c.at[1] += dy;
  const height = maxY - minY + w;

  // Alternation of over/under along each strand.
  let pairs = 0;
  let alt = 0;
  for (let b = 0; b < scaled.length; b++) {
    const seq: { s: number; over: boolean }[] = [];
    for (const c of crossings) {
      if (c.over === b) seq.push({ s: c.overS, over: true });
      if (c.under === b) seq.push({ s: c.underS, over: false });
    }
    seq.sort((p, q) => p.s - q.s);
    for (let i = 1; i < seq.length; i++) {
      pairs++;
      if (seq[i].over !== seq[i - 1].over) alt++;
    }
  }

  // Crowding: parts of the figure that run closer than 1.4 strokes but do not cross.
  let crowded = 0;
  const step = Math.max(1, Math.floor(n / 90));
  for (let a = 0; a < scaled.length; a++) {
    for (let b = a; b < scaled.length; b++) {
      for (let i = 0; i <= n; i += step) {
        for (let j = a === b ? i + step : 0; j <= n; j += step) {
          const A = scaled[a];
          const B = scaled[b];
          if (a === b && B.cum[j] - A.cum[i] < 4 * w) continue;
          if (Math.hypot(A.pts[i][0] - B.pts[j][0], A.pts[i][1] - B.pts[j][1]) >= 1.4 * w) continue;
          const nearCross = crossings.some(
            (c) =>
              (c.over === a && Math.abs(c.overS - A.cum[i]) < 3 * w && c.under === b && Math.abs(c.underS - B.cum[j]) < 3 * w) ||
              (c.over === b && Math.abs(c.overS - B.cum[j]) < 3 * w && c.under === a && Math.abs(c.underS - A.cum[i]) < 3 * w),
          );
          if (!nearCross) crowded++;
        }
      }
    }
  }

  return {
    width: 100,
    height,
    stroke: w,
    arcs,
    crossings,
    stats: {
      crossings: crossings.length,
      minAngle: crossings.length ? (Math.min(...crossings.map((c) => c.angle)) * 180) / Math.PI : 90,
      minArc: Number.isFinite(minArc) ? minArc : 0,
      alternation: pairs ? alt / pairs : 1,
      aspect: 100 / height,
      crowded,
    },
  };
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/** SVG path data for one arc (a polyline thinned to about 0.6 unit steps). */
export function arcPath(a: GlyphArc): string {
  const pts: P2[] = [a.points[0]];
  for (let i = 1; i < a.points.length - 1; i++) {
    const last = pts[pts.length - 1];
    if (Math.hypot(a.points[i][0] - last[0], a.points[i][1] - last[1]) >= 0.6) pts.push(a.points[i]);
  }
  pts.push(a.points[a.points.length - 1]);
  return pts.map((p, i) => `${i ? 'L' : 'M'}${r1(p[0])} ${r1(p[1])}`).join('');
}

/** The free ends of the open figure, for round caps. */
export function glyphCaps(g: Glyph): { band: number; at: P2 }[] {
  const caps: { band: number; at: P2 }[] = [];
  for (const a of g.arcs) {
    if (a.startFree) caps.push({ band: a.band, at: a.points[0] });
    if (a.endFree) caps.push({ band: a.band, at: a.points[a.points.length - 1] });
  }
  return caps;
}

/** The symbol as a standalone SVG string (favicon, brand sheets). `a` and `b` are the two ribbons' colours. */
export function glyphSvg(g: Glyph, colours: { a: string; b: string }, o: { title?: string } = {}): string {
  const col = (band: number) => (band === 0 ? colours.a : colours.b);
  const paths = g.arcs
    .map((a) => `<path d="${arcPath(a)}" stroke="${col(a.band)}"/>`)
    .join('');
  const caps = glyphCaps(g)
    .map((c) => `<circle cx="${r1(c.at[0])}" cy="${r1(c.at[1])}" r="${r1(g.stroke / 2)}" fill="${col(c.band)}"/>`)
    .join('');
  const label = o.title ? `<title>${o.title}</title>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g.width} ${r1(g.height)}"${o.title ? ' role="img"' : ' aria-hidden="true"'}>${label}<g fill="none" stroke-width="${r1(g.stroke)}" stroke-linejoin="round">${paths}</g>${caps}</svg>`;
}
