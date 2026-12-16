/**
 * The hero sculpture: a pre-rendered poster of the real 3D model (two ribbons,
 * satin champagne and matte charcoal) with a live WebGL render laid over it
 * once the browser has idled. The poster is the first paint, the no-WebGL
 * fallback and the only thing shown under reduced motion. Both come from the
 * same code (src/brand/sculpture.ts) and the same framing (src/brand/hero.ts).
 * Add `?sculpture=poster` to the URL to force the poster.
 */
import { useEffect, useRef, useState } from 'react';
import { flowDesign } from '../brand/flow-design.ts';
import { HERO_POSE, POSTER } from '../brand/hero.ts';
import { buildScene, createSculpture } from '../brand/sculpture.ts';

const ALT = 'The Nexora Flow Mark: two interwoven bands, one satin champagne and one matte charcoal, forming an open, asymmetrical loop.';

export function FlowSculpture(props: { className?: string; priority?: boolean }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('sculpture') === 'poster') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let stopped = false;
    let frame = 0;
    let dispose: (() => void) | null = null;
    let visible = true;
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    const start = () => {
      if (stopped) return;
      const design = flowDesign();
      let scene;
      try {
        scene = buildScene(design);
      } catch {
        return;
      }
      const sculpture = createSculpture(el, design, {}, scene);
      if (!sculpture) return;
      dispose = sculpture.dispose;
      const t0 = performance.now();
      let lastW = 0;
      const draw = (now: number) => {
        if (stopped) return;
        frame = requestAnimationFrame(draw);
        if (!visible || document.hidden) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (sculpture.resize(dpr) || el.clientWidth !== lastW) lastW = el.clientWidth;
        // A slow, small sway around the resting pose. Restrained on purpose.
        const t = (now - t0) / 1000;
        sculpture.render({ ...HERO_POSE, yaw: HERO_POSE.yaw + 0.1 * Math.sin(t * 0.26), pitch: HERO_POSE.pitch + 0.03 * Math.sin(t * 0.19 + 1) });
      };
      // First frame at the exact resting pose, then reveal the canvas over the poster.
      sculpture.resize(Math.min(window.devicePixelRatio || 1, 2));
      sculpture.render(HERO_POSE);
      setLive(true);
      frame = requestAnimationFrame(draw);
    };
    const io = new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting);
    });
    io.observe(el);
    const handle = idle ? idle(start) : window.setTimeout(start, 200);
    return () => {
      stopped = true;
      io.disconnect();
      cancelAnimationFrame(frame);
      if (idle) (window as unknown as { cancelIdleCallback?: (h: number) => void }).cancelIdleCallback?.(handle);
      else window.clearTimeout(handle);
      dispose?.();
    };
  }, []);

  return (
    <div className={['sculpture', live && 'sculpture--live', props.className].filter(Boolean).join(' ')} role="img" aria-label={ALT}>
      <picture>
        <source media="(max-width: 40rem)" srcSet="brand/hero-poster-sm.webp" width={POSTER.smallWidth} height={POSTER.smallHeight} />
        <img
          className="sculpture__poster"
          src="brand/hero-poster.webp"
          width={POSTER.width}
          height={POSTER.height}
          alt=""
          decoding="async"
          fetchPriority={props.priority ? 'high' : 'auto'}
        />
      </picture>
      <canvas ref={canvas} className="sculpture__canvas" aria-hidden="true" />
    </div>
  );
}
