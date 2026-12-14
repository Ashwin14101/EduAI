// Hand-written maths layout: turns a LaTeX subset into positioned glyphs and strokes.
//
// The output is laid out the way a person writes on paper: stacked fractions with a bar,
// superscripts and subscripts, a root sign with an overline, and spaced operators. Glyphs
// are text in a handwriting font, so the board can write them one character at a time.
// Only the LaTeX that the solver is asked to produce is handled. Anything else is shown as
// plain text rather than dropped.

export const HAND_FONT = "Caveat, 'Segoe Print', 'Comic Sans MS', cursive";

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

type MatrixStyle = "bracket" | "paren" | "pipe" | "brace" | "none";

type Node =
  | { kind: "text"; text: string; op: boolean }
  | { kind: "frac"; num: Node[]; den: Node[] }
  | { kind: "binom"; num: Node[]; den: Node[] }
  | { kind: "sqrt"; body: Node[] }
  | { kind: "overline"; body: Node[] }
  | { kind: "boxed"; body: Node[] }
  | { kind: "matrix"; rows: Node[][][]; style: MatrixStyle }
  | { kind: "scripts"; base: Node; sub?: Node[]; sup?: Node[]; stacked?: boolean }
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
  implies: "⇒",
  iff: "⇔",
  leftrightarrow: "↔",
  Leftrightarrow: "⇔",
  mapsto: "↦",
  equiv: "≡",
  propto: "∝",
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
  subseteq: "⊆",
  supseteq: "⊇",
  cup: "∪",
  cap: "∩",
  setminus: "∖",
  emptyset: "∅",
  wedge: "∧",
  vee: "∨",
  lor: "∨",
  land: "∧",
  lvert: "|",
  rvert: "|",
  mid: "|",
  langle: "⟨",
  rangle: "⟩",
  lfloor: "⌊",
  rfloor: "⌋",
  lceil: "⌈",
  rceil: "⌉",
  therefore: "∴",
  because: "∵",
};

const WORDS = new Set(["sin", "cos", "tan", "cot", "sec", "csc", "log", "ln", "exp", "lim", "max", "min", "det", "arg", "argmax", "argmin", "softmax", "Var", "Cov"]);
const OPERATOR_TEXT = new Set(["=", "+", "−", "×", "·", "÷", "±", "≤", "≥", "≠", "≈", "→", "⇒", "←"]);

const GAP_OP = 0.32; // space around operators, in em
const GAP_TEXT = 0.03;
const SUP_SCALE = 0.62;
const SUB_SCALE = 0.62;
const FRAC_SCALE = 0.84;

/** Read a {...} group starting at index i (skipping spaces). Returns the raw inner text and next index. */
function readRawGroup(src: string, start: number): { raw: string; next: number } {
  let i = start;
  while (i < src.length && src[i] === " ") i++;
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

const STACKED_BASES = new Set(["Σ", "∏", "lim", "argmax", "argmin", "max", "min"]);
const BB_MAP: Record<string, string> = { R: "ℝ", N: "ℕ", Z: "ℤ", C: "ℂ", Q: "ℚ" };

/** Parse a LaTeX fragment into a small node tree. */
export function parseHandMath(src: string): Node[] {
  const text = src
    .replace(/\\\$/g, "\uFF04")
    .replace(/\$/g, "")
    .replace(/\uFF04/g, "$")
    .replace(/\\\\([a-zA-Z]+)/g, "\\$1")
    .replace(/\\(left|right)\b/g, "")
    .replace(/\\vec\{([^}]+)\}/g, "$1\u20d7")
    .replace(/\\hat\{([^}]+)\}/g, "$1\u0302")
    .replace(/\\bar\{([^}]+)\}/g, "$1\u0304");
  let pos = 0;

  const readGroupNodes = (): Node[] => {
    while (pos < text.length && text[pos] === " ") pos++;
    if (text[pos] === "{") {
      pos++;
      return parseSeq(true);
    }
    if (text[pos] === "\\") {
      const m = /^\\([a-zA-Z]+|.)/.exec(text.slice(pos));
      if (m) {
        pos += m[0].length;
        const sym = SYMBOLS[m[1]];
        return [{ kind: "text", text: sym ?? m[1], op: false }];
      }
    }
    const single = text[pos] ?? "";
    pos++;
    return [{ kind: "text", text: single, op: false }];
  };

  const attachScript = (nodes: Node[], isSup: boolean, body: Node[]) => {
    const prev = nodes[nodes.length - 1];
    if (prev && prev.kind === "scripts") {
      if (isSup) prev.sup = body;
      else prev.sub = body;
      return;
    }
    if (prev && (prev.kind === "text" || prev.kind === "frac" || prev.kind === "sqrt")) {
      nodes.pop();
      const stacked = prev.kind === "text" && STACKED_BASES.has(prev.text);
      nodes.push({
        kind: "scripts",
        base: prev,
        ...(isSup ? { sup: body } : { sub: body }),
        stacked,
      });
      return;
    }
    nodes.push(isSup ? { kind: "sup", body } : { kind: "sub", body });
  };

  const parseSeq = (stopAtBrace: boolean, stopEnv?: string): Node[] => {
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
      if (stopEnv && text.startsWith(`\\end{${stopEnv}}`, pos)) {
        return nodes;
      }
      if (ch === "{") {
        pos++;
        nodes.push(...parseSeq(true));
        continue;
      }
      if (ch === "^" || ch === "_") {
        const isSup = ch === "^";
        pos++;
        attachScript(nodes, isSup, readGroupNodes());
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
        } else if (cmd === "binom") {
          const num = readGroupNodes();
          const den = readGroupNodes();
          nodes.push({ kind: "binom", num, den });
        } else if (cmd === "sqrt") {
          while (pos < text.length && text[pos] === " ") pos++;
          if (text[pos] === "[") {
            const end = text.indexOf("]", pos);
            pos = end === -1 ? pos + 1 : end + 1;
          }
          nodes.push({ kind: "sqrt", body: readGroupNodes() });
        } else if (cmd === "xrightarrow" || cmd === "xleftarrow" || cmd === "xlongequal") {
          while (pos < text.length && text[pos] === " ") pos++;
          if (text[pos] === "[") {
            const end = text.indexOf("]", pos);
            pos = end === -1 ? pos + 1 : end + 1;
          }
          const sup = readGroupNodes();
          const arrowChar = cmd === "xleftarrow" ? "←" : cmd === "xlongequal" ? "=" : "→";
          nodes.push({ kind: "scripts", base: { kind: "text", text: arrowChar, op: true }, sup, stacked: true });
        } else if (cmd === "overline" || cmd === "bar" || cmd === "hat" || cmd === "vec" || cmd === "tilde") {
          nodes.push({ kind: "overline", body: readGroupNodes() });
        } else if (cmd === "boxed") {
          nodes.push({ kind: "boxed", body: readGroupNodes() });
        } else if (cmd === "mathbb") {
          const { raw, next } = readRawGroup(text, pos);
          pos = next;
          nodes.push({ kind: "text", text: BB_MAP[raw.trim()] ?? raw.trim(), op: false });
        } else if (cmd === "text" || cmd === "mathrm" || cmd === "operatorname" || cmd === "textbf" || cmd === "mathbf" || cmd === "mathit" || cmd === "mathcal") {
          const { raw, next } = readRawGroup(text, pos);
          pos = next;
          const clean = raw.trim();
          if (clean) {
            if (nodes.length > 0 && nodes[nodes.length - 1].kind !== "space") {
              nodes.push({ kind: "space" });
            }
            nodes.push({ kind: "text", text: clean, op: false });
            let look = pos;
            while (look < text.length && text[look] === " ") look++;
            const nextCh = text[look] ?? "";
            if (nextCh !== "^" && nextCh !== "_" && nextCh !== "(" && nextCh !== ")" && nextCh !== ",") {
              nodes.push({ kind: "space" });
            }
          }
        } else if (cmd === "begin") {
          const { raw: envRaw, next } = readRawGroup(text, pos);
          pos = next;
          const env = envRaw.trim();
          const endTag = `\\end{${env}}`;
          const endIdx = text.indexOf(endTag, pos);
          const inner = endIdx === -1 ? text.slice(pos) : text.slice(pos, endIdx);
          pos = endIdx === -1 ? text.length : endIdx + endTag.length;
          const rowStrs = inner.split(/\\\\/);
          const rows = rowStrs
            .map((r) => r.trim())
            .filter(Boolean)
            .map((r) => r.split("&").map((cell) => parseHandMath(cell)));
          const style: MatrixStyle =
            env === "pmatrix"
              ? "paren"
              : env === "vmatrix"
                ? "pipe"
                : env === "cases"
                  ? "brace"
                  : env === "aligned" || env === "align" || env === "align*" || env === "gather" || env === "array"
                    ? "none"
                    : "bracket";
          if (rows.length > 0) nodes.push({ kind: "matrix", rows, style });
        } else if (
          cmd === "left" ||
          cmd === "right" ||
          cmd === "displaystyle" ||
          cmd === "limits" ||
          cmd === "big" ||
          cmd === "Big"
        ) {
          // formatting directives: nothing to draw directly
        } else if (cmd === "|") {
          nodes.push({ kind: "text", text: "‖", op: false });
        } else if (cmd === "{" || cmd === "}" || cmd === "%") {
          nodes.push({ kind: "text", text: cmd, op: false });
        } else if (cmd === "," || cmd === ";" || cmd === ":" || cmd === " " || cmd === "quad" || cmd === "qquad" || cmd === "!") {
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
        // Ignore raw spaces in math mode so operators use balanced spacing; preserve single space inside plain prose
        pos++;
        continue;
      }
      if (ch === "-") {
        nodes.push({ kind: "text", text: "−", op: true });
      } else if (ch === "*") {
        nodes.push({ kind: "text", text: "·", op: true });
      } else if (ch === "=" || ch === "+" || ch === "<" || ch === ">") {
        nodes.push({ kind: "text", text: ch, op: true });
      } else {
        nodes.push({ kind: "text", text: ch, op: false });
      }
      pos++;
    }
    return nodes;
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
      x += size * 0.28;
      continue;
    }
    if (node.kind === "text") {
      const gap = node.op ? size * GAP_OP : size * GAP_TEXT;
      x += node.op ? gap : 0;
      const w = measure(node.text, size);
      glyphs.push({ x, y: 0, text: node.text, size });
      ascent = Math.max(ascent, size * 0.72);
      descent = Math.max(descent, size * 0.2);
      x += w + gap;
      continue;
    }
    if (node.kind === "scripts") {
      const baseLayout = layoutNodes([node.base], size, measure);
      const supLayout = node.sup ? layoutNodes(node.sup, size * SUP_SCALE, measure) : null;
      const subLayout = node.sub ? layoutNodes(node.sub, size * SUB_SCALE, measure) : null;
      if (node.stacked) {
        const colW = Math.max(baseLayout.width, supLayout?.width ?? 0, subLayout?.width ?? 0);
        place(baseLayout, x + (colW - baseLayout.width) / 2, 0);
        ascent = Math.max(ascent, baseLayout.ascent);
        descent = Math.max(descent, baseLayout.descent);
        if (supLayout) {
          const supY = -(baseLayout.ascent + size * 0.14 + supLayout.descent);
          place(supLayout, x + (colW - supLayout.width) / 2, supY);
          ascent = Math.max(ascent, -supY + supLayout.ascent);
        }
        if (subLayout) {
          const subY = baseLayout.descent + size * 0.12 + subLayout.ascent;
          place(subLayout, x + (colW - subLayout.width) / 2, subY);
          descent = Math.max(descent, subY + subLayout.descent);
        }
        x += colW + size * 0.1;
      } else {
        place(baseLayout, x, 0);
        ascent = Math.max(ascent, baseLayout.ascent);
        descent = Math.max(descent, baseLayout.descent);
        const sx = x + baseLayout.width;
        let scriptW = 0;
        if (supLayout) {
          const dy = -size * 0.42;
          place(supLayout, sx, dy);
          ascent = Math.max(ascent, -dy + supLayout.ascent);
          scriptW = Math.max(scriptW, supLayout.width);
        }
        if (subLayout) {
          const dy = size * 0.22;
          place(subLayout, sx, dy);
          descent = Math.max(descent, dy + subLayout.descent);
          scriptW = Math.max(scriptW, subLayout.width);
        }
        x = sx + scriptW + size * 0.04;
      }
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
    if (node.kind === "overline") {
      const body = layoutNodes(node.body, size, measure);
      place(body, x, 0);
      const lineY = -body.ascent - size * 0.1;
      strokes.push({ x1: x, y1: lineY, x2: x + body.width, y2: lineY });
      ascent = Math.max(ascent, body.ascent + size * 0.18);
      descent = Math.max(descent, body.descent);
      x += body.width + size * 0.04;
      continue;
    }
    if (node.kind === "boxed") {
      const body = layoutNodes(node.body, size, measure);
      const pad = size * 0.22;
      place(body, x + pad, 0);
      const left = x;
      const right = x + body.width + pad * 2;
      const top = -body.ascent - pad * 0.7;
      const bottom = body.descent + pad * 0.7;
      strokes.push(
        { x1: left, y1: top, x2: right, y2: top },
        { x1: right, y1: top, x2: right, y2: bottom },
        { x1: right, y1: bottom, x2: left, y2: bottom },
        { x1: left, y1: bottom, x2: left, y2: top }
      );
      ascent = Math.max(ascent, -top + 4);
      descent = Math.max(descent, bottom + 4);
      x = right + size * 0.08;
      continue;
    }
    if (node.kind === "matrix") {
      const cellLayouts = node.rows.map((r) => r.map((cell) => layoutNodes(cell, size * 0.85, measure)));
      const cols = Math.max(1, ...cellLayouts.map((r) => r.length));
      const colWidths = Array.from({ length: cols }, (_, c) =>
        Math.max(node.style === "none" ? 0 : size * 0.5, ...cellLayouts.map((r) => r[c]?.width ?? 0))
      );
      const rowH = size * 1.2;
      const totalH = cellLayouts.length * rowH;
      const startY = -(totalH / 2) + rowH * 0.35;
      const bracketW = node.style === "none" ? 0 : size * 0.25;
      const colGap = node.style === "none" ? size * 0.25 : size * 0.45;
      const innerW = colWidths.reduce((a, b) => a + b, 0) + Math.max(0, cols - 1) * colGap;
      const topY = startY - rowH * 0.55;
      const botY = startY + (cellLayouts.length - 1) * rowH + rowH * 0.45;
      if (node.style === "bracket") {
        strokes.push(
          { x1: x + bracketW, y1: topY, x2: x + size * 0.06, y2: topY },
          { x1: x + size * 0.06, y1: topY, x2: x + size * 0.06, y2: botY },
          { x1: x + size * 0.06, y1: botY, x2: x + bracketW, y2: botY }
        );
      } else if (node.style === "pipe" || node.style === "paren") {
        strokes.push({ x1: x + bracketW * 0.5, y1: topY, x2: x + bracketW * 0.5, y2: botY });
      } else if (node.style === "brace") {
        const midY = (topY + botY) / 2;
        strokes.push(
          { x1: x + bracketW, y1: topY, x2: x + bracketW * 0.45, y2: topY + size * 0.12 },
          { x1: x + bracketW * 0.45, y1: topY + size * 0.12, x2: x + bracketW * 0.45, y2: midY - size * 0.08 },
          { x1: x + bracketW * 0.45, y1: midY - size * 0.08, x2: x + bracketW * 0.1, y2: midY },
          { x1: x + bracketW * 0.1, y1: midY, x2: x + bracketW * 0.45, y2: midY + size * 0.08 },
          { x1: x + bracketW * 0.45, y1: midY + size * 0.08, x2: x + bracketW * 0.45, y2: botY - size * 0.12 },
          { x1: x + bracketW * 0.45, y1: botY - size * 0.12, x2: x + bracketW, y2: botY }
        );
      }
      let cy = startY;
      for (const r of cellLayouts) {
        let cx = x + (node.style === "none" ? 0 : bracketW + size * 0.15);
        for (let c = 0; c < cols; c++) {
          const cell = r[c];
          const offsetX = node.style === "none" ? 0 : (colWidths[c] - (cell?.width ?? 0)) / 2;
          if (cell) place(cell, cx + offsetX, cy);
          cx += colWidths[c] + colGap;
        }
        cy += rowH;
      }
      const rx = x + (node.style === "none" ? innerW : bracketW + size * 0.15 + innerW + size * 0.15);
      if (node.style === "bracket") {
        strokes.push(
          { x1: rx, y1: topY, x2: rx + bracketW * 0.8, y2: topY },
          { x1: rx + bracketW * 0.8, y1: topY, x2: rx + bracketW * 0.8, y2: botY },
          { x1: rx + bracketW * 0.8, y1: botY, x2: rx, y2: botY }
        );
      } else if (node.style === "pipe" || node.style === "paren") {
        strokes.push({ x1: rx + bracketW * 0.4, y1: topY, x2: rx + bracketW * 0.4, y2: botY });
      }
      ascent = Math.max(ascent, -topY);
      descent = Math.max(descent, botY);
      x = rx + (node.style === "none" ? size * 0.08 : bracketW + size * 0.1);
      continue;
    }
    if (node.kind === "frac" || node.kind === "binom") {
      const fsize = size * FRAC_SCALE;
      const num = layoutNodes(node.num, fsize, measure);
      const den = layoutNodes(node.den, fsize, measure);
      const isBinom = node.kind === "binom";
      const padL = isBinom ? size * 0.24 : 0;
      const w = Math.max(num.width, den.width) + size * 0.34;
      const barY = -size * 0.34;
      const numY = barY - size * 0.14 - num.descent;
      const denY = barY + size * 0.14 + den.ascent;
      place(num, x + padL + (w - num.width) / 2, numY);
      place(den, x + padL + (w - den.width) / 2, denY);
      if (isBinom) {
        const topY = numY - num.ascent;
        const botY = denY + den.descent;
        strokes.push(
          { x1: x + padL * 0.65, y1: topY, x2: x + padL * 0.2, y2: (topY + botY) / 2 },
          { x1: x + padL * 0.2, y1: (topY + botY) / 2, x2: x + padL * 0.65, y2: botY },
          { x1: x + padL + w + padL * 0.1, y1: topY, x2: x + padL + w + padL * 0.55, y2: (topY + botY) / 2 },
          { x1: x + padL + w + padL * 0.55, y1: (topY + botY) / 2, x2: x + padL + w + padL * 0.1, y2: botY }
        );
      } else {
        strokes.push({ x1: x + size * 0.05, y1: barY, x2: x + w - size * 0.05, y2: barY });
      }
      ascent = Math.max(ascent, -numY + num.ascent);
      descent = Math.max(descent, denY + den.descent);
      x += w + padL * 2 + size * 0.08;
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
  return text.length * size * 0.45;
}

/** Canvas-backed handwriting font width measurement (falls back to estimateMeasure in SSR). */
export function makeHandMeasure(font: string = HAND_FONT): Measure {
  if (typeof document === "undefined") return estimateMeasure;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return estimateMeasure;
  return (text, size) => {
    ctx.font = `600 ${size}px ${font}`;
    return ctx.measureText(text).width;
  };
}
