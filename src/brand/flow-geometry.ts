/**
 * Nexora Flow Mark: geometry.
 *
 * Everything the brand draws (the hero sculpture, the simplified navigation
 * symbol, the favicon and the per-Nexoran glyphs) is derived from the band
 * definitions in `flow-design.ts` through the functions in this file, so the
 * small mark and the large sculpture cannot drift apart.
 *
 * A "band" is a flat ribbon with a rounded cross-section that is swept along a
 * 3D centre-line. Its orientation comes from a rotation-minimising frame (so it
 * never flips unexpectedly) plus an explicit, designed twist.
 */

export type Vec3 = [number, number, number];

export const v3 = {
  add: (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  len: (a: Vec3): number => Math.hypot(a[0], a[1], a[2]),
  norm: (a: Vec3): Vec3 => {
    const l = Math.hypot(a[0], a[1], a[2]);
    return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 1];
  },
  lerp: (a: Vec3, b: Vec3, t: number): Vec3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ],
};

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export type BandMaterial = 'champagne' | 'charcoal';

export interface BandDef {
  id: string;
  material: BandMaterial;
  /** Centre-line point for t in [0, 1]. */
  at: (t: number) => Vec3;
  /** Full ribbon width at t. */
  width: (t: number) => number;
  /** Full ribbon thickness at t. */
  thickness: (t: number) => number;
  /** Extra rotation of the ribbon about its tangent, in radians. */
  twist: (t: number) => number;
}

export interface BandSamples {
  def: BandDef;
  n: number;
  t: number[];
  p: Vec3[];
  /** Unit tangent. */
  tan: Vec3[];
  /** Unit width direction (after twist). */
  w: Vec3[];
  /** Unit thickness direction / face normal (after twist). */
  h: Vec3[];
  width: number[];
  thick: number[];
  /** Cumulative arc length. */
  arc: number[];
}

/** A smooth end profile: 0 at the very tip, 1 after `e` of the length. Elliptical, so tips are round, not pointed. */
export function endProfile(t: number, e: number): number {
  const a = clamp01(t / e);
  const b = clamp01((1 - t) / e);
  const f = (x: number) => Math.sqrt(Math.max(0, 1 - (1 - x) * (1 - x)));
  return f(a) * f(b);
}

/** Rotation-minimising frames by the double-reflection method (Wang et al. 2008). */
export function rotationMinimisingFrames(p: Vec3[], tan: Vec3[]): { r: Vec3[]; s: Vec3[] } {
  const n = p.length;
  const t0 = tan[0];
  // Start from the world axis least aligned with the tangent.
  const ax: Vec3 =
    Math.abs(t0[0]) <= Math.abs(t0[1]) && Math.abs(t0[0]) <= Math.abs(t0[2])
      ? [1, 0, 0]
      : Math.abs(t0[1]) <= Math.abs(t0[2])
        ? [0, 1, 0]
        : [0, 0, 1];
  const r: Vec3[] = [v3.norm(v3.cross(t0, ax))];
  const s: Vec3[] = [v3.cross(t0, r[0])];
  for (let i = 0; i < n - 1; i++) {
    const v1 = v3.sub(p[i + 1], p[i]);
    const c1 = v3.dot(v1, v1);
    if (c1 < 1e-18) {
      r.push(r[i]);
      s.push(s[i]);
      continue;
    }
    const rL = v3.sub(r[i], v3.scale(v1, (2 / c1) * v3.dot(v1, r[i])));
    const tL = v3.sub(tan[i], v3.scale(v1, (2 / c1) * v3.dot(v1, tan[i])));
    const v2 = v3.sub(tan[i + 1], tL);
    const c2 = v3.dot(v2, v2);
    const rn = c2 < 1e-18 ? rL : v3.sub(rL, v3.scale(v2, (2 / c2) * v3.dot(v2, rL)));
    const rr = v3.norm(rn);
    r.push(rr);
    s.push(v3.cross(tan[i + 1], rr));
  }
  return { r, s };
}

export function sampleBand(def: BandDef, n: number): BandSamples {
  const t: number[] = [];
  const p: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const ti = i / (n - 1);
    t.push(ti);
    p.push(def.at(ti));
  }
  const tan: Vec3[] = p.map((_, i) => {
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(n - 1, i + 1)];
    return v3.norm(v3.sub(b, a));
  });
  const { r, s } = rotationMinimisingFrames(p, tan);
  const w: Vec3[] = [];
  const h: Vec3[] = [];
  const width: number[] = [];
  const thick: number[] = [];
  const arc: number[] = [0];
  for (let i = 0; i < n; i++) {
    const psi = def.twist(t[i]);
    const c = Math.cos(psi);
    const sn = Math.sin(psi);
    w.push(v3.add(v3.scale(r[i], c), v3.scale(s[i], sn)));
    h.push(v3.add(v3.scale(r[i], -sn), v3.scale(s[i], c)));
    width.push(def.width(t[i]));
    thick.push(def.thickness(t[i]));
    if (i > 0) arc.push(arc[i - 1] + v3.len(v3.sub(p[i], p[i - 1])));
  }
  return { def, n, t, p, tan, w, h, width, thick, arc };
}

export interface BandMesh {
  positions: Float32Array;
  normals: Float32Array;
  /** Position along the band, 0..1, one per vertex. */
  along: Float32Array;
  /** Position round the cross-section, 0..1, one per vertex. */
  around: Float32Array;
  indices: Uint16Array;
  rings: number;
  perRing: number;
}

/** Rounded-rectangle (super-ellipse) cross-section; `exponent` 2 = ellipse, higher = squarer. */
export function buildBandMesh(s: BandSamples, perRing = 24, exponent = 4.2): BandMesh {
  const n = s.n;
  const M = perRing;
  const vertexCount = n * M;
  if (vertexCount > 65535) throw new Error('Band mesh too large for 16-bit indices');
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const along = new Float32Array(vertexCount);
  const around = new Float32Array(vertexCount);
  const e = 2 / exponent;
  const ring: [number, number][] = [];
  for (let j = 0; j < M; j++) {
    const th = (j / M) * Math.PI * 2;
    const c = Math.cos(th);
    const sn = Math.sin(th);
    ring.push([Math.sign(c) * Math.pow(Math.abs(c), e), Math.sign(sn) * Math.pow(Math.abs(sn), e)]);
  }
  for (let i = 0; i < n; i++) {
    const hw = s.width[i] / 2;
    const ht = s.thick[i] / 2;
    for (let j = 0; j < M; j++) {
      const k = i * M + j;
      const px = s.p[i][0] + s.w[i][0] * ring[j][0] * hw + s.h[i][0] * ring[j][1] * ht;
      const py = s.p[i][1] + s.w[i][1] * ring[j][0] * hw + s.h[i][1] * ring[j][1] * ht;
      const pz = s.p[i][2] + s.w[i][2] * ring[j][0] * hw + s.h[i][2] * ring[j][1] * ht;
      positions[k * 3] = px;
      positions[k * 3 + 1] = py;
      positions[k * 3 + 2] = pz;
      along[k] = s.t[i];
      around[k] = j / M;
    }
  }
  const indices = new Uint16Array((n - 1) * M * 6);
  let q = 0;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < M; j++) {
      const a = i * M + j;
      const b = i * M + ((j + 1) % M);
      const c = (i + 1) * M + j;
      const d = (i + 1) * M + ((j + 1) % M);
      indices[q++] = a;
      indices[q++] = c;
      indices[q++] = b;
      indices[q++] = b;
      indices[q++] = c;
      indices[q++] = d;
    }
  }
  // Area-weighted vertex normals, oriented away from the ring centre.
  const acc = new Float64Array(vertexCount * 3);
  for (let f = 0; f < indices.length; f += 3) {
    const ia = indices[f] * 3;
    const ib = indices[f + 1] * 3;
    const ic = indices[f + 2] * 3;
    const ux = positions[ib] - positions[ia];
    const uy = positions[ib + 1] - positions[ia + 1];
    const uz = positions[ib + 2] - positions[ia + 2];
    const vx = positions[ic] - positions[ia];
    const vy = positions[ic + 1] - positions[ia + 1];
    const vz = positions[ic + 2] - positions[ia + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const ix of [ia, ib, ic]) {
      acc[ix] += nx;
      acc[ix + 1] += ny;
      acc[ix + 2] += nz;
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < M; j++) {
      const k = i * M + j;
      let nx = acc[k * 3];
      let ny = acc[k * 3 + 1];
      let nz = acc[k * 3 + 2];
      let l = Math.hypot(nx, ny, nz);
      if (l < 1e-14) {
        // Collapsed tip: face along the tangent, away from the band.
        const sgn = i === 0 ? -1 : 1;
        nx = s.tan[i][0] * sgn;
        ny = s.tan[i][1] * sgn;
        nz = s.tan[i][2] * sgn;
        l = 1;
      }
      nx /= l;
      ny /= l;
      nz /= l;
      const ox = positions[k * 3] - s.p[i][0];
      const oy = positions[k * 3 + 1] - s.p[i][1];
      const oz = positions[k * 3 + 2] - s.p[i][2];
      if (nx * ox + ny * oy + nz * oz < 0 && Math.hypot(ox, oy, oz) > 1e-9) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      normals[k * 3] = nx;
      normals[k * 3 + 1] = ny;
      normals[k * 3 + 2] = nz;
    }
  }
  return { positions, normals, along, around, indices, rings: n, perRing: M };
}

/**
 * Point-based ambient occlusion, baked per vertex. Cheap and good enough for
 * soft contact shading where one band passes over another. Samples on the same
 * band within `selfSkip` rings are ignored so a ribbon does not shade itself.
 */
export function bakeAmbientOcclusion(
  meshes: BandMesh[],
  opts: { radius?: number; strength?: number; sampleEvery?: number; selfSkip?: number } = {},
): Float32Array[] {
  const radius = opts.radius ?? 0.7;
  const strength = opts.strength ?? 1.0;
  const every = opts.sampleEvery ?? 3;
  const selfSkip = opts.selfSkip ?? 14;
  type S = { x: number; y: number; z: number; band: number; ring: number };
  const samples: S[] = [];
  meshes.forEach((m, band) => {
    for (let i = 0; i < m.rings; i += every) {
      for (let j = 0; j < m.perRing; j += 3) {
        const k = i * m.perRing + j;
        samples.push({ x: m.positions[k * 3], y: m.positions[k * 3 + 1], z: m.positions[k * 3 + 2], band, ring: i });
      }
    }
  });
  const r2 = radius * radius;
  return meshes.map((m, band) => {
    const out = new Float32Array(m.rings * m.perRing);
    for (let i = 0; i < m.rings; i++) {
      for (let j = 0; j < m.perRing; j++) {
        const k = i * m.perRing + j;
        const px = m.positions[k * 3];
        const py = m.positions[k * 3 + 1];
        const pz = m.positions[k * 3 + 2];
        const nx = m.normals[k * 3];
        const ny = m.normals[k * 3 + 1];
        const nz = m.normals[k * 3 + 2];
        let occ = 0;
        for (const s of samples) {
          if (s.band === band && Math.abs(s.ring - i) < selfSkip) continue;
          const dx = s.x - px;
          const dy = s.y - py;
          const dz = s.z - pz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > r2 || d2 < 1e-8) continue;
          const d = Math.sqrt(d2);
          const cosT = (nx * dx + ny * dy + nz * dz) / d;
          if (cosT <= 0) continue;
          const fall = 1 - d / radius;
          occ += cosT * fall * fall;
        }
        // 0.05 normalises the sample density; tuned by eye on the final design.
        out[k] = Math.max(0.18, 1 - strength * Math.min(1, occ * 0.05));
      }
    }
    return out;
  });
}

/** Axis-aligned bounds of a set of bands (centre-lines inflated by half a width). */
export function boundsOf(samples: BandSamples[]): { min: Vec3; max: Vec3; centre: Vec3; radius: number } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const s of samples) {
    for (let i = 0; i < s.n; i++) {
      const pad = s.width[i] / 2;
      for (let a = 0; a < 3; a++) {
        min[a] = Math.min(min[a], s.p[i][a] - pad);
        max[a] = Math.max(max[a], s.p[i][a] + pad);
      }
    }
  }
  const centre: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  let radius = 0;
  for (const s of samples) {
    for (let i = 0; i < s.n; i++) radius = Math.max(radius, v3.len(v3.sub(s.p[i], centre)) + s.width[i] / 2);
  }
  return { min, max, centre, radius };
}
