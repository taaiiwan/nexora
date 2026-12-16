/**
 * Nexora Flow Mark: the design itself.
 *
 * Two bands, one champagne and one charcoal, wound around an open,
 * asymmetrical, infinity-inspired guide curve. `FLOW` holds every number that
 * defines the mark. The hero sculpture (`sculpture.ts`), the simplified symbol
 * (`flow-mark.ts`), the favicon and the per-Nexoran glyphs are all built from
 * it, so changing a value here changes all of them together.
 */
import {
  type BandDef,
  type Vec3,
  endProfile,
  rotationMinimisingFrames,
  smoothstep,
  v3,
} from './flow-geometry.ts';

export interface Pose {
  yaw: number;
  pitch: number;
  roll: number;
  zoom?: number;
  shiftX?: number;
  shiftY?: number;
}

export interface FlowDesign {
  name: string;
  bands: BandDef[];
  pose: Pose;
}

/** Shape of the guide curve: an open figure-eight with a bigger right lobe, a leaning axis and real depth. */
export interface GuideShape {
  /** Half-width of the figure. */
  A: number;
  /** Half-height of the figure. */
  B: number;
  /** Makes the right lobe bigger than the left. */
  asym: number;
  /** Leans the whole axis. */
  lean: number;
  /** Front/back separation at the crossing. */
  depth: number;
  /** Gentle sideways drift in depth, so the strands never run flat. */
  wave: number;
  phase: number;
}

export interface FlowSpec {
  shape: GuideShape;
  /** Start and end of the guide, in multiples of pi. Not a full 2 pi, so the figure stays open. */
  u0: number;
  u1: number;
  /** How many times the two bands wind round each other along the guide. */
  turns: number;
  /** Winding radius, in guide units. */
  radius: number;
  /** Ribbon width, in guide units. */
  width: number;
  /** Where the winding starts. */
  phase: number;
  /** The pose the hero sculpture rests in. */
  pose: Pose;
}

export const FLOW: FlowSpec = {
  shape: { A: 1.7, B: 1.0, asym: 0.3, lean: 0.3, depth: 0.7, wave: 0.16, phase: 0.6 },
  u0: -0.24,
  u1: 1.58,
  turns: 0.55,
  radius: 0.34,
  width: 0.3,
  phase: 0,
  pose: { yaw: -0.42, pitch: 0.22, roll: -0.34 },
};

const PI = Math.PI;

export function lemniscate(u: number, k: GuideShape): Vec3 {
  const s = Math.sin(u);
  const c = Math.cos(u);
  return [k.A * s * (1 + k.asym * s), k.B * s * c + k.lean * s, k.depth * c + k.wave * Math.sin(2 * u + k.phase)];
}

interface Guide {
  at: (t: number) => Vec3;
  frame: (t: number) => { tan: Vec3; r: Vec3; s: Vec3 };
}

/** Dense pre-sampled guide so the winding can use a stable frame at any t. */
function makeGuide(fn: (t: number) => Vec3, n = 1800): Guide {
  const p: Vec3[] = [];
  for (let i = 0; i < n; i++) p.push(fn(i / (n - 1)));
  const tan: Vec3[] = p.map((_, i) => v3.norm(v3.sub(p[Math.min(n - 1, i + 1)], p[Math.max(0, i - 1)])));
  const { r, s } = rotationMinimisingFrames(p, tan);
  return {
    at: fn,
    frame: (t) => {
      const x = Math.min(n - 1.0001, Math.max(0, t * (n - 1)));
      const i = Math.floor(x);
      const f = x - i;
      return {
        tan: v3.norm(v3.lerp(tan[i], tan[i + 1], f)),
        r: v3.norm(v3.lerp(r[i], r[i + 1], f)),
        s: v3.norm(v3.lerp(s[i], s[i + 1], f)),
      };
    },
  };
}

/** The full 3D design: two ribbons wound around the guide. */
export function flowDesign(spec: FlowSpec = FLOW): FlowDesign {
  const u0 = spec.u0 * PI;
  const u1 = spec.u1 * PI;
  const guide = makeGuide((t) => lemniscate(u0 + (u1 - u0) * t, spec.shape));
  const band = (sign: 1 | -1, material: 'champagne' | 'charcoal', id: string): BandDef => {
    const ang = (t: number) => spec.phase + 2 * PI * spec.turns * t;
    return {
      id,
      material,
      at: (t) => {
        const f = guide.frame(t);
        // The winding radius eases in at the open ends so the bands meet softly there.
        const r = spec.radius * (0.6 + 0.4 * smoothstep(0, 0.2, t) * smoothstep(1, 0.8, t)) * sign;
        const off = v3.add(v3.scale(f.r, r * Math.cos(ang(t))), v3.scale(f.s, r * Math.sin(ang(t))));
        return v3.add(guide.at(t), off);
      },
      width: (t) => spec.width * endProfile(t, 0.09),
      thickness: (t) => 0.055 * (0.4 + 0.6 * endProfile(t, 0.09)),
      twist: (t) => ang(t),
    };
  };
  return { name: 'flow', bands: [band(1, 'champagne', 'a'), band(-1, 'charcoal', 'b')], pose: spec.pose };
}

/** The named designs the tools and tests can ask for. */
export const DESIGNS: Record<string, () => FlowDesign> = {
  flow: () => flowDesign(),
};
