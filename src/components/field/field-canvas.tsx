"use client";

import { useEffect, useRef } from "react";
import type { FieldFn, Vec2 } from "@/lib/field/math";
import { mag } from "@/lib/field/math";

export type FlowMode = "particles" | "lines" | "both";

export type HoverInfo = {
  sx: number;
  sy: number;
  x: number;
  y: number;
  fx: number;
  fy: number;
  mag: number;
  deg: number;
};

export type View = { cx: number; cy: number; scale: number };

type Particle = { x: number; y: number; life: number; hue: number; trail: Vec2[] };
type Streamline = { pts: Vec2[]; length: number };

type Props = {
  field: FieldFn;
  density: number;
  playing: boolean;
  speed: number;
  flow: FlowMode;
  showArrows: boolean;
  showAxes: boolean;
  onHover: (info: HoverInfo | null) => void;
};

const TRAIL = 16;
const MAX_STEP = 0.22;

function colorForMag(m: number, mMax: number, alpha: number): string {
  const t = Math.min(1, m / Math.max(mMax, 1e-6));
  const h = 210 - t * 48;
  const s = 18 + t * 22;
  const l = 38 + t * 28;
  return `hsla(${h} ${s}% ${l}% / ${alpha})`;
}

function screenToWorld(sx: number, sy: number, view: View, w: number, h: number): Vec2 {
  return {
    x: view.cx + (sx - w / 2) / view.scale,
    y: view.cy - (sy - h / 2) / view.scale,
  };
}

function worldToScreen(p: Vec2, view: View, w: number, h: number): Vec2 {
  return {
    x: (p.x - view.cx) * view.scale + w / 2,
    y: -(p.y - view.cy) * view.scale + h / 2,
  };
}

function spawn(view: View, span: number): Particle {
  const pad = span * 0.08;
  return {
    x: view.cx + (Math.random() - 0.5) * (span + pad),
    y: view.cy + (Math.random() - 0.5) * (span + pad),
    life: 2.4 + Math.random() * 3.2,
    hue: Math.random(),
    trail: [],
  };
}

function integrate(field: FieldFn, p: Vec2, dt: number, speed: number): Vec2 {
  const f = field(p.x, p.y);
  const m = mag(f);
  if (m < 1e-8) return p;
  const signed = m * speed * dt;
  const step = Math.sign(signed) * Math.min(Math.abs(signed), MAX_STEP);
  const nx = p.x + (f.x / m) * step;
  const ny = p.y + (f.y / m) * step;
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return p;
  return { x: nx, y: ny };
}

function buildStreamlines(field: FieldFn, view: View, span: number, seeds: number): Streamline[] {
  const lines: Streamline[] = [];
  const n = Math.max(4, Math.round(Math.sqrt(seeds)));
  const half = span * 0.48;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const sx = view.cx + ((i + 0.5) / n - 0.5) * span * 0.92;
      const sy = view.cy + ((j + 0.5) / n - 0.5) * span * 0.92;
      const pts: Vec2[] = [];
      let p: Vec2 = { x: sx, y: sy };
      const back: Vec2[] = [];
      for (let s = 0; s < 70; s++) {
        const q = integrate(field, p, 0.085, 1.15);
        if (Math.hypot(q.x - p.x, q.y - p.y) < 1e-4) break;
        if (Math.abs(q.x - view.cx) > half || Math.abs(q.y - view.cy) > half) break;
        pts.push(q);
        p = q;
      }
      p = { x: sx, y: sy };
      for (let s = 0; s < 70; s++) {
        const q = integrate(field, p, -0.085, 1.15);
        if (Math.hypot(q.x - p.x, q.y - p.y) < 1e-4) break;
        if (Math.abs(q.x - view.cx) > half || Math.abs(q.y - view.cy) > half) break;
        back.push(q);
        p = q;
      }
      const all = [...back.reverse(), { x: sx, y: sy }, ...pts];
      if (all.length < 8) continue;
      let length = 0;
      for (let k = 1; k < all.length; k++) {
        length += Math.hypot(all[k]!.x - all[k - 1]!.x, all[k]!.y - all[k - 1]!.y);
      }
      lines.push({ pts: all, length });
    }
  }
  return lines;
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ux: number,
  uy: number,
  len: number,
  color: string,
) {
  const x2 = x + ux * len;
  const y2 = y + uy * len;
  const head = Math.min(7, len * 0.42);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - ux * head + -uy * head * 0.55, y2 - uy * head + ux * head * 0.55);
  ctx.lineTo(x2 - ux * head - -uy * head * 0.55, y2 - uy * head - ux * head * 0.55);
  ctx.closePath();
  ctx.fill();
}

export function FieldCanvas({
  field,
  density,
  playing,
  speed,
  flow,
  showArrows,
  showAxes,
  onHover,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fieldRef = useRef(field);
  const densityRef = useRef(density);
  const playingRef = useRef(playing);
  const speedRef = useRef(speed);
  const flowRef = useRef(flow);
  const arrowsRef = useRef(showArrows);
  const axesRef = useRef(showAxes);
  const hoverRef = useRef(onHover);
  const viewRef = useRef<View>({ cx: 0, cy: 0, scale: 56 });
  const particlesRef = useRef<Particle[]>([]);
  const linesRef = useRef<Streamline[]>([]);
  const timeRef = useRef(0);
  const sampleRef = useRef<Vec2 | null>(null);
  const draggingRef = useRef<{ sx: number; sy: number; cx: number; cy: number; moved: boolean } | null>(
    null,
  );
  const reducedRef = useRef(false);

  fieldRef.current = field;
  densityRef.current = density;
  playingRef.current = playing;
  speedRef.current = speed;
  flowRef.current = flow;
  arrowsRef.current = showArrows;
  axesRef.current = showAxes;
  hoverRef.current = onHover;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedRef.current = mq.matches;
    const onChange = () => {
      reducedRef.current = mq.matches;
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    linesRef.current = [];
  }, [field]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();
    let lineDirty = true;

    const resize = () => {
      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(r.width * dpr));
      canvas.height = Math.max(1, Math.floor(r.height * dpr));
      canvas.style.width = `${r.width}px`;
      canvas.style.height = `${r.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const span = Math.min(r.width, r.height);
      viewRef.current.scale = Math.max(28, span / 10.4);
      lineDirty = true;
    };

    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();

    const ensureParticles = (count: number, view: View, span: number) => {
      const list = particlesRef.current;
      while (list.length < count) list.push(spawn(view, span));
      if (list.length > count) list.length = count;
    };

    const tick = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      const view = viewRef.current;
      const F = fieldRef.current;
      const density = densityRef.current;
      const playing = playingRef.current && !reducedRef.current;
      const speed = speedRef.current;
      const flow = flowRef.current;
      const spanX = cssW / view.scale;
      const spanY = cssH / view.scale;
      const span = Math.max(spanX, spanY);

      if (playing) timeRef.current += dt * speed;

      const pCount = Math.round(80 + density * 22);
      if (flow === "particles" || flow === "both") ensureParticles(pCount, view, span);
      else particlesRef.current.length = 0;

      if ((flow === "lines" || flow === "both") && (lineDirty || linesRef.current.length === 0)) {
        linesRef.current = buildStreamlines(F, view, span, 36 + density * 2);
        lineDirty = false;
      }

      if (playing && (flow === "particles" || flow === "both")) {
        const halfX = spanX * 0.58;
        const halfY = spanY * 0.58;
        for (const p of particlesRef.current) {
          const next = integrate(F, p, dt, 1.35 * speed);
          p.trail.push({ x: p.x, y: p.y });
          if (p.trail.length > TRAIL) p.trail.shift();
          p.x = next.x;
          p.y = next.y;
          p.life -= dt;
          const out =
            Math.abs(p.x - view.cx) > halfX ||
            Math.abs(p.y - view.cy) > halfY ||
            p.life < 0 ||
            !Number.isFinite(p.x);
          if (out) {
            const n = spawn(view, span);
            p.x = n.x;
            p.y = n.y;
            p.life = n.life;
            p.trail = [];
          }
        }
      }

      ctx.clearRect(0, 0, cssW, cssH);
      ctx.fillStyle = "#0b0c0e";
      ctx.fillRect(0, 0, cssW, cssH);

      if (axesRef.current) {
        const origin = worldToScreen({ x: 0, y: 0 }, view, cssW, cssH);
        ctx.save();
        ctx.strokeStyle = "rgba(236,234,228,0.08)";
        ctx.lineWidth = 1;
        const step = niceStep(span / 8);
        const x0 = Math.floor((view.cx - spanX / 2) / step) * step;
        const y0 = Math.floor((view.cy - spanY / 2) / step) * step;
        ctx.beginPath();
        for (let gx = x0; gx < view.cx + spanX / 2 + step; gx += step) {
          const s = worldToScreen({ x: gx, y: 0 }, view, cssW, cssH);
          ctx.moveTo(s.x, 0);
          ctx.lineTo(s.x, cssH);
        }
        for (let gy = y0; gy < view.cy + spanY / 2 + step; gy += step) {
          const s = worldToScreen({ x: 0, y: gy }, view, cssW, cssH);
          ctx.moveTo(0, s.y);
          ctx.lineTo(cssW, s.y);
        }
        ctx.stroke();
        ctx.strokeStyle = "rgba(236,234,228,0.28)";
        ctx.beginPath();
        ctx.moveTo(0, origin.y);
        ctx.lineTo(cssW, origin.y);
        ctx.moveTo(origin.x, 0);
        ctx.lineTo(origin.x, cssH);
        ctx.stroke();
        ctx.fillStyle = "rgba(154,152,144,0.85)";
        ctx.font = "11px 'IBM Plex Mono', ui-monospace, monospace";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText("x", cssW - 18, origin.y + 6);
        ctx.fillText("y", origin.x + 8, 10);
        ctx.restore();
      }

      let magMax = 0.001;
      const cols = density;
      const rows = Math.max(6, Math.round((density * cssH) / cssW));
      const samples: { p: Vec2; s: Vec2; v: Vec2; m: number }[] = [];
      if (arrowsRef.current) {
        const inset = 0.08;
        for (let i = 0; i < cols; i++) {
          for (let j = 0; j < rows; j++) {
            const wx = view.cx + ((i + 0.5) / cols - 0.5) * spanX * (1 - inset);
            const wy = view.cy + ((j + 0.5) / rows - 0.5) * spanY * (1 - inset);
            const v = F(wx, wy);
            const m = mag(v);
            magMax = Math.max(magMax, m);
            samples.push({
              p: { x: wx, y: wy },
              s: worldToScreen({ x: wx, y: wy }, view, cssW, cssH),
              v,
              m,
            });
          }
        }
      }

      if (flow === "lines" || flow === "both") {
        ctx.save();
        ctx.lineWidth = 1.15;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        const t = timeRef.current;
        for (const line of linesRef.current) {
          if (line.pts.length < 2) continue;
          ctx.beginPath();
          const a0 = worldToScreen(line.pts[0]!, view, cssW, cssH);
          ctx.moveTo(a0.x, a0.y);
          for (let i = 1; i < line.pts.length; i++) {
            const s = worldToScreen(line.pts[i]!, view, cssW, cssH);
            ctx.lineTo(s.x, s.y);
          }
          ctx.strokeStyle = "rgba(200,208,216,0.16)";
          ctx.stroke();
          if (playing && line.length > 0.2) {
            const beads = 3;
            for (let b = 0; b < beads; b++) {
              const u = ((t * 0.35 + b / beads) % 1 + 1) % 1;
              const target = u * line.length;
              let acc = 0;
              for (let i = 1; i < line.pts.length; i++) {
                const d = Math.hypot(
                  line.pts[i]!.x - line.pts[i - 1]!.x,
                  line.pts[i]!.y - line.pts[i - 1]!.y,
                );
                if (acc + d >= target) {
                  const k = (target - acc) / d;
                  const px = line.pts[i - 1]!.x + (line.pts[i]!.x - line.pts[i - 1]!.x) * k;
                  const py = line.pts[i - 1]!.y + (line.pts[i]!.y - line.pts[i - 1]!.y) * k;
                  const s = worldToScreen({ x: px, y: py }, view, cssW, cssH);
                  ctx.fillStyle = "rgba(236,234,228,0.82)";
                  ctx.beginPath();
                  ctx.arc(s.x, s.y, 2.1, 0, Math.PI * 2);
                  ctx.fill();
                  break;
                }
                acc += d;
              }
            }
          }
        }
        ctx.restore();
      }

      if (arrowsRef.current) {
        ctx.lineWidth = 1.2;
        ctx.lineCap = "round";
        const cell = Math.min(cssW / cols, cssH / rows);
        const len = Math.max(8, cell * 0.42);
        for (const s of samples) {
          if (s.m < 1e-6) {
            ctx.fillStyle = "rgba(154,152,144,0.45)";
            ctx.beginPath();
            ctx.arc(s.s.x, s.s.y, 1.4, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }
          drawArrow(ctx, s.s.x, s.s.y, s.v.x / s.m, -s.v.y / s.m, len, colorForMag(s.m, magMax, 0.92));
        }
      }

      if (flow === "particles" || flow === "both") {
        for (const p of particlesRef.current) {
          if (p.trail.length > 1) {
            ctx.beginPath();
            const t0 = worldToScreen(p.trail[0]!, view, cssW, cssH);
            ctx.moveTo(t0.x, t0.y);
            for (let i = 1; i < p.trail.length; i++) {
              const s = worldToScreen(p.trail[i]!, view, cssW, cssH);
              ctx.lineTo(s.x, s.y);
            }
            ctx.strokeStyle = colorForMag(1.2, 2, 0.22 + p.hue * 0.12);
            ctx.lineWidth = 1.15;
            ctx.stroke();
          }
          const s = worldToScreen(p, view, cssW, cssH);
          ctx.fillStyle = "rgba(236,234,228,0.88)";
          ctx.beginPath();
          ctx.arc(s.x, s.y, 1.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const sample = sampleRef.current;
      if (sample) {
        const s = worldToScreen(sample, view, cssW, cssH);
        const v = F(sample.x, sample.y);
        const m = mag(v);
        ctx.strokeStyle = "rgba(236,234,228,0.7)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 11, 0, Math.PI * 2);
        ctx.stroke();
        if (m > 1e-6) {
          drawArrow(ctx, s.x, s.y, v.x / m, -v.y / m, 28, "rgba(236,234,228,0.95)");
        }
      }

      ctx.save();
      ctx.fillStyle = "rgba(154,152,144,0.9)";
      ctx.font = "11px 'IBM Plex Mono', ui-monospace, monospace";
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText("|F|  schwach → stark", cssW - 16, cssH - 16);
      const lgX = cssW - 132;
      const lgY = cssH - 28;
      for (let i = 0; i < 28; i++) {
        ctx.fillStyle = colorForMag(i, 27, 1);
        ctx.fillRect(lgX + i * 4, lgY, 4, 4);
      }
      ctx.restore();

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);

    const toLocal = (e: PointerEvent | WheelEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const onMove = (e: PointerEvent) => {
      const { x, y } = toLocal(e);
      const view = viewRef.current;
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      const drag = draggingRef.current;
      if (drag) {
        const dx = x - drag.sx;
        const dy = y - drag.sy;
        if (Math.hypot(dx, dy) > 3) drag.moved = true;
        view.cx = drag.cx - dx / view.scale;
        view.cy = drag.cy + dy / view.scale;
        lineDirty = true;
        sampleRef.current = null;
        hoverRef.current(null);
        return;
      }
      const w = screenToWorld(x, y, view, cssW, cssH);
      sampleRef.current = w;
      const v = fieldRef.current(w.x, w.y);
      hoverRef.current({
        sx: x,
        sy: y,
        x: w.x,
        y: w.y,
        fx: v.x,
        fy: v.y,
        mag: mag(v),
        deg: (Math.atan2(v.y, v.x) * 180) / Math.PI,
      });
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      const { x, y } = toLocal(e);
      draggingRef.current = {
        sx: x,
        sy: y,
        cx: viewRef.current.cx,
        cy: viewRef.current.cy,
        moved: false,
      };
    };

    const onUp = (e: PointerEvent) => {
      const drag = draggingRef.current;
      draggingRef.current = null;
      if (!drag || drag.moved) return;
      const { x, y } = toLocal(e);
      const w = screenToWorld(x, y, viewRef.current, canvas.clientWidth, canvas.clientHeight);
      particlesRef.current.push({
        x: w.x,
        y: w.y,
        life: 6,
        hue: Math.random(),
        trail: [],
      });
    };

    const onLeave = () => {
      sampleRef.current = null;
      hoverRef.current(null);
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const view = viewRef.current;
      const { x, y } = toLocal(e);
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      const before = screenToWorld(x, y, view, cssW, cssH);
      const factor = Math.exp(-e.deltaY * 0.0012);
      view.scale = Math.min(240, Math.max(18, view.scale * factor));
      const after = screenToWorld(x, y, view, cssW, cssH);
      view.cx += before.x - after.x;
      view.cy += before.y - after.y;
      lineDirty = true;
    };

    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("wheel", onWheel);
    };
  }, []);

  return (
    <div ref={wrapRef} className="relative h-full min-h-0 w-full">
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        role="img"
        aria-label="Vektorfeld-Darstellung. Ziehen verschiebt, Rad zoomt, Klick setzt einen Tracer."
      />
    </div>
  );
}

function niceStep(raw: number): number {
  const pow = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-6))));
  const n = raw / pow;
  if (n < 1.5) return pow;
  if (n < 3.5) return 2 * pow;
  if (n < 7.5) return 5 * pow;
  return 10 * pow;
}
