/**
 * Nexora Flow Mark: the simplified symbol.
 *
 * The small mark is not a separate logo. It is the hero sculpture's own two
 * bands (`flow-design.ts`), projected flat from a chosen viewpoint and drawn as
 * two solid ribbons whose apparent width swells and narrows as they twist, the
 * way the real bands do. Where one ribbon passes in front of another, the one
 * behind is cut away with a clear gap. The gaps are real transparency (an SVG
 * mask), not a painted background colour, so the mark works on any surface.
 *
 * Pure functions, no DOM: used by the React component, the favicon script,
 * the Nexoran glyphs and the unit tests.
 */
import { type BandMaterial, type Vec3, sampleBand } from './flow-geometry.ts';
import { type FlowDesign, type Pose, flowDesign } from './flow-design.ts';

export interface MarkOptions {
  /** Viewpoint the bands are projected from. Defaults to the design's own pose. */
  pose?: Pose;
  /** Width of the view box. The height follows from the shape. */
  width?: number;
  /** Clear gap cut into the ribbon that passes behind, in view-box units. */
  gap?: number;
  /** Padding inside the view box. */
  pad?: number;
  samples?: number;
  /** Narrowest apparent ribbon width, as a fraction of its full width, so it never vanishes at small sizes. */
  minWidth?: number;
  /** Scales every ribbon's width (1 = the sculpture's own proportions). Heavier reads better at small sizes. */
  weight?: number;
  /** Flip left to right. */
  mirror?: boolean;
}

export interface MarkPath {
  band: 'a' | 'b';
  material: BandMaterial;
  /** The whole ribbon, as one closed outline. */
  d: string;
  /** Shapes to remove from this ribbon where another passes in front of it (empty if none). */
  cutD: string;
}

export interface MarkGeometry {
  width: number;
  height: number;
  viewBox: string;
  paths: MarkPath[];
  /** Over/under crossings in the weave. */
  crossings: number;
}

type P2 = [number, number];

interface Strand {
  band: 'a' | 'b';
  material: BandMaterial;
  /** Projected centre-line, in view units. */
  c: P2[];
  /** Depth (larger = closer to the viewer). */
  z: number[];
  /** Half of the apparent ribbon width, in view units. */
  hw: number[];
  /** Unit normal to the projected centre-line. */
  nrm: P2[];
  /** Outlines of the ribbons that pass in front of this one, expanded by the gap. */
  cuts: P2[][];
}

const f1 = (n: number) => (Math.round(n * 10) / 10).toString();
const poly = (pts: P2[]) => 'M' + pts.map((p) => f1(p[0]) + ' ' + f1(p[1])).join('L') + 'Z';

function rotate(p: Vec3, pose: Pose): Vec3 {
  let [x, y, z] = p;
  let c = Math.cos(pose.yaw);
  let s = Math.sin(pose.yaw);
  [x, z] = [x * c + z * s, -x * s + z * c];
  c = Math.cos(pose.pitch);
  s = Math.sin(pose.pitch);
  [y, z] = [y * c - z * s, y * s + z * c];
  c = Math.cos(pose.roll);
  s = Math.sin(pose.roll);
  [x, y] = [x * c - y * s, x * s + y * c];
  return [x, y, z];
}

function num(arr: number[], i: number): number {
  const k = Math.min(arr.length - 2, Math.max(0, Math.floor(i)));
  return arr[k] + (arr[k + 1] - arr[k]) * (i - k);
}

function pt(arr: P2[], i: number): P2 {
  const k = Math.min(arr.length - 2, Math.max(0, Math.floor(i)));
  const f = i - k;
  return [arr[k][0] + (arr[k + 1][0] - arr[k][0]) * f, arr[k][1] + (arr[k + 1][1] - arr[k][1]) * f];
}

function intersect(a: P2, b: P2, c: P2, d: P2): { u: number; v: number } | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const qx = c[0] - a[0];
  const qy = c[1] - a[1];
  const u = (qx * sy - qy * sx) / den;
  const v = (qx * ry - qy * rx) / den;
  return u >= 0 && u < 1 && v >= 0 && v < 1 ? { u, v } : null;
}

/** The part of a strand between two (fractional) sample indices, `extra` wider on each side. */
function strip(S: Strand, from: number, to: number, extra: number): P2[] {
  const lo = Math.max(0, from);
  const hi = Math.min(S.c.length - 1, to);
  const idx: number[] = [];
  for (let k = Math.ceil(lo); k <= Math.floor(hi); k++) idx.push(k);
  if (!idx.length || idx[0] > lo) idx.unshift(lo);
  if (idx[idx.length - 1] < hi) idx.push(hi);
  const left: P2[] = [];
  const right: P2[] = [];
  for (const i of idx) {
    const c = pt(S.c, i);
    const n = pt(S.nrm, i);
    const h = num(S.hw, i) + extra;
    left.push([c[0] + n[0] * h, c[1] + n[1] * h]);
    right.push([c[0] - n[0] * h, c[1] - n[1] * h]);
  }
  return [...left, ...right.reverse()];
}

export function buildMark(design: FlowDesign = flowDesign(), opts: MarkOptions = {}): MarkGeometry {
  const W = opts.width ?? 100;
  const gap = opts.gap ?? 2.2;
  const pad = opts.pad ?? 3;
  const N = opts.samples ?? 220;
  const minW = opts.minWidth ?? 0.42;
  const weight = opts.weight ?? 1;
  const flip = opts.mirror ? -1 : 1;
  const pose = opts.pose ?? design.pose;

  // 1. Sample and project every band.
  const raw = design.bands.map((def) => {
    const s = sampleBand(def, N);
    const P = s.p.map((p) => rotate(p, pose));
    const wd = s.w.map((w) => rotate(w, pose));
    const tan = P.map((_, i): P2 => {
      const a = P[Math.max(0, i - 1)];
      const b = P[Math.min(N - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    });
    // Apparent width: the part of the ribbon's width direction that lies across the projected line.
    const apparent = wd.map((w, i) => {
      const across = Math.abs(w[0] * -tan[i][1] + w[1] * tan[i][0]);
      return s.width[i] * weight * Math.max(minW, Math.min(1, across));
    });
    return { def, P, tan, apparent, full: s.width.map((w) => w * weight) };
  });

  // 2. Fit to the view box.
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let halfMax = 0;
  for (const r of raw) {
    r.P.forEach((p, i) => {
      minX = Math.min(minX, p[0]);
      maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]);
      maxY = Math.max(maxY, p[1]);
      halfMax = Math.max(halfMax, r.full[i] / 2);
    });
  }
  const scale = (W - 2 * pad) / (maxX - minX + 2 * halfMax);
  const H = Math.round(((maxY - minY + 2 * halfMax) * scale + 2 * pad) * 10) / 10;
  const inset = pad + halfMax * scale;
  const strands: Strand[] = raw.map((r, k) => ({
    band: k === 0 ? 'a' : 'b',
    material: r.def.material,
    c: r.P.map((p): P2 => [inset + (flip > 0 ? p[0] - minX : maxX - p[0]) * scale, inset + (maxY - p[1]) * scale]),
    z: r.P.map((p) => p[2]),
    hw: r.apparent.map((a) => (a * scale) / 2),
    nrm: r.tan.map((t): P2 => {
      // Tangent in view space (y flipped, x mirrored if asked); the normal is its quarter turn.
      const vx = flip * t[0];
      const vy = -t[1];
      return [-vy, vx];
    }),
    cuts: [],
  }));

  // 3. Find every crossing, decide who is in front, and cut a gap-wide strip
  //    out of the ribbon behind (parallel to the edges of the one in front).
  let crossings = 0;
  for (let a = 0; a < strands.length; a++) {
    for (let b = a; b < strands.length; b++) {
      const A = strands[a];
      const B = strands[b];
      for (let i = 0; i < N - 1; i++) {
        for (let j = a === b ? i + 3 : 0; j < N - 1; j++) {
          const hit = intersect(A.c[i], A.c[i + 1], B.c[j], B.c[j + 1]);
          if (!hit) continue;
          const zA = A.z[i] + (A.z[i + 1] - A.z[i]) * hit.u;
          const zB = B.z[j] + (B.z[j + 1] - B.z[j]) * hit.v;
          const dA: P2 = [A.c[i + 1][0] - A.c[i][0], A.c[i + 1][1] - A.c[i][1]];
          const dB: P2 = [B.c[j + 1][0] - B.c[j][0], B.c[j + 1][1] - B.c[j][1]];
          const lA = Math.hypot(dA[0], dA[1]) || 1;
          const lB = Math.hypot(dB[0], dB[1]) || 1;
          const sinT = Math.max(0.3, Math.abs(dA[0] * dB[1] - dA[1] * dB[0]) / (lA * lB));
          const cosT = Math.abs(dA[0] * dB[0] + dA[1] * dB[1]) / (lA * lB);
          crossings++;
          const aOver = zA >= zB;
          const over = aOver ? A : B;
          const under = aOver ? B : A;
          const oIdx = aOver ? i + hit.u : j + hit.v;
          const uIdx = aOver ? j + hit.v : i + hit.u;
          const segLen = aOver ? lA : lB;
          const hO = num(over.hw, oIdx);
          const hU = num(under.hw, uIdx);
          // Length along the front ribbon that the back ribbon's footprint covers, plus a margin.
          const reach = (hU + (hO + gap) * cosT) / sinT + 1;
          const di = Math.min(reach / Math.max(segLen, 1e-6), 16);
          under.cuts.push(strip(over, oIdx - di, oIdx + di, gap));
        }
      }
    }
  }

  const paths: MarkPath[] = strands.map((S) => ({
    band: S.band,
    material: S.material,
    d: poly(strip(S, 0, N - 1, 0)),
    cutD: S.cuts.map(poly).join(''),
  }));

  return { width: W, height: H, viewBox: `0 0 ${f1(W)} ${f1(H)}`, paths, crossings };
}

/** A standalone SVG string for the mark (used by the favicon script, workbench and docs). */
export function markSvg(m: MarkGeometry, colours: { a: string; b: string }, o: { id?: string; extra?: string } = {}): string {
  const id = o.id ?? 'nx';
  const masks = m.paths
    .filter((p) => p.cutD)
    .map(
      (p) =>
        `<mask id="${id}-${p.band}" maskUnits="userSpaceOnUse" x="0" y="0" width="${f1(m.width)}" height="${f1(m.height)}"><rect width="${f1(m.width)}" height="${f1(m.height)}" fill="#fff"/><path d="${p.cutD}" fill="#000"/></mask>`,
    )
    .join('');
  const body = m.paths
    .map((p) => `<path d="${p.d}" fill="${p.band === 'a' ? colours.a : colours.b}"${p.cutD ? ` mask="url(#${id}-${p.band})"` : ''}/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${m.viewBox}" ${o.extra ?? ''}><defs>${masks}</defs>${body}</svg>`;
}
