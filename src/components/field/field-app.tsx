"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { FieldCanvas, type FlowMode, type HoverInfo } from "@/components/field/field-canvas";
import {
  compileField,
  DEFAULT_PRESET,
  parseExpr,
  PRESETS,
  type FieldFn,
  type ParseOk,
} from "@/lib/field/math";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "feld:v1";

type Stored = {
  fx: string;
  fy: string;
  density: number;
  speed: number;
  flow: FlowMode;
  showArrows: boolean;
  showAxes: boolean;
  presetId: string | null;
};

function loadStored(): Partial<Stored> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Stored;
  } catch {
    return {};
  }
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1000 || (Math.abs(n) > 0 && Math.abs(n) < 0.001)) return n.toExponential(2);
  return n.toFixed(3);
}

function fmtFixed(n: number): string {
  if (!Number.isFinite(n)) return "—";
  return n.toFixed(3);
}

export function FieldApp() {
  const [fxText, setFxText] = useState(DEFAULT_PRESET.fx);
  const [fyText, setFyText] = useState(DEFAULT_PRESET.fy);
  const [density, setDensity] = useState(16);
  const [speed, setSpeed] = useState(1);
  const [flow, setFlow] = useState<FlowMode>("both");
  const [showArrows, setShowArrows] = useState(true);
  const [showAxes, setShowAxes] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [presetId, setPresetId] = useState<string | null>(DEFAULT_PRESET.id);
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);

  useEffect(() => {
    const stored = loadStored();
    if (stored.fx) setFxText(stored.fx);
    if (stored.fy) setFyText(stored.fy);
    if (typeof stored.density === "number") setDensity(stored.density);
    if (typeof stored.speed === "number") setSpeed(stored.speed);
    if (stored.flow) setFlow(stored.flow);
    if (typeof stored.showArrows === "boolean") setShowArrows(stored.showArrows);
    if (typeof stored.showAxes === "boolean") setShowAxes(stored.showAxes);
    if (stored.presetId !== undefined) setPresetId(stored.presetId);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) setPlaying(false);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const payload: Stored = {
      fx: fxText,
      fy: fyText,
      density,
      speed,
      flow,
      showArrows,
      showAxes,
      presetId,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  }, [hydrated, fxText, fyText, density, speed, flow, showArrows, showAxes, presetId]);

  const fxParsed = useMemo(() => parseExpr(fxText), [fxText]);
  const fyParsed = useMemo(() => parseExpr(fyText), [fyText]);
  const valid = fxParsed.ok && fyParsed.ok;

  const [field, setField] = useState<FieldFn>(() => {
    const fx = parseExpr(DEFAULT_PRESET.fx) as ParseOk;
    const fy = parseExpr(DEFAULT_PRESET.fy) as ParseOk;
    return compileField(fx, fy);
  });

  useEffect(() => {
    if (fxParsed.ok && fyParsed.ok) setField(() => compileField(fxParsed, fyParsed));
  }, [fxParsed, fyParsed]);

  const applyPreset = useCallback((id: string) => {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    setPresetId(p.id);
    setFxText(p.fx);
    setFyText(p.fy);
  }, []);

  const resetViewHint = useCallback(() => {
    applyPreset(DEFAULT_PRESET.id);
    setDensity(16);
    setSpeed(1);
    setFlow("both");
    setShowArrows(true);
    setShowAxes(true);
    setPlaying(true);
  }, [applyPreset]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex h-dvh min-h-0 flex-col bg-bg text-fg lg:flex-row">
      <aside
        className={cn(
          "order-2 flex min-h-0 flex-col border-t border-border lg:order-1 lg:h-full lg:w-80 lg:border-t-0 lg:border-r",
          panelOpen ? "max-h-[54vh] lg:max-h-none" : "max-h-[3.25rem] lg:max-h-none",
        )}
      >
        <header className="flex items-center justify-between gap-3 px-4 py-3 lg:px-5 lg:pt-5 lg:pb-3">
          <div className="min-w-0">
            <p className="font-display text-xl leading-tight tracking-[-0.03em]">Feld</p>
            <p className="text-sm text-muted">Vektorfeldplotter</p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="size-11 lg:hidden"
              aria-expanded={panelOpen}
              aria-controls="feld-controls"
              aria-label={panelOpen ? "Steuerung einklappen" : "Steuerung ausklappen"}
              onClick={() => setPanelOpen((v) => !v)}
            >
              <ChevronDown
                className={cn(
                  "size-5 text-muted transition-transform duration-[var(--motion-quick)] ease-[var(--ease-out)]",
                  panelOpen ? "rotate-180" : "rotate-0",
                )}
                aria-hidden
              />
            </Button>
          </div>
        </header>

        <div
          id="feld-controls"
          className={cn(
            "min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-6 lg:px-5",
            panelOpen ? "block" : "hidden lg:block",
          )}
        >
          <section className="space-y-2">
            <h2 className="text-xs font-medium tracking-wide text-muted uppercase">Voreinstellungen</h2>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={cn(
                    "h-9 rounded-full px-3 text-sm transition-[background-color,color,box-shadow] duration-[var(--motion-quick)] ease-[var(--ease-out)]",
                    presetId === p.id
                      ? "bg-primary text-primary-fg"
                      : "text-fg shadow-[var(--shadow-border)] hover:shadow-[var(--shadow-border-hover)]",
                  )}
                  aria-pressed={presetId === p.id}
                  title={p.blurb}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-3" aria-labelledby="eq-heading">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="eq-heading" className="text-xs font-medium tracking-wide text-muted uppercase">
                Gleichung
              </h2>
              <p className="font-mono text-xs text-subtle" aria-hidden>
                F(x, y) = (Fₓ, Fᵧ)
              </p>
            </div>

            <EquationField
              id="fx"
              label="Fₓ"
              value={fxText}
              parsedOk={fxParsed.ok}
              error={fxParsed.ok ? null : fxParsed.error}
              onChange={(v) => {
                setFxText(v);
                setPresetId(null);
              }}
            />
            <EquationField
              id="fy"
              label="Fᵧ"
              value={fyText}
              parsedOk={fyParsed.ok}
              error={fyParsed.ok ? null : fyParsed.error}
              onChange={(v) => {
                setFyText(v);
                setPresetId(null);
              }}
            />

            <p className="text-xs leading-relaxed text-subtle" id="eq-help">
              Variablen <span className="font-mono text-muted">x y</span>
              {" · "}
              Funktionen <span className="font-mono text-muted">sin cos tan exp ln sqrt abs min max atan2</span>
              {" · "}
              Konstanten <span className="font-mono text-muted">pi e</span>
            </p>
            <div aria-live="polite" className="sr-only">
              {valid ? "Gleichung gültig, Feld aktualisiert." : "Gleichung ungültig."}
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xs font-medium tracking-wide text-muted uppercase">Darstellung</h2>
              <span className="font-mono text-xs tabular-nums text-subtle">{density}</span>
            </div>
            <div>
              <p className="mb-1 text-sm">Pfeildichte</p>
              <Slider
                label="Pfeildichte"
                value={density}
                min={8}
                max={28}
                step={1}
                valueText={`${density} Pfeile je Achse`}
                onValueChange={setDensity}
              />
            </div>
            <ToggleRow label="Pfeile" checked={showArrows} onChange={setShowArrows} />
            <ToggleRow label="Achsen" checked={showAxes} onChange={setShowAxes} />
          </section>

          <section className="space-y-3">
            <h2 className="text-xs font-medium tracking-wide text-muted uppercase">Animation</h2>
            <div className="grid grid-cols-3 gap-1 rounded-md bg-surface-2 p-1">
              {(
                [
                  ["particles", "Partikel"],
                  ["lines", "Linien"],
                  ["both", "Beides"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFlow(id)}
                  className={cn(
                    "h-9 rounded-sm text-sm transition-colors duration-[var(--motion-quick)]",
                    flow === id ? "bg-surface text-fg" : "text-muted hover:text-fg",
                  )}
                  aria-pressed={flow === id}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <Button
                variant="primary"
                className="flex-1"
                onClick={() => setPlaying((v) => !v)}
                aria-pressed={playing}
              >
                {playing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4 translate-x-px" aria-hidden />}
                {playing ? "Pause" : "Wiedergabe"}
              </Button>
              <Button variant="outline" size="icon" onClick={resetViewHint} aria-label="Zurücksetzen">
                <RotateCcw className="size-4" />
              </Button>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <p className="text-sm">Geschwindigkeit</p>
                <span className="font-mono text-xs tabular-nums text-subtle">{speed.toFixed(1)}×</span>
              </div>
              <Slider
                label="Geschwindigkeit"
                value={speed}
                min={0.2}
                max={2.4}
                step={0.1}
                valueText={`${speed.toFixed(1)}-fach`}
                onValueChange={setSpeed}
              />
            </div>
          </section>

          <p className="text-xs leading-relaxed text-subtle">
            Ziehen verschiebt, Rad zoomt, Klick setzt einen Tracer. Leertaste startet oder stoppt.
          </p>
        </div>
      </aside>

      <div className="relative order-1 min-h-[46vh] flex-1 lg:order-2 lg:min-h-0">
        <FieldCanvas
          field={field}
          density={density}
          playing={playing}
          speed={speed}
          flow={flow}
          showArrows={showArrows}
          showAxes={showAxes}
          onHover={setHover}
        />
        {hover ? <Readout hover={hover} /> : null}
        {!valid ? (
          <div className="pointer-events-none absolute top-3 left-3 rounded-md bg-surface/90 px-3 py-2 text-sm text-warn shadow-[var(--shadow-border)]">
            Letztes gültiges Feld bleibt sichtbar.
          </div>
        ) : null}
      </div>
    </div>
  );
}

function EquationField({
  id,
  label,
  value,
  parsedOk,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  parsedOk: boolean;
  error: string | null;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="font-mono text-sm text-muted">
          {label}
        </label>
        <span className={cn("size-1.5 rounded-full", parsedOk ? "bg-ok" : "bg-danger")} aria-hidden />
      </div>
      <input
        id={id}
        name={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        aria-invalid={!parsedOk}
        aria-describedby={error ? `${id}-err eq-help` : "eq-help"}
        className={cn(
          "h-11 w-full rounded-md bg-surface-2 px-3 font-mono text-sm text-fg shadow-[var(--shadow-border)]",
          "transition-[box-shadow] duration-[var(--motion-quick)] ease-[var(--ease-out)]",
          "placeholder:text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70",
          !parsedOk && "shadow-[0_0_0_1px_var(--color-danger)]",
        )}
      />
      {error ? (
        <p id={`${id}-err`} className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex h-11 cursor-pointer items-center justify-between gap-3">
      <span className="text-sm">{label}</span>
      <span
        className={cn(
          "relative h-6 w-10 rounded-full transition-colors duration-[var(--motion-quick)]",
          checked ? "bg-primary" : "bg-surface-2 shadow-[var(--shadow-border)]",
        )}
      >
        <input
          type="checkbox"
          className="sr-only"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span
          className={cn(
            "absolute top-0.5 left-0.5 size-5 rounded-full transition-transform duration-[var(--motion-quick)] ease-[var(--ease-out)]",
            checked ? "translate-x-4 bg-primary-fg" : "bg-muted",
          )}
        />
      </span>
    </label>
  );
}

function Readout({ hover }: { hover: HoverInfo }) {
  const left = hover.sx > 220;
  return (
    <div
      className="pointer-events-none absolute z-10 w-48 rounded-md bg-surface/92 px-3 py-2.5 shadow-[var(--shadow-border)] backdrop-blur-sm"
      style={{
        top: Math.max(12, hover.sy - 18),
        left: left ? hover.sx - 196 : hover.sx + 18,
      }}
      role="status"
    >
      <dl className="grid grid-cols-[1.4rem_1fr] gap-x-2 gap-y-1 font-mono text-xs tabular-nums">
        <dt className="text-subtle">x</dt>
        <dd>{fmtFixed(hover.x)}</dd>
        <dt className="text-subtle">y</dt>
        <dd>{fmtFixed(hover.y)}</dd>
        <dt className="text-subtle">Fₓ</dt>
        <dd>{fmt(hover.fx)}</dd>
        <dt className="text-subtle">Fᵧ</dt>
        <dd>{fmt(hover.fy)}</dd>
        <dt className="text-subtle">|F|</dt>
        <dd>{fmt(hover.mag)}</dd>
        <dt className="text-subtle">θ</dt>
        <dd>{fmtFixed(hover.deg)}°</dd>
      </dl>
    </div>
  );
}
