// Hand-written maths layout: turns a LaTeX subset into positioned glyphs and strokes.
//
// The output is laid out the way a person writes on paper: stacked fractions with a bar,
// superscripts and subscripts, a root sign with an overline, and spaced operators. Glyphs
// are text in a handwriting font, so the board can write them one character at a time.
// Only the LaTeX that the solver is asked to produce is handled. Anything else is shown as
// plain text rather than dropped.

export interface Glyph {
  x: number;
  y: number; // baseline
  text: string;
  size: number;
}

export interface Stroke {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface HandLayout {
  glyphs: Glyph[];
  strokes: Stroke[];
  width: number;
  ascent: number; // positive, above the baseline
  descent: number; // positive, below the baseline
}

export type Measure = (text: string, size: number) => number;

type Node =
  | { kind: "text"; text: string; op: boolean }
  | { kind: "frac"; num: Node[]; den: Node[] }
  | { kind: "sqrt"; body: Node[] }
  | { kind: "sup"; body: Node[] }
  | { kind: "sub"; body: Node[] }
  | { kind: "space" };

const SYMBOLS: Record<string, string> = {
  cdot: "·",
  times: "×",
  div: "÷",
  pm: "±",
  mp: "∓",
  leq: "≤",
  le: "≤",
  geq: "≥",
  ge: "≥",
  neq: "≠",
  approx: "≈",
  rightarrow: "→",
  to: "→",
  Rightarrow: "⇒",
  leftarrow: "←",
  infty: "∞",
  pi: "π",
  theta: "θ",
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  Delta: "Δ",
  lambda: "λ",
  mu: "μ",
  sigma: "σ",
  phi: "φ",
  omega: "ω",
  Omega: "Ω",
  partial: "∂",
  int: "∫",
  sum: "Σ",
  degree: "°",
  circ: "°",
  eta: "η",
  nabla: "∇",
  epsilon: "ε",
  varepsilon: "ε",
  zeta: "ζ",
  kappa: "κ",
  nu: "ν",
  rho: "ρ",
  tau: "τ",
  xi: "ξ",
  psi: "ψ",
  chi: "χ",
  ell: "ℓ",
  prime: "′",
  ldots: "…",
  dots: "…",
  cdots: "⋯",
  forall: "∀",
  exists: "∃",
  in: "∈",
  notin: "∉",
  subset: "⊂",
  cup: "∪",
  cap: "∩",
  emptyset: "∅",
  wedge: "∧",
  vee: "∨",
  lor: "∨",
  land: "∧",
};

const WORDS = new Set(["sin", "cos", "tan", "cot", "sec", "csc", "log", "ln", "exp", "lim", "max", "min", "det", "arg"]);
const OPERATOR_TEXT = new Set(["=", "+", "−", "×", "·", "÷", "±", "≤", "≥", "≠", "≈", "→", "⇒", "←"]);

const GAP_OP = 0.32; // space around operators, in em
const GAP_TEXT = 0.03;
const SUP_SCALE = 0.62;
const SUB_SCALE = 0.62;
const FRAC_SCALE = 0.84;

/** Read a {...} group starting at index i. Returns the raw inner text and the index after '}'. */
function readRawGroup(src: string, i: number): { raw: string; next: number } {
  if (src[i] !== "{") return { raw: src[i] ?? "", next: i + 1 };
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") {
      depth--;
      if (depth === 0) return { raw: src.slice(i + 1, j), next: j + 1 };
    }
  }
  return { raw: src.slice(i + 1), next: src.length };
}

/** Parse a LaTeX fragment into a small node tree. */
export function parseHandMath(src: string): Node[] {
  const text = src.replace(/\$/g, "");
  let pos = 0;

  const parseSeq = (stopAtBrace: boolean): Node[] => {
    const nodes: Node[] = [];
    while (pos < text.length) {
      const ch = text[pos];
      if (ch === "}") {
        if (stopAtBrace) {
          pos++;
          return nodes;
        }
        pos++;
        continue;
      }
      if (ch === "{") {
        pos++;
        nodes.push(...parseSeq(true));
        continue;
      }
      if (ch === "^" || ch === "_") {
        pos++;
        let body: Node[];
        if (text[pos] === "{") {
          pos++;
          body = parseSeq(true);
        } else {
          body = [{ kind: "text", text: text[pos] ?? "", op: false }] as Node[];
          pos++;
        }
        nodes.push(ch === "^" ? { kind: "sup", body } : { kind: "sub", body });
        continue;
      }
      if (ch === "\\") {
        const m = /^\\([a-zA-Z]+|.)/.exec(text.slice(pos));
        if (!m) {
          pos++;
          continue;
        }
        const cmd = m[1];
        pos += m[0].length;
        if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac") {
          const num = readGroupNodes();
          const den = readGroupNodes();
          nodes.push({ kind: "frac", num, den });
        } else if (cmd === "sqrt") {
          if (text[pos] === "[") {
            const end = text.indexOf("]", pos);
            pos = end === -1 ? pos + 1 : end + 1;
          }
          nodes.push({ kind: "sqrt", body: readGroupNodes() });
        } else if (cmd === "text" || cmd === "mathrm" || cmd === "operatorname" || cmd === "textbf") {
          const { raw, next } = readRawGroup(text, pos);
          pos = next;
          nodes.push({ kind: "space" }, { kind: "text", text: raw.trim(), op: false }, { kind: "space" });
        } else if (cmd === "left" || cmd === "right" || cmd === "displaystyle" || cmd === "limits") {
          // formatting commands: nothing to draw
        } else if (cmd === "|") {
          nodes.push({ kind: "text", text: "‖", op: false });
        } else if (cmd === "," || cmd === ";" || cmd === " " || cmd === "quad" || cmd === "qquad" || cmd === "!") {
          nodes.push({ kind: "space" });
        } else if (SYMBOLS[cmd] !== undefined) {
          const symbol = SYMBOLS[cmd];
          nodes.push({ kind: "text", text: symbol, op: OPERATOR_TEXT.has(symbol) });
        } else if (WORDS.has(cmd)) {
          nodes.push({ kind: "text", text: cmd, op: false });
        } else {
          nodes.push({ kind: "text", text: cmd, op: false });
        }
        continue;
      }
      if (ch === " ") {
        nodes.push({ kind: "space" });
        pos++;
        continue;
      }
      if (ch === "-") {
        nodes.push({ kind: "text", text: "−", op: true });
      } else if (ch === "*") {
        nodes.push({ kind: "text", text: "·", op: true });
      } else if (ch === "=" || ch === "+" || ch === "<" || ch === ">") {
        nodes.push({ kind: "text", text: ch === "<" ? "<" : ch === ">" ? ">" : ch, op: true });
      } else {
        nodes.push({ kind: "text", text: ch, op: false });
      }
      pos++;
    }
    return nodes;
  };

  const readGroupNodes = (): Node[] => {
    if (text[pos] === "{") {
      pos++;
      return parseSeq(true);
    }
    const single = text[pos] ?? "";
    pos++;
    return [{ kind: "text", text: single, op: false }];
  };

  return parseSeq(false);
}

/** Lay nodes out relative to the baseline at y = 0, with x starting at 0. */
export function layoutNodes(nodes: Node[], size: number, measure: Measure): HandLayout {
  const glyphs: Glyph[] = [];
  const strokes: Stroke[] = [];
  let x = 0;
  let ascent = 0;
  let descent = 0;

  const place = (child: HandLayout, dx: number, dy: number) => {
    for (const g of child.glyphs) glyphs.push({ ...g, x: g.x + dx, y: g.y + dy });
    for (const s of child.strokes) strokes.push({ x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy });
  };

  for (const node of nodes) {
    if (node.kind === "space") {
      x += size * 0.35;
      continue;
    }
    if (node.kind === "text") {
      const gap = node.op ? size * GAP_OP : size * GAP_TEXT;
      x += node.op ? gap : 0;
      const w = measure(node.text, size);
      glyphs.push({ x, y: 0, text: node.text, size });
      ascent = Math.max(ascent, size * 0.72);
      descent = Math.max(descent, size * 0.2);
      x += w + (node.op ? gap : gap);
      continue;
    }
    if (node.kind === "sup" || node.kind === "sub") {
      const scale = node.kind === "sup" ? SUP_SCALE : SUB_SCALE;
      const child = layoutNodes(node.body, size * scale, measure);
      const dy = node.kind === "sup" ? -size * 0.42 : size * 0.2;
      place(child, x, dy);
      ascent = Math.max(ascent, -dy + child.ascent);
      descent = Math.max(descent, dy + child.descent);
      x += child.width + size * 0.04;
      continue;
    }
    if (node.kind === "frac") {
      const fsize = size * FRAC_SCALE;
      const num = layoutNodes(node.num, fsize, measure);
      const den = layoutNodes(node.den, fsize, measure);
      const w = Math.max(num.width, den.width) + size * 0.3;
      const barY = -size * 0.3;
      const numY = barY - size * 0.12 - num.descent;
      const denY = barY + size * 0.12 + den.ascent;
      place(num, x + (w - num.width) / 2, numY);
      place(den, x + (w - den.width) / 2, denY);
      strokes.push({ x1: x + size * 0.05, y1: barY, x2: x + w - size * 0.05, y2: barY });
      ascent = Math.max(ascent, -numY + num.ascent);
      descent = Math.max(descent, denY + den.descent);
      x += w + size * 0.08;
      continue;
    }
    if (node.kind === "sqrt") {
      const body = layoutNodes(node.body, size, measure);
      const signW = measure("√", size);
      glyphs.push({ x, y: 0, text: "√", size });
      const bodyX = x + signW + size * 0.02;
      place(body, bodyX, 0);
      const topY = -body.ascent - size * 0.12;
      strokes.push({ x1: bodyX - size * 0.02, y1: topY, x2: bodyX + body.width + size * 0.04, y2: topY });
      ascent = Math.max(ascent, body.ascent + size * 0.2);
      descent = Math.max(descent, body.descent);
      x += signW + body.width + size * 0.12;
      continue;
    }
  }

  return { glyphs, strokes, width: x, ascent, descent };
}

/** Lay out a LaTeX string. `measure` returns the rendered width of text at a font size. */
export function layoutLatex(latex: string, size: number, measure: Measure): HandLayout {
  return layoutNodes(parseHandMath(latex), size, measure);
}

/** A rough width estimate used when the font cannot be measured (e.g. on the server). */
export function estimateMeasure(text: string, size: number): number {
  return text.length * size * 0.5;
}
