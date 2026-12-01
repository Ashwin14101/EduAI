// Map PDF-compiled acts (one act per page, each with beats) onto the board's line format.
// Pure function so it can be tested without rendering the board.
import type { LineAnnotation } from "./api";

export interface PdfBoardOp {
  op: string;
  text?: string;
  latex?: string;
}

export interface PdfBeat {
  beat_number?: number;
  narration?: string;
  board_ops?: PdfBoardOp[];
}

export interface PdfAct {
  act_id?: string;
  act_number?: number;
  title?: string;
  beats?: PdfBeat[];
}

const MAX_CONTENT_CHARS = 400;

/**
 * Turn each beat into one numbered board line.
 * - content: the written text of the beat (falls back to the narration)
 * - board_latex: the first LaTeX op in the beat, if any
 * - spoken_line: the narration, so the voice matches the board text
 * Beats with neither text nor LaTeX are skipped.
 */
export function pdfActsToLines(acts: PdfAct[]): LineAnnotation[] {
  const lines: LineAnnotation[] = [];
  let lineNumber = 1;

  for (const act of acts) {
    const pageTitle = (act.title ?? "").trim();
    for (const beat of act.beats ?? []) {
      const ops = beat.board_ops ?? [];
      const written = ops
        .filter((o) => o.op === "write" && typeof o.text === "string")
        .map((o) => (o.text ?? "").trim())
        .filter((t) => t.length > 0)
        .join(" ");
      const latex = ops.find((o) => o.op === "latex" && o.latex)?.latex?.trim() ?? "";
      const narration = (beat.narration ?? "").trim();
      const content = (written || narration).slice(0, MAX_CONTENT_CHARS);
      if (!content && !latex) continue;

      lines.push({
        line_number: lineNumber++,
        content,
        what_is_what: "",
        highlight_token: pageTitle || undefined,
        board_latex: latex || undefined,
        spoken_line: narration || content,
        visual_tag: "text",
      });
    }
  }
  return lines;
}

/** Beat shape the step controller reads (matches Act/Beat in useBoardStepController). */
export interface ControllerBeat {
  beat_number: number;
  title: string;
  narration: string;
  ops: Array<{ op: string; id: string; x: number; y: number; text?: string; latex?: string; color?: string }>;
  pause_after: boolean;
  math_validated: boolean;
}

export interface ControllerAct {
  act_number: number;
  title: string;
  beats: ControllerBeat[];
  page: number;
  source_file: string;
  total_beats: number;
}

/**
 * Convert the upload response's acts (beats use board_ops) into the shape the step
 * controller expects (beats use ops). Keeps every sentence the compiler produced.
 */
export function toControllerActs(acts: PdfAct[], sourceFile: string): ControllerAct[] {
  return acts.map((act, actIdx) => {
    const beats: ControllerBeat[] = (act.beats ?? []).map((beat, beatIdx) => {
      const ops = (beat.board_ops ?? []).map((o, opIdx) => ({
        op: o.op,
        id: `${act.act_id ?? "act"}-b${beatIdx}-o${opIdx}`,
        x: 0,
        y: 0,
        text: o.text,
        latex: o.latex,
      }));
      return {
        beat_number: beat.beat_number ?? beatIdx + 1,
        title: "",
        narration: beat.narration ?? "",
        ops,
        pause_after: true,
        math_validated: true,
      };
    });
    return {
      act_number: act.act_number ?? actIdx + 1,
      title: act.title ?? `Page ${actIdx + 1}`,
      beats,
      page: act.act_number ?? actIdx + 1,
      source_file: sourceFile,
      total_beats: beats.length,
    };
  });
}
