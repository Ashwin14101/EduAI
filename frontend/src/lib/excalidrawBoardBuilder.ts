import { DoubtResolveResponse, LineAnnotation } from "@/lib/api";

export interface BoardDoubtEntry {
  id: string;
  stepNumber: number;
  question: string;
  loading: boolean;
  resolution?: DoubtResolveResponse;
  error?: string;
}

export interface BoardLessonInput {
  lessonId: string;
  title: string;
  subtitle?: string;
  overview?: string;
  keyFormulaLatex?: string;
  lines: LineAnnotation[];
  mermaidDiagram?: string;
  boardSvg?: string;
  pythonCode?: string;
  checkpointQuestion?: string;
}

// Excalidraw dark theme applies CSS `invert(93%) hue-rotate(180deg)` to the canvas.
// These light-space source colors invert into bright chalk strokes & deep dark slate fills.
const C_INK = "#1e1e1e";
const C_MUTED = "#475569";
const C_AMBER = "#b45309";
const C_TEAL = "#0f766e";
const C_CORAL = "#be123c";
const C_BG_SLATE = "#f1f5f9";
const C_BG_AMBER = "#fef3c7";
const C_BG_TEAL = "#ccfbf1";
const C_BG_CORAL = "#ffe4e6";

/** Recursively parse nested braces for LaTeX commands like \frac{...}{...}, \sum_{...}^{...} */
function parseBracedLatex(str: string): string {
  let out = "";
  let i = 0;

  while (i < str.length) {
    // Check for \frac, \dfrac, \tfrac
    if (str.startsWith("\\frac", i) || str.startsWith("\\dfrac", i) || str.startsWith("\\tfrac", i)) {
      const cmd = str.startsWith("\\dfrac", i) ? "dfrac" : str.startsWith("\\tfrac", i) ? "tfrac" : "frac";
      const cmdLen = cmd.length + 1; // +1 for backslash
      let j = i + cmdLen;

      // Skip whitespace
      while (j < str.length && str[j] === " ") j++;

      // Parse numerator { ... }
      if (str[j] === "{") {
        let depth = 1;
        const numStart = ++j;
        while (j < str.length && depth > 0) {
          if (str[j] === "{") depth++;
          else if (str[j] === "}") depth--;
          j++;
        }
        const num = str.slice(numStart, j - 1);

        // Skip whitespace
        while (j < str.length && str[j] === " ") j++;

        // Parse denominator { ... }
        if (str[j] === "{") {
          depth = 1;
          const denStart = ++j;
          while (j < str.length && depth > 0) {
            if (str[j] === "{") depth++;
            else if (str[j] === "}") depth--;
            j++;
          }
          const den = str.slice(denStart, j - 1);

          // Recursively parse nested content
          const parsedNum = parseBracedLatex(num);
          const parsedDen = parseBracedLatex(den);
          out += `(${parsedNum}) / (${parsedDen})`;
          i = j;
          continue;
        }
      }
    }

    // Check for \sum_{...}^{...} or \Sigma_{...}^{...}
    if (str.startsWith("\\sum", i) || str.startsWith("\\Sigma", i)) {
      const isSigma = str.startsWith("\\Sigma", i);
      const cmdLen = isSigma ? 6 : 4;
      let j = i + cmdLen;

      let subscript = "";
      let superscript = "";

      // Parse subscript _{...}
      if (str[j] === "_" && str[j + 1] === "{") {
        let depth = 1;
        const subStart = j + 2;
        while (j < str.length && depth > 0) {
          if (str[j] === "{") depth++;
          else if (str[j] === "}") depth--;
          j++;
        }
        subscript = str.slice(subStart, j - 1);
      }

      // Parse superscript ^{...}
      if (str[j] === "^" && str[j + 1] === "{") {
        let depth = 1;
        const supStart = j + 2;
        while (j < str.length && depth > 0) {
          if (str[j] === "{") depth++;
          else if (str[j] === "}") depth--;
          j++;
        }
        superscript = str.slice(supStart, j - 1);
      }

      const parsedSub = parseBracedLatex(subscript);
      const parsedSup = parseBracedLatex(superscript);
      if (parsedSub && parsedSup) {
        out += `∑_{${parsedSub}}^{${parsedSup}} `;
      } else if (parsedSub) {
        out += `∑_{${parsedSub}} `;
      } else if (parsedSup) {
        out += `∑^{${parsedSup}} `;
      } else {
        out += "∑ ";
      }
      i = j;
      continue;
    }

    // Check for \int_{...}^{...}
    if (str.startsWith("\\int", i)) {
      let j = i + 4;

      let subscript = "";
      let superscript = "";

      if (str[j] === "_" && str[j + 1] === "{") {
        let depth = 1;
        const subStart = j + 2;
        while (j < str.length && depth > 0) {
          if (str[j] === "{") depth++;
          else if (str[j] === "}") depth--;
          j++;
        }
        subscript = str.slice(subStart, j - 1);
      }

      if (str[j] === "^" && str[j + 1] === "{") {
        let depth = 1;
        const supStart = j + 2;
        while (j < str.length && depth > 0) {
          if (str[j] === "{") depth++;
          else if (str[j] === "}") depth--;
          j++;
        }
        superscript = str.slice(supStart, j - 1);
      }

      const parsedSub = parseBracedLatex(subscript);
      const parsedSup = parseBracedLatex(superscript);
      if (parsedSub && parsedSup) {
        out += `∫_{${parsedSub}}^{${parsedSup}} `;
      } else if (parsedSub) {
        out += `∫_{${parsedSub}} `;
      } else if (parsedSup) {
        out += `∫^{${parsedSup}} `;
      } else {
        out += "∫ ";
      }
      i = j;
      continue;
    }

    // Check for _ { ... } or ^ { ... } (subscripts/superscripts on variables)
    if (str[i] === "_" && str[i + 1] === "{") {
      let depth = 1;
      const subStart = i + 2;
      let j = subStart;
      while (j < str.length && depth > 0) {
        if (str[j] === "{") depth++;
        else if (str[j] === "}") depth--;
        j++;
      }
      const subscript = str.slice(subStart, j - 1);
      out += `_${parseBracedLatex(subscript)}`;
      i = j;
      continue;
    }

    if (str[i] === "^" && str[i + 1] === "{") {
      let depth = 1;
      const supStart = i + 2;
      let j = supStart;
      while (j < str.length && depth > 0) {
        if (str[j] === "{") depth++;
        else if (str[j] === "}") depth--;
        j++;
      }
      const superscript = str.slice(supStart, j - 1);
      out += `^${parseBracedLatex(superscript)}`;
      i = j;
      continue;
    }

    out += str[i++];
  }

  return out;
}

/** Recursively convert nested \frac{num}{den} and \dfrac{num}{den} into clean readable division. */
function convertNestedFractions(str: string): string {
  // First parse all brace-balanced structures
  let s = parseBracedLatex(str);

  // Then clean up any remaining \frac patterns
  while (/\\frac\{([^}]*)\}\{([^}]*)\}/.test(s)) {
    s = s.replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "($1) / ($2)");
  }
  s = s.replace(/\\frac/g, "");

  return s;
}

/** Convert LaTeX expressions into clean, readable Unicode chalkboard notation. */
export function latexToBoardChalk(input: string): string {
  if (!input) return "";
  let s = convertNestedFractions(input.replace(/\$/g, "").trim());
  const patterns: Array<[RegExp, string]> = [
    [/\\text\{([^}]*)\}/g, "$1"],
    [/\\mathrm\{([^}]*)\}/g, "$1"],
    [/\\mathbf\{([^}]*)\}/g, "$1"],
    [/\\mathit\{([^}]*)\}/g, "$1"],
    [/\\mathcal\{([^}]*)\}/g, "$1"],
    [/\\operatorname\{([^}]*)\}/g, "$1"],
    [/\\mathbb\{R\}/g, "ℝ"],
    [/\\mathbb\{N\}/g, "ℕ"],
    [/\\mathbb\{Z\}/g, "ℤ"],
    [/\\mathbb\{C\}/g, "ℂ"],
    [/\\sqrt\{([^}]*)\}/g, "√($1)"],
    [/\\left|\\right/g, ""],
    [/\\sum_\{([^}]*)\}\^\{([^}]*)\}/g, "∑($1 to $2) "],
    [/\\sum_\{([^}]*)\}/g, "∑_$1 "],
    [/\\sum|\\Sigma/g, "∑"],
    [/\\prod/g, "∏"],
    [/\\int/g, "∫"],
    [/\\partial/g, "∂"],
    [/\\nabla/g, "∇"],
    [/\\infty/g, "∞"],
    [/\\alpha/g, "α"],
    [/\\beta/g, "β"],
    [/\\gamma/g, "γ"],
    [/\\delta/g, "δ"],
    [/\\Delta/g, "Δ"],
    [/\\epsilon|\\varepsilon/g, "ε"],
    [/\\theta/g, "θ"],
    [/\\lambda/g, "λ"],
    [/\\mu/g, "μ"],
    [/\\pi/g, "π"],
    [/\\sigma/g, "σ"],
    [/\\tau/g, "τ"],
    [/\\phi/g, "φ"],
    [/\\psi/g, "ψ"],
    [/\\omega/g, "ω"],
    [/\\longleftrightarrow/g, "⟷"],
    [/\\longrightarrow/g, "⟶"],
    [/\\longleftarrow/g, "⟵"],
    [/\\implies/g, "⇒"],
    [/\\iff/g, "⇔"],
    [/\\rightarrow|\\to/g, "→"],
    [/\\leftarrow/g, "←"],
    [/\\cdots|\\ldots|\\dots/g, "…"],
    [/\\cdot/g, "·"],
    [/\\times/g, "×"],
    [/\\approx/g, "≈"],
    [/\\neq/g, "≠"],
    [/\\leq/g, "≤"],
    [/\\geq/g, "≥"],
    [/\\in/g, "∈"],
    [/\\propto/g, "∝"],
    [/\\tanh/g, "tanh"],
    [/\^T/g, "ᵀ"],
    [/\^2/g, "²"],
    [/\^3/g, "³"],
    [/\_\{([^}]*)\}/g, "_$1"],
    [/\^\{([^}]*)\}/g, "^$1"],
    [/\\[,;! ]/g, " "],
  ];
  for (const [pat, rep] of patterns) {
    s = s.replace(pat, rep);
  }
  while (/\\frac\{([^}]*)\}\{([^}]*)\}/.test(s)) {
    s = s.replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "($1) / ($2)");
  }
  s = s.replace(/\\frac/g, "");
  return s
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\\/g, "");
}

export function wrapChalkText(text: string, maxChars: number): string {
  const clean = latexToBoardChalk(text);
  const out: string[] = [];
  for (const para of clean.split("\n")) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push("");
      continue;
    }
    let cur = "";
    for (const w of words) {
      if (cur && cur.length + 1 + w.length > maxChars) {
        out.push(cur);
        cur = w;
      } else {
        cur = cur ? `${cur} ${w}` : w;
      }
    }
    if (cur) out.push(cur);
  }
  return out.join("\n");
}

function measureH(wrapped: string, fontSize: number, minH = 24): number {
  const lineCount = Math.max(1, wrapped.split("\n").length);
  return Math.max(minH, Math.round(lineCount * fontSize * 1.38));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Skel = Record<string, any>;

export function buildTeacherBoardSkeletons({
  lesson,
  activeIdx,
  typedChars,
  boardCompleted,
  doubts,
  activeDoubtStep,
}: {
  lesson: BoardLessonInput;
  activeIdx: number;
  typedChars: number;
  boardCompleted: boolean;
  doubts: BoardDoubtEntry[];
  activeDoubtStep: number | null;
}): {
  skeletons: Skel[];
  activeStepElementIds: string[];
  diagramAnchorY: number;
} {
  const skeletons: Skel[] = [];
  // Offset below Excalidraw's floating top toolbar pill (~76px)
  let curY = 78;
  let activeStepElementIds: string[] = [];

  // 1. Handwritten Board Heading + Underline
  const titleWrapped = wrapChalkText(lesson.title, 44);
  const titleH = measureH(titleWrapped, 25, 34);
  skeletons.push(
    {
      id: "ai_title",
      type: "text",
      x: 40,
      y: curY,
      text: titleWrapped,
      fontSize: 25,
      fontFamily: 1,
      strokeColor: C_AMBER,
      customData: { aiBoard: true },
    },
    {
      id: "ai_title_ul",
      type: "line",
      x: 40,
      y: curY + titleH + 6,
      points: [
        [0, 0],
        [Math.min(510, titleWrapped.split("\n")[0].length * 14), 0],
      ],
      strokeColor: C_AMBER,
      strokeWidth: 2,
      customData: { aiBoard: true },
    }
  );

  // Master Formula Card top-right
  const formulaClean = latexToBoardChalk(lesson.keyFormulaLatex || "");
  if (formulaClean) {
    const fWrap = wrapChalkText(formulaClean, 30);
    const fH = measureH(fWrap, 16, 26) + 22;
    skeletons.push(
      {
        id: "ai_master_box",
        type: "rectangle",
        x: 580,
        y: 74,
        width: 375,
        height: fH,
        strokeColor: C_AMBER,
        backgroundColor: C_BG_AMBER,
        strokeStyle: "dashed",
        roundness: { type: 3 },
        customData: { aiBoard: true },
      },
      {
        id: "ai_master_txt",
        type: "text",
        x: 596,
        y: 85,
        text: fWrap,
        fontSize: 16,
        fontFamily: 1,
        strokeColor: C_INK,
        customData: { aiBoard: true },
      }
    );
    curY = Math.max(curY + titleH + 20, 74 + fH + 16);
  } else {
    curY += titleH + 20;
  }

  // 2. Concise Chalk Overview
  if (lesson.overview) {
    const brief = lesson.overview.slice(0, 200) + (lesson.overview.length > 200 ? "..." : "");
    const ovWrap = wrapChalkText(brief, 84);
    const ovH = measureH(ovWrap, 15, 24);
    skeletons.push({
      id: "ai_overview",
      type: "text",
      x: 40,
      y: curY,
      text: ovWrap,
      fontSize: 15,
      fontFamily: 1,
      strokeColor: C_MUTED,
      customData: { aiBoard: true },
    });
    curY += ovH + 20;
  }

  // 3. Step-by-Step Progressive Chalkboard Rows
  const lines = lesson.lines || [];
  const maxVisible = boardCompleted
    ? lines.length - 1
    : Math.min(activeIdx, Math.max(0, lines.length - 1));

  for (let i = 0; i <= maxVisible && i < lines.length; i++) {
    const line = lines[i];
    const isCurrent = !boardCompleted && i === activeIdx;
    const rawLen = line.content.length;
    const typedSlice = isCurrent ? line.content.slice(0, typedChars) : line.content;
    const isTyped = boardCompleted || i < activeIdx || typedChars >= rawLen;

    const cleanLeft = latexToBoardChalk(typedSlice);
    const leftWrap = wrapChalkText(`${cleanLeft}${isCurrent && !isTyped ? " |" : ""}`, 34);
    const leftH = measureH(leftWrap, 18, 26);

    const eqClean = isTyped && line.board_latex ? wrapChalkText(line.board_latex, 32) : "";
    const eqH = eqClean ? measureH(eqClean, 16, 24) + 18 : 0;

    const rightText = isTyped
      ? wrapChalkText(line.what_is_what, 36)
      : "Writing & explaining step...";
    const rightH = measureH(rightText, 15, 24);

    const rowH = Math.max(leftH + eqH + 24, rightH + 26, 74);
    const tagData = { aiBoard: true, stepNumber: line.line_number };
    const isDoubtFocused = activeDoubtStep === line.line_number;

    const badgeId = `ai_s${i}_badge`;
    const leftBoxId = `ai_s${i}_lbox`;
    const rightBoxId = `ai_s${i}_rbox`;

    skeletons.push(
      {
        id: badgeId,
        type: "ellipse",
        x: 40,
        y: curY + 8,
        width: 72,
        height: 44,
        strokeColor: isDoubtFocused ? C_CORAL : isCurrent ? C_TEAL : C_AMBER,
        backgroundColor: isDoubtFocused ? C_BG_CORAL : isCurrent ? C_BG_TEAL : C_BG_SLATE,
        strokeWidth: 2,
        customData: tagData,
      },
      {
        id: `ai_s${i}_btxt`,
        type: "text",
        x: 52,
        y: curY + 20,
        text: `Step ${line.line_number}`,
        fontSize: 15,
        fontFamily: 1,
        strokeColor: C_INK,
        customData: tagData,
      },
      {
        id: leftBoxId,
        type: "rectangle",
        x: 124,
        y: curY,
        width: 392,
        height: rowH,
        strokeColor: isDoubtFocused ? C_CORAL : isCurrent ? C_TEAL : C_MUTED,
        backgroundColor: C_BG_SLATE,
        strokeWidth: isCurrent || isDoubtFocused ? 2 : 1,
        roundness: { type: 3 },
        customData: tagData,
      },
      {
        id: `ai_s${i}_ltxt`,
        type: "text",
        x: 138,
        y: curY + 11,
        text: leftWrap,
        fontSize: 18,
        fontFamily: line.visual_tag === "code" ? 3 : 1,
        strokeColor: C_INK,
        customData: tagData,
      }
    );

    if (eqClean) {
      skeletons.push(
        {
          id: `ai_s${i}_eqbox`,
          type: "rectangle",
          x: 138,
          y: curY + leftH + 17,
          width: 364,
          height: eqH - 8,
          strokeColor: C_AMBER,
          backgroundColor: C_BG_AMBER,
          strokeStyle: "dashed",
          roundness: { type: 2 },
          customData: tagData,
        },
        {
          id: `ai_s${i}_eqtxt`,
          type: "text",
          x: 148,
          y: curY + leftH + 23,
          text: eqClean,
          fontSize: 16,
          fontFamily: 1,
          strokeColor: C_INK,
          customData: tagData,
        }
      );
    }

    if (isTyped && line.highlight_token) {
      const keyStr = latexToBoardChalk(line.highlight_token).slice(0, 28);
      skeletons.push({
        id: `ai_s${i}_key`,
        type: "text",
        x: 134,
        y: curY + rowH + 4,
        text: `Highlight: [ ${keyStr} ]`,
        fontSize: 13,
        fontFamily: 1,
        strokeColor: C_AMBER,
        customData: tagData,
      });
    }

    skeletons.push(
      {
        id: `ai_s${i}_arr`,
        type: "arrow",
        x: 522,
        y: curY + Math.round(rowH / 2),
        points: [
          [0, 0],
          [44, 0],
        ],
        strokeColor: isCurrent ? C_TEAL : C_AMBER,
        strokeWidth: 2,
        endArrowhead: "arrow",
        customData: tagData,
      },
      {
        id: rightBoxId,
        type: "rectangle",
        x: 572,
        y: curY,
        width: 384,
        height: rowH,
        strokeColor: C_TEAL,
        backgroundColor: isTyped ? C_BG_TEAL : C_BG_SLATE,
        strokeStyle: "dashed",
        roundness: { type: 3 },
        customData: tagData,
      },
      {
        id: `ai_s${i}_rtxt`,
        type: "text",
        x: 586,
        y: curY + 10,
        text: rightText,
        fontSize: 15,
        fontFamily: 1,
        strokeColor: C_INK,
        customData: tagData,
      }
    );

    if (isCurrent) {
      activeStepElementIds = [badgeId, leftBoxId, rightBoxId];
    }

    curY += rowH + (isTyped && line.highlight_token ? 30 : 18);

    // Inline Student Doubt Clarifications anchored right under THIS exact step!
    const stepDoubts = doubts.filter((d) => d.stepNumber === line.line_number);
    for (const d of stepDoubts) {
      const qHdr = wrapChalkText(`Student Doubt: "${d.question}"`, 68);
      const ansText = d.loading
        ? "Pausing class — writing clarification right onto your board..."
        : d.error
          ? d.error
          : [
              d.resolution?.acknowledgment || "",
              d.resolution?.direct_answer || "",
              ...(d.resolution?.clarification_lines || []).map(
                (cl) => `• ${latexToBoardChalk(cl.content)} → ${latexToBoardChalk(cl.what_is_what)}`
              ),
              d.resolution?.concrete_example ? `Example: ${d.resolution.concrete_example}` : "",
            ]
              .filter(Boolean)
              .join("\n");

      const ansWrap = wrapChalkText(ansText, 76);
      const dH = measureH(qHdr, 15, 22) + measureH(ansWrap, 15, 26) + 34;
      const boxId = `ai_d_${d.id}_box`;

      skeletons.push(
        {
          id: `ai_d_${d.id}_arr`,
          type: "arrow",
          x: 165,
          y: curY - 10,
          points: [
            [0, 0],
            [0, 16],
          ],
          strokeColor: C_CORAL,
          strokeWidth: 2,
          endArrowhead: "arrow",
          customData: { aiBoard: true },
        },
        {
          id: boxId,
          type: "rectangle",
          x: 124,
          y: curY + 6,
          width: 832,
          height: dH,
          strokeColor: C_CORAL,
          backgroundColor: C_BG_CORAL,
          strokeWidth: 2,
          roundness: { type: 3 },
          customData: { aiBoard: true, stepNumber: line.line_number },
        },
        {
          id: `ai_d_${d.id}_hdr`,
          type: "text",
          x: 140,
          y: curY + 16,
          text: qHdr,
          fontSize: 15,
          fontFamily: 1,
          strokeColor: C_CORAL,
          customData: { aiBoard: true },
        },
        {
          id: `ai_d_${d.id}_txt`,
          type: "text",
          x: 140,
          y: curY + 42,
          text: ansWrap,
          fontSize: 15,
          fontFamily: 1,
          strokeColor: C_INK,
          customData: { aiBoard: true },
        }
      );
      activeStepElementIds = [boxId];
      curY += dH + 24;
    }
  }

  // General doubts anchored cleanly at the end if not matched to a specific step
  const stepNums = new Set(lines.map((l) => l.line_number));
  for (const d of doubts.filter((x) => !stepNums.has(x.stepNumber))) {
    const qHdr = wrapChalkText(`Student Doubt: "${d.question}"`, 68);
    const ansText = d.loading
      ? "Writing clarification directly onto board..."
      : d.error ||
        [
          d.resolution?.acknowledgment || "",
          d.resolution?.direct_answer || "",
          ...(d.resolution?.clarification_lines || []).map(
            (cl) => `• ${latexToBoardChalk(cl.content)} → ${latexToBoardChalk(cl.what_is_what)}`
          ),
          d.resolution?.concrete_example ? `Example: ${d.resolution.concrete_example}` : "",
        ]
          .filter(Boolean)
          .join("\n");
    const ansWrap = wrapChalkText(ansText, 76);
    const dH = measureH(qHdr, 15, 22) + measureH(ansWrap, 15, 26) + 34;
    const boxId = `ai_gd_${d.id}_box`;
    skeletons.push(
      {
        id: boxId,
        type: "rectangle",
        x: 124,
        y: curY,
        width: 832,
        height: dH,
        strokeColor: C_CORAL,
        backgroundColor: C_BG_CORAL,
        strokeWidth: 2,
        roundness: { type: 3 },
        customData: { aiBoard: true },
      },
      {
        id: `ai_gd_${d.id}_hdr`,
        type: "text",
        x: 140,
        y: curY + 10,
        text: qHdr,
        fontSize: 15,
        fontFamily: 1,
        strokeColor: C_CORAL,
        customData: { aiBoard: true },
      },
      {
        id: `ai_gd_${d.id}_txt`,
        type: "text",
        x: 140,
        y: curY + 36,
        text: ansWrap,
        fontSize: 15,
        fontFamily: 1,
        strokeColor: C_INK,
        customData: { aiBoard: true },
      }
    );
    activeStepElementIds = [boxId];
    curY += dH + 22;
  }

  return { skeletons, activeStepElementIds, diagramAnchorY: curY + 10 };
}
