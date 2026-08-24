export type Vec2 = { x: number; y: number };
export type FieldFn = (x: number, y: number) => Vec2;

export type ParseOk = { ok: true; eval: (x: number, y: number) => number; source: string };
export type ParseErr = { ok: false; error: string; source: string };
export type ParseResult = ParseOk | ParseErr;

type Token =
  | { k: "num"; v: number }
  | { k: "id"; n: string }
  | { k: "op"; o: string };

type Node =
  | { t: "num"; v: number }
  | { t: "var"; n: "x" | "y" }
  | { t: "un"; op: "-"; a: Node }
  | { t: "bin"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  | { t: "call"; n: string; args: Node[] };

const CONSTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
  phi: (1 + Math.sqrt(5)) / 2,
};

type FnSpec = { n: number; f: (...a: number[]) => number };

const FUNS: Record<string, FnSpec> = {
  sin: { n: 1, f: Math.sin },
  cos: { n: 1, f: Math.cos },
  tan: { n: 1, f: Math.tan },
  asin: { n: 1, f: Math.asin },
  acos: { n: 1, f: Math.acos },
  atan: { n: 1, f: Math.atan },
  atan2: { n: 2, f: Math.atan2 },
  sinh: { n: 1, f: Math.sinh },
  cosh: { n: 1, f: Math.cosh },
  tanh: { n: 1, f: Math.tanh },
  exp: { n: 1, f: Math.exp },
  log: { n: 1, f: Math.log },
  ln: { n: 1, f: Math.log },
  log10: { n: 1, f: Math.log10 },
  log2: { n: 1, f: Math.log2 },
  sqrt: { n: 1, f: Math.sqrt },
  abs: { n: 1, f: Math.abs },
  floor: { n: 1, f: Math.floor },
  ceil: { n: 1, f: Math.ceil },
  round: { n: 1, f: Math.round },
  sign: { n: 1, f: Math.sign },
  min: { n: 2, f: Math.min },
  max: { n: 2, f: Math.max },
  hypot: { n: 2, f: Math.hypot },
  pow: { n: 2, f: Math.pow },
};

const FN_NAMES = new Set(Object.keys(FUNS));

function normalize(src: string): string {
  return src
    .replace(/[−–—]/g, "-")
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/π/g, "pi")
    .replace(/\*\*/g, "^");
}

function lex(src: string): Token[] | string {
  const s = normalize(src);
  const out: Token[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (c === " " || c === "\t" || c === "\n") {
      i += 1;
      continue;
    }
    if ((c >= "0" && c <= "9") || (c === "." && s[i + 1] !== undefined && s[i + 1]! >= "0" && s[i + 1]! <= "9")) {
      const m = s.slice(i).match(/^\d*\.?\d+(?:[eE][+-]?\d+)?/);
      if (!m) return "Ungültige Zahl";
      out.push({ k: "num", v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_") {
      const m = s.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/);
      if (!m) return "Ungültiger Name";
      out.push({ k: "id", n: m[0]!.toLowerCase() });
      i += m[0]!.length;
      continue;
    }
    if ("+-*/^(),".includes(c)) {
      out.push({ k: "op", o: c });
      i += 1;
      continue;
    }
    return `Unbekanntes Zeichen „${c}“`;
  }
  return out;
}

function insertImplicitMul(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const prev = out[out.length - 1];
    const cur = tokens[i]!;
    if (prev && shouldMul(prev, cur)) out.push({ k: "op", o: "*" });
    out.push(cur);
  }
  return out;
}

function shouldMul(a: Token, b: Token): boolean {
  const aVal = a.k === "num" || a.k === "id" || (a.k === "op" && a.o === ")");
  const bVal = b.k === "num" || b.k === "id" || (b.k === "op" && b.o === "(");
  if (!aVal || !bVal) return false;
  if (a.k === "id" && b.k === "op" && b.o === "(" && FN_NAMES.has(a.n)) return false;
  return true;
}

class Parser {
  i = 0;
  nodes = 0;
  constructor(private readonly t: Token[]) {}

  peek(): Token | undefined {
    return this.t[this.i];
  }

  take(): Token | undefined {
    const n = this.t[this.i];
    this.i += 1;
    return n;
  }

  bump(): void {
    this.nodes += 1;
    if (this.nodes > 240) throw new Error("Ausdruck zu komplex");
  }

  parse(): Node {
    if (this.t.length === 0) throw new Error("Leerer Ausdruck");
    const n = this.expr();
    if (this.i < this.t.length) throw new Error("Unerwartetes Zeichen am Ende");
    return n;
  }

  expr(): Node {
    let n = this.term();
    while (true) {
      const p = this.peek();
      if (p?.k === "op" && (p.o === "+" || p.o === "-")) {
        this.take();
        n = { t: "bin", op: p.o, a: n, b: this.term() };
        this.bump();
      } else break;
    }
    return n;
  }

  term(): Node {
    let n = this.power();
    while (true) {
      const p = this.peek();
      if (p?.k === "op" && (p.o === "*" || p.o === "/")) {
        this.take();
        n = { t: "bin", op: p.o, a: n, b: this.power() };
        this.bump();
      } else break;
    }
    return n;
  }

  power(): Node {
    const n = this.unary();
    const p = this.peek();
    if (p?.k === "op" && p.o === "^") {
      this.take();
      this.bump();
      return { t: "bin", op: "^", a: n, b: this.power() };
    }
    return n;
  }

  unary(): Node {
    const p = this.peek();
    if (p?.k === "op" && p.o === "+") {
      this.take();
      return this.unary();
    }
    if (p?.k === "op" && p.o === "-") {
      this.take();
      this.bump();
      return { t: "un", op: "-", a: this.unary() };
    }
    return this.primary();
  }

  primary(): Node {
    const p = this.take();
    if (!p) throw new Error("Unerwartetes Ende");
    if (p.k === "num") {
      this.bump();
      return { t: "num", v: p.v };
    }
    if (p.k === "id") {
      const next = this.peek();
      if (next?.k === "op" && next.o === "(") {
        this.take();
        const args: Node[] = [];
        if (!(this.peek()?.k === "op" && (this.peek() as { o: string }).o === ")")) {
          args.push(this.expr());
          while (this.peek()?.k === "op" && (this.peek() as { o: string }).o === ",") {
            this.take();
            args.push(this.expr());
          }
        }
        const close = this.take();
        if (close?.k !== "op" || close.o !== ")") throw new Error("Fehlende schließende Klammer");
        const spec = FUNS[p.n];
        if (!spec) throw new Error(`Unbekannte Funktion „${p.n}“`);
        if (args.length !== spec.n) {
          throw new Error(`„${p.n}“ erwartet ${spec.n} Argument${spec.n === 1 ? "" : "e"}`);
        }
        this.bump();
        return { t: "call", n: p.n, args };
      }
      if (p.n === "x" || p.n === "y") {
        this.bump();
        return { t: "var", n: p.n };
      }
      if (p.n in CONSTS) {
        this.bump();
        return { t: "num", v: CONSTS[p.n]! };
      }
      throw new Error(`Unbekannte Variable „${p.n}“`);
    }
    if (p.k === "op" && p.o === "(") {
      const n = this.expr();
      const close = this.take();
      if (close?.k !== "op" || close.o !== ")") throw new Error("Fehlende schließende Klammer");
      return n;
    }
    throw new Error("Unerwartetes Zeichen");
  }
}

function compile(node: Node): (x: number, y: number) => number {
  switch (node.t) {
    case "num":
      return () => node.v;
    case "var":
      return node.n === "x" ? (x) => x : (_x, y) => y;
    case "un": {
      const a = compile(node.a);
      return (x, y) => -a(x, y);
    }
    case "bin": {
      const a = compile(node.a);
      const b = compile(node.b);
      switch (node.op) {
        case "+":
          return (x, y) => a(x, y) + b(x, y);
        case "-":
          return (x, y) => a(x, y) - b(x, y);
        case "*":
          return (x, y) => a(x, y) * b(x, y);
        case "/":
          return (x, y) => a(x, y) / b(x, y);
        case "^":
          return (x, y) => Math.pow(a(x, y), b(x, y));
      }
      break;
    }
    case "call": {
      const spec = FUNS[node.n]!;
      const args = node.args.map(compile);
      return (x, y) => spec.f(...args.map((fn) => fn(x, y)));
    }
  }
}

export function parseExpr(source: string): ParseResult {
  const trimmed = source.trim();
  const tokens = lex(trimmed);
  if (typeof tokens === "string") return { ok: false, error: tokens, source };
  try {
    const ast = new Parser(insertImplicitMul(tokens)).parse();
    const evalFn = compile(ast);
    return { ok: true, eval: evalFn, source };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ungültiger Ausdruck";
    return { ok: false, error: message, source };
  }
}

export function compileField(fx: ParseOk, fy: ParseOk): FieldFn {
  return (x, y) => {
    const vx = fx.eval(x, y);
    const vy = fy.eval(x, y);
    if (!Number.isFinite(vx) || !Number.isFinite(vy)) return { x: 0, y: 0 };
    return { x: vx, y: vy };
  };
}

export function mag(v: Vec2): number {
  return Math.hypot(v.x, v.y);
}

export function angleDeg(v: Vec2): number {
  return (Math.atan2(v.y, v.x) * 180) / Math.PI;
}

export type Preset = {
  id: string;
  name: string;
  blurb: string;
  fx: string;
  fy: string;
};

export const PRESETS: Preset[] = [
  { id: "wirbel", name: "Wirbel", blurb: "Starre Rotation um den Ursprung", fx: "-y", fy: "x" },
  { id: "quelle", name: "Quelle", blurb: "Alles strömt vom Ursprung weg", fx: "x", fy: "y" },
  { id: "senke", name: "Senke", blurb: "Alles fällt in den Ursprung", fx: "-x", fy: "-y" },
  { id: "sattel", name: "Sattel", blurb: "Hyperbolischer Sattelpunkt", fx: "x", fy: "-y" },
  { id: "scherung", name: "Scherung", blurb: "Horizontale Scherung", fx: "y", fy: "0" },
  {
    id: "spirale",
    name: "Spirale",
    blurb: "Rotation plus leichte Quelle",
    fx: "-y + 0.28x",
    fy: "x + 0.28y",
  },
  { id: "pendel", name: "Pendel", blurb: "Phasenraum des Pendels", fx: "y", fy: "-sin(x)" },
  {
    id: "zyklus",
    name: "Limitzyklus",
    blurb: "Stabile Kreisbahn um den Ursprung",
    fx: "x - y - x*(x^2 + y^2)",
    fy: "x + y - y*(x^2 + y^2)",
  },
  {
    id: "dipole",
    name: "Dipol",
    blurb: "Zwei Pole, ein Fluss dazwischen",
    fx: "(x^2 - y^2) / (x^2 + y^2 + 0.18)",
    fy: "(2*x*y) / (x^2 + y^2 + 0.18)",
  },
  {
    id: "gitter",
    name: "Sinusgitter",
    blurb: "Periodische Wirbel",
    fx: "sin(y)",
    fy: "-sin(x)",
  },
  {
    id: "gyre",
    name: "Doppelwirbel",
    blurb: "Zwei gegenläufige Gyres",
    fx: "-sin(x)*cos(y)",
    fy: "cos(x)*sin(y)",
  },
  {
    id: "lotka",
    name: "Lotka–Volterra",
    blurb: "Räuber und Beute im Phasenraum",
    fx: "x*(1 - y)",
    fy: "y*(x - 1)",
  },
  {
    id: "magnet",
    name: "Zirkular",
    blurb: "Magnetisches Umlaufen, 1/r",
    fx: "-y / (x^2 + y^2 + 0.22)",
    fy: "x / (x^2 + y^2 + 0.22)",
  },
  {
    id: "konstant",
    name: "Drift",
    blurb: "Konstantes Feld nach rechts",
    fx: "1",
    fy: "0.22",
  },
];

export const DEFAULT_PRESET = PRESETS[0]!;
