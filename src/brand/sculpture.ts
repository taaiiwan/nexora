/**
 * Nexora Flow Mark: the full sculpture, rendered live with raw WebGL 1.
 *
 * No 3D library is used. The two bands from `flow-design.ts` are swept into
 * meshes (see `flow-geometry.ts`), given baked ambient occlusion, and lit by a
 * small procedural "studio" (one large soft key light, a cool fill, a thin rim
 * strip and a warm floor bounce) so the champagne band reads as satin metal
 * and the charcoal band as refined matte stone.
 *
 * This is a procedural stand-in for a designed 3D asset. It is a real 3D
 * render, but a sculptor or 3D artist could replace it with an authored model
 * without touching the rest of the site (see docs/brand.md).
 */
import {
  type BandMesh,
  type BandSamples,
  bakeAmbientOcclusion,
  boundsOf,
  buildBandMesh,
  sampleBand,
} from './flow-geometry.ts';
import type { FlowDesign, Pose } from './flow-design.ts';

type Mat4 = Float32Array;

const m4 = {
  mul(a: Mat4, b: Mat4): Mat4 {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
        o[c * 4 + r] = s;
      }
    }
    return o;
  },
  translate: (x: number, y: number, z: number): Mat4 =>
    new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]),
  scale: (s: number): Mat4 => new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]),
  rotX(a: number): Mat4 {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
  },
  rotY(a: number): Mat4 {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
  },
  rotZ(a: number): Mat4 {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  },
  perspective(fovy: number, aspect: number, near: number, far: number): Mat4 {
    const f = 1 / Math.tan(fovy / 2);
    const nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  },
};

const VERT = `
attribute vec3 aPos;
attribute vec3 aNor;
attribute vec2 aUV;
attribute float aAO;
uniform mat4 uMVP;
uniform mat4 uModel;
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vUV;
varying float vAO;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vPos = wp.xyz;
  vNor = mat3(uModel) * aNor;
  vUV = aUV;
  vAO = aAO;
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vUV;
varying float vAO;
uniform vec3 uEye;
uniform vec3 uAlbedo;
uniform float uMetal;
uniform float uRough;
uniform vec3 uRim;
uniform float uRimAmt;

// A small procedural photo studio. 'rough' widens and softens every light.
vec3 studio(vec3 d, float rough) {
  float soft = mix(0.02, 0.5, rough);
  vec3 col = mix(vec3(0.020, 0.019, 0.019), vec3(0.150, 0.145, 0.138), smoothstep(-0.7, 0.9, d.y));
  // Key: one big soft box, up, left and in front.
  vec3 K = normalize(vec3(-0.55, 0.72, 0.5));
  col += vec3(1.0, 0.95, 0.88) * 2.6 * smoothstep(0.74 - soft, 0.93 + soft * 0.3, dot(d, K)) * (1.0 - 0.45 * rough);
  // Fill: cooler and much dimmer, from the right.
  vec3 F = normalize(vec3(0.9, 0.1, 0.42));
  col += vec3(0.80, 0.86, 1.0) * 0.5 * smoothstep(0.84 - soft, 0.97, dot(d, F));
  // Rim: a thin bright strip behind and to the right, which draws the band edges.
  vec3 R = normalize(vec3(0.4, 0.3, -0.87));
  col += vec3(1.0, 0.96, 0.9) * 1.7 * smoothstep(0.9 - soft * 0.6, 0.99, dot(d, R));
  // Back-left kicker with a hint of the brand blue (kept very restrained).
  vec3 B = normalize(vec3(-0.8, -0.1, -0.6));
  col += vec3(0.56, 0.66, 1.0) * 0.36 * smoothstep(0.82 - soft, 0.97, dot(d, B));
  // Warm floor bounce.
  col += vec3(0.22, 0.16, 0.10) * 0.32 * smoothstep(-0.15, -0.95, d.y);
  return col;
}

void main() {
  vec3 N = normalize(vNor);
  vec3 V = normalize(uEye - vPos);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  vec3 Rv = reflect(-V, N);
  float fres = pow(1.0 - ndv, 5.0);
  vec3 F0 = mix(vec3(0.045), uAlbedo, uMetal);
  vec3 F = F0 + (vec3(1.0) - F0) * fres * (1.0 - 0.55 * uRough);
  float ao = vAO;
  float specOcc = mix(1.0, ao, 0.85);
  vec3 spec = studio(Rv, uRough) * F * specOcc;
  vec3 diff = uAlbedo * (1.0 - uMetal) * (studio(N, 1.0) * 0.9 + 0.012) * mix(1.0, ao, 0.95);
  vec3 col = diff + spec;
  // Muted-blue edge light, strongest where the surface turns away on the shadow side.
  float rim = pow(1.0 - ndv, 3.0) * (0.35 + 0.65 * smoothstep(-0.2, 0.9, -N.x + 0.2 * N.y));
  col += uRim * uRimAmt * rim * ao;
  // Filmic tone map, gamma, then dither so dark gradients never band.
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  col += (n - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

const srgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => {
    const x = c / 255;
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)];
};

interface Material {
  albedo: [number, number, number];
  metal: number;
  rough: number;
  rim: [number, number, number];
  rimAmt: number;
}

/** Colours come from the Nexora palette (docs/brand.md); they are not theme tokens because they are lighting inputs. */
const MATERIALS: Record<string, Material> = {
  champagne: { albedo: srgb('#e0c39a'), metal: 0.94, rough: 0.33, rim: srgb('#8fa9ff'), rimAmt: 0.0 },
  charcoal: { albedo: srgb('#2b2b2c'), metal: 0.0, rough: 0.46, rim: srgb('#8fa9ff'), rimAmt: 0.1 },
};

export interface SculptureOptions {
  /** Keep the drawing buffer so the canvas can be exported (poster rendering). */
  preserveDrawingBuffer?: boolean;
  antialias?: boolean;
  rings?: number;
  perRing?: number;
}

export interface Sculpture {
  render: (pose?: Pose) => void;
  /** Match the canvas backing store to its CSS size. Returns true if it changed. */
  resize: (pixelRatio?: number) => boolean;
  dispose: () => void;
}

interface GpuBand {
  mesh: BandMesh;
  material: Material;
  pos: WebGLBuffer;
  nor: WebGLBuffer;
  uv: WebGLBuffer;
  ao: WebGLBuffer;
  idx: WebGLBuffer;
}

export interface SculptureScene {
  samples: BandSamples[];
  meshes: BandMesh[];
  ao: Float32Array[];
  centre: [number, number, number];
  radius: number;
}

/** Pure CPU part: no WebGL needed, so tests and the 2D mark can use it too. */
export function buildScene(design: FlowDesign, opts: SculptureOptions = {}): SculptureScene {
  const samples = design.bands.map((b) => sampleBand(b, opts.rings ?? 420));
  const meshes = samples.map((s) => buildBandMesh(s, opts.perRing ?? 28));
  const ao = bakeAmbientOcclusion(meshes, { radius: 0.62, strength: 1.0, sampleEvery: 4, selfSkip: 16 });
  const { centre, radius } = boundsOf(samples);
  return { samples, meshes, ao, centre, radius };
}

export function createSculpture(
  canvas: HTMLCanvasElement,
  design: FlowDesign,
  opts: SculptureOptions = {},
  prebuilt?: SculptureScene,
): Sculpture | null {
  const gl = canvas.getContext('webgl', {
    antialias: opts.antialias ?? true,
    alpha: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false,
    powerPreference: 'high-performance',
  }) as WebGLRenderingContext | null;
  if (!gl) return null;

  const compile = (type: number, src: string): WebGLShader | null => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('Nexora sculpture shader:', gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn('Nexora sculpture link:', gl.getProgramInfoLog(prog));
    return null;
  }
  gl.useProgram(prog);

  const scene = prebuilt ?? buildScene(design, opts);
  const loc = {
    pos: gl.getAttribLocation(prog, 'aPos'),
    nor: gl.getAttribLocation(prog, 'aNor'),
    uv: gl.getAttribLocation(prog, 'aUV'),
    ao: gl.getAttribLocation(prog, 'aAO'),
    mvp: gl.getUniformLocation(prog, 'uMVP'),
    model: gl.getUniformLocation(prog, 'uModel'),
    eye: gl.getUniformLocation(prog, 'uEye'),
    albedo: gl.getUniformLocation(prog, 'uAlbedo'),
    metal: gl.getUniformLocation(prog, 'uMetal'),
    rough: gl.getUniformLocation(prog, 'uRough'),
    rim: gl.getUniformLocation(prog, 'uRim'),
    rimAmt: gl.getUniformLocation(prog, 'uRimAmt'),
  };

  const buf = (target: number, data: ArrayBufferView): WebGLBuffer => {
    const b = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(target, b);
    gl.bufferData(target, data as ArrayBufferView<ArrayBuffer>, gl.STATIC_DRAW);
    return b;
  };
  const gpu: GpuBand[] = scene.meshes.map((mesh, i) => {
    const uv = new Float32Array(mesh.along.length * 2);
    for (let k = 0; k < mesh.along.length; k++) {
      uv[k * 2] = mesh.along[k];
      uv[k * 2 + 1] = mesh.around[k];
    }
    return {
      mesh,
      material: MATERIALS[design.bands[i].material],
      pos: buf(gl.ARRAY_BUFFER, mesh.positions),
      nor: buf(gl.ARRAY_BUFFER, mesh.normals),
      uv: buf(gl.ARRAY_BUFFER, uv),
      ao: buf(gl.ARRAY_BUFFER, scene.ao[i]),
      idx: buf(gl.ELEMENT_ARRAY_BUFFER, mesh.indices),
    };
  });

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.disable(gl.CULL_FACE);
  gl.clearColor(0, 0, 0, 0);

  const FOV = (24 * Math.PI) / 180;
  const DIST = 5.35;
  let lastPose: Pose = design.pose;

  const render = (pose: Pose = lastPose) => {
    lastPose = pose;
    const w = canvas.width || 1;
    const h = canvas.height || 1;
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const zoom = pose.zoom ?? 1;
    let model = m4.translate(-scene.centre[0], -scene.centre[1], -scene.centre[2]);
    model = m4.mul(m4.scale(zoom / scene.radius), model);
    model = m4.mul(m4.rotY(pose.yaw), model);
    model = m4.mul(m4.rotX(pose.pitch), model);
    model = m4.mul(m4.rotZ(pose.roll), model);
    model = m4.mul(m4.translate(pose.shiftX ?? 0, pose.shiftY ?? 0, 0), model);
    const view = m4.translate(0, 0, -DIST);
    const proj = m4.perspective(FOV, w / h, 0.5, 20);
    const mvp = m4.mul(proj, m4.mul(view, model));
    gl.useProgram(prog);
    gl.uniformMatrix4fv(loc.mvp, false, mvp);
    gl.uniformMatrix4fv(loc.model, false, model);
    gl.uniform3f(loc.eye, 0, 0, DIST);
    for (const g of gpu) {
      gl.uniform3fv(loc.albedo, g.material.albedo);
      gl.uniform1f(loc.metal, g.material.metal);
      gl.uniform1f(loc.rough, g.material.rough);
      gl.uniform3fv(loc.rim, g.material.rim);
      gl.uniform1f(loc.rimAmt, g.material.rimAmt);
      const bind = (b: WebGLBuffer, l: number, size: number) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.enableVertexAttribArray(l);
        gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0);
      };
      bind(g.pos, loc.pos, 3);
      bind(g.nor, loc.nor, 3);
      bind(g.uv, loc.uv, 2);
      bind(g.ao, loc.ao, 1);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.idx);
      gl.drawElements(gl.TRIANGLES, g.mesh.indices.length, gl.UNSIGNED_SHORT, 0);
    }
  };

  const resize = (pixelRatio = Math.min(2, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1)) => {
    const w = Math.max(1, Math.round(canvas.clientWidth * pixelRatio));
    const h = Math.max(1, Math.round(canvas.clientHeight * pixelRatio));
    if (canvas.width === w && canvas.height === h) return false;
    canvas.width = w;
    canvas.height = h;
    return true;
  };

  const dispose = () => {
    for (const g of gpu) for (const b of [g.pos, g.nor, g.uv, g.ao, g.idx]) gl.deleteBuffer(b);
    gl.deleteProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };

  return { render, resize, dispose };
}
